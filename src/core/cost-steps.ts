import { Dec } from "./decimal/decimal";
import { costSplit } from "./cost";
import { PortfolioLedger, sortTransactions } from "./portfolio-engine/ledger";
import type { ComputeOptions } from "./portfolio-engine/valuation";
import { isFiat, type Transaction } from "../domain/types";

export interface CostPoint {
  quantity: Dec;
  missing: Dec;
  pru: Dec | null;
}

export interface CostStep {
  asset: string;
  before: CostPoint;
  after: CostPoint;
  /** Effet incertain : ce qui part, ou ce qui paie, a un coût en partie inconnu. Aucune variation affichée. */
  incomplete: boolean;
  /** Une partie des tokens détenus a un coût inconnu : le prix de revient est celui des lots connus, comme au Portefeuille. */
  partial: boolean;
  delta: Dec | null;
  ratio: Dec | null;
  changed: boolean;
}
export interface CostSteps {
  byTx: ReadonlyMap<string, readonly CostStep[]>;
  final: ReadonlyMap<string, CostPoint>;
}

const zero = Dec.ZERO;
const empty: CostPoint = { quantity: zero, missing: zero, pru: null };
/** Part de coût inconnu négligeable : au plus 1 % de la quantité. */
const minor = (p: CostPoint) => p.missing.lte(p.quantity.mul("0.01"));
const isMissing = (t: Transaction) => (t.type === "TRANSFER_IN" || t.type === "DEPOSIT") && (t.notes ?? "").includes("[coût manquant]");

/**
 * Une seule relecture, tous wallets confondus. Aucune modification du moteur,
 * aucun cours actuel. Même règle de coût manquant que PortfolioApp.missingCost :
 * cumul des entrées signalées, plafonné à la quantité détenue à cet instant.
 * Le stock réellement vendu parmi les lots inconnus n'est pas identifiable.
 */
export function* costSteps(txs: readonly Transaction[], opts: ComputeOptions = {}): Generator<void, CostSteps> {
  const ledger = new PortfolioLedger(opts.method, opts.swapMode, opts.rewardsFirst, opts.rewardFunded);
  const missing = new Map<string, Dec>();
  const byTx = new Map<string, readonly CostStep[]>();
  const points = new Map<string, CostPoint>();
  // Les remboursements de marge peuvent changer le coût du token financé.
  // Candidats conservateurs : tous les tokens financés par ce token emprunté.
  const debtTargets = new Map<string, Set<string>>();
  const point = (asset: string): CostPoint => {
    const s = ledger.assets.get(asset);
    if (!s) return empty;
    const quantity = Dec.max(s.pool.quantity(), zero);
    const m = Dec.min(Dec.max(missing.get(asset) ?? zero, zero), quantity);
    return { quantity, missing: m, pru: costSplit({ quantity, costBasis: s.pool.costBasis() }, m).revient };
  };
  let start = performance.now();
  const ordered = sortTransactions(txs);
  if (performance.now() - start >= 12) { yield; start = performance.now(); }
  for (const t of ordered) {
    if (t.excluded) continue;
    const assets = new Set([t.asset, t.counterAsset, t.feeAsset].filter((a): a is string => !!a && !isFiat(a)));
    // Un élargissement n'est nécessaire que si le stock est débiteur.
    for (const a of [...assets]) {
      if (ledger.assets.get(a)?.pool.quantity().isNeg())
        for (const target of debtTargets.get(a) ?? []) if (!isFiat(target)) assets.add(target);
    }
    const before = [...assets].map((asset) => ({ asset, point: points.get(asset) ?? point(asset) }));
    if (t.type === "SWAP" && t.counterAsset && Dec.from(t.quantity).gt(ledger.assets.get(t.asset)?.pool.quantity() ?? zero)) {
      let set = debtTargets.get(t.asset);
      if (!set) debtTargets.set(t.asset, set = new Set());
      set.add(t.counterAsset);
    }
    ledger.apply(t);
    if (isMissing(t)) missing.set(t.asset, (missing.get(t.asset) ?? zero).add(t.quantity));
    const steps: CostStep[] = [];
    for (const { asset, point: b } of before) {
      const after = point(asset);
      points.set(asset, after);
      const unknownInput = t.type === "SWAP" && asset === t.counterAsset && (opts.swapMode === "carryover" || (!t.fiatValue && !t.priceAtTransaction)) && before.some(x => x.asset === t.asset && !minor(x.point));
      const unknownFee = t.type === "BUY" && asset === t.asset && t.feeAsset !== asset && before.some(x => x.asset === t.feeAsset && !minor(x.point));
      // Une ENTRÉE au coût connu change réellement le prix de revient des lots connus, même s'il reste des tokens à coût
      // inconnu. Une SORTIE, non : on ne sait pas quels tokens partent, l'écart viendrait seulement de la règle du plafond.
      const move = b.pru !== null && after.pru !== null ? after.pru.sub(b.pru) : null;
      const leaving = after.quantity.lt(b.quantity) && b.missing.isPos();
      const faint = leaving && move !== null && move.abs().lte(b.pru!.mul("0.0001"));
      const unpriced = after.quantity.isPos() && after.pru === null;
      const incomplete = (leaving && !faint && after.quantity.isPos()) || unpriced || unknownInput || unknownFee;
      const delta = incomplete ? null : faint ? zero : move;
      // Tolérance limitée à la poussière de calcul Dec (pas un seuil d'affichage).
      const rounding = Dec.from("0.000000000000000001");
      const tolerance = b.quantity.isPos() && after.quantity.isPos() && t.type !== "STAKING_REWARD" && t.type !== "AIRDROP"
        ? Dec.max(rounding, rounding.div(Dec.min(b.quantity, after.quantity))) : zero;
      const equal = delta !== null && delta.abs().lte(tolerance);
      const changed = !incomplete && (delta !== null ? !equal : b.pru !== after.pru);
      const swapLeg = t.type === "SWAP" && !!t.counterAsset && !!t.counterQuantity && (asset === t.asset || asset === t.counterAsset);
      if (b.quantity.isPos() || after.quantity.isPos() || incomplete || swapLeg) steps.push({
        asset, before: b, after, incomplete, partial: after.missing.isPos(), delta: equal ? zero : delta,
        ratio: delta !== null && b.pru?.isPos() ? (equal ? zero : delta.div(b.pru)) : null,
        changed,
      });
    }
    if (steps.length) byTx.set(t.id, steps);
    if (performance.now() - start >= 12) { yield; start = performance.now(); }
  }
  const final = new Map<string, CostPoint>();
  for (const a of ledger.assets.keys()) {
    final.set(a, points.get(a) ?? point(a));
    if (performance.now() - start >= 12) { yield; start = performance.now(); }
  }
  return { byTx, final };
}

/** Les petites récompenses ne font pas de bruit dans la liste ; le détail reste exact. */
export function visibleCostSteps(steps: readonly CostStep[], t: Pick<Transaction, "type" | "asset" | "counterAsset" | "counterQuantity">): readonly CostStep[] {
  if (t.type === "SWAP" && (!t.counterAsset || !Dec.tryFrom(t.counterQuantity))) return [];
  return steps.filter((s) => {
    if (t.type === "SWAP") return s.asset === t.asset || s.asset === t.counterAsset; // toujours les deux tokens
    if (s.incomplete) return false;
    if (!s.changed || !s.after.quantity.isPos()) return false;
    if ((t.type === "STAKING_REWARD" || t.type === "AIRDROP") && s.ratio !== null && s.ratio.abs().lt("0.0001")) return false;
    return true;
  }).slice(0, t.type === "SWAP" ? 2 : 1);
}
