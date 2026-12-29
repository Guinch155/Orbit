import { Dec } from "../decimal/decimal";
import { createPool, type CostBasisMethod, type CostBasisPool } from "../cost-basis-engine/cost-basis";
import { isFiat, type EngineWarning, type Transaction, type TxType, type WarningCode } from "../../domain/types";

/**
 * PORTFOLIO ENGINE — Ledger
 *
 * Rejoue les transactions dans l'ordre et maintient, par actif :
 *  - le pool de cost basis (quantité + coût),
 *  - la répartition par wallet,
 *  - le P&L réalisé,
 *  - le coût des frais payés en crypto,
 *  - les flux de capital (fiatIn / fiatOut),
 *  - les revenus à cost basis nul (staking, airdrop) suivis séparément.
 *
 * RÈGLES MÉTIER (couvertes par les tests, voir docs/FINANCIAL_ENGINE.md) :
 *  BUY              → +quantité, +cost basis, +capital investi
 *  STAKING_REWARD   → +quantité, cost basis 0, capital investi inchangé,
 *                     valeur à réception enregistrée séparément
 *  AIRDROP          → idem staking, catégorie distincte
 *  INTERNAL_TRANSFER→ change uniquement la répartition entre wallets
 *  SWAP             → cession de A à la valeur de marché (P&L réalisé)
 *                     + acquisition de B au même montant ; aucun capital neuf
 *  SELL             → −quantité, P&L réalisé = produit − frais − cost basis cédé
 *
 * IDENTITÉ COMPTABLE (garantie, testée) :
 *   valeur actuelle − capital net investi
 *     = P&L réalisé + P&L latent − coût des frais
 * Aucune catégorie n'est comptée deux fois.
 */

export interface IncomeBucket {
  /** Quantité totale reçue depuis l'origine. */
  totalQuantity: Dec;
  /** Valeur de marché totale au moment des réceptions. */
  totalValueAtReceipt: Dec;
  /** Quantité de ces tokens encore détenue (prorata après cessions). */
  heldQuantity: Dec;
  /** Valeur à réception de la part encore détenue. */
  heldValueAtReceipt: Dec;
  /** Produit des cessions attribuable à ces tokens (prorata). */
  realizedProceeds: Dec;
  count: number;
  unpricedCount: number;
}

export type IncomeKind = "STAKING" | "AIRDROP";

export interface AssetState {
  asset: string;
  pool: CostBasisPool;
  /** Tokens détenus arrivés à coût inconnu (« [coût manquant] »). Une sortie les réduit au prorata, comme le coût. */
  unknown: Dec;
  byWallet: Map<string, Dec>;
  fiatIn: Dec;
  fiatOut: Dec;
  realizedPnl: Dec;
  /** Plus-values réalisées AVANT le début du suivi (incluses dans realizedPnl). */
  historicalPnl: Dec;
  feeCost: Dec;
  income: Record<IncomeKind, IncomeBucket>;
  firstActivity: string;
  lastActivity: string;
  txCount: number;
}

/** Effet comptable d'une transaction — affiché dans l'historique. */
export interface TxEffect {
  txId: string;
  /** Cost basis ajouté (acquisitions) ou retiré (cessions, négatif). */
  costBasisDelta: Dec;
  realizedPnl: Dec;
  investedDelta: Dec;
  valueAtReceipt: Dec | null;
  feeCost: Dec;
}

const UNASSIGNED_WALLET = "__unassigned__";

const emptyBucket = (): IncomeBucket => ({
  totalQuantity: Dec.ZERO,
  totalValueAtReceipt: Dec.ZERO,
  heldQuantity: Dec.ZERO,
  heldValueAtReceipt: Dec.ZERO,
  realizedProceeds: Dec.ZERO,
  count: 0,
  unpricedCount: 0,
});

/** Résultat de trading de produits dérivés (dYdX, Hyperliquid, futures importés : source « perp:… »). */
const isTradingResult = (t: Transaction) => t.source === "dydx:pnl" || (t.source ?? "").startsWith("perp:");

const TYPE_ORDER: Record<TxType, number> = {
  BUY: 0,
  DEPOSIT: 0,
  TRANSFER_IN: 0,
  STAKING_REWARD: 0,
  AIRDROP: 0,
  INTERNAL_TRANSFER: 1,
  DELEGATE: 2,
  UNDELEGATE: 2,
  REDELEGATE: 2,
  SWAP: 3,
  SELL: 4,
  TRANSFER_OUT: 4,
  WITHDRAWAL: 4,
  FEE: 5,
  OTHER: 6,
};

/** Entrée dont le coût d'acquisition n'a pas été retrouvé. */
export const isUnknownCost = (t: Transaction) => (t.type === "TRANSFER_IN" || t.type === "DEPOSIT") && (t.notes ?? "").includes("[coût manquant]");
/** En dessous, un reste « à coût connu » n'est qu'une poussière d'arrondi. */
const UNKNOWN_DUST = Dec.from("0.000000000001");

/** Ordre déterministe : date, puis entrées avant sorties, puis id. */
export function compareTransactions(a: Transaction, b: Transaction): number {
  if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? -1 : 1;
  const t = TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
  if (t !== 0) return t;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortTransactions(txs: readonly Transaction[]): Transaction[] {
  return [...txs].sort(compareTransactions);
}

export class PortfolioLedger {
  readonly assets = new Map<string, AssetState>();
  readonly warnings: EngineWarning[] = [];
  readonly effects = new Map<string, TxEffect>();
  /** Frais payés directement en fiat hors achat/vente (rare). */
  standaloneFiatFees = Dec.ZERO;
  /**
   * Observation facultative (diagnostic « Comprendre l'écart ») : chaque mouvement de quantité
   * attribué à un wallet, avec la transaction qui le cause. Sans effet sur les calculs.
   */
  walletTrace: ((tx: Transaction, walletId: string, asset: string, delta: Dec) => void) | null = null;
  private current: Transaction | null = null;
  lastTimestamp: string | null = null;

  constructor(
    readonly method: CostBasisMethod = "AVERAGE_COST",
    /**
     * Traitement des swaps :
     *  - "market"    : cession à la valeur de marché (P&L réalisé) + acquisition au même montant ;
     *  - "carryover" : le coût en euros du token cédé est reporté tel quel sur le token reçu
     *                  (« euros suivis » : combien d'euros t'a réellement coûté chaque token).
     */
    readonly swapMode: "market" | "carryover" = "market",
    /**
     * Tokens pour lesquels un échange utilise D'ABORD les tokens reçus
     * gratuitement (rewards, airdrops : coût 0), avant les tokens achetés —
     * identification spécifique choisie par l'utilisateur, token par token.
     */
    readonly rewardsFirst: ReadonlySet<string> = new Set(),
    /**
     * Tokens que l'utilisateur déclare « payés avec ses rewards » (ex. les parts d'un vault
     * alimenté par ses rewards) : dans un échange qui PRODUIT un de ces tokens, les tokens
     * donnés sortent sans emporter de coût — le coût reste sur le token d'origine, comme
     * pour un reward dépensé — et le token reçu entre à 0 €.
     */
    readonly rewardFunded: ReadonlyMap<string, string> = new Map(),
  ) {}

  // ───────────────────────────────── helpers ─────────────────────────────────

  private state(asset: string, ts: string): AssetState {
    let s = this.assets.get(asset);
    if (!s) {
      s = {
        asset,
        pool: createPool(this.method),
        unknown: Dec.ZERO,
        byWallet: new Map(),
        fiatIn: Dec.ZERO,
        fiatOut: Dec.ZERO,
        realizedPnl: Dec.ZERO,
        historicalPnl: Dec.ZERO,
        feeCost: Dec.ZERO,
        income: { STAKING: emptyBucket(), AIRDROP: emptyBucket() },
        firstActivity: ts,
        lastActivity: ts,
        txCount: 0,
      };
      this.assets.set(asset, s);
    }
    s.lastActivity = ts;
    return s;
  }

  private warn(code: WarningCode, tx: Transaction, message: string, asset = tx.asset) {
    this.warnings.push({ code, txId: tx.id, asset, message });
  }

  private moveWallet(s: AssetState, walletId: string | null | undefined, delta: Dec) {
    const w = walletId ?? UNASSIGNED_WALLET;
    if (this.walletTrace && this.current) this.walletTrace(this.current, w, s.asset, delta);
    const next = (s.byWallet.get(w) ?? Dec.ZERO).add(delta);
    if (next.isZero()) s.byWallet.delete(w);
    else s.byWallet.set(w, next);
  }

  /** Valeur fiat de la jambe principale : fiatValue, sinon quantité × prix. */
  private mainValue(tx: Transaction, qty: Dec): Dec | null {
    const v = Dec.tryFrom(tx.fiatValue);
    if (v) return v;
    const p = Dec.tryFrom(tx.priceAtTransaction);
    return p ? qty.mul(p) : null;
  }

  /**
   * Après une sortie : la part à coût inconnu suit la même règle que le coût (prorata), sinon des tokens déjà vendus
   * continueraient d'être exclus du prix de revient, qui monterait à tort. `held` : stock juste avant la sortie.
   */
  private shrinkUnknown(s: AssetState, held: Dec, prorata: boolean) {
    if (!s.unknown.isPos()) return;
    const left = Dec.max(s.pool.quantity(), Dec.ZERO);
    if (!left.isPos() || !held.isPos() || s.unknown.gte(held)) { s.unknown = left; return; }
    if (prorata) s.unknown = s.unknown.mul(left).div(held);
    if (left.sub(s.unknown).lt(UNKNOWN_DUST)) s.unknown = left;
  }

  /**
   * Achats financés par un emprunt (marge) en mode « euros suivis » : token
   * emprunté → tokens qu'il a permis d'acheter. Au remboursement, le coût du
   * remboursement est reporté sur ces tokens au lieu de devenir une perte.
   */
  private debtLinks = new Map<string, { target: string; qty: Dec }[]>();

  private acquire(s: AssetState, qty: Dec, cost: Dec, walletId: string | null | undefined, ts: string) {
    const before = s.pool.quantity();
    const filled = before.isNeg() ? Dec.min(qty, before.neg()) : Dec.ZERO;
    let closed = s.pool.acquire(qty, cost, ts);
    // Remboursement d'un emprunt qui a financé un achat : le coût va au token acheté
    const links = this.debtLinks.get(s.asset);
    if (links && closed.isPos() && filled.isPos()) {
      let fill = filled;
      const total = closed;
      for (const l of links) {
        if (!fill.isPos() || !l.qty.isPos()) continue;
        const take = Dec.min(l.qty, fill);
        const share = total.mul(take).div(filled);
        const target = this.assets.get(l.target);
        if (target && target.pool.quantity().isPos()) {
          target.pool.addCost(share);
          closed = closed.sub(share);
        }
        l.qty = l.qty.sub(take);
        fill = fill.sub(take);
      }
    }
    // Ce qui reste (vente à découvert, historique incomplet) : P&L réalisé
    if (!closed.isZero()) s.realizedPnl = s.realizedPnl.sub(closed);
    this.moveWallet(s, walletId, qty);
  }

  /**
   * Cède `qty` unités. Les revenus (staking/airdrop) sont réduits au prorata
   * de la quantité détenue : on ne peut pas savoir physiquement « quels »
   * tokens partent, le prorata est la seule règle neutre et cohérente avec
   * le coût moyen pondéré.
   */
  /**
   * Sortie « payée avec des rewards » (déclarée par l'utilisateur) : la quantité quitte le
   * stock à coût nul, le coût reste sur les tokens restants. Les rewards détenus sont
   * réduits d'autant (dans la limite de ce qui reste) ; un éventuel manque suit la voie normale.
   */
  private disposeAsRewards(s: AssetState, qty: Dec, proceeds: Dec, walletId: string | null | undefined, tx: Transaction): { basis: Dec } {
    const before = s.pool.quantity(), took = s.pool.disposeFree(qty);
    this.shrinkUnknown(s, before, false);
    if (took.isPos()) {
      const buckets = Object.values(s.income).filter((b) => b.heldQuantity.isPos());
      const freeHeld = Dec.sum(buckets.map((b) => b.heldQuantity));
      const fromFree = Dec.min(took, freeHeld);
      if (fromFree.isPos()) for (const b of buckets) {
        const out = fromFree.mul(b.heldQuantity).div(freeHeld);
        const frac = out.div(b.heldQuantity);
        b.heldValueAtReceipt = b.heldValueAtReceipt.sub(b.heldValueAtReceipt.mul(frac));
        b.heldQuantity = b.heldQuantity.sub(out);
      }
      this.moveWallet(s, walletId, took.neg());
    }
    const rest = qty.sub(took);
    if (rest.isPos()) this.dispose(s, rest, proceeds.mul(rest).div(qty), walletId, tx);
    return { basis: Dec.ZERO };
  }

  private dispose(
    s: AssetState,
    qty: Dec,
    proceeds: Dec,
    walletId: string | null | undefined,
    tx: Transaction,
    freeFirst = false,
  ): { basis: Dec } {
    // « Payé avec mes rewards » : la part gratuite part d'abord, à coût nul
    if (freeFirst && qty.isPos()) {
      const buckets = Object.values(s.income).filter((b) => b.heldQuantity.isPos());
      const freeHeld = Dec.sum(buckets.map((b) => b.heldQuantity));
      const want = Dec.min(qty, freeHeld);
      const before = s.pool.quantity(), took = want.isPos() ? s.pool.disposeFree(want) : Dec.ZERO;
      this.shrinkUnknown(s, before, false);
      if (took.isPos()) {
        const freeProceeds = proceeds.mul(took).div(qty);
        for (const b of buckets) {
          const share = b.heldQuantity.div(freeHeld);
          const out = took.mul(share);
          const frac = out.div(b.heldQuantity);
          b.realizedProceeds = b.realizedProceeds.add(freeProceeds.mul(share));
          b.heldValueAtReceipt = b.heldValueAtReceipt.sub(b.heldValueAtReceipt.mul(frac));
          b.heldQuantity = b.heldQuantity.sub(out);
        }
        this.moveWallet(s, walletId, took.neg());
        const rest = qty.sub(took);
        if (!rest.isPos()) return { basis: Dec.ZERO };
        // le reste vient des tokens achetés : les revenus ne sont plus réduits
        return this.disposePurchased(s, rest, walletId, tx);
      }
    }
    const held = Dec.max(s.pool.quantity(), Dec.ZERO);
    const covered = Dec.min(qty, held);
    if (held.isPos() && covered.isPos()) {
      const fraction = covered.div(held);
      const coveredProceeds = qty.isZero() ? Dec.ZERO : proceeds.mul(covered).div(qty);
      for (const b of Object.values(s.income)) {
        if (!b.heldQuantity.isPos()) continue;
        const share = b.heldQuantity.div(held);
        b.realizedProceeds = b.realizedProceeds.add(coveredProceeds.mul(share));
        b.heldQuantity = b.heldQuantity.sub(b.heldQuantity.mul(fraction));
        b.heldValueAtReceipt = b.heldValueAtReceipt.sub(b.heldValueAtReceipt.mul(fraction));
      }
    }
    const { basis, shortfall } = s.pool.dispose(qty);
    this.shrinkUnknown(s, held, true);
    if (shortfall.isPos()) {
      this.warn(
        "INSUFFICIENT_BALANCE",
        tx,
        `Cession de ${qty} ${s.asset} alors que seulement ${held} sont détenus : historique probablement incomplet.`,
        s.asset,
      );
    }
    this.moveWallet(s, walletId, qty.neg());
    return { basis };
  }

  /** Cession de tokens achetés uniquement (après la part gratuite). */
  private disposePurchased(s: AssetState, qty: Dec, walletId: string | null | undefined, tx: Transaction): { basis: Dec } {
    const held = Dec.max(s.pool.quantity(), Dec.ZERO);
    const { basis, shortfall } = s.pool.dispose(qty);
    this.shrinkUnknown(s, held, true);
    if (shortfall.isPos()) this.warn("INSUFFICIENT_BALANCE", tx, `Cession de ${qty} ${s.asset} alors que seulement ${held} sont détenus : historique probablement incomplet.`, s.asset);
    this.moveWallet(s, walletId, qty.neg());
    return { basis };
  }

  /**
   * Frais. Renvoie le montant des frais payés en fiat (à intégrer par
   * l'appelant au coût d'achat ou à déduire du produit de vente).
   * Les frais payés en crypto consomment des tokens : leur cost basis
   * sort du pool et est comptabilisé dans `feeCost`.
   */
  private applyFee(tx: Transaction, effect: TxEffect): Dec {
    const amount = Dec.tryFrom(tx.feeAmount);
    if (!amount || amount.isZero() || !tx.feeAsset) return Dec.ZERO;
    if (isFiat(tx.feeAsset)) return amount;
    const s = this.state(tx.feeAsset, tx.timestamp);
    // frais payés en tokens : même règle que les échanges (« rewards d'abord » : pris dans les tokens gratuits)
    const { basis } = this.dispose(s, amount, Dec.ZERO, tx.walletId, tx, this.rewardsFirst.has(s.asset));
    s.feeCost = s.feeCost.add(basis);
    effect.feeCost = effect.feeCost.add(basis);
    effect.costBasisDelta = effect.costBasisDelta.sub(basis);
    return Dec.ZERO;
  }

  // ───────────────────────────────── apply ───────────────────────────────────

  apply(tx: Transaction): void {
    this.current = tx;
    const qty = Dec.tryFrom(tx.quantity) ?? Dec.ZERO;
    const effect: TxEffect = {
      txId: tx.id,
      costBasisDelta: Dec.ZERO,
      realizedPnl: Dec.ZERO,
      investedDelta: Dec.ZERO,
      valueAtReceipt: null,
      feeCost: Dec.ZERO,
    };
    this.lastTimestamp = tx.timestamp;

    if (tx.status === "NEEDS_REVIEW") {
      this.warn("NEEDS_REVIEW", tx, tx.reviewReason ?? "Transaction à vérifier.");
    }
    if (isFiat(tx.asset)) {
      // V1 : les soldes fiat (cash) ne sont pas suivis comme des actifs.
      this.applyFee(tx, effect);
      this.effects.set(tx.id, effect);
      return;
    }

    const s = this.state(tx.asset, tx.timestamp);
    s.txCount++;

    switch (tx.type) {
      case "BUY": {
        let cost = this.mainValue(tx, qty);
        if (!cost) {
          this.warn("BUY_WITHOUT_COST", tx, "Achat sans prix ni montant : cost basis compté à 0.");
          cost = Dec.ZERO;
        }
        // Frais fiat d'achat : intégrés au coût d'acquisition.
        const fiatFee = this.applyFeeIfFiatOnly(tx);
        const total = cost.add(fiatFee);
        this.acquire(s, qty, total, tx.walletId, tx.timestamp);
        s.fiatIn = s.fiatIn.add(total);
        effect.costBasisDelta = effect.costBasisDelta.add(total);
        effect.investedDelta = total;
        // Frais crypto : appliqués après l'acquisition (ils peuvent être
        // prélevés sur l'actif reçu).
        if (tx.feeAsset && !isFiat(tx.feeAsset) && tx.feeAsset !== tx.asset) {
          // Frais payés dans un AUTRE token (ex. BNB sur Binance) : le coût des tokens
          // cédés pour payer le frais fait partie du coût d'acquisition de ce qu'on achète
          // (PRU frais inclus), au lieu d'être une charge à part.
          const feeEffect: TxEffect = { txId: tx.id, costBasisDelta: Dec.ZERO, realizedPnl: Dec.ZERO, investedDelta: Dec.ZERO, valueAtReceipt: null, feeCost: Dec.ZERO };
          this.applyFee(tx, feeEffect);
          const feeBasis = feeEffect.feeCost;
          const fs = this.state(tx.feeAsset, tx.timestamp);
          fs.feeCost = fs.feeCost.sub(feeBasis);   // pas une charge : capitalisé
          s.pool.addCost(feeBasis);
          s.fiatIn = s.fiatIn.add(feeBasis);
        } else if (tx.feeAsset && tx.feeAsset === tx.asset) {
          // Frais prélevés sur le token acheté (ex. 0,1 ATOM sur 100) : les euros payés achètent les
          // tokens reçus NETS du frais. Le coût des tokens prélevés reste dans le prix de revient
          // (PRU frais inclus), au lieu d'être compté comme une charge à part.
          const feeEffect: TxEffect = { txId: tx.id, costBasisDelta: Dec.ZERO, realizedPnl: Dec.ZERO, investedDelta: Dec.ZERO, valueAtReceipt: null, feeCost: Dec.ZERO };
          this.applyFee(tx, feeEffect);
          s.feeCost = s.feeCost.sub(feeEffect.feeCost);
          s.pool.addCost(feeEffect.feeCost);
        } else {
          this.applyCryptoFeeOnly(tx, effect);
        }
        break;
      }

      case "SELL": {
        const held = s.pool.quantity();
        let proceeds = this.mainValue(tx, qty);
        const fiatFee = this.applyFeeIfFiatOnly(tx);
        if (!proceeds) {
          this.warn("SELL_WITHOUT_PROCEEDS", tx, "Vente sans prix : P&L réalisé non calculable (compté à 0).");
          proceeds = held.isPos() ? s.pool.costBasis().mul(Dec.min(qty, held)).div(held).add(fiatFee) : fiatFee;
        }
        const { basis } = this.dispose(s, qty, proceeds, tx.walletId, tx);
        const net = proceeds.sub(fiatFee);
        const pnl = net.sub(basis);
        s.realizedPnl = s.realizedPnl.add(pnl);
        s.fiatOut = s.fiatOut.add(net);
        effect.realizedPnl = pnl;
        effect.costBasisDelta = effect.costBasisDelta.sub(basis);
        effect.investedDelta = net.neg();
        this.applyCryptoFeeOnly(tx, effect);
        break;
      }

      case "SWAP": {
        const received = Dec.tryFrom(tx.counterQuantity);
        if (!tx.counterAsset || !received) {
          this.warn("NEEDS_REVIEW", tx, "Swap sans actif reçu : transaction ignorée, à corriger.");
          break;
        }
        const value = this.swapMode === "carryover" ? null : this.mainValue(tx, qty);
        const held = s.pool.quantity();
        // Partie dépensée sans être détenue = empruntée (marge) : on retient ce qu'elle a financé
        const shortfall = Dec.max(qty.sub(Dec.max(held, Dec.ZERO)), Dec.ZERO);
        // Coût reporté (mode « euros suivis », ou swap sans prix du jour) : on suit l'emprunt
        if (!value && shortfall.isPos() && tx.counterAsset) {
          (this.debtLinks.get(s.asset) ?? this.debtLinks.set(s.asset, []).get(s.asset)!).push({ target: tx.counterAsset, qty: shortfall });
        }
        const basisPreview = held.isPos() ? s.pool.costBasis().mul(Dec.min(qty, held)).div(held) : Dec.ZERO;
        const proceeds = value ?? basisPreview;
        if (!value && this.swapMode === "market") {
          this.warn(
            "SWAP_WITHOUT_VALUE",
            tx,
            "Swap sans valeur de marché : le cost basis est reporté tel quel sur l'actif reçu (aucun P&L réalisé).",
          );
        }
        // « payé avec mes rewards » seulement jusqu'à la date déclarée : un dépôt postérieur
        // (ex. des euros) suit la règle normale et reprend le coût de ce qui est déposé
        const until = tx.counterAsset ? this.rewardFunded.get(tx.counterAsset) : undefined;
        const funded = until !== undefined && (until === "" || tx.timestamp <= until);
        const unknownBefore = s.unknown;
        const { basis } = funded ? this.disposeAsRewards(s, qty, proceeds, tx.walletId, tx) : this.dispose(s, qty, proceeds, tx.walletId, tx, this.rewardsFirst.has(s.asset));
        const pnl = value && !funded ? value.sub(basis) : Dec.ZERO;
        s.realizedPnl = s.realizedPnl.add(pnl);
        const newCost = funded ? Dec.ZERO : value ?? basis;
        const r = this.state(tx.counterAsset, tx.timestamp);
        r.txCount++;
        const heldBefore = Dec.max(r.pool.quantity(), Dec.ZERO);
        this.acquire(r, received, newCost, tx.counterWalletId ?? tx.walletId, tx.timestamp);
        // coût reporté : la part à coût inconnu suit aussi, sinon le token reçu paraîtrait en partie gratuit
        const unknownSpent = Dec.min(Dec.max(unknownBefore.sub(s.unknown), Dec.ZERO), qty);
        if (!value && !funded && unknownSpent.isPos()) r.unknown = r.unknown.add(Dec.max(Dec.max(r.pool.quantity(), Dec.ZERO).sub(heldBefore), Dec.ZERO).mul(unknownSpent).div(qty));
        effect.realizedPnl = pnl;
        effect.costBasisDelta = effect.costBasisDelta.sub(basis).add(newCost);
        this.feeAsExpense(tx, effect);
        break;
      }

      case "INTERNAL_TRANSFER": {
        // Destination inconnue (ex. retrait vers une de tes adresses pas encore
        // identifiée) : les tokens quittent le wallet d'origine et restent à toi,
        // « sans wallet » — jamais laissés sur l'exchange qu'ils ont quitté.
        this.moveWallet(s, tx.walletId, qty.neg());
        this.moveWallet(s, tx.counterWalletId ?? null, qty);
        this.feeAsExpense(tx, effect);
        break;
      }

      case "STAKING_REWARD":
      case "AIRDROP": {
        const kind: IncomeKind = tx.type === "STAKING_REWARD" ? "STAKING" : "AIRDROP";
        const value = this.mainValue(tx, qty);
        // RÈGLE ABSOLUE : cost basis = 0, capital investi inchangé.
        this.acquire(s, qty, Dec.ZERO, tx.walletId, tx.timestamp);
        const b = s.income[kind];
        b.totalQuantity = b.totalQuantity.add(qty);
        b.heldQuantity = b.heldQuantity.add(qty);
        b.count++;
        if (value) {
          b.totalValueAtReceipt = b.totalValueAtReceipt.add(value);
          b.heldValueAtReceipt = b.heldValueAtReceipt.add(value);
          effect.valueAtReceipt = value;
        } else {
          b.unpricedCount++;
          this.warn("REWARD_WITHOUT_VALUE", tx, "Prix à réception inconnu : valeur à réception non enregistrée.");
        }
        this.feeAsExpense(tx, effect);
        break;
      }

      case "TRANSFER_IN":
      case "DEPOSIT": {
        if (isTradingResult(tx)) {
          // Gain de trading de dérivés (futures, perpétuels) : les tokens reçus valent leur cours du jour,
          // et ce gain est un résultat RÉALISÉ (pas du capital versé). Compté une seule fois : avec un coût
          // de 0 €, il apparaissait aussi comme plus-value latente des tokens détenus (double compte).
          const value = this.mainValue(tx, qty);
          if (!value) this.warn("MISSING_PRICE", tx, "Gain de trading sans cours du jour : compté à 0 € en attendant son cours.");
          const v = value ?? Dec.ZERO;
          this.acquire(s, qty, v, tx.walletId, tx.timestamp);
          s.realizedPnl = s.realizedPnl.add(v);
          effect.realizedPnl = v;
          effect.costBasisDelta = effect.costBasisDelta.add(v);
          this.feeAsExpense(tx, effect);
          break;
        }
        let basis = Dec.tryFrom(tx.costBasisOverride) ?? this.mainValue(tx, qty);
        if (!basis) {
          this.warn(
            "TRANSFER_WITHOUT_BASIS",
            tx,
            "Entrée sans coût d'acquisition connu : cost basis compté à 0. Indique le coût réel ou reclasse la transaction.",
          );
          basis = Dec.ZERO;
        }
        const stock = Dec.max(s.pool.quantity(), Dec.ZERO);
        this.acquire(s, qty, basis, tx.walletId, tx.timestamp);
        if (isUnknownCost(tx)) s.unknown = s.unknown.add(Dec.max(s.pool.quantity(), Dec.ZERO).sub(stock));
        // Capital réellement versé : par défaut le coût ; sinon la part non
        // versée est une plus-value passée réinjectée (réalisée avant le suivi).
        const invested = Dec.tryFrom(tx.investedOverride) ?? basis;
        const historical = basis.sub(invested);
        s.fiatIn = s.fiatIn.add(invested);
        if (!historical.isZero()) {
          s.realizedPnl = s.realizedPnl.add(historical);
          s.historicalPnl = s.historicalPnl.add(historical);
          effect.realizedPnl = historical;
        }
        effect.costBasisDelta = effect.costBasisDelta.add(basis);
        effect.investedDelta = invested;
        this.feeAsExpense(tx, effect);
        break;
      }

      case "TRANSFER_OUT":
      case "WITHDRAWAL": {
        const held = s.pool.quantity();
        let value = this.mainValue(tx, qty);
        if (!value) {
          this.warn("MISSING_PRICE", tx, "Sortie sans valeur de marché : valorisée au cost basis (aucun P&L).");
          value = held.isPos() ? s.pool.costBasis().mul(Dec.min(qty, held)).div(held) : Dec.ZERO;
        }
        const { basis } = this.dispose(s, qty, value, tx.walletId, tx);
        const pnl = value.sub(basis);
        s.realizedPnl = s.realizedPnl.add(pnl);
        s.fiatOut = s.fiatOut.add(value);
        effect.realizedPnl = pnl;
        effect.costBasisDelta = effect.costBasisDelta.sub(basis);
        effect.investedDelta = value.neg();
        this.feeAsExpense(tx, effect);
        break;
      }

      case "FEE": {
        const { basis } = this.dispose(s, qty, Dec.ZERO, tx.walletId, tx);
        s.feeCost = s.feeCost.add(basis);
        effect.feeCost = basis;
        effect.costBasisDelta = basis.neg();
        break;
      }

      case "DELEGATE":
      case "UNDELEGATE":
      case "REDELEGATE":
        // Les tokens délégués restent détenus : seuls les frais comptent.
        this.feeAsExpense(tx, effect);
        break;

      case "OTHER":
        this.warn("UNSUPPORTED_TYPE", tx, "Type OTHER : aucun effet comptable tant qu'elle n'est pas classée.");
        break;
    }

    this.effects.set(tx.id, effect);
  }

  /** Frais fiat uniquement (déduits du produit de vente par l'appelant). */
  private applyFeeIfFiatOnly(tx: Transaction): Dec {
    const amount = Dec.tryFrom(tx.feeAmount);
    return amount && tx.feeAsset && isFiat(tx.feeAsset) ? amount : Dec.ZERO;
  }

  private applyCryptoFeeOnly(tx: Transaction, effect: TxEffect) {
    if (tx.feeAsset && !isFiat(tx.feeAsset)) this.applyFee(tx, effect);
  }

  /** Frais hors achat/vente : charge pure. */
  private feeAsExpense(tx: Transaction, effect: TxEffect) {
    const fiat = this.applyFee(tx, effect);
    if (fiat.isPos()) {
      // Payé de sa poche : c'est du capital sorti et consommé.
      this.standaloneFiatFees = this.standaloneFiatFees.add(fiat);
      effect.feeCost = effect.feeCost.add(fiat);
      effect.investedDelta = effect.investedDelta.add(fiat);
    }
  }

  applyAll(txs: readonly Transaction[]): this {
    for (const tx of sortTransactions(txs)) this.apply(tx);
    return this;
  }
}
