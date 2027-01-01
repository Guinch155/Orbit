import { taxDay, taxEur, taxFee } from "../core/tax/values";
import { taxDoc, type DocLang } from "./tax-lang";
import { HYDRO_MARK, HATOM_LOGO } from "./hydro-logo";
import { pastRates } from "../blockchain/cosmos/lst-history";
import { isMoonkittLogo, lstLogo, moonkittLogos } from "./lst-logo";
import { factoryAssetId, isFactoryAsset, lstOfAsset, MOONKITT_FACTORIES, moonkittDenom, moonkittTokens, type LstIssuer } from "../blockchain/cosmos/lst";
import { orRecord, recentErrors, recordError } from "./errors";
import { Dec } from "../core/decimal/decimal";
import { mineOnly } from "../core/ownership";
import { readSheets, sheetPositions, type WalletSheet } from "../core/sheet";
import { computePortfolio, replay, valuate, type PortfolioReport } from "../core/portfolio-engine/valuation";
import { dailyPoints, historySteps, rangeStart, timeWeightedReturn, type HistoryPoint, type Range } from "../core/performance-engine/performance";
import type { CostBasisMethod } from "../core/cost-basis-engine/cost-basis";
import type { FiatCurrency, Transaction, Wallet } from "../domain/types";
import type { Repositories, Settings } from "../database/repositories";
import type { PriceMemory } from "../database/memory";
import { createConnector, NETWORKS, COMPUTED_NETWORKS, isSolanaAddress, type FetchFn, type OnChainBalance } from "../blockchain/index";
import { CosmosConnector, mapLimit, knownFactoryExponent } from "../blockchain/cosmos/connector";
import { CoinGeckoProvider, PriceEngine, explainNetworkError, priceStatus, type QuotedPrice, type PriceProvider } from "../prices/price-engine";
import { COSMOS_CHAINS, BASE_DENOMS, DEAD_NETWORKS, ARCHIVE_REST, CLOSED_ARCHIVES } from "../blockchain/cosmos/chains";
import { isAaveDebt, isAaveSupply, aaveOfAsset } from "../core/aave";
import { leaseAssetId, debtAssetId, isNolusDebt, isNolusLease, nolusUnderlying, type NolusLease } from "../blockchain/cosmos/nolus";
import { skipRoute, type SkipRoute } from "../blockchain/skip";
import { squidRoute } from "../blockchain/squid";
import { crossChainRoute } from "../blockchain/xchain";
import { llamaPriceId } from "../prices/defillama";
import { SOLANA_RPC, splAssetId, KNOWN_SPL } from "../blockchain/solana/connector";
import { bittensorKey, isAlphaAsset } from "../blockchain/bittensor/connector";
import { withKeys, alchemyUrl, usedOnChain, ALCHEMY_SOLANA } from "../blockchain/evm/sources";
import { EVM_CHAINS, knownToken, tokenAssetId } from "../blockchain/evm/connector";
import { readStargazeNfts, readEvmNfts, pool, resolveStargazeSlug, censusCw721, fetchNftMeta, type NftMeta, type Cw721Census, type NftItem, type StargazeReadInfo } from "../blockchain/nft";
import { rankEndpoints, registryRestEndpoints, crossVerify, secondSource, diagnoseNode, RANK_TTL_MS, RANK_VERSION, type NodeRanking } from "../blockchain/cosmos/node-scout";
import { PortfolioLedger, sortTransactions } from "../core/portfolio-engine/ledger";
import { splitResult } from "../core/result";
import { monthKey, monthStart, yearOf } from "../core/dates";
import { spreadEstimatedRewards } from "../core/estimated";
import { costSplit } from "../core/cost";
import { costSteps, type CostSteps } from "../core/cost-steps";
import { earnedByMonth, stakingTokensByMonth, appendPendingLog, type PendingLog, aggregateStakingIncome } from "../core/staking-income";
import { datedHistoryInputs } from "../core/history-inputs";
import { computeCostOrigins } from "../core/cost-origins";
import { readNetworkApy, type NetworkApy } from "../blockchain/cosmos/staking-apy";
import { readTaxOperation, readTaxAccount, taxAccountInYear, taxKinds, validTaxAccount, type TaxAccount, type TaxOperation, readTaxPrice, type TaxPriceAnswer, type TaxEstimate } from "../core/tax/operations";
import { classifyAccount, isSelfCustody, platformList } from "../core/tax/platforms";
import { currentWorkshop } from "../core/workshop";
import { computeFrenchTax, requireCompleteTax, parseTaxPortfolioValue, type TaxCessionInput } from "../core/tax/france";
import { BinanceKlinesProvider } from "../prices/binance-klines";
import { DefiLlamaProvider } from "../prices/defillama";
import { unmatchedCosmosEvents, readTwice, matchTransfers, toInternal, matchCrossChainSwaps, toCrossSwap, coveredReceptions, relinkParked, estimateSwapFromIntent, refineEstimatedSwaps, matchPurchaseDeliveries, matchValueSwaps, matchOrphanDeposits, exchangeLoan, withoutSettledLoans, detectClockShift } from "./reconcile";
import { readIntent, decodeEvents } from "../blockchain/cosmos/tx-parser";
import { sameKeyChains, ethKeyChains, CHAIN_DEFS, MINTSCAN_SLUGS } from "../blockchain/cosmos/chains";
import { convertPrefix, bech32Decode, bech32Encode } from "../blockchain/cosmos/bech32";
import { parseBinance, normalizeBinanceStatement, binanceAsset, type BinanceImport } from "./import/binance";
import { parseBinanceTransfers, partialToTx, alreadyKnown } from "./import/binance-partial";
import { parseSwissborg, parseLedgerLive, parseChainExport, parseTaxSoftwareCsv } from "./import/exchanges";
import { parseKraken } from "./import/kraken";
import { parseDerivatives, USD_STABLES } from "./import/derivatives";
import { checkImport } from "./import-check";
import { parseCsv } from "./import/importer";
import { readOrbitCsv, writeOrbitCsv, type CsvLang } from "./import/orbit-csv";
import { simplifyTokenName, CHAIN_REGISTRY, registryLogo, type RegistryAsset } from "./tokens";
import { CosmwasmVaultClient, factoryCreator } from "../blockchain/cosmos/vaults";
import { buildPreview, buildSnapshotPreview, fingerprint, transactionsToImport, type Cell, type ColumnMapping, type ImportOptions, type SnapshotMapping, type SnapshotOptions } from "./import/importer";

/** Vue publique des repositories (permet des implémentations mémoire). */
export type Repos = { [K in keyof Repositories]: Pick<Repositories[K], keyof Repositories[K]> };

export interface AppDeps {
  repos: Repos;
  fetchFn: FetchFn;
  now?: () => number;
  log?: (m: string) => void;
  /** Clé CoinGecko par défaut (variable d'environnement), surchargée par les réglages. */
  coingeckoApiKey?: string;
  /** Fournisseurs de prix (par défaut : CoinGecko). */
  priceProviders?: (settings: Settings) => PriceProvider[];
  /** Rend la main à l'écran (appui, défilement) au milieu d'un long calcul. Absent dans les tests. */
  breathe?: () => Promise<void>;
}

export interface VaultMeta {
  label: string | null;
  contract: string;
  depositAsset: string;
  /** Quantité de token déposé que vaut 1 part. */
  underlyingPerShare: string;
  method: string;
  at: string;
  /** « lst » : token de staking liquide à taux de change (ex. hATOM de Hydro), pas une part de vault. */
  kind?: "vault" | "lst";
}

export interface WalletProgress {
  id: string;
  name: string;
  status: "pending" | "running" | "done" | "error";
  step: string;
  message?: string;
  /** début de la lecture de ce wallet (ms) et durée attendue (sa dernière synchro, sinon une estimation) */
  startedAt?: number;
  expectedMs?: number;
  /**
   * Phase de la lecture, expliquée à l'écran : first = première lecture du wallet (tout l'historique,
   * une seule fois) ; full = relecture complète (une fois ; tes chiffres restent affichés jusqu'à la fin) ;
   * update = seulement les nouveautés depuis la dernière synchro.
   */
  phase?: "first" | "full" | "update";
  /** L'archive peine : nouvel essai en cours (affiché pour rassurer, rien n'est perdu) */
  retrying?: boolean;
}
export interface SyncProgress {
  running: boolean;
  wallets: WalletProgress[];
  /** Récupération des prix historiques en arrière-plan */
  valuation: { done: number; total: number } | null;
  /** Qui a lancé la synchro en cours : toi, ton réglage automatique, une relecture programmée… */
  origin?: SyncOrigin;
}
/** manual : bouton « Synchroniser » (ou geste) ; reread : relecture de l'historique ancien lancée
 *  depuis sa notification ; reset : après une remise à zéro des imports. Jamais de synchro automatique. */
export type SyncOrigin = "manual" | "reread" | "reset";

export interface SyncStatus {
  at: string;
  ok: boolean;
  message: string;
}

export interface Dashboard {
  report: PortfolioReport;
  /** Ajustements calculés pour aligner l'historique sur les soldes on-chain */
  adjustments: Transaction[];
  prices: Map<string, QuotedPrice | null>;
  needsReview: number;
  lastSync: string | null;
  symbols: Map<string, string>;
  /** Bilan global, robuste : ne dépend que des euros versés, de la valeur et du hors suivi */
  global: GlobalSummary;
}

/**
 * BILAN GLOBAL — le calcul que tu ferais à la main :
 *   versé    = euros sortis de ta banque (achats en €) − euros récupérés (ventes en €)
 *   résultat = valeur de tes adresses + cryptos hors suivi (à leur coût) − versé
 * Les transferts entre adresses (connues ou non) ne changent jamais « versé » :
 * ils déplacent des tokens, pas des euros.
 */
export interface GlobalSummary {
  fiatIn: Dec;
  fiatOut: Dec;
  versed: Dec;
  value: Dec;
  outOfScope: Dec;
  /** Résultat CERTAIN : valeur de tes adresses − ce que tu as versé (ne dépend d'aucun rapprochement) */
  result: Dec;
  resultPct: Dec | null;
  /** Meilleur cas : si les cryptos non retrouvées existent encore ailleurs, à leur coût */
  resultIfFound: Dec;
  /** Détail de « versé » par source (fichier importé, saisies…), pour vérifier chaque relevé */
  bySource: { label: string; bought: Dec; sold: Dec; count: number }[];
  /** Achats payés dans une autre monnaie que l'euro : NON comptés (signalés) */
  otherCurrency: { currency: string; count: number }[];
  /** Emprunts en cours (Aave), déjà déduits de `value` ; 0 sans emprunt */
  debt: Dec;
  debts: { asset: string; underlying: string; quantity: Dec; value: Dec | null }[];
}

let idSeq = 0;
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Refuse tout ce qui ressemble à un secret : seed phrase ou clé privée. */
export function looksLikeSecret(input: string): boolean {
  const s = input.trim();
  const words = s.split(/\s+/);
  if (words.length >= 12 && words.every((w) => /^[a-z]+$/.test(w))) return true; // mnémonique BIP-39
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(s)) return true; // clé privée hex
  if (/^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(s)) return true; // WIF Bitcoin
  if (/^[xyzt]prv/i.test(s)) return true; // clé privée étendue
  return false;
}


/** Adresse de destination d'un envoi lu sur une blockchain (notée « Vers <adresse> »). */
export function destinationOf(t: { notes?: string | null }): string | null {
  const m = /Vers ([a-z0-9]{20,90})/i.exec(t.notes ?? "");
  return m ? m[1]!.toLowerCase() : null;
}

/**
 * Comptes « module » du staking (même cœur d'adresse sur toutes les chaînes Cosmos) : mint,
 * bonded_tokens_pool, not_bonded_tokens_pool. Un mouvement avec eux n'est jamais un achat ni une vente.
 */
const STAKING_MODULE_CORES = new Set(["m3h30wlvsf8llruxtpukdvsy0km2kum8", "fl48vsnmsdzcv85q5d2q4z5ajdha8yu3", "tygms3xhhs3yv487phx3dw4a95jn7t7l"]);

/** Adresse d'origine d'une réception (« Depuis <adresse> » dans les notes). */
export function sourceOf(t: { notes?: string | null }): string | null {
  const m = /Depuis ([a-z0-9]{20,90})/i.exec(t.notes ?? "");
  return m ? m[1]!.toLowerCase() : null;
}

/** Compte dont le contenu est CALCULÉ d'après ses mouvements (exchange, réseau sans lecture). */
export function isComputedAccount(w: { address?: string | null; network: string; lastSync?: string | null }): boolean {
  return !w.address || (COMPUTED_NETWORKS.has(w.network) && !w.lastSync);
}

/**
 * Nom lisible du token déposé dans un vault : s'il n'est pas reconnu (« erc20:0x… », « ibc/… »),
 * on reprend celui que porte la part (ivUSDC → USDC, ivATOM → ATOM).
 */
export function vaultDepositSymbol(depositSymbol: string, shareSymbol: string): string {
  if (!/^(erc20[:/]|ibc\/|factory\/|0x)/i.test(depositSymbol) && depositSymbol.length <= 12) return depositSymbol;
  const m = /(usdc|usdt|atom|eth|btc|dai|tia|osmo)/i.exec(shareSymbol);
  return m ? m[1]!.toUpperCase() : depositSymbol;
}

/** Historique vraiment non lu (serveur en panne ou qui refuse) ; une lecture par étapes ou une clé à ajouter n'est pas un échec. */
const unreadHistory = (e: string | undefined): boolean => !!e && !/à relire|à compléter|demande une clé|^Soldes précédents conservés/.test(e);

export class PortfolioApp {
  private cache: { version: number; txs: Transaction[] } | null = null;
  private version = 0;
  private reportCache: { key: string; report: PortfolioReport; adjustments: Transaction[] } | null = null;
  private listeners = new Set<() => void>();
  readonly repos: Repos;

  private deps: AppDeps;
  constructor(deps: AppDeps) {
    this.repos = deps.repos;
    // clés gratuites de l'utilisateur, ajoutées au dernier moment (L2, Solana)
    this.deps = { ...deps, fetchFn: withKeys(deps.fetchFn, async () => { const s = await this.repos.settings.all(); return { blockscout: s.blockscout_api_key, alchemy: s.alchemy_api_key }; }) };
  }

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  // ─────────────────────────── Événements ─────────────────────────────

  /** Progression des opérations longues (synchro, prix) : canal séparé, léger. */
  progress: SyncProgress = { running: false, wallets: [], valuation: null };
  private syncOrigin: SyncOrigin = "manual";
  private progressListeners = new Set<(p: SyncProgress) => void>();
  onProgress(fn: (p: SyncProgress) => void) {
    this.progressListeners.add(fn);
    fn(this.progress);
    return () => { this.progressListeners.delete(fn); };
  }
  private emitProgress(patch: Partial<SyncProgress>) {
    const wasRunning = this.progress.running;
    this.progress = { ...this.progress, ...patch };
    this.progressListeners.forEach((f) => f(this.progress));
    // fin de synchro : l'écran se met à jour tout de suite (pas d'attente des 5 s)
    if (wasRunning && patch.running === false) this.notify();
  }
  private setWalletProgress(id: string, patch: Partial<WalletProgress>) {
    this.emitProgress({ wallets: this.progress.wallets.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Un cours a changé, pas tes opérations : l'historique déjà lu et trié est gardé, seules les valeurs sont refaites. */
  private pricesMoved() {
    const same = this.memoVersion === this.version, read = this.cache?.version === this.version;
    if (same) for (const k of [...this.memos.keys()]) { if (!k.startsWith("tx:")) this.memos.delete(k); } else this.memos.clear();
    const named = this.symCache?.v === this.version;
    this.version++; // pas dataVersion : tes données n'ont pas bougé
    if (read) this.cache!.version = this.version;
    if (named) this.symCache!.v = this.version;
    this.memoVersion = this.version;
    this.scheduleNotify();
  }
  /** Invalide les caches après toute écriture : seul déclencheur de recalcul. */
  private changed() {
    this.version++;
    this.dataVersion++;
    this.cache = null;
    this.reportCache = null;
    // Les calculs voient TOUJOURS les données à jour (caches vidés ci-dessus) ;
    // seul le rafraîchissement de l'écran est regroupé pendant une synchro
    // (au plus une fois par seconde), et TOUJOURS regroupé ailleurs (au plus toutes les
    // 300 ms) : des centaines de modifications d'affilée (rapprochements après une
    // restauration, un import…) déclenchaient sinon des centaines de recalculs de l'écran,
    // et le navigateur finissait par déclarer la page figée.
    this.scheduleNotify();
  }
  private scheduleNotify() {
    if (this.notifyTimer) return;
    const gap = this.progress.running ? 5000 : 300;
    const wait = Math.max(0, gap - (Date.now() - this.lastNotify));
    this.notifyTimer = setTimeout(() => this.notify(), wait);
  }
  /**
   * Calculs coûteux partagés : tant que les données n'ont pas changé (même version),
   * plusieurs blocs de la page qui demandent la même chose reçoivent le même résultat
   * (avant, chacun recalculait de son côté à chaque rafraîchissement).
   */
  private dataVersion = 0;
  private memoVersion = -1;
  private memos = new Map<string, Promise<unknown>>();
  private memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (this.memoVersion !== this.version) { this.memos.clear(); this.memoVersion = this.version; }
    const hit = this.memos.get(key) as Promise<T> | undefined;
    if (hit) return hit;
    const p = fn();
    this.memos.set(key, p);
    p.catch(() => this.memos.delete(key));
    return p;
  }
  /** Ce qui ne dépend que des opérations (clés « tx: ») : gardé quand seul un cours change. */
  private txFacts() {
    return this.memo("tx:facts", async () => {
      const txs = await this.activeTransactions(), ids = new Set<string>(), named = new Set<string>(), alone = new Set<string>();
      for (const t of txs) {
        const plain = t.type === "TRANSFER_IN" || t.type === "AIRDROP" || t.type === "OTHER";
        for (const a of [t.asset, t.counterAsset]) if (a) { ids.add(a); named.add(a); if (!plain) alone.add(a); }
        if (t.feeAsset) ids.add(t.feeAsset);
      }
      return { txs, /** tokens de l'historique, frais compris */ ids: [...ids], named: [...named], /** tokens avec autre chose que des réceptions */ active: alone,
        needsReview: txs.filter((t) => t.status === "NEEDS_REVIEW").length, loans: txs.filter((t) => exchangeLoan(t)), trades: txs.filter((t) => (t.type === "BUY" || t.type === "SELL") && t.fiatValue),
        deposits: txs.filter((t) => t.type === "DEPOSIT" && t.investedOverride) };
    });
  }
  /** Opérations déjà rejouées : un nouveau cours ne change que la valorisation, pas les quantités ni les coûts. */
  private replayed = new Map<"base" | "full" | "scope", { facts: unknown; sig: string; at: number; ledger: PortfolioLedger }>();
  // Le replay du Portefeuille forme la clé : un cours seul ne change pas cette clé.
  // Si les ajustements eux-mêmes changent (quantité/coût), ce sont de nouvelles entrées comptables.
  private costInputs = new WeakMap<PortfolioLedger, { txs: Transaction[]; opts: ReturnType<PortfolioApp["engineOpts"]> }>();
  private costReports = new WeakMap<PortfolioReport, PortfolioLedger>();
  private costResults = new WeakMap<PortfolioLedger, Promise<CostSteps>>();
  costStepsKey(d: Dashboard): PortfolioLedger | undefined { return this.costReports.get(d.report); }
  async transactionCostSteps(d?: Dashboard): Promise<CostSteps> {
    const key = this.costStepsKey(d ?? await this.dashboard());
    const input = key && this.costInputs.get(key);
    if (!key || !input) throw new Error("Missing portfolio replay");
    const hit = this.costResults.get(key);
    if (hit) return hit;
    const p = (async () => {
      await this.screenFirst();
      const steps = costSteps(input.txs, input.opts);
      let step = steps.next();
      while (!step.done) { await this.screenFirst(25); step = steps.next(); }
      return step.value;
    })();
    this.costResults.set(key, p);
    p.catch(() => this.costResults.delete(key));
    return p;
  }
  private replayOnce(slot: "base" | "full" | "scope", facts: unknown, opts: ReturnType<PortfolioApp["engineOpts"]>, extra: readonly Transaction[], txs: () => Transaction[]): PortfolioLedger {
    const now = this.now(), recent = now - 10 * 60_000;
    // les ajustements sont datés de l'instant du calcul : cette date-là ne compte pas dans la comparaison
    const sig = JSON.stringify([opts, [...(opts.rewardsFirst ?? [])], [...(opts.rewardFunded ?? [])], extra.map((t) => (Date.parse(t.timestamp) > recent ? { ...t, timestamp: "" } : t))]);
    const hit = this.replayed.get(slot);
    if (hit && hit.facts === facts && hit.sig === sig && (!extra.length || now - hit.at < 5 * 60_000)) return hit.ledger;
    const input = txs();
    const ledger = replay(input, opts);
    this.costInputs.set(ledger, { txs: input, opts });
    this.replayed.set(slot, { facts, sig, at: now, ledger });
    return ledger;
  }
  private breath = 0;
  /** À placer entre deux étapes lourdes : au plus 40 ms d'affilée sans que l'écran puisse répondre. */
  private async screenFirst(limit = 40): Promise<void> {
    if (!this.deps.breathe || performance.now() - this.breath < limit) return;
    await this.deps.breathe();
    this.breath = performance.now();
  }
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  private lastNotify = 0;
  private notify() {
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.notifyTimer = null;
    this.lastNotify = Date.now();
    this.listeners.forEach((f) => f());
  }

  async settings(): Promise<Settings> {
    return this.repos.settings.all();
  }
  /** Tous les cours par token, triés, prêts à calculer (gardés en mémoire d'un calcul à l'autre). */
  private async priceLists(currency: string, from?: string): Promise<Map<string, { t: number; p: Dec }[]>> {
    const store = this.repos.prices as Partial<Pick<PriceMemory, "timeline">>;
    if (store.timeline) return store.timeline(currency, from);
    const out = new Map<string, { t: number; p: Dec }[]>();
    for (const r of await this.repos.prices.series(currency as FiatCurrency, from ?? "1970-01-01T00:00:00.000Z")) (out.get(r.asset_id) ?? out.set(r.asset_id, []).get(r.asset_id)!).push({ t: Date.parse(r.timestamp), p: Dec.from(r.price) });
    return out;
  }
  /**
   * Allège les cours enregistrés, une fois par jour au plus : un cours par minute et par token finissait par ralentir
   * tous les calculs. Les cours utiles à une opération (avant et après) sont gardés, comme ceux du début et de la fin
   * de chaque jour : courbe, valeurs passées et impôts restent identiques.
   */
  async thinPricesDaily(): Promise<number> {
    const store = this.repos.prices as Partial<Pick<PriceMemory, "thin">>;
    const s = await this.settings(), day = new Date(this.now()).toISOString().slice(0, 10);
    if (!store.thin || s.prices_thinned === day || this.progress.running) return 0;
    const all: number[] = [], own = new Map<string, Set<number>>();
    for (const t of await this.repos.transactions.all()) {
      const at = Date.parse(t.timestamp);
      for (const a of [t.asset, t.counterAsset, t.feeAsset]) if (a) (own.get(a) ?? own.set(a, new Set()).get(a)!).add(at);
      // cession (ou envoi qui peut le devenir) : la valeur de TOUT le portefeuille à cet instant sert à l'impôt
      if (t.type === "SELL" || t.type === "TRANSFER_OUT" || t.type === "WITHDRAWAL") all.push(at);
    }
    // ouvertures et fermetures de leases, gardées dans les réglages
    for (const v of Object.values(s)) if (v && v.includes("edAt\"")) for (const m of v.matchAll(/"(?:opened|closed)At":"([^"]+)"/g)) { const at = Date.parse(m[1]!); if (Number.isFinite(at)) all.push(at); }
    const gone = await store.thin((asset) => [...new Set([...all, ...(own.get(asset) ?? [])])].sort((a, b) => a - b), this.now());
    await this.repos.settings.set("prices_thinned", day);
    return gone;
  }
  /**
   * Réglages purement d'affichage (ordre des blocs, vue choisie, guide…) : ils ne changent aucun
   * calcul. Les enregistrer ne doit PAS vider les caches ni tout recalculer (c'était la cause des
   * petits gels après avoir déplacé un bloc ou changé de vue, surtout sur téléphone).
   */
  /** Enregistre une clé gratuite et l'essaie ; refusée = pas gardée. */
  async setFreeKey(id: "blockscout_api_key" | "alchemy_api_key", value: string): Promise<"ok" | "refused" | "silent" | "removed"> {
    const v = value.trim(), old = (await this.settings())[id] ?? "";
    await this.setSetting(id, v);
    if (!v) return "removed";
    const ask = async (url: string, method?: string) => (await this.deps.fetchFn(url, method ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }) } : undefined).catch(() => null))?.status ?? 0;
    let status = id === "blockscout_api_key" ? await ask("https://optimism.blockscout.com/api/v2/stats") : await ask(alchemyUrl("base")!, "eth_blockNumber");
    // clé Alchemy ouverte pour certains réseaux seulement (Solana, Ethereum…) : refusée sur Base, valable quand même
    if (id === "alchemy_api_key") for (const net of ["solana", "ethereum", "arbitrum", "optimism", "scroll", "unichain"]) {
      if (status >= 200 && status < 300) break;
      const x = await ask(alchemyUrl(net)!, net === "solana" ? "getSlot" : "eth_blockNumber"); if (x >= 200 && x < 300) status = x;
    }
    if ([400, 401, 403].includes(status)) { await this.setSetting(id, old); return "refused"; }
    await this.repos.settings.set("evm_siblings_at", "0"); // tes adresses sont cherchées sur les réseaux devenus lisibles
    return status >= 200 && status < 300 ? "ok" : "silent";
  }
  /** Réseaux de cette liste que la clé Alchemy enregistrée n'ouvre pas : chacun s'active sur leur site. Sans réponse claire : pas cité. */
  async alchemyClosed(networks: string[]): Promise<string[]> {
    if (!(await this.settings()).alchemy_api_key?.trim()) return [];
    const out = await Promise.all([...new Set(networks)].map(async (net) => {
      const url = alchemyUrl(net); if (!url) return null;
      try {
        const r = await this.deps.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: net === "solana" ? "getSlot" : "eth_blockNumber", params: [] }) });
        return (r.status === 401 || r.status === 403) && !/capacity|quota/i.test(await r.text().catch(() => "")) ? net : null;
      } catch { return null; }
    }));
    return out.filter((x): x is string => !!x);
  }
  private static UI_ONLY = /^(rewards_view|rewards_token|home_order|wallet_order|wallet_sheets|start_sheet|portfolio_view|portfolio_show_unpriced|tx_show_unpriced|wallets_show_all(:.*)?|wallet_sort|wallet_groups|wallet_view|wallet_fold|welcome_seen|lock_wanted|update_check|tax_tmi|tax_country|tax_rates_at|platforms_3916_at|workshop(_at|_seen|_vote_seen)?|tax_guide:.*|contribution_mode|contribution_base|contributions|onboarding_(step|active|done)|useful_links|backup_keep|tax_todo:.*|guide_later:.*|theme|wallpaper_custom|wallpaper_dim|wallpaper_tf)$/;
  /** `silent` : l'écran qui enregistre affiche déjà la nouvelle valeur, inutile de prévenir les autres. */
  async setSetting(key: string, value: string, opts: { silent?: boolean } = {}) {
    await this.repos.settings.set(key, value);
    if (!PortfolioApp.UI_ONLY.test(key)) return this.changed();
    if (opts.silent) return;
    // écran rafraîchi (les réglages relus), mais calculs gardés : même version, mêmes résultats en cache
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => this.notify(), 0);
  }

  /** Liste des transactions pour l'interface : attend la fin d'un rebuild en cours. */
  async transactions(): Promise<Transaction[]> {
    await this.settled();
    const all = await this.allTransactions();
    const tips = await this.tipWallets();
    const borrowTx = new Set(all.filter((t) => t.type === "TRANSFER_IN" && t.txHash && isAaveDebt(t.asset)).map((t) => t.txHash!));
    if (!tips.size && !borrowTx.size) return this.nolusLink(all);
    // mêmes lectures que les calculs : tip reçu, emprunt Aave (les jetons de dette restent visibles ici)
    return this.nolusLink(all.map((t) => (t.type === "TRANSFER_IN" && t.walletId && tips.has(t.walletId) ? tipReceived(t) : t.type === "TRANSFER_IN" && t.txHash && borrowTx.has(t.txHash) && !isAaveDebt(t.asset) ? aaveBorrowed(t) : t)));
  }
  /** Lecture interne (calculs, rapprochements) : jamais bloquée par la barrière. */
  private async allTransactions(): Promise<Transaction[]> {
    if (!this.cache || this.cache.version !== this.version) {
      this.cache = { version: this.version, txs: await this.repos.transactions.all() };
    }
    return this.cache.txs;
  }

  // ─────────────────────────── Prix ───────────────────────────────────

  private airdropPricing = false;
  /** Calcul du portefeuille en cours (partagé entre les demandes simultanées). */
  private reportBuilding: { key: string; p: Promise<NonNullable<PortfolioApp["reportCache"]>> } | null = null;
  /** Tokens non cotés récemment (évite de les redemander à chaque calcul). */
  private priceMisses = new Map<string, number>();

  /** Client CoinGecko unique : sa limite de requêtes vaut pour TOUTE l'app. */
  private cg: { key: string; provider: CoinGeckoProvider } | null = null;
  private coingecko(apiKey: string | undefined): CoinGeckoProvider {
    const key = apiKey ?? "";
    if (!this.cg || this.cg.key !== key) this.cg = { key, provider: new CoinGeckoProvider(this.deps.fetchFn, { apiKey }) };
    return this.cg.provider;
  }

  /** Intervalle d'actualisation des prix (secondes), réglable. */
  async priceRefreshMs(): Promise<number> {
    const v = Number((await this.settings()).price_refresh_seconds ?? 60);
    return (Number.isFinite(v) && v >= 15 ? v : 60) * 1000;
  }

  async priceEngine(currency?: FiatCurrency): Promise<PriceEngine> {
    const s = await this.settings();
    const assets = await this.repos.assets.all();
    const ids = new Map(assets.map((a) => [a.id, a.coingeckoId]));
    // sans fiche CoinGecko : cours d'Osmosis si le token y circule (PHOTON, SPICE, allETH…)
    for (const [denom, d] of await this.repos.assets.denoms("osmosis"))
      if (!ids.get(d.assetId) && !d.assetId.startsWith("gamm:") && !/^(fake|unverified|unknown):/.test(d.assetId)) ids.set(d.assetId, `sqs:${denom}`);
    // CoinGecko (prix actuels + 1 an d'historique), puis Binance pour l'historique plus ancien
    const providers = this.deps.priceProviders?.(s) ?? [this.coingecko(s.coingecko_api_key || this.deps.coingeckoApiKey || undefined), new BinanceKlinesProvider(this.deps.fetchFn), new DefiLlamaProvider(this.deps.fetchFn)];
    return new PriceEngine(this.repos.prices, providers, (a) => ids.get(a) ?? null, currency ?? s.currency as FiatCurrency, {
      now: this.deps.now,
      log: this.deps.log,
      ttlMs: await this.priceRefreshMs(),
      // CoinGecko gratuit ou clé « Demo » : environ un an d'historique ; clé payante : tout
      maxHistoryDays: s.coingecko_pro === "1" ? 365 * 15 : 365,
      misses: this.priceMisses,
    });
  }

  // ─────────────────────────── Portefeuille ───────────────────────────

  // ─────────────────────────── Tokens masqués (spam) ──────────────────

  async hiddenAssets(): Promise<Set<string>> {
    const s = await this.settings();
    const ids = new Set(JSON.parse(s.hidden_assets ?? "[]") as string[]);
    // Ancien nom « unknown:factory/… » déjà réparé : on suit le nouvel identifiant
    const tfLike = [...ids].filter((i) => i.startsWith("unknown:factory/"));
    if (tfLike.length) {
      const known = new Set((await this.allTransactions()).map((t) => t.asset));
      for (const old of tfLike) {
        if (known.has(old)) continue;
        const [, creator = "", ...rest] = old.slice(8).split("/");
        const guess = `tf:${rest.join("/").toLowerCase()}:${creator.slice(-6)}`;
        ids.delete(old);
        if (known.has(guess)) ids.add(guess);
      }
    }
    return ids;
  }

  /**
   * Masque des tokens (spam, airdrops non sollicités). Leurs transactions
   * restent en base mais sortent des calculs, et ne sont plus « à vérifier ».
   */
  async setAssetsHidden(ids: string[], hidden: boolean): Promise<void> {
    const set = await this.hiddenAssets();
    for (const id of ids) hidden ? set.add(id) : set.delete(id);
    await this.repos.settings.set("hidden_assets", JSON.stringify([...set]));
    if (hidden) {
      for (const t of await this.allTransactions()) {
        if (ids.includes(t.asset) && !t.counterAsset && t.status === "NEEDS_REVIEW") {
          await this.repos.transactions.update({ ...t, status: "OK", reviewReason: null, notes: [t.notes, "Token masqué (spam / non sollicité)"].filter(Boolean).join(" — ") });
        }
      }
    }
    this.changed();
  }

  /** Transactions prises en compte dans les calculs (hors tokens masqués). */
  async activeTransactions(): Promise<Transaction[]> {
    // Liste gardée tant que les données ne changent pas (demandée par presque tous les
    // blocs de chaque page) ; chaque appelant reçoit sa propre copie.
    return (await this.memo("tx:active", () => this.activeTransactionsImpl())).slice();
  }
  /** Wallets suivis sans t'appartenir (archivés compris) : hors du total, du prix de revient, des gains et de l'impôt. */
  async foreignWallets(): Promise<ReadonlySet<string>> {
    return this.memo("tx:foreign", async () => new Set([...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].filter((w) => w.isOwned === false).map((w) => w.id)));
  }
  /** Soldes de TES wallets : à utiliser dans tout calcul (`repos.balances.all()` contient aussi les wallets seulement suivis). */
  private async myBalances() {
    const foreign = await this.foreignWallets(), all = await this.repos.balances.all();
    return foreign.size ? all.filter((b) => !foreign.has(b.wallet_id)) : all;
  }
  /** Vote de l'Atelier ouvert, et voix de MES wallets (soldes de la dernière synchro, aucune lecture réseau). null = rien à proposer. */
  async workshopVoice(now = this.now()): Promise<{ symbol: string; opens: string; closes: string; votes: Dec; assets: string[] } | null> {
    const v = currentWorkshop((await this.settings()).workshop).vote;
    if (!v || v.result || now < Date.parse(v.opens) || now > Date.parse(v.closes)) return null;
    const mine = (await this.myBalances()).filter((b) => isFactoryAsset(b.asset_id, v.denom) && Dec.from(b.liquid).isPos());
    return mine.length ? { symbol: v.symbol, opens: v.opens, closes: v.closes, votes: Dec.sum(mine.map((b) => Dec.from(b.liquid))), assets: [...new Set(mine.map((b) => b.asset_id))] } : null;
  }
  /** Un token de staking liquide Moonkitt dans mes wallets : seul cas où la liste de l'Atelier est relue sans ouvrir la page. */
  async holdsMoonkitt(): Promise<boolean> { return (await this.myBalances()).some((b) => lstOfAsset(b.asset_id)?.issuer === "Moonkitt" && Dec.from(b.liquid).isPos()); }
  /** Lecture publique pour l'interface (vote de l'Atelier) : même réseau que la synchro. */
  fetchPublic(url: string, init?: RequestInit): Promise<Response> { return this.deps.fetchFn(url, init); }
  private async myWallets(): Promise<Wallet[]> { return (await this.repos.wallets.all()).filter((w) => w.isOwned !== false); }

  private async activeTransactionsImpl(): Promise<Transaction[]> {
    const hidden = await this.hiddenAssets();
    // Ordre DÉTERMINISTE (date, puis identifiant d'origine) : quand plusieurs
    // rapprochements sont possibles, le choix ne dépend jamais de l'ordre des imports.
    // La clé de tri est construite UNE fois par transaction (pas à chaque comparaison).
    const keyed = (await this.allTransactions()).filter((t) => !t.excluded).map((t) => ({ t, k: `${t.timestamp}|${t.source}|${t.externalId ?? ""}|${t.type}|${t.asset}|${t.quantity}` }));
    keyed.sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0));
    let txs = withoutSettledLoans(mineOnly(keyed.map((x) => x.t), await this.foreignWallets()));
    // Wallet de tips : une réception venue de l'extérieur est un revenu (don reçu) — prix de
    // revient = sa valeur le jour de la réception, jamais de l'« argent versé ». Les transferts
    // entre tes wallets restent internes (déjà reliés par les rapprochements).
    const tipWallets = await this.tipWallets();
    if (tipWallets.size) txs = txs.map((t) => (t.type === "TRANSFER_IN" && t.walletId && tipWallets.has(t.walletId) ? tipReceived(t) : t));
    txs = await this.nolusLink(txs);
    // Aave : les jetons de dette ne sont pas des avoirs (la dette est déduite à part, `aaveDebts`).
    // Un token reçu dans la MÊME transaction qu'une dette créée est un emprunt : son coût est sa
    // valeur du jour, il ne compte pas dans « versé » et n'est jamais une origine à justifier.
    if (txs.some((t) => isAaveDebt(t.asset) || (t.counterAsset && isAaveDebt(t.counterAsset)))) {
      const borrowTx = new Set(txs.filter((t) => t.type === "TRANSFER_IN" && t.txHash && isAaveDebt(t.asset)).map((t) => t.txHash!));
      txs = txs.filter((t) => !isAaveDebt(t.asset) && !(t.counterAsset && isAaveDebt(t.counterAsset))).map((t) => (t.type === "TRANSFER_IN" && t.txHash && borrowTx.has(t.txHash) ? aaveBorrowed(t) : t));
    }
    if (hidden.size === 0) return txs;
    return txs.filter((t) => !(hidden.has(t.asset) && (!t.counterAsset || hidden.has(t.counterAsset))));
  }

  /**
   * Nolus : relie les transactions des leases à leur position (d'après les leases lus, `nolus_leases:*`).
   *  - apport à l'ouverture et remboursements : sorties étiquetées « Lease Nolus … » ;
   *  - ce qui revient à la fermeture : réception dont le prix de revient est ce que tu avais mis
   *    (apport + remboursements, d'après Nolus), au prorata de sa valeur — jamais « coût manquant ».
   *    Le gain ou la perte du lease apparaît ainsi dans ton résultat, au bon endroit.
   * Retrouvées par leur hash ; à défaut (fonds arrivés dans une transaction à part), la réception du
   * même token dans les 15 minutes après la fermeture, de quantité proche.
   */
  private async nolusLink(txs: Transaction[]): Promise<Transaction[]> {
    const s = await this.settings();
    const byWallet = new Map<string, NolusLease[]>();
    for (const [k, v] of Object.entries(s)) if (k.startsWith("nolus_leases:") && v) { try { byWallet.set(k.slice(13), JSON.parse(v) as NolusLease[]); } catch { /* illisible */ } }
    if (!byWallet.size) return txs;
    const role = new Map<string, { kind: "open" | "repay" | "close"; l: NolusLease }>();
    for (const leases of byWallet.values()) for (const l of leases) {
      if (l.openTx) role.set(l.openTx, { kind: "open", l });
      for (const r of l.repays) if (r.tx) role.set(r.tx, { kind: "repay", l });
      if (l.close?.tx) role.set(l.close.tx, { kind: "close", l });
      if (l.close?.ownerTx) role.set(l.close.ownerTx, { kind: "close", l });
    }
    const lev = (l: NolusLease) => (l.leverage ? ` ×${Number(l.leverage).toFixed(1).replace(".0", "").replace(".", ",")}` : "");
    const label = (k: "open" | "repay" | "close", l: NolusLease) =>
      k === "open" ? `Lease Nolus ouvert (${l.ticker}${lev(l)}) : apport` : k === "repay" ? `Lease Nolus (${l.ticker}${lev(l)}) : remboursement d'une partie de l'emprunt` : `Lease Nolus fermé (${l.ticker}${lev(l)}${l.close?.liquidation ? ", liquidé" : ""}) : ce qui t'est revenu`;
    const closeIn = (t: Transaction, l: NolusLease): Transaction => {
      const c = l.close!;
      const collected = Dec.from(c.collectedUsd), cost = Dec.from(c.costUsd);
      // prix de revient = ce que tu avais mis (apport + remboursements), en euros au prorata
      const costEur = t.fiatValue && collected.isPos() ? Dec.from(t.fiatValue).mul(cost).div(collected) : null;
      const notes = [label("close", l), `résultat ${Dec.from(c.pnlUsd).isNeg() ? "" : "+"}${Dec.from(c.pnlUsd).toFixed(2)} $ d'après Nolus`, (t.notes ?? "").replace(/\[coût manquant\][^\n]*/g, "").trim()].filter(Boolean).join(" · ");
      return { ...t, status: "OK", reviewReason: null, notes, ...(costEur ? { costBasisOverride: costEur.toString() } : {}) };
    };
    const used = new Set<string>();
    let out = txs.map((t) => {
      const r = t.txHash ? role.get(t.txHash) : undefined;
      if (!r || !t.walletId || !byWallet.has(t.walletId)) return t;
      if (r.kind === "close" && t.type === "TRANSFER_IN" && r.l.close) { used.add(r.l.contract); return closeIn(t, r.l); }
      if ((r.kind === "open" || r.kind === "repay") && (t.type === "TRANSFER_OUT" || t.type === "WITHDRAWAL")) return { ...t, notes: [label(r.kind, r.l), t.notes].filter(Boolean).join(" · ") };
      return t;
    });
    // fermeture dont les fonds sont arrivés dans une autre transaction : par date et quantité
    for (const [walletId, leases] of byWallet) for (const l of leases) {
      if (!l.close || used.has(l.contract)) continue;
      const at = Date.parse(l.close.at), want = Dec.from(l.close.collectedUsd);
      const i = out.findIndex((t) => t.walletId === walletId && t.type === "TRANSFER_IN" && t.asset === l.loan.asset && Math.abs(Date.parse(t.timestamp) - at) <= 15 * 60000
        && want.isPos() && Dec.from(t.quantity).sub(want).abs().div(want).lte("0.03"));
      if (i >= 0) out[i] = closeIn(out[i]!, l);
    }
    return out;
  }

  /** Wallets marqués « wallet de tips » (`tip_wallet:<id>` = "1"). */
  async tipWallets(): Promise<Set<string>> {
    const s = await this.settings();
    return new Set(Object.keys(s).filter((k) => k.startsWith("tip_wallet:") && s[k] === "1").map((k) => k.slice("tip_wallet:".length)));
  }
  async setTipWallet(walletId: string, on: boolean): Promise<void> {
    await this.repos.settings.set(`tip_wallet:${walletId}`, on ? "1" : "");
    this.changed();
  }
  /**
   * Tips reçus, par année (heure de Paris) : date, token, quantité et valeur en euros le jour
   * de la réception (`null` tant que le cours de ce jour n'est pas connu).
   */
  async tipsReceived(): Promise<{ year: string; total: Dec; unpriced: number; rows: { id: string; timestamp: string; asset: string; quantity: string; value: Dec | null; walletId: string | null }[] }[]> {
    const rows = (await this.activeTransactions()).filter(isTip).map((t) => ({ id: t.id, timestamp: t.timestamp, asset: t.asset, quantity: t.quantity, value: Dec.tryFrom(t.fiatValue) ?? null, walletId: t.walletId ?? null }));
    const by = new Map<string, typeof rows>();
    for (const r of rows) { const y = String(yearOf(r.timestamp)); by.set(y, [...(by.get(y) ?? []), r]); }
    return [...by].sort((a, b) => b[0].localeCompare(a[0])).map(([year, rs]) => ({
      year, rows: rs, total: rs.reduce((a, r) => a.add(r.value ?? Dec.ZERO), Dec.ZERO), unpriced: rs.filter((r) => !r.value).length,
    }));
  }

  async needsReviewCount(): Promise<number> {
    return (await this.activeTransactions()).filter((t) => t.status === "NEEDS_REVIEW").length;
  }

  /**
   * Tokens probablement non sollicités : aucun prix connu, jamais achetés,
   * uniquement reçus d'adresses inconnues (ou de type factory).
   */
  async suspectedSpam(report: PortfolioReport): Promise<string[]> {
    const facts = await this.txFacts(), named = new Set(facts.named);
    return report.positions
      .filter((p) => !p.price && p.quantity.isPos() && p.costBasis.isZero())
      // Une part de vault ou de pool peut valoir de l'argent : jamais classée spam d'office
      .filter((p) => !looksLikeShare(p.asset))
      .filter((p) => {
        return named.has(p.asset) && !facts.active.has(p.asset);
      })
      .map((p) => p.asset);
  }

  /**
   * Répare les tokens synchronisés avant que leur nom puisse être résolu
   * (affichés « UNKNOWN:FACTORY/… ») : symbole, décimales et quantités.
   */
  async repairUnknownAssets(onProgress?: (m: string) => void): Promise<number> {
    const txs = (await this.allTransactions()).filter((t) => [t.asset, t.counterAsset, t.feeAsset].some((a) => a?.startsWith("unknown:")));
    if (txs.length === 0) return 0;
    const wallets = new Map((await this.repos.wallets.all()).map((w) => [w.id, w]));
    const store = {
      load: (n: string) => this.repos.assets.denoms(n),
      save: async (n: string, denom: string, info: { assetId: string; exponent: number }, symbol: string) => {
        await this.repos.assets.ensure(info.assetId, symbol);
        await this.repos.assets.saveDenom(n, denom, info.assetId, info.exponent);
      },
    };
    let fixed = 0;
    const renamed = new Map<string, string>();
    const connectors = new Map<string, ReturnType<typeof createConnector>>();
    for (const t of txs) {
      const net = wallets.get(t.walletId ?? "")?.network ?? "cosmoshub";
      if (!connectors.has(net)) connectors.set(net, createConnector(net, this.deps.fetchFn, store));
      const c = connectors.get(net) as { resolveDenom?: (d: string) => Promise<{ assetId: string; exponent: number } | null> } | null;
      if (!c?.resolveDenom) continue;
      const fix = async (asset: string | null | undefined, q: string | null | undefined) => {
        if (!asset?.startsWith("unknown:")) return { asset, q };
        const info = await c.resolveDenom!(asset.slice(8)).catch(orRecord("app.ts:372", null));
        if (!info) return { asset, q };
        return { asset: info.assetId, q: q ? Dec.from(q).div(Dec.from(10n ** BigInt(info.exponent))).toString() : q };
      };
      onProgress?.(`Identification des tokens… ${fixed + 1}/${txs.length}`);
      const a = await fix(t.asset, t.quantity);
      const ca = await fix(t.counterAsset, t.counterQuantity);
      const fa = await fix(t.feeAsset, t.feeAmount);
      if (a.asset === t.asset && ca.asset === t.counterAsset && fa.asset === t.feeAsset) continue;
      const stillUnknown = [a.asset, ca.asset, fa.asset].some((x) => x?.startsWith("unknown:"));
      // Un token masqué sous son ancien nom reste masqué sous le nouveau
      if (a.asset && a.asset !== t.asset) renamed.set(t.asset, a.asset);
      await this.repos.transactions.update({
        ...t,
        asset: a.asset!,
        quantity: a.q!,
        counterAsset: ca.asset ?? null,
        counterQuantity: ca.q ?? null,
        feeAsset: fa.asset ?? null,
        feeAmount: fa.q ?? null,
        reviewReason: t.reviewReason?.startsWith("Dénomination inconnue") && !stillUnknown ? "Token reçu d'une adresse inconnue : achat, airdrop ou spam ?" : t.reviewReason,
      });
      fixed++;
    }
    const hidden = await this.hiddenAssets();
    if ([...renamed.keys()].some((k) => hidden.has(k))) {
      for (const [from, to] of renamed) if (hidden.has(from)) (hidden.delete(from), hidden.add(to));
      await this.repos.settings.set("hidden_assets", JSON.stringify([...hidden]));
    }
    this.changed();
    return fixed;
  }

  // ─────────────────────────── Vaults (parts de vault) ─────────────────

  private lastVaultUpdate = 0;
  /** parts de vault déjà interrogées depuis l'ouverture : une nouvelle est lue sans attendre */
  private vaultsAsked = new Set<string>();
  /** Parts détenues : soldes lus, ou quantité calculée. */
  private async heldShares(): Promise<Set<string>> {
    const held = new Set((await this.repos.balances.all()).filter((b) => b.asset_id.startsWith("tf:") && Number(b.liquid) + Number(b.staked) + Number(b.unbonding) > 0).map((b) => b.asset_id));
    for (const p of this.reportCache?.report.positions ?? []) if (p.asset.startsWith("tf:") && p.quantity.isPos()) held.add(p.asset);
    return held;
  }
  /** Le token déposé vient de changer de prix : la part suit (dernière valeur lue sur le contrat), sans réseau. */
  private async repriceVaults(ids: string[]): Promise<void> {
    const s = await this.settings(), at = new Date(this.now()).toISOString(), rows = [];
    for (const id of ids) {
      const raw = id.startsWith("tf:") ? s[`vault_meta:${id}`] : undefined;
      if (!raw) continue;
      const m = JSON.parse(raw) as VaultMeta, dep = await this.repos.prices.latest(m.depositAsset, s.currency);
      if (dep && m.underlyingPerShare) rows.push({ asset_id: id, timestamp: at, price: Dec.from(m.underlyingPerShare).mul(dep.price).toString(), currency: s.currency, source: "vault" });
    }
    if (rows.length) await this.repos.prices.save(rows);
  }

  /** Tokens au cours fixé en un autre token (alpha Bittensor en TAO) : dernier taux lu × cours actuel, sans réseau. */
  private async repricePegs(ids: string[]): Promise<void> {
    const s = await this.settings(), at = new Date(this.now()).toISOString(), rows = [];
    for (const id of ids) {
      const raw = s[`peg_rate:${id}`]; if (!raw) continue;
      const m = JSON.parse(raw) as { asset: string; rate: string }, of = await this.repos.prices.latest(m.asset, s.currency);
      if (of) rows.push({ asset_id: id, timestamp: at, price: Dec.from(m.rate).mul(of.price).toString(), currency: s.currency, source: "peg" });
    }
    if (rows.length) await this.repos.prices.save(rows);
  }

  /** Taux lus à la date d'une opération (alpha → TAO), en attente du cours du TAO ce jour-là pour devenir un prix. */
  private async keepRates(rates: NonNullable<import("../blockchain/common/connector").SyncResult["rates"]>): Promise<void> {
    const had = JSON.parse((await this.settings()).rate_history || "[]") as [string, string, string, string][];
    const known = new Set(had.map((x) => `${x[0]}|${x[1]}`));
    await this.repos.settings.set("rate_history", JSON.stringify([...had, ...rates.filter((x) => !known.has(`${x.assetId}|${x.timestamp}`)).map((x) => [x.assetId, x.timestamp, x.of, x.rate])]));
  }
  private async priceRates(pe: PriceEngine): Promise<void> {
    const s = await this.settings(), wait = JSON.parse(s.rate_history || "[]") as [string, string, string, string][];
    if (!wait.length) return;
    await pe.prefetch(wait.map(([, iso, of]) => ({ assetId: of, iso })));
    const rows = [], left: typeof wait = [];
    for (const x of wait) {
      const p = await pe.cachedAt(x[2], x[1]);
      if (p) rows.push({ asset_id: x[0], timestamp: x[1], price: p.mul(x[3]).toString(), currency: s.currency, source: "peg" }); else left.push(x);
    }
    if (rows.length) { await this.repos.prices.save(rows); await this.repos.settings.set("rate_history", JSON.stringify(left)); }
  }

  /** Dernier échec de valorisation d'un vault (null si OK). */
  async vaultError(assetId: string): Promise<{ at: string; contract: string; message: string } | null> {
    const raw = (await this.settings())[`vault_error:${assetId}`];
    return raw ? JSON.parse(raw) : null;
  }

  /** Dénominations encore non identifiées, avec leur nombre de transactions. */
  async unknownDenoms(): Promise<{ denom: string; count: number }[]> {
    const m = new Map<string, number>();
    for (const t of await this.allTransactions())
      for (const a of [t.asset, t.counterAsset, t.feeAsset]) if (a?.startsWith("unknown:")) m.set(a.slice(8), (m.get(a.slice(8)) ?? 0) + 1);
    return [...m].map(([denom, count]) => ({ denom, count })).sort((a, b) => b.count - a.count);
  }

  /** Infos de valorisation d'une part de vault (affichées dans l'UI). */
  async vaultInfo(assetId: string): Promise<VaultMeta | null> {
    const s = await this.settings();
    const raw = s[`vault_meta:${assetId}`];
    // le nom affiché suit la même règle partout (nom choisi, sinon nom neutre et juste)
    return raw ? { ...(JSON.parse(raw) as VaultMeta), label: vaultLabel(s, assetId) } : null;
  }

  /** Nom donné au vault par l'utilisateur (vide : retour au nom par défaut). */
  async setVaultName(assetId: string, name: string): Promise<void> {
    await this.setSetting(`vault_name:${assetId}`, name.trim());
  }

  /** Nom actuel du vault et appellations Hydro proposées pour son token. */
  async vaultNaming(assetId: string): Promise<{ current: string | null; custom: boolean; choices: string[] }> {
    const s = await this.settings();
    return { current: vaultLabel(s, assetId), custom: !!s[`vault_name:${assetId}`], choices: HYDRO_VAULTS[shareToken(assetId) ?? ""] ?? [] };
  }

  /** Dettes de ces wallets : Aave et Nolus lues sur la blockchain, emprunts d'exchange encore dus. */
  private debtsOf(balances: readonly { asset_id: string; liquid: string }[], loans: readonly Transaction[], priceMap: ReadonlyMap<string, Dec | null>, s: Record<string, string | undefined>) {
    const debts: { asset: string; underlying: string; quantity: Dec; value: Dec | null }[] = [];
    // + dettes des leases Nolus (capital restant + intérêts dus, lus sur le contrat)
    for (const b of balances) {
      const a = aaveOfAsset(b.asset_id);
      const underlying = a?.kind === "debt" ? a.underlying : isNolusDebt(b.asset_id) ? nolusUnderlying(b.asset_id) : null;
      if (!underlying) continue;
      const q = Dec.from(b.liquid || "0");
      if (!q.isPos()) continue;
      const p = priceMap.get(b.asset_id) ?? priceMap.get(underlying);
      const prev = debts.find((x) => x.asset === b.asset_id);
      if (prev) { prev.quantity = prev.quantity.add(q); prev.value = p ? prev.quantity.mul(p) : null; }
      else debts.push({ asset: b.asset_id, underlying, quantity: q, value: p ? q.mul(p) : null });
    }
    // + emprunts encore dus sur un compte d'exchange actif : emprunté − remboursé, sur TOUTES les opérations
    // importées (indépendant du nombre de relevés, de leur ordre et d'un réimport ; un import annulé ne compte plus)
    {
      const owed = new Map<string, Dec>();
      for (const t of loans) {
        const sign = exchangeLoan(t);
        if (!sign || !t.walletId || s[`exchange_active:${t.walletId}`] !== "1") continue;
        const k = `${t.walletId}|${t.asset}`;
        owed.set(k, (owed.get(k) ?? Dec.ZERO).add(sign > 0 ? Dec.from(t.quantity) : Dec.from(t.quantity).neg()));
      }
      for (const [k, q] of owed) {
        if (!q.isPos()) continue; // remboursé plus qu'emprunté = emprunt antérieur au relevé : rien à déduire
        const asset = k.slice(k.indexOf("|") + 1), p = priceMap.get(asset);
        debts.push({ asset: `loan:${k}`, underlying: asset, quantity: q, value: p ? q.mul(p) : null });
      }
    }
    return debts;
  }

  /**
   * Valorise les parts de vaults CosmWasm détenues (tokens factory créés par
   * un contrat) : valeur de rachat d'une part × prix du token déposé.
   * Le prix obtenu est enregistré comme n'importe quel prix (source « vault »).
   */
  async updateVaultPrices(force = false): Promise<number> {
    const s = await this.settings();
    const seen = (await this.txFacts()).named.filter((a) => a.startsWith("tf:"));
    if (seen.length === 0) return 0;
    // Détenue : toutes les 5 min, et tout de suite quand elle apparaît. Vidée depuis : une seule lecture (son nom et son
    // token), jamais ensuite — avant, tous les contrats croisés un jour étaient relus à chaque nouveau prix.
    const held = await this.heldShares(), due = force || this.now() - this.lastVaultUpdate >= 5 * 60_000;
    const failedLately = (id: string) => { const e = s[`vault_error:${id}`]; return !!e && this.now() - Date.parse((JSON.parse(e) as { at: string }).at) < 86400_000; };
    const ids = seen.filter((id) => (held.has(id) ? due || !this.vaultsAsked.has(id) : !this.vaultsAsked.has(id) && !s[`vault_meta:${id}`] && !failedLately(id)));
    if (ids.length === 0) return 0;
    for (const id of ids) this.vaultsAsked.add(id);
    if (due) this.lastVaultUpdate = this.now();
    const pe = await this.priceEngine();
    let updated = 0;
    for (const net of Object.keys(COSMOS_CHAINS)) {
      const denoms = await this.repos.assets.denoms(net);
      const chain = COSMOS_CHAINS[net]!;
      const client = new CosmwasmVaultClient(this.deps.fetchFn, chain.restEndpoints);
      for (const [denom, info] of denoms) {
        if (!ids.includes(info.assetId)) continue;
        const contract = factoryCreator(denom);
        // Adresse de contrat (32 octets) : les comptes simples (20 octets) ne sont pas des vaults
        if (!contract || contract.length < 55) continue;
        const q = await client.quote(contract, denom, 10n ** BigInt(info.exponent)).catch((e: Error) => {
          client.lastDiagnostic = explainNetworkError(e);
          return null;
        });
        if (!q) {
          await this.repos.settings.set(`vault_error:${info.assetId}`, JSON.stringify({ at: new Date(this.now()).toISOString(), contract, message: client.lastDiagnostic }));
          continue;
        }
        await this.repos.settings.set(`vault_error:${info.assetId}`, "");
        // Token déposé : config du contrat, sinon déduit du nom de la part
        let dep = q.depositDenom ? BASE_DENOMS[q.depositDenom] ?? null : null;
        if (!dep && q.depositDenom) {
          const c = createConnector(net, this.deps.fetchFn, { load: (n) => this.repos.assets.denoms(n), save: async () => undefined }) as unknown as { resolveDenom(d: string): Promise<{ assetId: string; exponent: number } | null> };
          dep = await c.resolveDenom(q.depositDenom).catch(orRecord("app.ts:465", null));
        }
        if (!dep) {
          const name = info.assetId.toLowerCase();
          dep = /usdc/.test(name) ? BASE_DENOMS.uusdc! : /atom/.test(name) ? BASE_DENOMS.uatom! : null;
        }
        if (!dep) continue;
        const underlying = Dec.fromRaw(q.assetsBase * 10n ** BigInt(18 - dep.exponent));
        const depPrice = (await pe.current([dep.assetId], false, true)).get(dep.assetId)?.price ?? null;
        const lst = /taux de change/.test(q.method);
        if (lst) await this.nameLst(net, denom, info.assetId).catch(orRecord("app.ts:nameLst", undefined));
        const meta: VaultMeta = { label: lst ? null : q.label, contract: q.contract, depositAsset: dep.assetId, underlyingPerShare: underlying.toString(), method: q.method, at: new Date(this.now()).toISOString(), kind: lst ? "lst" : "vault" };
        await this.repos.settings.set(`vault_meta:${info.assetId}`, JSON.stringify(meta));
        if (lst) await this.recordLstRate(info.assetId, meta.at, underlying);
        if (depPrice) {
          await this.repos.prices.save([{ asset_id: info.assetId, timestamp: meta.at, price: underlying.mul(depPrice).toString(), currency: s.currency, source: "vault" }]);
          updated++;
        }
      }
    }
    if (updated) this.reportCache = null;
    return updated;
  }

  async dashboard(opts: { refreshPrices?: boolean } = {}): Promise<Dashboard> {
    await this.settled();
    // valeur des parts de vault : attendue 3 s au plus (réseau ; une chaîne en pause ne bloque
    // jamais l'affichage) ; arrivée plus tard, elle relance l'affichage
    let vaultLate = false;
    const vaults = this.updateVaultPrices(opts.refreshPrices).then((n) => { if (n && vaultLate) { this.reportCache = null; this.pricesMoved(); } return n; }).catch(orRecord("app.ts:487", 0));
    await Promise.race([vaults, new Promise((r) => setTimeout(r, 3000))]);
    vaultLate = true;
    void vaults.then(() => this.backfillLstRates()).catch(orRecord("app.ts:lstHistory", undefined));
    void this.refreshLogos().catch(orRecord("app.ts:488", 0));
    // version relevée AVANT de lire les données : une opération ajoutée pendant ce calcul doit relancer le suivant
    // (relevée après, l'ancien résultat était gardé comme s'il était à jour)
    const version = this.version;
    const s = await this.settings();
    const txs = await this.activeTransactions();
    // Prix des tokens de l'historique ET de ceux vus on-chain (même sans transaction connue)
    const onChain = (await this.repos.balances.all()).map((b) => b.asset_id);
    const facts = await this.txFacts();
    const assetIds = [...new Set([...facts.ids, ...onChain])];
    const pe = await this.priceEngine();
    // Jamais bloquant : prix connus tout de suite, actualisation en arrière-plan
    const prices = await pe.current(assetIds, opts.refreshPrices, !opts.refreshPrices);
    if (!opts.refreshPrices) void this.refreshPricesIfDue().catch(orRecord("app.ts:497", false));
    const priceMap = new Map<string, Dec | null>([...prices].map(([k, v]) => [k, v?.price ?? null]));
    const key = `${version}|${s.hidden_assets ?? ""}|${s.cost_basis_method}|${s.swap_mode ?? ""}|${[...priceMap].map(([k, v]) => `${k}=${v}`).join(",")}`;
    // copie locale : une actualisation en arrière-plan peut vider le cache pendant le calcul
    let rc = this.reportCache?.key === key ? this.reportCache : null;
    if (!rc) {
      // Calculs simultanés (plusieurs blocs de la page à la fois) : un seul calcul partagé
      if (this.reportBuilding?.key === key) rc = await this.reportBuilding.p;
      else {
        const p = (async () => {
          const opts = this.engineOpts(s);
          let ledger = this.replayOnce("base", facts, opts, [], () => txs);
          let report = valuate(ledger, priceMap);
          const complete = (slot: "full" | "scope", extra: Transaction[]) => {
            ledger = this.replayOnce(slot, facts, opts, extra, () => [...txs, ...spreadEstimatedRewards(extra, txs, this.now())]);
            return valuate(ledger, priceMap);
          };
          await this.screenFirst();
          // Les soldes on-chain font foi : l'historique est complété par des
          // ajustements pour que tous les onglets affichent les mêmes quantités.
          let adjustments = s.onchain_truth === "0" ? [] : await this.balanceAdjustments(report, priceMap);
          await this.screenFirst();
          // Airdrops de genèse (datés dans le passé) : valeur au cours du jour de la réception
          const missingPrices: { assetId: string; iso: string }[] = [];
          for (const t of adjustments) {
            if (t.type !== "AIRDROP" || t.fiatValue || this.now() - Date.parse(t.timestamp) < 2 * 86400000) continue;
            const p = await this.repos.prices.nearest(t.asset, s.currency, t.timestamp, 3 * 86400000);
            if (p) t.fiatValue = Dec.from(t.quantity).mul(p.price).toFixed(2);
            else missingPrices.push({ assetId: t.asset, iso: t.timestamp });
          }
          if (missingPrices.length && !this.airdropPricing) {
            // en arrière-plan : cours historiques (Binance au-delà d'un an), puis recalcul
            this.airdropPricing = true;
            void this.priceEngine().then((pe) => pe.prefetch(missingPrices)).then(() => this.changed()).catch(orRecord("app.ts:521", undefined));
          }
          if (adjustments.length) report = complete("full", adjustments);
          // Périmètre : seules tes adresses publiques comptent comme « détenu ».
          // Ce que les imports laissent ailleurs (Binance, adresses non ajoutées)
          // sort du portefeuille à son prix d'achat : ni gain ni perte inventés.
          if (s.scope_addresses !== "0") {
            const exits = await this.outOfScopeExits(report);
            if (exits.length) {
              adjustments = [...adjustments, ...exits];
              await this.screenFirst();
              report = complete("scope", adjustments);
            }
          }
          this.costReports.set(report, ledger);
          this.reportCache = { key, report, adjustments };
          return this.reportCache;
        })();
        this.reportBuilding = { key, p };
        try { rc = await p; } finally { if (this.reportBuilding?.p === p) this.reportBuilding = null; }
      }
    }
    await this.screenFirst();
    const wallets = await this.repos.wallets.all();
    const lastSync = wallets.map((w) => w.lastSync).filter((x): x is string => !!x).sort().pop() ?? null;
    const assets = await this.repos.assets.all();
    const rep = rc.report;
    const accounting = (s.currency as string) || "EUR";
    const eur = (t: Transaction) => (t.feeAsset === accounting && t.feeAmount ? Dec.from(t.feeAmount) : Dec.ZERO);
    // Seuls les achats / ventes payés en euros comptent (un relevé en dollars ne doit pas s'additionner tel quel)
    const inEur = (t: Transaction) => (t.currency ?? accounting) === accounting;
    const buys = facts.trades.filter((t) => t.type === "BUY" && t.fiatValue && inEur(t));
    const sells = facts.trades.filter((t) => t.type === "SELL" && !isPerpPnl(t) && t.fiatValue && inEur(t));
    const fiatIn = Dec.sum(buys.map((t) => Dec.from(t.fiatValue!).add(eur(t))))
      .add(Dec.sum(facts.deposits.map((t) => Dec.from(t.investedOverride!))));
    const fiatOut = Dec.sum(sells.map((t) => Dec.from(t.fiatValue!).sub(eur(t))));
    // Détail par source : fichier importé, ou type de saisie
    const batches = new Map((await this.repos.imports.all()).map((b) => [b.id, b.file_name]));
    const label = (t: Transaction) => (t.importBatchId && batches.get(t.importBatchId)) || (t.source === "manual" ? "Saisies manuelles" : t.source.startsWith("import:binance") ? "Relevé Binance" : t.source);
    const groups = new Map<string, { label: string; bought: Dec; sold: Dec; count: number }>();
    for (const t of [...buys, ...sells]) {
      const k = label(t);
      const gr = groups.get(k) ?? { label: k, bought: Dec.ZERO, sold: Dec.ZERO, count: 0 };
      if (t.type === "BUY") gr.bought = gr.bought.add(Dec.from(t.fiatValue!).add(eur(t)));
      else gr.sold = gr.sold.add(Dec.from(t.fiatValue!).sub(eur(t)));
      gr.count++;
      groups.set(k, gr);
    }
    const others = new Map<string, number>();
    for (const t of facts.trades) if (!inEur(t)) others.set(t.currency, (others.get(t.currency) ?? 0) + 1);
    const versed = fiatIn.sub(fiatOut);
    const outOfScope = this.outOfScopeCost({ adjustments: rc.adjustments, report: rep });
    // Emprunts Aave (jetons de dette lus on-chain, intérêts compris) : déduits de ta valeur
    const debts = this.debtsOf(await this.myBalances(), facts.loans, priceMap, s);
    const debt = Dec.sum(debts.map((x) => x.value ?? Dec.ZERO));
    const netValue = rep.summary.currentValue.sub(debt);
    // Résultat certain : ce que valent tes adresses (dettes déduites) − ce que tu as versé. Stable : il
    // ne bouge qu'avec les prix et tes soldes, jamais avec un import ou un rapprochement.
    const result = netValue.sub(versed);
    const resultIfFound = result.add(outOfScope);
    const global: GlobalSummary = {
      fiatIn, fiatOut, versed, value: netValue, debt, debts, outOfScope, result, resultIfFound, resultPct: versed.isPos() ? result.div(versed) : null,
      bySource: [...groups.values()].sort((a, b) => b.bought.cmp(a.bought)),
      otherCurrency: [...others].map(([currency, count]) => ({ currency, count })),
    };
    return {
      report: rc.report,
      adjustments: rc.adjustments,
      global,
      prices,
      needsReview: facts.needsReview,
      lastSync,
      symbols: await this.tokenSymbols(assets, facts.named),
    };
  }

  /**
   * Série de valeur du portefeuille. Reconstruite à partir des transactions
   * et des prix historiques en cache (complétés si possible).
   */
  /**
   * Données de la courbe « Évolution » : l'historique + les corrections déduites des
   * soldes, datées dans le passé (même règles que le Dashboard). Partagées par la
   * courbe et par le « détail d'un point », pour qu'ils montrent toujours la même chose.
   */
  private async historyInputs(txs: Transaction[]): Promise<Transaction[]> {
    return datedHistoryInputs(txs, (await this.dashboard()).adjustments, this.now());
  }


  /**
   * Ce que la courbe compte à une date : par token, la quantité par wallet (y compris
   * « en transit » : retraits non reliés à une adresse) et sa valeur au cours du jour.
   */
  async historyBreakdown(iso: string): Promise<{ total: Dec; rows: { asset: string; symbol: string; price: Dec | null; value: Dec | null; atCost: boolean; byWallet: { wallet: string; quantity: Dec }[] }[] }> {
    const s = await this.settings();
    const txs = await this.activeTransactions();
    const all = [...(await this.historyInputs(txs)), ...(await this.closedLeaseEntries())].filter((t) => t.timestamp <= iso);
    const eo = this.engineOpts(s);
    const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst, eo.rewardFunded);
    for (const t of sortTransactions(all)) ledger.apply(t);
    const d = await this.dashboard();
    const names = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.name]));
    // même règle de prix que la courbe : le dernier cours connu avant la date
    const byAsset = await this.priceLists(s.currency);
    this.aliasLeasePrices(byAsset, all.map((t) => t.asset));
    const rows = [];
    let total = Dec.ZERO;
    for (const st of ledger.assets.values()) {
      const byWallet = [...st.byWallet].filter(([, q]) => q.abs().gt("0.000001")).map(([w, q]) => ({ wallet: w === "__unassigned__" ? "en transit (retiré d'une plateforme, arrivée non vue)" : names.get(w) ?? (w ? "wallet supprimé ou archivé" : "sans wallet"), quantity: q }));
      if (!byWallet.length) continue;
      const price = nearestBefore(byAsset.get(st.asset), Date.parse(iso));
      const qty = Dec.sum(byWallet.map((b) => b.quantity));
      // même convention que la courbe : sans prix connu ce jour-là, compté à son prix de revient
      const atCost = !price && qty.isPos();
      const value = price ? qty.mul(price) : atCost ? st.pool.costBasis() : null;
      if (value && qty.isPos()) total = total.add(value);
      rows.push({ asset: st.asset, symbol: d.symbols.get(st.asset) ?? st.asset.toUpperCase(), price, value, atCost, byWallet: byWallet.sort((a, b) => b.quantity.cmp(a.quantity)) });
    }
    rows.sort((a, b) => (b.value ?? Dec.ZERO).cmp(a.value ?? Dec.ZERO));
    return { total, rows };
  }

  /** Leases Nolus de tous les wallets (ouverts et fermés), tels qu'enregistrés. */
  private async allNolusLeases(): Promise<NolusLease[]> {
    const s = await this.settings(), foreign = await this.foreignWallets();
    return Object.entries(s).filter(([k]) => k.startsWith("nolus_leases:") && !foreign.has(k.slice(13))).flatMap(([, v]) => { try { return JSON.parse(v || "[]") as NolusLease[]; } catch { return []; } });
  }

  /**
   * Leases Nolus FERMÉS : le token acheté était à toi pendant toute la durée du lease. Entrée datée de
   * l'ouverture (quantité achetée, payée apport + emprunt au cours de l'USDC de ce jour-là) et sortie à
   * la fermeture (ce qui est revenu arrive par une vraie transaction). Utilisées seulement pour la
   * VALEUR au fil du temps : courbe, valeur globale de la case 212, soldes au 31/12 — jamais pour le
   * résultat du Dashboard. Les leases ouverts sont déjà comptés (ajustement d'après le solde).
   */
  async closedLeaseEntries(): Promise<Transaction[]> {
    const s = await this.settings(), foreign = await this.foreignWallets();
    const out: Transaction[] = [];
    for (const [k, v] of Object.entries(s)) {
      if (!k.startsWith("nolus_leases:")) continue;
      const walletId = k.slice("nolus_leases:".length);
      if (foreign.has(walletId)) continue;
      let leases: NolusLease[] = [];
      try { leases = JSON.parse(v || "[]") as NolusLease[]; } catch { continue; }
      for (const l of leases) {
        if (l.status !== "closed" || !l.close?.at || !l.openedAt || l.short || !Dec.tryFrom(l.leased)?.isPos()) continue;
        const asset = leaseAssetId(l.asset);
        const rate = await this.repos.prices.nearest("usdc", s.currency || "EUR", l.openedAt, 5 * 86400000).catch(orRecord("app.ts:lease-fermé", null));
        const usd = Dec.from(l.downPayment.usd).add(l.loan.usd);
        const base = { walletId, asset, quantity: l.leased, currency: (s.currency || "EUR") as FiatCurrency, source: "lease-history", status: "OK" as const };
        out.push({ ...base, id: `lease:${l.contract}:in`, externalId: `lease:${l.contract}:in`, timestamp: new Date(l.openedAt).toISOString(), type: "TRANSFER_IN", costBasisOverride: rate ? usd.mul(rate.price).toString() : "0", notes: `Lease Nolus ${l.ticker} : token acheté (apport + emprunt), en dépôt à ton nom` });
        out.push({ ...base, id: `lease:${l.contract}:out`, externalId: `lease:${l.contract}:out`, timestamp: new Date(l.close.at).toISOString(), type: "WITHDRAWAL", notes: `Lease Nolus ${l.ticker} fermé : le token quitte le dépôt (ce qui revient arrive à part)` });
      }
    }
    return out;
  }

  /** Cours d'une ligne de lease (« nlease-sol ») = cours de son token (SOL), pour la courbe et la fiscalité. */
  private aliasLeasePrices(byAsset: Map<string, { t: number; p: Dec }[]>, assets: Iterable<string>): void {
    // l'historique du token sous-jacent fait foi (la ligne du lease n'a parfois que le cours d'aujourd'hui)
    for (const a of new Set(assets)) if (isNolusLease(a)) { const u = byAsset.get(nolusUnderlying(a)); if (u?.length) byAsset.set(a, u); }
  }

  /**
   * Dette des leases Nolus ouverts à une date (capital emprunté, au cours de ce jour-là) : déduite de
   * la courbe comme elle l'est de la valeur d'aujourd'hui. Intérêts courus : connus seulement pour
   * aujourd'hui (dernier point = chiffres du Dashboard).
   */
  private leaseDebtAt(leases: readonly NolusLease[], iso: string, priceAt: (a: string, iso: string) => Dec | null): Dec {
    let debt = Dec.ZERO;
    for (const l of leases) {
      if (!l.openedAt || l.openedAt > iso || (l.close && l.close.at <= iso)) continue;
      const p = priceAt(l.loan.asset, iso);
      if (p) debt = debt.add(Dec.from(l.loan.quantity).mul(p));
    }
    return debt;
  }

  async history(range: Range, opts: { fetchMissing?: boolean; onProgress?: (done: number, total: number) => void } = {}): Promise<{ points: HistoryPoint[]; twr: Dec | null }> {
    const s = await this.settings();
    const txs = await this.activeTransactions();
    if (txs.length === 0) return { points: [], twr: null };
    const now = new Date(this.now());
    const from = rangeStart(range, now, txs[0]!.timestamp) ?? txs[0]!.timestamp;
    let points = range === "1D" ? hourlyPoints(from, now.toISOString()) : dailyPoints(from, now.toISOString());
    // tout l'historique (navigation au curseur) : jusqu'à ~1 600 points, soit un par jour depuis 2022
    const cap = range === "ALL" ? 1600 : 400;
    if (points.length > cap) points = points.filter((_, i) => i % Math.ceil(points.length / cap) === 0 || i === points.length - 1);
    const assets = [...new Set(txs.map((t) => t.asset))];
    const pe = await this.priceEngine();
    if (opts.fetchMissing) {
      // Prix manquants : un échantillon par semaine au plus (les services renvoient des plages
      // de dates), et seulement sur la période où chaque token a été détenu. Avant : chaque token
      // × chaque jour (≈ 60 000 vérifications), ce qui occupait la page plus d'une minute.
      const step = Math.max(1, Math.ceil(points.length / 260));
      const sample = points.filter((_, i) => i % step === 0 || i === points.length - 1);
      const span = new Map<string, [string, string]>();
      for (const t of txs) for (const a of [t.asset, t.counterAsset].filter(Boolean) as string[]) {
        const cur = span.get(a);
        span.set(a, cur ? [t.timestamp < cur[0] ? t.timestamp : cur[0], t.timestamp > cur[1] ? t.timestamp : cur[1]] : [t.timestamp, t.timestamp]);
      }
      const now = new Date(this.now()).toISOString();
      const reqs = assets.flatMap((a) => {
        const sp = span.get(a);
        const from = sp ? new Date(Date.parse(sp[0]) - 7 * 86400000).toISOString() : sample[0]!;
        return sample.filter((iso) => iso >= from && iso <= now).map((iso) => ({ assetId: a, iso }));
      });
      await pe.prefetch(reqs, opts.onProgress, "chart").catch(orRecord("app.ts:667", undefined));
    }
    // Index des prix en mémoire pour un calcul rapide
    const byAsset = await this.priceLists(s.currency, new Date(Date.parse(from) - 2 * 86400000).toISOString());
    const all = [...(await this.historyInputs(txs)), ...(await this.closedLeaseEntries())];
    this.aliasLeasePrices(byAsset, all.map((t) => t.asset));
    const priceAt = (a: string, iso: string) => nearestBefore(byAsset.get(a), Date.parse(iso));
    // Même règles que le Dashboard : ajustements on-chain (soldes réels), sans les
    // sorties de suivi ; les retraits partis vers une adresse inconnue ne comptent
    // plus dans la valeur dès leur départ.
    // Les retraits « en attente » (partis vers une adresse non reliée) restent à toi dès le
    // jour du retrait : ils sont presque toujours arrivés sur une de tes adresses dont
    // l'historique ancien n'est plus disponible. Seule la part retrouvée NULLE PART
    // (sortie de suivi) quitte la courbe — datée au moment des retraits concernés, des
    // plus récents aux plus anciens, et non aujourd'hui (pas de falaise en fin de courbe).
    const eo = this.engineOpts(s);
    await this.screenFirst();
    const steps = historySteps(all, points, priceAt, eo.method, eo.swapMode, undefined, eo.rewardsFirst);
    let step = steps.next();
    while (!step.done) { await this.screenFirst(); step = steps.next(); }
    const series = step.value;
    // leases Nolus : la dette (capital emprunté) est déduite de chaque point, comme de la valeur du jour
    const leases = (await this.allNolusLeases()).filter((l) => l.openedAt);
    if (leases.length) for (const p of series) p.value = p.value.sub(this.leaseDebtAt(leases, p.timestamp, priceAt));
    // « Argent versé » = euros sortis de ta banque à chaque date (achats − ventes en euros)
    const accounting = (s.currency as string) || "EUR";
    const flows = txs
      .filter((t) => t.fiatValue && (t.currency ?? accounting) === accounting && ((t.type === "BUY") || (t.type === "SELL" && !isPerpPnl(t))))
      .map((t) => ({ ts: t.timestamp, v: (t.type === "BUY" ? Dec.from(t.fiatValue!).add(t.feeAsset === accounting && t.feeAmount ? t.feeAmount : "0") : Dec.from(t.fiatValue!).sub(t.feeAsset === accounting && t.feeAmount ? t.feeAmount : "0").neg()) }))
      .concat(txs.filter((t) => t.type === "DEPOSIT" && t.investedOverride).map((t) => ({ ts: t.timestamp, v: Dec.from(t.investedOverride!) })))
      .sort((a, b) => (a.ts < b.ts ? -1 : 1));
    let k = 0, cum = Dec.ZERO;
    for (const p of series) {
      while (k < flows.length && flows[k]!.ts <= p.timestamp) cum = cum.add(flows[k++]!.v);
      p.netInvested = cum;
    }
    // dernier point = exactement les chiffres du Dashboard
    const last = series[series.length - 1];
    if (last) { const d = await this.dashboard(); last.value = d.global.value; last.netInvested = d.global.versed; }
    return { points: series, twr: timeWeightedReturn(series) };
  }

  /** Série de prix d'un actif (échantillonnée ~1 point/jour). */
  /**
   * Ton prix de revient d'un token, mois par mois : prix d'achat moyen (ce que
   * tu as payé ÷ tokens achetés) et prix de revient (÷ tous les tokens détenus,
   * rewards et airdrops compris) — l'écart, c'est ce que le staking t'a fait gagner.
   */
  async costHistory(assetId: string): Promise<{ timestamp: string; achat: Dec | null; revient: Dec | null }[]> {
    const s = await this.settings();
    const all = await this.activeTransactions();
    const mine = all.filter((t) => t.asset === assetId || t.counterAsset === assetId);
    if (!mine.length) return [];
    const start = new Date(mine[0]!.timestamp);
    const points: string[] = [];
    for (let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)); d.getTime() < this.now(); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) points.push(d.toISOString());
    points.push(new Date(this.now()).toISOString());
    // Un seul passage dans l'historique (au lieu d'un recalcul complet par mois) :
    // l'état du token est relevé à chaque fin de mois, au fil de la relecture.
    // Ajustements (rewards estimés…) inclus : la courbe finit sur le chiffre de la page.
    const adj = spreadEstimatedRewards((await this.dashboard()).adjustments, all, this.now());
    const eo = this.engineOpts(s);
    const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst, eo.rewardFunded);
    const out: { timestamp: string; achat: Dec | null; revient: Dec | null }[] = [];
    const capture = (iso: string) => {
      const st = ledger.assets.get(assetId);
      const q = st ? st.pool.quantity() : Dec.ZERO;
      if (!st || !q.gt("0.000001")) { out.push({ timestamp: iso, achat: null, revient: null }); return; }
      const c = costSplit({ quantity: q, costBasis: st.pool.costBasis(), staking: st.income.STAKING, airdrop: st.income.AIRDROP });
      out.push({ timestamp: iso, achat: c.achat, revient: c.revient });
    };
    let k = 0;
    for (const tx of sortTransactions([...all, ...adj])) {
      while (k < points.length - 1 && points[k]! < tx.timestamp) capture(points[k++]!);
      ledger.apply(tx);
    }
    while (k < points.length) capture(points[k++]!);
    return out;
  }


  /**
   * REVENUS DE STAKING — uniquement les rewards RÉELS (datés, lus dans tes
   * historiques), chacun à sa valeur le jour de la réception : peu importe que
   * tu les aies gardés, échangés ou recompoundés ensuite. Les rewards estimés
   * (déduits des soldes, sans date) sont exclus.
   */
  /**
   * Rewards en cours, mis à jour à chaque synchro : par token staké, la quantité stakée,
   * les rewards à réclamer (quantité, valeur), le rythme estimé (rendement mesuré), le
   * détail par adresse ; et la couverture de l'historique (adresses dont l'historique
   * visible commence tard → rewards anciens estimés, non datés).
   */
  stakingLive() {
    return this.memo(`stakingLive`, () => this.stakingLiveImpl());
  }
  private async stakingLiveImpl() {
    const [balances, wallets, d, inc, all] = await Promise.all([this.myBalances(), this.repos.wallets.all(), this.dashboard(), this.stakingIncome(), this.activeTransactions()]);
    const W = new Map(wallets.map((w) => [w.id, w]));
    const price = (a: string) => d.prices.get(a)?.price ?? null;
    const apr = new Map(inc.perAsset.map((r) => [r.asset, r.apr]));
    const rows = new Map<string, { asset: string; symbol: string; staked: Dec; pending: Dec; price: Dec | null; apr: Dec | null; byWallet: { wallet: string; staked: Dec; pending: Dec; lastSync: string | null }[] }>();
    for (const b of balances) {
      const w = W.get(b.wallet_id);
      if (!w) continue;
      const staked = Dec.from(b.staked), pending = Dec.from(b.pending_rewards || "0");
      if (!staked.isPos() && !pending.isPos()) continue;
      const r = rows.get(b.asset_id) ?? { asset: b.asset_id, symbol: d.symbols.get(b.asset_id) ?? b.asset_id.toUpperCase(), staked: Dec.ZERO, pending: Dec.ZERO, price: price(b.asset_id), apr: apr.get(b.asset_id) ?? null, byWallet: [] };
      r.staked = r.staked.add(staked); r.pending = r.pending.add(pending);
      r.byWallet.push({ wallet: w.name, staked, pending, lastSync: w.lastSync ?? null });
      rows.set(b.asset_id, r);
    }
    const tokens = [...rows.values()].map((r) => {
      const perYear = r.apr ? r.staked.mul(r.apr) : null;
      return { ...r, pendingValue: r.price ? r.pending.mul(r.price) : null, perDay: perYear ? perYear.div(365) : null, perMonth: perYear ? perYear.div(12) : null };
    }).sort((a, b) => (b.price ? b.staked.mul(b.price) : Dec.ZERO).cmp(a.price ? a.staked.mul(a.price) : Dec.ZERO));
    // Couverture : adresses qui stakent, début de leur historique visible, rewards estimés non datés
    const estimated = d.adjustments.filter((t) => t.type === "STAKING_REWARD" && t.source === "adjust");
    const coverage = [];
    for (const w of wallets.filter((x) => x.address && balances.some((b) => b.wallet_id === x.id && Dec.from(b.staked).isPos()))) {
      const first = all.filter((t) => t.walletId === w.id).map((t) => t.timestamp).sort()[0] ?? null;
      const est = estimated.filter((t) => t.walletId === w.id);
      const estByAsset = new Map<string, Dec>();
      for (const t of est) estByAsset.set(t.asset, (estByAsset.get(t.asset) ?? Dec.ZERO).add(t.quantity));
      if (!estByAsset.size) continue;
      coverage.push({
        wallet: w.name,
        network: w.network,
        firstVisible: first,
        estimated: [...estByAsset].map(([a, q]) => ({ symbol: d.symbols.get(a) ?? a.toUpperCase(), quantity: q, value: price(a) ? q.mul(price(a)!) : null })),
      });
    }
    const lastSync = wallets.map((w) => w.lastSync).filter(Boolean).sort().pop() ?? null;
    return { tokens, coverage, lastSync };
  }

  stakingIncome() {
    return this.memo(`stakingIncome`, () => this.stakingIncomeImpl());
  }

  /**
   * Token de staking liquide à taux de change (hATOM de Hydro) — PAS un vault : ce que valent tes
   * tokens en ATOM, ce qu'ils ont gagné depuis l'achat (hausse du taux), rendement annuel observé.
   */
  async lstPerformance(asset: string): Promise<{ symbol: string; underlying: string; underSymbol: string; rate: Dec; held: Dec; worth: Dec; gained: Dec; gainedPct: Dec | null; apr: Dec | null; since: string | null; contract: string; underPrice: Dec | null; /** durée couverte par les relevés du taux */ aprDays: number; /** qui émet ce token */ issuer: LstIssuer | null; name: string | null; /** dont bloqués dans l'engagement du créateur */ locked: Dec } | null> {
    const s = await this.settings();
    const raw = s[`vault_meta:${asset}`];
    if (!raw || !raw.includes('"kind":"lst"')) return null;
    const m = JSON.parse(raw) as VaultMeta;
    const d = await this.dashboard();
    const rate = Dec.from(m.underlyingPerShare);
    const held = d.report.positions.find((p) => p.asset === asset)?.quantity ?? Dec.ZERO;
    const txs = await this.activeTransactions();
    const gained = this.lstGrowth(asset, m.depositAsset, s, txs, 0, this.now(), rate);
    const worth = held.mul(rate);
    const base = worth.sub(gained);
    // rendement annuel observé : premier et dernier taux relevés, au moins 2 jours d'écart
    const pts = (JSON.parse(s[`lst_rates:${asset}`] ?? "[]") as [string, string][]);
    let apr: Dec | null = null, aprDays = 0;
    if (pts.length >= 2) {
      const [t0, r0] = pts[0]!, [t1, r1] = pts[pts.length - 1]!;
      const days = (Date.parse(t1) - Date.parse(t0)) / 86400_000;
      const g = Number(r1) / Number(r0);
      aprDays = Math.floor(days);
      if (days >= 2 && g > 0) apr = Dec.from((g ** (365 / days) - 1).toFixed(6));
    }
    const first = txs.filter((t) => t.counterAsset === asset || (t.asset === asset && t.type === "TRANSFER_IN")).map((t) => t.timestamp).sort()[0] ?? null;
    const wallets = new Set((await this.myWallets()).map((w) => w.id));
    const locked = Dec.sum(Object.entries(s).filter(([k, v]) => v && k.startsWith("lst_locked:") && wallets.has(k.slice(11))).flatMap(([, v]) => (JSON.parse(v!) as [string, string][]).filter(([a]) => a === asset).map(([, q]) => Dec.from(q))));
    const row = lstOfAsset(asset) ? (await this.repos.assets.all()).find((a) => a.id === asset) : undefined;
    return { issuer: lstOfAsset(asset)?.issuer ?? null, name: row ? simplifyTokenName(row).name : null, locked, aprDays, symbol: d.symbols.get(asset) ?? asset, underlying: m.depositAsset, underSymbol: d.symbols.get(m.depositAsset) ?? m.depositAsset.toUpperCase(), rate, held, worth, gained, gainedPct: base.isPos() ? gained.div(base) : null, apr, since: first, contract: m.contract, underPrice: d.prices.get(m.depositAsset)?.price ?? null };
  }

  /**
   * Un token et ses versions de staking liquide à taux de change (ATOM + hATOM), vus ENSEMBLE :
   * quantité en équivalent du token (hATOM × taux), coût, valeur et gain additionnés. Simple
   * addition des lignes du portefeuille (aucun calcul nouveau) ; null sans staking liquide détenu.
   */
  async lstCombined(underlying: string): Promise<{ symbol: string; quantity: Dec; cost: Dec; value: Dec | null; gain: Dec | null; gainPct: Dec | null; unitCost: Dec | null; parts: { asset: string; symbol: string; quantity: Dec; equivalent: Dec; rate: Dec | null; cost: Dec; value: Dec | null }[] } | null> {
    const s = await this.settings();
    const lsts = Object.keys(s).filter((k) => k.startsWith("vault_meta:") && (s[k] ?? "").includes('"kind":"lst"'))
      .map((k) => ({ asset: k.slice("vault_meta:".length), m: JSON.parse(s[k]!) as VaultMeta }))
      .filter((x) => x.m.depositAsset === underlying);
    if (!lsts.length) return null;
    const d = await this.dashboard();
    const pos = (a: string) => d.report.positions.find((p) => p.asset === a);
    const parts = [{ asset: underlying, rate: null as Dec | null }, ...lsts.map((x) => ({ asset: x.asset, rate: Dec.from(x.m.underlyingPerShare) }))]
      .map(({ asset, rate }) => {
        const p = pos(asset);
        const quantity = p?.quantity ?? Dec.ZERO;
        return { asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), quantity, equivalent: rate ? quantity.mul(rate) : quantity, rate, cost: p?.costBasis ?? Dec.ZERO, value: p?.currentValue ?? null };
      });
    if (!parts.slice(1).some((x) => x.quantity.isPos())) return null;
    const quantity = Dec.sum(parts.map((x) => x.equivalent));
    const cost = Dec.sum(parts.map((x) => x.cost));
    const value = parts.every((x) => x.value || x.quantity.isZero()) ? Dec.sum(parts.map((x) => x.value ?? Dec.ZERO)) : null;
    const gain = value ? value.sub(cost) : null;
    return { symbol: d.symbols.get(underlying) ?? underlying.toUpperCase(), quantity, cost, value, gain, gainPct: gain && cost.isPos() ? gain.div(cost) : null, unitCost: quantity.isPos() ? cost.div(quantity) : null, parts };
  }

  /** Nouveau token de staking liquide (usine Moonkitt) : symbole et nom exacts, lus une fois sur la blockchain. */
  private async nameLst(net: string, denom: string, assetId: string): Promise<void> {
    const l = lstOfAsset(assetId);
    if (!l || l.exact || (await this.settings())[`lst_named:${assetId}`]) return;
    for (const base of COSMOS_CHAINS[net]!.restEndpoints.slice(0, 4)) {
      const r = await this.deps.fetchFn(`${base}/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(denom)}`).catch(() => null);
      const m = r?.ok ? ((await r.json().catch(() => null)) as { metadata?: { symbol?: string; name?: string } } | null)?.metadata : null;
      if (!m?.symbol) continue;
      const prev = (await this.repos.assets.all()).find((a) => a.id === assetId);
      await this.repos.assets.upsert({ id: assetId, symbol: m.symbol.slice(0, 24), name: (m.name || m.symbol).slice(0, 60), network: prev?.network ?? net, contractAddress: prev?.contractAddress ?? null, coingeckoId: prev?.coingeckoId ?? null, decimals: prev?.decimals ?? 6 });
      await this.repos.settings.set(`lst_named:${assetId}`, "1");
      this.symCache = null;
      return;
    }
  }

  /**
   * Opérations de staking liquide lues par une version d'Orbit qui ne les connaissait pas (dépôt en parts de staking vu comme un
   * envoi et une réception, création d'un token vue comme un envoi…) : relues une fois, par leur hash. Tes corrections restent.
   */
  private async rereadLst(w: Wallet, c: CosmosConnector, ctx: import("../blockchain/common/connector").SyncContext): Promise<void> {
    const s = await this.settings(), key = `lst_reread_v1:${w.id}`, source = `sync:${w.network}`;
    if (w.network !== "cosmoshub" || s[key] === "1") return;
    await this.settled();
    await this.recLoad();
    const every = await this.repos.transactions.all(), orig = (t: Transaction) => this.recOrig![t.id] ?? t;
    const hit = (t: Transaction) => [t.asset, t.counterAsset].some((a) => a && lstOfAsset(a)) || MOONKITT_FACTORIES.some((f) => (t.notes ?? "").includes(f));
    const hashes = [...new Set(every.filter((t) => t.walletId === w.id && t.source === source && t.txHash && (hit(orig(t)) || hit(t))).map((t) => t.txHash!))];
    // Transaction dont une ligne porte une décision de ta part (correction, nature fiscale, prix, exclusion, suppression) ou vient
    // aussi d'un fichier : laissée telle quelle — ses lignes changeraient de sens sous ta décision.
    const decided = Object.keys(s).filter((k) => s[k] && !k.startsWith("absorbed:"));
    const free = hashes.filter((h) => !decided.some((k) => k.includes(`:${h}:`)) && !every.some((t) => t.txHash === h && (t.excluded || !t.source.startsWith("sync:"))));
    if (free.length) {
      const read = await c.readHashes(free, ctx), found = new Set(read.map((t) => t.txHash!)), stored = await this.repos.transactions.existingExternalIds(source);
      let changed = false;
      for (const h of found) {
        const now = read.filter((t) => t.txHash === h), absorbed = [...this.recDeleted!].filter((id) => id.includes(`:${h}:`));
        for (const id of absorbed) { await this.repos.transactions.restore(id); this.recDeleted!.delete(id); changed = true; }
        const old = (absorbed.length ? await this.repos.transactions.all() : every).filter((t) => t.txHash === h && t.walletId === w.id && t.source === source);
        const same = (t: Transaction) => old.find((x) => x.externalId === t.externalId);
        if (now.some((t) => !same(t) && stored.has(t.externalId!))) continue; // ligne que tu as supprimée
        for (const t of now) {
          await this.repos.assets.ensure(t.asset); if (t.counterAsset) await this.repos.assets.ensure(t.counterAsset);
          const o = same(t);
          if (o) await this.repos.transactions.update({ ...t, id: o.id }); else await this.repos.transactions.insertMany([t]);
        }
        for (const t of old) {
          delete this.recOrig![t.id];
          if (!now.some((x) => x.externalId === t.externalId)) await this.repos.transactions.softDelete(t.id); // en dernier : interrompue, la relecture recommence
        }
        changed = true;
      }
      if (changed) { await this.recSave(); this.changed(); await this.rebuildReconciliation(); }
      // introuvables sur ces serveurs : réessayées, cinq synchros au plus
      const tries = Number(/^try:(\d+)$/.exec(s[key] ?? "")?.[1] ?? 0) + 1;
      if (found.size < free.length && tries < 5) { await this.repos.settings.set(key, `try:${tries}`); return; }
    }
    await this.repos.settings.set(key, "1");
  }
  /** Tokens Moonkitt vus dans l'historique de ce wallet, et derniers montants bloqués lus : ce que la synchro doit redemander. */
  private async moonkittOf(w: Wallet, s: Record<string, string | undefined>): Promise<import("../blockchain/common/connector").SyncContext["moonkitt"]> {
    if (w.network !== "cosmoshub") return undefined;
    const locked = (() => { try { return JSON.parse(s[`lst_bonds:${w.id}`] || "{}") as Record<string, string>; } catch { return {}; } })();
    const mine = [...(await this.repos.assets.denoms(w.network))].filter(([d]) => moonkittDenom(d));
    if (!mine.length) return { seen: [], locked };
    const ids = new Set((await this.repos.transactions.all()).filter((t) => t.walletId === w.id).flatMap((t) => [t.asset, t.counterAsset]));
    return { seen: mine.filter(([, i]) => ids.has(i.assetId)).map(([d]) => d), locked };
  }

  /** Relevés du taux de change d'un token de staking liquide (hATOM) : un par heure au plus. */
  private async recordLstRate(assetId: string, at: string, rate: Dec): Promise<void> {
    const k = `lst_rates:${assetId}`;
    const list = JSON.parse((await this.settings())[k] ?? "[]") as [string, string][];
    const last = list.at(-1);
    if (last && Date.parse(at) - Date.parse(last[0]) < 3600_000) list[list.length - 1] = [at, rate.toString()];
    else list.push([at, rate.toString()]);
    await this.repos.settings.set(k, JSON.stringify(list.slice(-3000)));
  }

  private lstHistoryBusy = false;
  /**
   * Anciens taux des tokens de staking liquide du Hub détenus, lus une seule fois sur la blockchain (30 jours au plus), en
   * arrière-plan : rendement et projection sont connus tout de suite. Serveurs muets : nouvel essai une heure plus tard.
   */
  private async backfillLstRates(): Promise<void> {
    if (this.lstHistoryBusy) return;
    this.lstHistoryBusy = true;
    try {
      const s = await this.settings(), held = await this.heldShares();
      let n = 0;
      for (const id of held) {
        const raw = s[`vault_meta:${id}`], mark = s[`lst_history:${id}`];
        if (!raw || !lstOfAsset(id) || mark === "1" || this.now() - Number(mark || 0) < 3600_000) continue;
        const m = JSON.parse(raw) as VaultMeta, query = /^([a-z_]+) \(taux de change\)$/.exec(m.method)?.[1];
        if (m.kind !== "lst" || !m.contract || !query) continue;
        const first = Date.parse((JSON.parse(s[`lst_rates:${id}`] || "[]") as [string, string][])[0]?.[0] ?? m.at);
        const { points, done } = await pastRates(this.deps.fetchFn, m.contract, query, first);
        // même unité que le taux d'aujourd'hui, sinon rien n'est gardé
        const near = Number(points.at(-1)?.[1] ?? 0n) / 1e18 / Number(m.underlyingPerShare);
        if (points.length && near > 0.8 && near < 1.2) {
          // relu juste avant d'écrire : un relevé a pu s'ajouter pendant la lecture
          const now = JSON.parse((await this.settings())[`lst_rates:${id}`] || "[]") as [string, string][];
          await this.repos.settings.set(`lst_rates:${id}`, JSON.stringify([...points.map(([t, r]) => [t, Dec.fromRaw(r).toString()] as [string, string]), ...now].sort((a, b) => (a[0] < b[0] ? -1 : 1))));
          n++;
        }
        await this.repos.settings.set(`lst_history:${id}`, done ? "1" : String(this.now()));
      }
      if (n) this.changed();
    } finally { this.lstHistoryBusy = false; }
  }

  /**
   * Rewards d'un token de staking liquide à taux de change (hATOM) : le nombre de tokens ne bouge
   * pas, c'est leur valeur en ATOM qui grandit. Gain sur [from, to] = Σ solde détenu × hausse du taux,
   * d'un taux connu au suivant (relevés du contrat, et taux de chaque échange ATOM → hATOM).
   * Rien d'inventé : sans deux taux connus dans la période, 0.
   */
  private lstGrowth(assetId: string, depositAsset: string, s: Settings, txs: Transaction[], from: number, to: number, current: Dec): Dec {
    const pts: [number, Dec][] = (JSON.parse(s[`lst_rates:${assetId}`] ?? "[]") as [string, string][]).map(([t, r]) => [Date.parse(t), Dec.from(r)]);
    for (const t of txs) {
      if (t.type !== "SWAP" || !t.counterQuantity) continue;
      if (t.asset === depositAsset && t.counterAsset === assetId) pts.push([Date.parse(t.timestamp), Dec.from(t.quantity).div(Dec.from(t.counterQuantity))]);
      if (t.asset === assetId && t.counterAsset === depositAsset) pts.push([Date.parse(t.timestamp), Dec.from(t.counterQuantity).div(Dec.from(t.quantity))]);
    }
    pts.push([to, current]);
    pts.sort((a, b) => a[0] - b[0]);
    // point de départ : dernier taux connu avant le début de la période (sinon le premier dedans)
    let startIdx = 0;
    pts.forEach((p, i) => { if (p[0] <= from) startIdx = i; });
    const seg = pts.slice(startIdx).filter((p) => p[0] <= to);
    const mine = txs.filter((t) => t.asset === assetId || t.counterAsset === assetId || t.feeAsset === assetId).map((t) => {
      let q = Dec.ZERO;
      // engagé, débloqué, déplacé entre tes wallets : toujours à toi
      if (t.asset === assetId && !["DELEGATE", "UNDELEGATE", "REDELEGATE", "INTERNAL_TRANSFER"].includes(t.type)) q = ["TRANSFER_IN", "BUY", "STAKING_REWARD", "AIRDROP", "INCOME", "DEPOSIT"].includes(t.type) ? q.add(t.quantity) : q.sub(t.quantity);
      if (t.counterAsset === assetId && t.counterQuantity) q = q.add(t.counterQuantity);
      if (t.feeAsset === assetId && t.feeAmount) q = q.sub(t.feeAmount);
      return { at: Date.parse(t.timestamp), q };
    });
    const bal = (at: number) => { const q = Dec.sum(mine.filter((m) => m.at <= at).map((m) => m.q)); return q.isNeg() ? Dec.ZERO : q; };
    let gain = Dec.ZERO, peak = seg[0]?.[1] ?? current;
    for (let i = 1; i < seg.length; i++) {
      // le taux ne fait que monter (sauf slashing) : un échange payé un peu cher ne crée pas de « perte »
      const r = seg[i]![1];
      if (r.gt(peak)) { gain = gain.add(bal(Math.max(seg[i - 1]![0], from)).mul(r.sub(peak))); peak = r; }
    }
    return gain;
  }
  /** Relevé des rewards à réclamer, tous wallets confondus (pour « gagnés ce mois-ci »). */
  private async logPending(): Promise<void> {
    const pending = new Map<string, Dec>();
    for (const b of await this.myBalances()) { const q = Dec.from(b.pending_rewards || "0"); if (q.isPos()) pending.set(b.asset_id, (pending.get(b.asset_id) ?? Dec.ZERO).add(q)); }
    let log: PendingLog = [];
    try { log = JSON.parse((await this.repos.settings.all()).pending_log ?? "[]") as PendingLog; } catch { /* illisible : on repart */ }
    await this.repos.settings.set("pending_log", JSON.stringify(appendPendingLog(log, this.now(), pending)));
  }

  private async stakingIncomeImpl() {
    const [transactions, balances, d] = await Promise.all([this.activeTransactions(), this.myBalances(), this.dashboard()]);
    await this.screenFirst();
    const x = aggregateStakingIncome({ transactions, balances, now: this.now(), rebasing: REBASING });
    const { pendingQuantities, ...rest } = x;
    // tokens accumulés grâce au staking (ce que tu gardes vraiment : des tokens, pas des euros),
    // ce mois-ci et sur 12 mois glissants, triés par valeur à la réception
    const month = monthKey(this.now()), yearAgo = this.now() - 365 * 86400000;
    const tally = (keep: (t: Transaction) => boolean) => {
      const m = new Map<string, { quantity: Dec; value: Dec }>();
      for (const t of transactions) {
        if (t.type !== "STAKING_REWARD" || t.source === "adjust" || !keep(t)) continue;
        const e = m.get(t.asset) ?? { quantity: Dec.ZERO, value: Dec.ZERO };
        e.quantity = e.quantity.add(t.quantity); e.value = e.value.add(t.fiatValue ?? "0");
        m.set(t.asset, e);
      }
      // poussières (moins d'un centime, à la réception comme au cours du jour) : rien à montrer ;
      // un reward pas encore valorisé reste affiché s'il vaut quelque chose aujourd'hui
      const now = (asset: string, q: Dec) => { const p = d.prices.get(asset)?.price; return p ? q.mul(p) : Dec.ZERO; };
      return [...m].filter(([asset, e]) => e.value.gte("0.01") || now(asset, e.quantity).gte("0.01")).map(([asset, e]) => ({ asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), ...e })).sort((a, b) => b.value.cmp(a.value) || b.quantity.cmp(a.quantity));
    };
    await this.screenFirst();
    // tokens reçus mois par mois (quantités exactes, sans arrondi) : affichés au survol des barres
    const perMonth = new Map<string, Map<string, Dec>>();
    for (const t of transactions) {
      if (t.type !== "STAKING_REWARD" || t.source === "adjust") continue;
      const k = monthKey(t.timestamp);
      const m = perMonth.get(k) ?? new Map<string, Dec>();
      m.set(t.asset, (m.get(t.asset) ?? Dec.ZERO).add(t.quantity));
      perMonth.set(k, m);
    }
    const monthTokens = new Map([...perMonth].map(([k, m]) => [k, [...m].filter(([, q]) => q.isPos()).map(([asset, quantity]) => ({ asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), quantity, worth: (d.prices.get(asset)?.price ?? Dec.ZERO).mul(quantity) })).sort((a, b) => b.worth.cmp(a.worth) || b.quantity.cmp(a.quantity))]));
    // staking liquide à taux de change (hATOM) : gain du mois, en token sous-jacent
    const st = await this.settings();
    const monthFrom = monthStart(this.now()).getTime(); // 1er du mois, heure de Paris
    const lstThisMonth: { asset: string; symbol: string; quantity: Dec; underlying: string; underlyingSymbol: string; worth: Dec }[] = [];
    for (const [k, raw] of Object.entries(st)) {
      if (!k.startsWith("vault_meta:") || !raw?.includes('"kind":"lst"')) continue;
      const asset = k.slice(11), m = JSON.parse(raw) as VaultMeta;
      const q = this.lstGrowth(asset, m.depositAsset, st, transactions, monthFrom, this.now(), Dec.from(m.underlyingPerShare));
      if (!q.isPos()) continue;
      lstThisMonth.push({ asset, symbol: d.symbols.get(asset) ?? asset, quantity: q, underlying: m.depositAsset, underlyingSymbol: d.symbols.get(m.depositAsset) ?? m.depositAsset.toUpperCase(), worth: (d.prices.get(m.depositAsset)?.price ?? Dec.ZERO).mul(q) });
    }
    await this.screenFirst();
    // vue « gagnés » : chaque claim réparti sur les mois où il s'est accumulé
    const earned = await this.memo("tx:earned", async () => earnedByMonth(transactions));
    const seriesEarned = rest.series.map((p) => ({ month: p.month, value: earned.get(p.month)?.value ?? Dec.ZERO }));
    const monthTokensEarned = new Map([...earned].map(([k, e]) => [k, [...e.tokens].filter(([, q]) => q.isPos()).map(([asset, quantity]) => ({ asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), quantity: quantity.round(6) }))]));
    // Tokens gagnés en staking, mois par mois, d'après la chaîne : versés dans le mois + à réclamer à la
    // fin − à réclamer au début (relevé tenu à chaque synchro). Rien n'est réparti : un mois passé ne bouge plus.
    let pendingLog: PendingLog = [];
    try { pendingLog = JSON.parse(st.pending_log ?? "[]") as PendingLog; } catch { /* illisible */ }
    const pendingNow = new Map(pendingQuantities.map((p) => [p.asset, p.quantity]));
    const byMonth = stakingTokensByMonth({ transactions, log: pendingLog, pendingNow, now: this.now() });
    const priceOf = (asset: string) => d.prices.get(asset)?.price ?? Dec.ZERO;
    const tokensByMonth = new Map([...byMonth].map(([k, m]) => [k, [...m]
      .map(([asset, e]) => ({ asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), quantity: e.quantity.round(6), exact: e.exact, worth: priceOf(asset).mul(e.quantity) }))
      .filter((e) => e.worth.gte("0.01") || !priceOf(e.asset).isPos())
      .sort((p, q) => q.worth.cmp(p.worth))]));
    const earnedNow = tokensByMonth.get(month) ?? [];
    await this.screenFirst();
    // les plus gros versements de chaque mois (par token) : pour voir d'où vient un mois élevé
    const wname = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.name]));
    const bigClaims = new Map<string, { asset: string; quantity: Dec; timestamp: string; wallet: string }[]>();
    for (const t of transactions) {
      if (t.type !== "STAKING_REWARD" || t.source === "adjust") continue;
      const k = monthKey(t.timestamp);
      const l = bigClaims.get(k) ?? [];
      l.push({ asset: t.asset, quantity: Dec.from(t.quantity), timestamp: t.timestamp, wallet: (t.walletId ? wname.get(t.walletId) : undefined) ?? "" });
      bigClaims.set(k, l);
    }
    for (const [k, l] of bigClaims) bigClaims.set(k, l.sort((a, b) => b.quantity.cmp(a.quantity)).slice(0, 60));
    return {
      ...rest,
      earnedThisMonth: earnedNow,
      tokensByMonth,
      bigClaims,
      monthTokens,
      seriesEarned,
      monthTokensEarned,
      lstThisMonth,
      tokensThisMonth: tally((t) => monthKey(t.timestamp) === month),
      tokensYear: tally((t) => Date.parse(t.timestamp) >= yearAgo),
      pending: this.stakingSummary(d as never, balances).pending,
      pendingByAsset: pendingQuantities.map((p) => ({ ...p, symbol: d.symbols.get(p.asset) ?? p.asset.toUpperCase() })),
    };
  }


  async assetPriceHistory(assetId: string, range: Range, opts: { fetchMissing?: boolean } = { fetchMissing: true }): Promise<{ timestamp: string; price: Dec }[]> {
    const s = await this.settings();
    const now = new Date(this.now());
    let first: string | null = null;
    for (const t of await this.allTransactions()) if ((t.asset === assetId || t.counterAsset === assetId) && (!first || t.timestamp < first)) first = t.timestamp;
    const from = rangeStart(range, now, first) ?? now.toISOString();
    const pe = await this.priceEngine();
    const points = dailyPoints(from, now.toISOString());
    // affichage immédiat avec les cours déjà connus ; les cours manquants sont récupérés ensuite
    if (opts.fetchMissing) await pe.prefetch(points.filter((_, i) => i % 3 === 0).map((iso) => ({ assetId, iso }))).catch(orRecord("app.ts:820", undefined));
    const rows = await this.repos.prices.series(s.currency, from, assetId);
    const byDay = new Map<string, { timestamp: string; price: Dec }>();
    for (const r of rows) byDay.set(r.timestamp.slice(0, 10), { timestamp: r.timestamp, price: Dec.from(r.price) });
    return [...byDay.values()];
  }

  /** Enregistre un snapshot quotidien (appelé après chaque sync / ouverture). */
  async recordSnapshot(): Promise<void> {
    const { report } = await this.dashboard();
    const s = report.summary;
    const day = new Date(this.now()).toISOString().slice(0, 10) + "T23:59:59.999Z";
    const settings = await this.settings();
    await this.repos.snapshots.save({
      timestamp: day,
      currency: settings.currency,
      total_value: s.currentValue.toString(),
      invested_capital: s.netInvested.toString(),
      realized_pnl: s.realizedPnl.toString(),
      unrealized_pnl: s.unrealizedPnl.toString(),
      staking_value: s.staking.totalValueAtReceipt.toString(),
      complete: s.complete ? 1 : 0,
    });
  }

  // ─────────────────────────── Transactions ───────────────────────────

  async addTransaction(t: Omit<Transaction, "id" | "source" | "status"> & Partial<Pick<Transaction, "status">>): Promise<Transaction> {
    const tx: Transaction = { ...t, id: newId("tx"), source: "manual", status: t.status ?? "OK" };
    await this.repos.assets.ensure(tx.asset);
    if (tx.counterAsset) await this.repos.assets.ensure(tx.counterAsset);
    await this.repos.transactions.insertMany([tx]);
    this.changed();
    return tx;
  }

  /**
   * Correction manuelle (ex. reclasser un TRANSFER_IN « à vérifier », un envoi qui était un
   * échange). Retenue à part (`tx_override:<id>`) et réappliquée après chaque recalcul et
   * chaque synchro : ta correction a toujours le dernier mot.
   */
  async updateTransaction(tx: Transaction): Promise<void> {
    await this.repos.transactions.update(tx);
    if (tx.source !== "manual") {
      const keep: (keyof Transaction)[] = ["walletId", "timestamp", "type", "asset", "quantity", "priceAtTransaction", "fiatValue", "currency", "counterAsset", "counterQuantity", "counterWalletId", "feeAsset", "feeAmount", "feeValue", "costBasisOverride", "notes", "excluded", "status", "reviewReason"];
      await this.repos.settings.set(`tx_override:${tx.id}`, JSON.stringify(Object.fromEntries(keep.map((k) => [k, tx[k] ?? null]))));
    }
    this.changed();
  }

  /** Corrections manuelles réappliquées (après le recalcul des rapprochements). */
  private async applyTxOverrides() {
    const st = await this.settings();
    const keys = Object.keys(st).filter((k) => k.startsWith("tx_override:") && st[k]);
    if (!keys.length) return;
    const byId = new Map((await this.allTransactions()).map((t) => [t.id, t]));
    for (const k of keys) {
      const t = byId.get(k.slice(12));
      if (!t) continue;
      let o: Partial<Transaction>;
      try { o = JSON.parse(st[k]!) as Partial<Transaction>; } catch { continue; }
      if (Object.entries(o).every(([f, v]) => (t as unknown as Record<string, unknown>)[f] === v || ((t as unknown as Record<string, unknown>)[f] ?? null) === v)) continue;
      await this.repos.transactions.update({ ...t, ...o } as Transaction);
    }
    this.changed();
  }

  /** Supprime un doublon probable, seulement s'il en est encore un ; tout est ensuite rapproché de nouveau. */
  async deleteDuplicate(id: string): Promise<boolean> {
    if (!(await this.possibleDuplicates()).some((d) => d.duplicate.id === id)) return false;
    await this.deleteTransaction(id);
    await this.rebuildReconciliation();
    return true;
  }
  async deleteTransaction(id: string): Promise<void> {
    await this.repos.transactions.softDelete(id);
    this.changed();
  }

  // ─────────────────────────── Wallets ────────────────────────────────

  async addWallet(input: { name: string; network: string; address: string; isOwned?: boolean }): Promise<Wallet> {
    const address = input.address.trim();
    if (looksLikeSecret(address)) {
      throw new Error("Ceci ressemble à une phrase secrète ou une clé privée. PortfolioX n'a besoin que de l'adresse publique — ne partage jamais ta seed.");
    }
    if (input.network !== "manual") {
      // une chaîne retirée (arrêtée ou en échec) redevient active si tu rajoutes une adresse dessus
      if ((await this.settings())[`dead_chain:${input.network}`] === "1") {
        await this.repos.settings.set(`dead_chain:${input.network}`, "");
        await this.repos.settings.set(`dead_count:${input.network}`, "");
        await this.repos.settings.set(`user_retired:${input.network}`, "");
        this.settingsSnapshot = await this.settings();
      }
      const c = createConnector(input.network, this.deps.fetchFn);
      if (!c) throw new Error(`Réseau non supporté : ${input.network}`);
      if (!c.validateAddress(address)) {
        const guess = detectNetwork(address);
        const label = (n: string) => NETWORKS.find((x) => x.id === n)?.label ?? n;
        if (input.network === "bittensor") throw new Error("Adresse Bittensor invalide : elle commence par 5 et compte 48 caractères (copie-la depuis ton wallet).");
        if (guess && guess !== input.network) throw new Error(`Cette adresse appartient au réseau ${label(guess)}, pas ${label(input.network)}. Choisis « ${label(guess)} » dans la liste.`);
        throw new Error(`Adresse ${label(input.network)} invalide : vérifie qu'elle est complète (copie-la depuis Keplr avec le bouton « copier »).`);
      }
      // Déjà connue ? Si elle avait été archivée, on la réactive avec son historique.
      const known = await this.repos.wallets.findByAddress(input.network, address);
      if (known) {
        if (!known.archived) throw new Error(`Cette adresse est déjà enregistrée sous le nom « ${known.name} ».`);
        await this.repos.wallets.unarchive(known.id, input.name.trim() || known.name);
        this.changed();
        return { ...known, archived: undefined, name: input.name.trim() || known.name } as Wallet;
      }
    }
    const w: Wallet = {
      id: newId("w"),
      name: input.name.trim() || address.slice(0, 12),
      network: input.network,
      address: input.network === "manual" ? null : address,
      isOwned: input.isOwned ?? true,
      createdAt: new Date(this.now()).toISOString(),
      lastSync: null,
      syncCursor: null,
    };
    if (COMPUTED_NETWORKS.has(input.network)) await this.repos.settings.set(`exchange_active:${w.id}`, "1");
    await this.repos.wallets.insert(w);
    this.changed();
    if (w.address) await this.mergeImportedAccountsInto(w).catch(orRecord("app.ts:910", 0));
    return w;
  }

  /**
   * Un compte importé (export Ledger Live) correspond à cette adresse : ses
   * transactions sont rattachées à l'adresse et le wallet importé est retiré.
   * L'ordre « import puis adresse » ou « adresse puis import » n'a plus d'importance.
   */
  private async mergeImportedAccountsInto(target: Wallet): Promise<number> {
    const s = await this.settings();
    const addr = (target.address ?? "").toLowerCase();
    let n = 0;
    for (const w of await this.repos.wallets.all()) {
      if (w.id === target.id || w.address || (s[`ledger_account:${w.id}`] ?? "").toLowerCase() !== addr) continue;
      await this.moveWalletInto(w.id, target.id);
      n++;
    }
    return n;
  }

  /** Rattache toutes les transactions d'un wallet à un autre (doublons exacts retirés), puis le retire. */
  private async moveWalletInto(fromId: string, toId: string): Promise<void> {
    const all = await this.activeTransactions();
    const onTarget = new Set(all.filter((t) => t.walletId === toId && t.txHash).map((t) => `${t.txHash!.toLowerCase()}|${t.type}|${t.asset}`));
    for (const t of all.filter((x) => x.walletId === fromId || x.counterWalletId === fromId)) {
      if (t.walletId === fromId && t.txHash && onTarget.has(`${t.txHash.toLowerCase()}|${t.type}|${t.asset}`)) { await this.repos.transactions.softDelete(t.id); continue; }
      await this.repos.transactions.update({ ...t, walletId: t.walletId === fromId ? toId : t.walletId, counterWalletId: t.counterWalletId === fromId ? toId : t.counterWalletId });
    }
    await this.repos.wallets.archive(fromId);
    this.changed();
  }

  /**
   * Wallets en double : même adresse sur le même réseau ; deux wallets d'import de même
   * nom aux transactions communes ; ou un wallet dont (presque) toutes les transactions
   * existent déjà dans un autre. Pour chaque paire : le wallet à garder (le plus ancien
   * avec une adresse, sinon le plus fourni) et le doublon.
   */
  async findDuplicateWallets() { await this.settled(); return this.memo("tx:duplicates", () => this.duplicateWalletsImpl()); }
  private async duplicateWalletsImpl(): Promise<{ keep: { id: string; name: string }; dup: { id: string; name: string }; reason: string; shared: number; onlyInDup: number }[]> {
    const wallets = await this.repos.wallets.all();
    const act = await this.activeTransactions();
    const keyOf = (t: Transaction) => (t.txHash ? `h:${t.txHash.toUpperCase()}|${t.type}|${t.asset}` : t.externalId ? `e:${t.source}|${t.externalId}` : null);
    const sets = new Map<string, Set<string>>();
    for (const w of wallets) sets.set(w.id, new Set());
    for (const t of act) { const own = t.walletId ? sets.get(t.walletId) : undefined, k = own && keyOf(t); if (k) own!.add(k); }
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const out: { keep: { id: string; name: string }; dup: { id: string; name: string }; reason: string; shared: number; onlyInDup: number }[] = [];
    const used = new Set<string>();
    for (let i = 0; i < wallets.length; i++) for (let j = i + 1; j < wallets.length; j++) {
      const a = wallets[i]!, b = wallets[j]!;
      if (used.has(a.id) || used.has(b.id)) continue;
      const A = sets.get(a.id)!, B = sets.get(b.id)!;
      const shared = [...A].filter((k) => B.has(k)).length;
      let reason: string | null = null;
      if (a.address && b.address && a.network === b.network && a.address.toLowerCase() === b.address.toLowerCase()) reason = "même adresse ajoutée deux fois";
      else if (!a.address && !b.address && norm(a.name) === norm(b.name) && shared >= 3) reason = "deux wallets d'import identiques";
      else {
        const small = Math.min(A.size, B.size);
        if (small >= 3 && shared >= Math.ceil(small * 0.8) && (!a.address || !b.address || a.network === b.network)) reason = "presque toutes ses transactions existent déjà dans l'autre";
      }
      if (!reason) continue;
      // à garder : celui qui a une adresse (suivi sur la blockchain), sinon le plus fourni, sinon le plus ancien
      const score = (w: Wallet) => (w.address ? 1e9 : 0) + (sets.get(w.id)!.size) * 1000 - Date.parse(w.createdAt) / 1e12;
      const [keep, dup] = score(a) >= score(b) ? [a, b] : [b, a];
      out.push({ keep: { id: keep.id, name: keep.name }, dup: { id: dup.id, name: dup.name }, reason, shared, onlyInDup: [...sets.get(dup.id)!].filter((k) => !sets.get(keep.id)!.has(k)).length });
      used.add(dup.id);
    }
    return out;
  }

  /** Régularise un doublon : ses transactions propres passent au wallet gardé, puis il est supprimé. */
  async resolveDuplicateWallet(dupId: string, keepId: string): Promise<void> {
    await this.moveWalletInto(dupId, keepId);
    await this.repos.wallets.delete(dupId);
    const s = await this.settings();
    for (const k of Object.keys(s)) if (k.endsWith(`:${dupId}`)) await this.repos.settings.set(k, "");
    this.changed();
    await this.rebuildReconciliation().catch(orRecord("app.ts:987", 0));
  }

  /**
   * Rattache des transactions « sans wallet » (import MoonPay, saisies…) à un wallet ou compte,
   * existant ou créé pour l'occasion. Les transferts sans wallet d'origine (dépôts d'exchange
   * venus d'une adresse inconnue) ne bougent pas : ils ne sont pas des opérations de ce compte.
   */
  async attachTransactions(ids: string[], target: { walletId: string } | { newAccount: string }): Promise<number> {
    const walletId = "walletId" in target ? target.walletId : (await this.addWallet({ name: target.newAccount, network: "manual", address: "" })).id;
    if ("newAccount" in target) await this.repos.settings.set(`exchange_active:${walletId}`, "1");
    const set = new Set(ids);
    let n = 0;
    for (const t of await this.allTransactions()) {
      if (!set.has(t.id) || t.walletId || t.type === "INTERNAL_TRANSFER") continue;
      await this.repos.transactions.update({ ...t, walletId });
      n++;
    }
    this.changed();
    await this.rebuildReconciliation();
    return n;
  }

  // ─────────────── Groupes de wallets et comptes clôturés (affichage) ───────────────
  /** Contenu lu des wallets suivis qui ne sont pas à toi (jamais dans tes calculs) : pour l'afficher seulement. */
  async foreignHoldings(): Promise<{ walletId: string; asset: string; quantity: Dec; price: Dec | null }[]> {
    const foreign = await this.foreignWallets();
    if (!foreign.size) return [];
    const d = await this.dashboard();
    return (await this.repos.balances.all()).filter((b) => foreign.has(b.wallet_id) && aaveOfAsset(b.asset_id)?.kind !== "debt" && !isNolusDebt(b.asset_id))
      .map((b) => ({ walletId: b.wallet_id, asset: b.asset_id, quantity: Dec.from(b.liquid).add(b.staked).add(b.unbonding), price: d.prices.get(b.asset_id)?.price ?? null }));
  }
  /** Un feuillet du Dashboard : valeur, dettes, coût et gain en cours de ces seuls wallets. */
  async sheetReport(walletIds: readonly string[]) {
    const ids = new Set(walletIds), [d, facts, s, all, hidden] = await Promise.all([this.dashboard(), this.txFacts(), this.settings(), this.repos.balances.all(), this.hiddenAssets()]);
    const x = sheetPositions(d.report.positions, (id) => ids.has(id), (await this.foreignHoldings()).filter((h) => ids.has(h.walletId) && !hidden.has(h.asset)));
    const debts = this.debtsOf(all.filter((b) => ids.has(b.wallet_id)), facts.loans.filter((t) => t.walletId && ids.has(t.walletId)), new Map([...d.prices].map(([k, v]) => [k, v?.price ?? null])), s);
    const debt = Dec.sum(debts.map((y) => y.value ?? Dec.ZERO));
    let change24 = Dec.ZERO;
    for (const r of x.rows) { const ch = d.prices.get(r.asset)?.change24h; if (ch && r.value?.isPos()) change24 = change24.add(r.value.mul(ch).div(Dec.from(100).add(ch))); }
    return { ...x, debt, net: x.value.sub(debt), change24, symbols: d.symbols };
  }
  /**
   * Feuillets : ton tri à toi, indépendant des groupes (réglage `wallet_sheets`, dans l'ordre affiché). `groups` : groupes entiers
   * (`__none__` = sans groupe), wallets futurs compris ; `wallets` : ajoutés un par un ; `except` : exclus d'un groupe coché.
   */
  async walletSheets(): Promise<WalletSheet[]> { return readSheets((await this.settings()).wallet_sheets); }
  async saveWalletSheets(list: readonly WalletSheet[]): Promise<void> { await this.setSetting("wallet_sheets", JSON.stringify(list)); }

  /** Groupes de wallets (nom libre) et appartenance : réglage `wallet_groups`. */
  async walletGroups(): Promise<{ groups: { id: string; name: string }[]; of: Record<string, string> }> {
    try { const g = JSON.parse((await this.settings()).wallet_groups || "{}"); return { groups: g.groups ?? [], of: g.of ?? {} }; } catch { return { groups: [], of: {} }; }
  }
  private async saveGroups(g: { groups: { id: string; name: string }[]; of: Record<string, string> }) {
    // un groupe vide disparaît
    const used = new Set(Object.values(g.of));
    await this.setSetting("wallet_groups", JSON.stringify({ groups: g.groups.filter((x) => used.has(x.id)), of: g.of }));
  }
  /** Range un wallet dans un groupe existant, un nouveau groupe (nom), ou aucun (null). */
  async setWalletGroup(walletId: string, group: { id: string } | { name: string } | null): Promise<void> {
    await this.setWalletsGroup([walletId], group);
  }
  /** Même chose pour plusieurs wallets, en un seul enregistrement. */
  async setWalletsGroup(walletIds: string[], group: { id: string } | { name: string } | null): Promise<void> {
    const g = await this.walletGroups();
    const put = (id: string) => { for (const w of walletIds) g.of[w] = id; };
    if (!group) for (const w of walletIds) delete g.of[w];
    else if ("id" in group) put(group.id);
    else {
      const name = group.name.trim();
      if (!name) return;
      const found = g.groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
      const id = found?.id ?? `g${Date.now().toString(36)}`;
      if (!found) g.groups.push({ id, name });
      put(id);
    }
    await this.saveGroups(g);
  }
  async renameWalletGroup(id: string, name: string): Promise<void> {
    const g = await this.walletGroups();
    const x = g.groups.find((y) => y.id === id);
    if (x && name.trim()) x.name = name.trim();
    await this.saveGroups(g);
  }
  /** Défait un groupe : ses wallets redeviennent « sans groupe ». */
  async deleteWalletGroup(id: string): Promise<void> {
    const g = await this.walletGroups();
    for (const [w, gid] of Object.entries(g.of)) if (gid === id) delete g.of[w];
    await this.saveGroups(g);
  }
  /** Place un groupe devant un autre (null = après tous les autres). */
  async placeWalletGroup(id: string, before: string | null): Promise<void> {
    const g = await this.walletGroups();
    const x = g.groups.find((y) => y.id === id);
    if (!x || before === id) return;
    g.groups = g.groups.filter((y) => y.id !== id);
    const at = before ? g.groups.findIndex((y) => y.id === before) : -1;
    g.groups.splice(at < 0 ? g.groups.length : at, 0, x);
    await this.saveGroups(g);
  }
  async moveWalletGroup(id: string, d: -1 | 1): Promise<void> {
    const g = await this.walletGroups();
    const i = g.groups.findIndex((x) => x.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= g.groups.length) return;
    [g.groups[i], g.groups[j]] = [g.groups[j]!, g.groups[i]!];
    await this.saveGroups(g);
  }
  /**
   * Compte clôturé (ex. Binance fermé) : date retenue (`wallet_closed:<id>`), plus synchronisé ;
   * un compte d'exchange clôturé ne compte plus dans ta valeur (inactif). `null` = rouvert.
   */
  async setWalletClosed(walletId: string, isoDate: string | null): Promise<void> {
    await this.repos.settings.set(`wallet_closed:${walletId}`, isoDate ?? "");
    const w = (await this.repos.wallets.all()).find((x) => x.id === walletId);
    if (w && !w.address) await this.repos.settings.set(`exchange_active:${walletId}`, isoDate ? "" : "1");
    this.changed();
  }

  async renameWallet(id: string, name: string, isOwned: boolean) {
    const before = (await this.repos.wallets.all()).find((w) => w.id === id)?.isOwned;
    await this.repos.wallets.rename(id, name, isOwned);
    this.changed();
    // à toi ou non : les transferts entre wallets sont relus avec la nouvelle réponse
    if ((before !== false) !== isOwned) await this.rebuildReconciliation();
  }

  /**
   * Resynchronise un wallet depuis zéro : ses transactions synchronisées sont
   * supprimées puis re-téléchargées avec les règles d'identification actuelles
   * (corrige d'anciens tokens mal identifiés, ex. spam « uatom » compté comme ATOM).
   * Les imports (Binance, tableur) et les saisies manuelles ne sont pas touchés.
   */
  async resyncFromScratch(walletId: string, onProgress?: (m: string) => void) {
    await this.repos.assets.clearDenoms();
    // même chemin que la correction automatique : on ne supprime rien avant d'avoir
    // re-téléchargé, et ce que les serveurs n'ont plus est conservé (voir syncWalletInner)
    await this.repos.settings.set(`resync_needed:${walletId}`, "1");
    const r = await this.syncWallet(walletId, onProgress);
    const removed = this.lastWipe.get(walletId) ?? 0;
    this.lastWipe.delete(walletId);
    return { removed, ...r };
  }
  /**
   * Restake automatique (REStake & co) : l'adresse a autorisé un robot (authz) à
   * déléguer à sa place. Lu sur la blockchain : autorisations données par l'adresse ;
   * actif = autorisation de délégation non expirée. Mémorisé dans `restake:<wallet>`.
   */
  async readRestake(walletId: string, address: string, endpoints: string[]): Promise<RestakeInfo | null> {
    for (const ep of endpoints.slice(0, 3)) {
      try {
        const res = await Promise.race([
          this.deps.fetchFn(`${ep.replace(/\/$/, "")}/cosmos/authz/v1beta1/grants/granter/${address}?pagination.limit=200`),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error("délai dépassé")), 8000)),
        ]);
        if (!res.ok) continue;
        const j = (await res.json()) as { grants?: { grantee?: string; expiration?: string | null; authorization?: { "@type"?: string; msg?: string; authorization_type?: string; allow_list?: { address?: string[] } } }[] };
        const now = this.now();
        const delegate = (j.grants ?? []).filter((g) => {
          const a = g.authorization ?? {};
          const isDelegate = (a["@type"] ?? "").endsWith("StakeAuthorization") ? a.authorization_type === "AUTHORIZATION_TYPE_DELEGATE" || a.authorization_type === "1" : a.msg === "/cosmos.staking.v1beta1.MsgDelegate";
          return isDelegate && (!g.expiration || Date.parse(g.expiration) > now);
        });
        // une autorisation ne sert qu'envers un validateur où tu es encore délégué : vers un autre
        // (ex. ancienne autorisation restée après un changement de validateur), elle dort
        let delegated: Set<string> | null = null;
        try {
          const dr = await Promise.race([this.deps.fetchFn(`${ep.replace(/\/$/, "")}/cosmos/staking/v1beta1/delegations/${address}?pagination.limit=200`), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("délai")), 8000))]);
          if (dr.ok) delegated = new Set((((await dr.json()) as { delegation_responses?: { delegation?: { validator_address?: string }; balance?: { amount?: string } }[] }).delegation_responses ?? [])
            .filter((x) => Number(x.balance?.amount ?? "0") > 0).map((x) => x.delegation?.validator_address ?? ""));
        } catch { delegated = null; }
        const dormant = delegated ? delegate.filter((g) => { const allow = g.authorization?.allow_list?.address; return !!allow?.length && !allow.some((v) => delegated!.has(v)); }) : [];
        delegate.splice(0, delegate.length, ...delegate.filter((g) => !dormant.includes(g)));
        const until = delegate.map((g) => g.expiration).filter(Boolean).sort().pop() ?? null;
        // détail par autorisation : validateur concerné (nom lu sur la chaîne) et date de fin
        const monikers = new Map<string, string>();
        await Promise.all([...new Set(delegate.flatMap((g) => g.authorization?.allow_list?.address ?? []))].map(async (v) => {
          try {
            const r = await Promise.race([this.deps.fetchFn(`${ep.replace(/\/$/, "")}/cosmos/staking/v1beta1/validators/${v}`), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("délai")), 5000))]);
            if (r.ok) { const m = ((await r.json()) as { validator?: { description?: { moniker?: string } } }).validator?.description?.moniker; if (m) monikers.set(v, m.trim()); }
          } catch { /* nom facultatif */ }
        }));
        const grants = delegate.map((g) => ({ grantee: g.grantee ?? "", until: g.expiration ?? null, validators: (g.authorization?.allow_list?.address ?? []).map((v) => monikers.get(v) ?? `${v.slice(0, 14)}…${v.slice(-4)}`) }));
        const info: RestakeInfo = { on: delegate.length > 0, until: delegate.some((g) => !g.expiration) ? null : until, grantees: [...new Set(delegate.map((g) => g.grantee ?? ""))].filter(Boolean), grants, dormant: dormant.length, at: now };
        await this.repos.settings.set(`restake:${walletId}`, JSON.stringify(info));
        this.changed();
        return info;
      } catch { /* nœud suivant */ }
    }
    return null;
  }

  /** Restake automatique connu, par wallet. */
  /**
   * Rendement du staking tel que l'affichent REStake et les wallets (paramètres lus sur la
   * chaîne, commission de TES validateurs), par token staké. APY réinvesti chaque jour si
   * REStake est actif sur l'un de tes wallets de ce réseau, sinon APR. Mémorisé 12 h.
   */
  async networkApy(force = false): Promise<Map<string, NetworkApy & { network: string; compounded: boolean }>> {
    const [wallets, balances, st, restake] = await Promise.all([this.repos.wallets.all(), this.myBalances(), this.settings(), this.restakeByWallet()]);
    const out = new Map<string, NetworkApy & { network: string; compounded: boolean }>();
    const nets = new Map<string, { asset: string; addrs: string[]; compounded: boolean }>();
    for (const b of balances) {
      if (!Dec.from(b.staked || "0").isPos()) continue;
      const w = wallets.find((x) => x.id === b.wallet_id);
      const chain = w && COSMOS_CHAINS[w.network];
      if (!w?.address || !chain) continue;
      const e = nets.get(w.network) ?? { asset: b.asset_id, addrs: [], compounded: false };
      if (!e.addrs.includes(w.address)) e.addrs.push(w.address);
      if (restake.get(w.id)?.on) e.compounded = true;
      nets.set(w.network, e);
    }
    await Promise.all([...nets].map(async ([net, e]) => {
      const key = `net_apy:${net}`;
      let cached: (NetworkApy & { at: number }) | null = null;
      try { cached = JSON.parse(st[key] ?? "null") as (NetworkApy & { at: number }) | null; } catch { cached = null; }
      let r: NetworkApy | null = cached && !force && this.now() - cached.at < 12 * 3600000 ? cached : null;
      if (!r) {
        let eps: string[] = [];
        try { eps = (JSON.parse(st[`node_rank:${net}`] ?? "null") as { endpoints?: string[] } | null)?.endpoints ?? []; } catch { eps = []; }
        // état présent : les serveurs ordinaires suffisent, l'archive seulement en dernier
        eps = ordinaryFirst([...eps, ...COSMOS_CHAINS[net]!.restEndpoints], net);
        r = await readNetworkApy(this.deps.fetchFn, eps, COSMOS_CHAINS[net]!.nativeDenom, e.addrs, { compoundsPerYear: 365 }).catch(() => null);
        if (r) await this.repos.settings.set(key, JSON.stringify({ ...r, at: this.now() }));
        else if (cached) r = cached; // chaîne injoignable : dernière valeur connue
      }
      if (r) out.set(e.asset, { ...r, network: net, compounded: e.compounded });
    }));
    return out;
  }

  /**
   * Données de la projection d'un token (page du token) : quantité détenue, part stakée,
   * rendement (lu sur la chaîne, sinon mesuré sur tes rewards) et réinvestissement (REStake).
   */
  async projectionInputs(asset: string, /** un feuillet : ces seuls wallets, coût au prorata */ walletIds?: readonly string[]): Promise<{ quantity: Dec; staked: Dec; price: Dec | null; apr: number | null; source: "chain" | "protocol" | "measured" | null; compound: boolean; averageCost: Dec | null;
    /** prix payé, et tokens détenus dont le coût est connu (les autres n'entrent pas dans le prix de revient) */
    costBasis: Dec; known: Dec;
    /** tout le solde rapporte (stETH) : un achat rapporte aussi, sans rien faire */
    rebasing?: boolean;
    /** staking liquide à taux de change : valeur en token sous-jacent, rendement observé sur `days` jours (null : trop peu de relevés) */
    growth?: { symbol: string; worth: Dec; price: Dec | null; apr: number | null; days: number };
    /** le token prend de la valeur par rapport à son sous-jacent, mais Orbit ne connaît pas son taux */
    unknownGrowth?: boolean }> {
    const [d, missing, balances, inc, net] = await Promise.all([this.dashboard(), this.missingCost(), this.myBalances(), this.stakingIncome(), this.networkApy().catch(() => new Map<string, NetworkApy & { network: string; compounded: boolean }>())]);
    const p = d.report.positions.find((x) => x.asset === asset);
    const all = p?.quantity.isPos() ? p.quantity : Dec.ZERO, only = walletIds && new Set(walletIds);
    const quantity = only ? Dec.max(Dec.sum((p?.byWallet ?? []).filter((w) => only.has(w.walletId)).map((w) => w.quantity)), Dec.ZERO) : all;
    const share = (x: Dec) => (only && all.isPos() ? x.mul(quantity).div(all) : x);
    const costBasis = share(p?.costBasis ?? Dec.ZERO), known = share(Dec.max(all.sub(missing.get(asset) ?? Dec.ZERO), Dec.ZERO)), averageCost = known.isPos() ? costBasis.div(known) : null;
    const cost = { costBasis, known, averageCost };
    let staked = Dec.ZERO;
    for (const b of balances) if (b.asset_id === asset && (!only || only.has(b.wallet_id))) staked = staked.add(Dec.from(b.staked || "0"));
    const n = net.get(asset);
    const measured = inc.perAsset.find((r) => r.asset === asset)?.apr ?? null;
    // stETH : tout le solde rapporte (rebase quotidien, qui se capitalise), au rendement de Lido
    if (REBASING.has(asset)) {
      const lido = asset === "steth" ? await this.lidoApr() : null;
      // sinon : mesuré sur tes rebases des 365 derniers jours (rewards ÷ quantité détenue)
      let mine: number | null = null;
      if (lido == null && all.isPos()) {
        const since = new Date(this.now() - 365 * 86400_000).toISOString();
        let got = Dec.ZERO;
        for (const t of await this.activeTransactions()) if (t.asset === asset && t.type === "STAKING_REWARD" && t.timestamp >= since) got = got.add(Dec.from(t.quantity));
        const r = got.div(all.sub(got).isPos() ? all.sub(got) : all).toNumber();
        if (r > 0.005 && r < 0.2) mine = r; // hors de cette plage : historique incomplet, pas une mesure
      }
      const apr = lido ?? mine ?? (measured && measured.isPos() ? measured.toNumber() : null);
      return { quantity, staked: quantity, price: d.prices.get(asset)?.price ?? null, apr, source: lido != null ? "protocol" : apr != null ? "measured" : null, compound: true, rebasing: true, ...cost };
    }
    const lst = await this.lstPerformance(asset);
    if (lst) return { quantity, staked: Dec.ZERO, price: d.prices.get(asset)?.price ?? null, apr: null, source: null, compound: true, ...cost,
      growth: { symbol: lst.underSymbol, worth: quantity.mul(lst.rate), price: lst.underPrice, apr: lst.aprDays >= MIN_GROWTH_DAYS && lst.apr ? lst.apr.toNumber() : null, days: lst.aprDays } };
    const unknownGrowth = (LIQUID_STAKING.has(asset) || !!(await this.settings())[`vault_meta:${asset}`]) && !staked.isPos();
    const apr = n && n.apr > 0 ? n.apr : measured && measured.isPos() ? measured.toNumber() : null;
    return { unknownGrowth, quantity, staked, price: d.prices.get(asset)?.price ?? null, apr, source: n && n.apr > 0 ? "chain" : apr != null ? "measured" : null, compound: !!n?.compounded || asset === "sol" /* Solana : rewards ajoutés au stake, ils produisent aussitôt */, ...cost };
  }

  /**
   * Rebases quotidiens de stETH (événement TokenRebased du contrat, lu sur Blockscout, gratuit) :
   * date et facteur de croissance du solde de chaque détenteur. Mémorisés, complétés au plus
   * toutes les 12 h. Disponibles depuis Lido V2 (mai 2023).
   */
  async lidoRebases(): Promise<{ t: number; g: Dec }[]> {
    const STETH = "0xae7ab96520de3a18e5e111b5eaab095312d7fe84";
    const TOPIC = "0xff08c3ef606d198e316ef5b822193c489965899eb4e3c248cea1a4626c3eda50"; // TokenRebased
    let cache: { at: number; last: number; list: [number, string][] } = { at: 0, last: 17_000_000, list: [] };
    try { cache = JSON.parse((await this.settings()).lido_rebases ?? "null") ?? cache; } catch { /* vide */ }
    if (this.now() - cache.at > 12 * 3600_000) {
      try {
        for (let page = 0; page < 10; page++) {
          let rows: { timeStamp: string; blockNumber: string; data: string }[] | null = null;
          // Blockscout refuse les lectures sans clé : Routescan (gratuit) prend le relais
          for (const base of ["https://eth.blockscout.com/api", "https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api"]) {
            const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 20_000);
            const r = await this.deps.fetchFn(`${base}?module=logs&action=getLogs&address=${STETH}&topic0=${TOPIC}&fromBlock=${cache.last + 1}&toBlock=${base.includes("routescan") ? 999999999 : "latest"}`, { signal: ctrl.signal } as never).catch(() => null).finally(() => clearTimeout(tm));
            const j = r?.ok ? ((await r.json().catch(() => null)) as { result?: typeof rows | string } | null) : null;
            if (Array.isArray(j?.result)) { rows = j!.result; break; }
          }
          if (!rows) throw new Error("rebases du stETH illisibles pour le moment"); // retenté à la prochaine synchro, pas dans 12 h
          for (const x of rows) {
            const w = (x.data.slice(2).match(/.{64}/g) ?? []).map((h) => BigInt("0x" + h));
            if (w.length < 5 || !w[1] || !w[2] || !w[3] || !w[4]) continue;
            // croissance = (éther / parts) après ÷ avant
            const g = Dec.from(w[4]! * w[1]!).div(Dec.from(w[3]! * w[2]!));
            cache.list.push([Number(BigInt(x.timeStamp)), g.toString()]);
            cache.last = Math.max(cache.last, Number(BigInt(x.blockNumber)));
          }
          if (rows.length < 1000) break;
        }
        cache.at = this.now();
        await this.repos.settings.set("lido_rebases", JSON.stringify(cache));
      } catch (e) { recordError("app.ts:lidoRebases", e); }
    }
    return cache.list.map(([t, g]) => ({ t: t * 1000, g: Dec.from(g) }));
  }

  /**
   * Rewards de stETH DATÉS (au lieu d'un rendement estimé d'un bloc) : pour chaque wallet,
   * son solde de stETH jour par jour (d'après ses mouvements) × la croissance de chaque rebase.
   * Regroupés par mois (une ligne par mois, datée du dernier rebase du mois), enregistrés comme
   * de vrais revenus de staking — Performance, Fiscalité et rendement les voient.
   */
  async syncLidoRewards(): Promise<number> {
    const wallets = (await this.repos.wallets.all()).filter((w) => w.network === "ethereum" && w.address);
    if (!wallets.length) return 0;
    const all = await this.allTransactions();
    const steth = all.filter((t) => t.asset === "steth" || t.counterAsset === "steth");
    if (!steth.some((t) => t.source !== "lido:rebase")) return 0;
    const rebases = await this.lidoRebases();
    if (!rebases.length) return 0;
    const s = await this.settings();
    let changed = 0;
    for (const w of wallets) {
      // mouvements de stETH de ce wallet (hors rewards Lido déjà calculés)
      const moves: { t: number; q: Dec }[] = [];
      for (const t of steth) {
        if (t.source === "lido:rebase" || t.excluded) continue;
        const ms = Date.parse(t.timestamp), q = Dec.from(t.quantity || "0");
        if (t.asset === "steth" && t.walletId === w.id) {
          if (["TRANSFER_IN", "DEPOSIT", "BUY", "STAKING_REWARD", "AIRDROP"].includes(t.type)) moves.push({ t: ms, q });
          else if (["TRANSFER_OUT", "WITHDRAWAL", "SELL", "FEE", "SWAP", "INTERNAL_TRANSFER"].includes(t.type)) moves.push({ t: ms, q: q.neg() });
        }
        if (t.type === "INTERNAL_TRANSFER" && t.asset === "steth" && t.counterWalletId === w.id) moves.push({ t: ms, q });
        if (t.type === "SWAP" && t.counterAsset === "steth" && (t.counterWalletId ?? t.walletId) === w.id) moves.push({ t: ms, q: Dec.from(t.counterQuantity || "0") });
      }
      const old = all.filter((t) => t.source === "lido:rebase" && t.walletId === w.id);
      if (!moves.length) continue;
      moves.sort((a, b) => a.t - b.t);
      const byMonth = new Map<string, { q: Dec; t: number }>();
      let bal = Dec.ZERO, k = 0;
      for (const r of rebases) {
        while (k < moves.length && moves[k]!.t <= r.t) bal = bal.add(moves[k++]!.q);
        if (!bal.isPos()) continue;
        const reward = bal.mul(r.g.sub(1));
        if (!reward.isPos()) continue;
        bal = bal.add(reward);
        const m = new Date(r.t).toISOString().slice(0, 7);
        const e = byMonth.get(m) ?? { q: Dec.ZERO, t: r.t };
        e.q = e.q.add(reward); e.t = r.t;
        byMonth.set(m, e);
      }
      const fresh: Transaction[] = [];
      for (const [m, e] of byMonth) {
        const id = `lido:${w.id}:${m}`;
        const prev = old.find((t) => t.id === id);
        const tx: Transaction = { id, walletId: w.id, timestamp: new Date(e.t).toISOString(), currency: s.currency as FiatCurrency, source: "lido:rebase", externalId: id, txHash: null, status: "OK", type: "STAKING_REWARD", asset: "steth", quantity: e.q.toString(), notes: `Rendement Lido de ${m} : rebases quotidiens du stETH, lus sur la blockchain` };
        if (!prev) fresh.push(tx);
        else if (prev.quantity !== tx.quantity || prev.timestamp !== tx.timestamp) { await this.repos.transactions.update({ ...prev, ...tx, fiatValue: prev.timestamp === tx.timestamp ? prev.fiatValue : null, priceAtTransaction: null }); changed++; }
      }
      if (fresh.length) { await this.repos.transactions.insertMany(fresh); changed += fresh.length; void this.valueInBackground(fresh); }
    }
    if (changed) this.changed();
    return changed;
  }

  /** Rendement annuel de Lido (moyenne sur 7 jours, publiée par Lido), mémorisé 12 h ; null si injoignable. */
  async lidoApr(): Promise<number | null> {
    const key = "lido_apr";
    let cached: { apr: number; at: number } | null = null;
    try { cached = JSON.parse((await this.settings())[key] ?? "null"); } catch { cached = null; }
    if (cached && this.now() - cached.at < 12 * 3600_000) return cached.apr;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const r = await this.deps.fetchFn("https://eth-api.lido.fi/v1/protocol/steth/apr/sma", { signal: ctrl.signal } as never).finally(() => clearTimeout(timer));
      const j = r.ok ? ((await r.json()) as { data?: { smaApr?: number } }) : null;
      const v = Number(j?.data?.smaApr);
      if (v > 0 && v < 20) {
        await this.repos.settings.set(key, JSON.stringify({ apr: v / 100, at: this.now() }));
        return v / 100;
      }
    } catch { /* injoignable */ }
    return cached?.apr ?? null;
  }

  /**
   * Token de staking liquide comparé à son token de base (stETH ↔ ETH) : ce que vaut ton
   * stETH, et ce que vaudrait le même ETH gardé sans staking (ta quantité moins les rewards
   * reçus en rebase), relevé chaque fin de mois et aujourd'hui, chacun à son propre cours.
   * null si le token n'a pas de token de base connu.
   */
  async liquidVsBase(asset: string): Promise<{ base: string; points: { timestamp: string; staked: Dec | null; plain: Dec | null }[]; quantity: Dec; principal: Dec; earned: Dec; value: Dec | null; plainValue: Dec | null; ratio: Dec | null } | null> {
    const base = LIQUID_BASE[asset];
    if (!base) return null;
    const s = await this.settings();
    const all = await this.activeTransactions();
    const mine = all.filter((t) => t.asset === asset || t.counterAsset === asset);
    if (!mine.length) return null;
    const startIso = mine[0]!.timestamp;
    const start = new Date(startIso);
    const points: string[] = [];
    for (let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)); d.getTime() < this.now(); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) points.push(d.toISOString());
    points.push(new Date(this.now()).toISOString());
    // cours des deux tokens (ceux qui manquent : récupérés)
    const pe = await this.priceEngine();
    // cours manquants : récupérés, 8 s au plus (la suite s'affiche avec ce qui est déjà connu)
    await Promise.race([pe.prefetch(points.flatMap((iso) => [{ assetId: asset, iso }, { assetId: base, iso }])).catch(orRecord("liquidVsBase:prefetch", undefined)), new Promise((r) => setTimeout(r, 8000))]);
    const series = async (a: string) => (await this.repos.prices.series(s.currency, startIso, a)).map((r) => ({ ms: Date.parse(r.timestamp), p: Dec.from(r.price) }));
    const [pa, pb] = await Promise.all([series(asset), series(base)]);
    // cours le plus proche (jusqu'à un mois d'écart : un trou dans l'historique ne fait pas disparaître le point)
    const at = (ser: { ms: number; p: Dec }[], iso: string): Dec | null => {
      const ms = Date.parse(iso);
      let best: { ms: number; p: Dec } | null = null;
      for (const x of ser) if (!best || Math.abs(x.ms - ms) < Math.abs(best.ms - ms)) best = x;
      return best && Math.abs(ms - best.ms) < 31 * 86400_000 ? best.p : null;
    };
    const lastA = (await this.repos.prices.latest(asset, s.currency).catch(() => null))?.price, lastB = (await this.repos.prices.latest(base, s.currency).catch(() => null))?.price;
    const d = await this.dashboard();
    const adj = spreadEstimatedRewards(d.adjustments, all, this.now());
    const eo = this.engineOpts(s);
    const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst, eo.rewardFunded);
    let rewards = Dec.ZERO; // rewards reçus (rebase) : la part qui n'existerait pas en ETH
    const out: { timestamp: string; staked: Dec | null; plain: Dec | null }[] = [];
    const state = () => {
      const q = ledger.assets.get(asset)?.pool.quantity() ?? Dec.ZERO;
      const principal = q.sub(rewards.gt(q) ? q : rewards);
      return { q, principal };
    };
    const capture = (iso: string, now = false) => {
      const { q, principal } = state();
      if (!q.gt("0.000001")) { out.push({ timestamp: iso, staked: null, plain: null }); return; }
      const a = now ? d.prices.get(asset)?.price ?? at(pa, iso) ?? (lastA ? Dec.from(lastA) : null) : at(pa, iso);
      const b = now ? d.prices.get(base)?.price ?? at(pb, iso) ?? (lastB ? Dec.from(lastB) : null) : at(pb, iso);
      out.push({ timestamp: iso, staked: a ? q.mul(a) : null, plain: b ? principal.mul(b) : null });
    };
    let k = 0;
    for (const tx of sortTransactions([...all, ...adj])) {
      while (k < points.length - 1 && points[k]! < tx.timestamp) capture(points[k++]!);
      ledger.apply(tx);
      if (tx.asset === asset && tx.type === "STAKING_REWARD" && !tx.excluded) rewards = rewards.add(Dec.from(tx.quantity));
    }
    while (k < points.length - 1) capture(points[k++]!);
    capture(points[points.length - 1]!, true);
    const { q, principal } = state();
    const last = out[out.length - 1]!;
    const pA = d.prices.get(asset)?.price ?? null, pB = d.prices.get(base)?.price ?? null;
    return { base, points: out, quantity: q, principal, earned: q.sub(principal), value: last.staked, plainValue: last.plain, ratio: pA && pB && pB.isPos() ? pA.div(pB) : null };
  }

  async restakeByWallet(): Promise<Map<string, RestakeInfo>> {
    const s = await this.settings();
    const out = new Map<string, RestakeInfo>();
    for (const [k, v] of Object.entries(s)) {
      if (!k.startsWith("restake:") || !v) continue;
      try { out.set(k.slice(8), JSON.parse(v) as RestakeInfo); } catch { /* ignoré */ }
    }
    return out;
  }

  /**
   * NFT détenus (Stargaze, Ethereum, Base, Arbitrum), lus sur la blockchain à partir des
   * adresses suivies. Une adresse Cosmos (cosmos1…, osmo1…) donne aussi son adresse
   * Stargaze (même clé). Mémorisé 6 heures (`nft_cache`) ; jamais compté dans la valeur.
   */
  /** Dernière lecture mémorisée (même ancienne), pour un affichage immédiat. */
  async nftCached(): Promise<NftCollection | null> {
    try {
      const raw = (await this.settings()).nft_cache;
      const c = raw ? (JSON.parse(raw) as NftCollection) : null;
      // lecture faite par une version d'Orbit qui cherchait autrement : affichée, mais à refaire
      if (c && c.v !== NFT_READER_VERSION) c.at = 0;
      return c;
    } catch { return null; }
  }

  /** Le compte existe-t-il sur la chaîne (a-t-il déjà reçu quelque chose) ? En cas de doute : oui. */
  private async accountExists(eps: string[], addr: string): Promise<boolean> {
    for (const base of eps.slice(0, 2)) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const r = await this.deps.fetchFn(`${base.replace(/\/$/, "")}/cosmos/auth/v1beta1/accounts/${addr}`, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
        if (r.status === 404) return false;
        if (r.ok) return true;
        const t = await r.text();
        if (/not found/i.test(t)) return false;
      } catch { /* nœud suivant */ }
    }
    return true;
  }

  /** Fiche d'un NFT relue à l'affichage (image restée introuvable pendant la lecture). */
  private nftMetaMemo = new Map<string, Promise<NftMeta | null>>();
  nftMeta(uri: string): Promise<NftMeta | null> {
    if (!this.nftMetaMemo.has(uri)) this.nftMetaMemo.set(uri, fetchNftMeta(this.deps.fetchFn, uri, undefined, 9000));
    return this.nftMetaMemo.get(uri)!;
  }

  /** Choix d'affichage de la page Collection (tri, regroupement, NFT masqués, favoris). */
  async nftPrefs(): Promise<NftPrefs> {
    let p: Partial<NftPrefs> = {};
    try { p = JSON.parse((await this.settings()).nft_prefs ?? "{}") as Partial<NftPrefs>; } catch { p = {}; }
    return { sort: "collection", group: "collection", size: "normal", chains: [], hidden: [], hiddenCollections: [], favorites: [], pinned: [], ...p };
  }
  async setNftPrefs(change: Partial<NftPrefs>): Promise<NftPrefs> {
    const p = { ...(await this.nftPrefs()), ...change };
    await this.setSetting("nft_prefs", JSON.stringify(p));
    return p;
  }

  private nftJob: Promise<NftCollection> | null = null;
  private nftListeners = new Set<(c: NftCollection) => void>();
  /** Suivre la lecture en cours (la page Collection rouverte pendant une lecture). */
  nftFollow(onProgress: (c: NftCollection) => void): () => void { this.nftListeners.add(onProgress); return () => this.nftListeners.delete(onProgress); }
  get nftReading(): boolean { return !!this.nftJob; }
  private nftAbort: AbortController | null = null;
  /** Arrête la lecture des NFT en cours (ce qui a déjà été lu reste affiché ; la lecture suivante reprend tout). */
  stopNfts(): void { this.nftAbort?.abort(); }
  async nftCollection(force = false, onProgress?: (c: NftCollection) => void): Promise<NftCollection> {
    // une seule lecture à la fois : revenir sur la page pendant une lecture la suit
    if (this.nftJob) { if (onProgress) { this.nftListeners.add(onProgress); void this.nftJob.finally(() => this.nftListeners.delete(onProgress)); } return this.nftJob; }
    if (!force) {
      const c = await this.nftCached();
      if (c && this.now() - c.at < 6 * 3600000) return c;
    }
    if (onProgress) this.nftListeners.add(onProgress);
    this.nftJob = this.readNfts((c) => { for (const l of this.nftListeners) l(c); }).finally(() => { this.nftJob = null; if (onProgress) this.nftListeners.delete(onProgress); });
    return this.nftJob;
  }

  private async readNfts(onProgress?: (c: NftCollection) => void): Promise<NftCollection> {
    // lecture arrêtable (bouton « Arrêter ») : chaque requête vérifie l'arrêt et est annulée avec lui
    const stop = (this.nftAbort = new AbortController());
    const nftFetch: FetchFn = (url, init) => {
      if (stop.signal.aborted) return Promise.reject(new Error("Lecture des NFT arrêtée"));
      return this.deps.fetchFn(url, { ...(init ?? {}), signal: init?.signal ?? stop.signal });
    };
    const wallets = (await this.repos.wallets.all()).filter((w) => w.address && w.isOwned !== false);
    const st = await this.settings();
    // adresses à lire, par chaîne Cosmos : celles des wallets, et celles déduites de la même
    // clé (Keplr, Leap, Ledger : cosmos1… → osmo1…, stars1…, juno1… ; 0x… → inj1…)
    const cosmos = new Map<string, Map<string, { from: string; own: boolean }>>();
    const add = (net: string, addr: string | null, from: string, own: boolean) => {
      if (!addr || !COSMOS_CHAINS[net] || (this.isDeadNetwork(net, st) && net !== "stargaze")) return;
      const m = cosmos.get(net) ?? new Map<string, { from: string; own: boolean }>();
      const prev = m.get(addr);
      if (!prev || (own && !prev.own)) m.set(addr, { from, own });
      cosmos.set(net, m);
    };
    const evm = new Map<string, string>();
    const evmNets = new Set(["ethereum", "base", "arbitrum"]); // + les réseaux où tu as un wallet
    for (const w of wallets) if (EVM_CHAINS[w.network]) evmNets.add(w.network);
    for (const w of wallets) {
      const a = w.address!;
      const chain = COSMOS_CHAINS[w.network];
      if (chain) {
        add(w.network, a, w.name, true);
        if ((chain.coinType ?? 118) === 118) for (const k of [...sameKeyChains(), COSMOS_CHAINS.stargaze!]) add(k.network, convertPrefix(a, k.prefix), `${w.name} (même clé)`, false);
      } else if (EVM_CHAINS[w.network]) {
        evm.set(a.toLowerCase(), w.name);
        if (/^0x[0-9a-fA-F]{40}$/.test(a)) {
          const bytes = Uint8Array.from(a.slice(2).match(/../g)!.map((h) => parseInt(h, 16)));
          for (const k of ethKeyChains()) add(k.network, bech32Encode(k.prefix, bytes), `${w.name} (même clé)`, false);
        }
      }
    }
    let manual: string[] = [];
    try { manual = JSON.parse(st.nft_collections ?? "[]") as string[]; } catch { manual = []; }
    const c: NftCollection = { at: this.now(), items: [], errors: [], sources: [], details: [], status: {} };
    // un NFT migré existe sur l'ancienne chaîne Stargaze ET sur le Hub : on ne garde que le Hub
    // Ce qui était déjà connu reste affiché (et enregistré) pendant la relecture : une chaîne n'est
    // remplacée qu'une fois relue EN ENTIER ; une chaîne injoignable garde ses NFT connus. Avant,
    // la relecture repartait de zéro et enregistrait ce résultat partiel : un seul NFT restait.
    const known = (await this.nftCached())?.items ?? [];
    const reread = new Set<string>();
    const unique = () => {
      const all = [...c.items, ...known.filter((n) => !reread.has(n.chain))];
      const onHub = new Set(all.filter((n) => n.chain === "cosmoshub").map((n) => `${n.collectionName.toLowerCase()}#${n.tokenId}`));
      const seen = new Set<string>();
      return all.filter((n) => {
        const k = `${n.chain}|${n.collection}|${n.tokenId}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return n.chain !== "stargaze" || !onHub.has(`${n.collectionName.toLowerCase()}#${n.tokenId}`);
      });
    };
    // une chaîne est « relue » quand TOUTES ses lectures ont abouti
    const pending = new Map<string, number>(), failed = new Set<string>();
    const settle = (net: string, ok: boolean) => {
      if (!ok) failed.add(net);
      const n = (pending.get(net) ?? 1) - 1;
      pending.set(net, n);
      if (n <= 0 && !failed.has(net)) reread.add(net);
    };
    // progression : affichée tout de suite, et enregistrée (au plus toutes les 3 s) pour qu'un
    // NFT trouvé ne soit jamais perdu si la page est quittée ou rechargée
    let savedAt = 0;
    const push = () => {
      onProgress?.({ ...c, items: unique(), status: { ...c.status } });
      if (Date.now() - savedAt > 3000 && c.items.length) {
        savedAt = Date.now();
        void this.repos.settings.set("nft_cache", JSON.stringify({ ...c, items: unique(), at: 0, v: NFT_READER_VERSION }));
      }
    };
    const state = (label: string, txt: string) => { c.status![label] = txt; push(); };
    // ordre : Cosmos Hub d'abord (Stargaze y vit), puis les chaînes de tes wallets, puis les
    // chaînes de même clé, l'ancienne chaîne Stargaze en dernier
    const tasks: { prio: number; run: () => Promise<void> }[] = [];
    // ordre de lecture : les chaînes où tu as le plus de valeur d'abord, recalculé à chaque lecture
    // (si tu investis davantage ailleurs, l'ordre suit tout seul)
    const netWorth = new Map<string, number>();
    try {
      const bal = await this.repos.balances.all();
      const netOfWallet = new Map(wallets.map((w) => [w.id, w.network]));
      const px = new Map<string, number>();
      for (const a of new Set(bal.map((b) => b.asset_id))) { const p = await this.repos.prices.latest(a, st.currency).catch(() => null); px.set(a, p ? Number(p.price) : 0); }
      for (const b of bal) { const n = netOfWallet.get(b.wallet_id); if (n) netWorth.set(n, (netWorth.get(n) ?? 0) + (Number(b.liquid) + Number(b.staked) + Number(b.unbonding)) * (px.get(b.asset_id) ?? 0)); }
    } catch { /* ordre par défaut */ }
    const before = new Set((await this.nftCached())?.items.map((n) => `${n.chain}|${n.collection}`) ?? []);

    for (const [net, addrs] of cosmos) {
      const chain = COSMOS_CHAINS[net]!;
      const def = CHAIN_DEFS.find((d) => d.network === net);
      const label = chain.displayName;
      // nœuds : le classement déjà calculé s'il existe (aucun sondage ici : c'est lent), nœuds
      // ordinaires d'abord (ceux d'archive sont plus lents, l'historique ancien est inutile ici)
      let eps: string[] = [];
      try { eps = (JSON.parse(st[`node_rank:${net}`] ?? "null") as { endpoints?: string[] } | null)?.endpoints ?? []; } catch { eps = []; }
      if (eps.length) eps = ordinaryFirst(eps, net);
      if (!eps.length) eps = [...new Set(net === "stargaze" ? [...(ARCHIVE_REST.stargaze ?? []), ...chain.restEndpoints] : [...chain.restEndpoints, ...(ARCHIVE_REST[net] ?? [])])];
      // recensement de toutes les collections NFT de la chaîne (une fois, partagé par les
      // adresses ; refait au plus une fois par jour, programmes déjà classés jamais
      // réinterrogés) : c'est ce qui trouve les NFT sans indexeur, sans lien à coller, même
      // distribués d'office (aucune trace dans l'historique)
      const key = `nft_census:${net}`;
      let census: (Cw721Census & { noWasm?: boolean }) | null = null;
      try { census = JSON.parse(st[key] ?? "null") as Cw721Census | null; } catch { census = null; }
      let job: Promise<string[] | null> | null = null;
      const contractsOf = () => job ??= (async () => {
        // ancienne chaîne Stargaze (en cours d'arrêt, collections migrées sur le Hub) : pas de
        // recensement, seulement l'historique et l'indexeur
        if (net === "stargaze") return [];
        if (!NFT_WASM_CHAINS.has(net)) return null; // chaîne sans contrats : pas de NFT CW721
        const age = census ? this.now() - census.at : Infinity;
        if (census?.noWasm && age < 7 * 86400000) return null; // chaîne sans contrats (CosmWasm) : rien à recenser
        if (census && !census.noWasm && age < 86400000) return census.contracts;
        state(label, "recherche des collections NFT…");
        try {
          const fresh = await censusCw721(nftFetch, eps, census?.noWasm ? null : census, undefined, {
            onProgress: (d, t) => state(label, t ? `recherche des collections NFT : ${d} / ${t} programmes examinés…` : "recherche des collections NFT…"),
            budgetMs: net === "cosmoshub" ? 240000 : 120000,
          });
          // recensement interrompu (temps limité) : gardé, et poursuivi à la lecture suivante
          await this.repos.settings.set(key, JSON.stringify({ ...fresh, at: fresh.partial ? 0 : fresh.at }));
          census = fresh;
          return fresh.contracts;
        } catch (e) {
          const msg = (e as Error).message;
          failed.add(net); // recensement raté : les NFT connus de cette chaîne restent
          if (!NFT_WASM_CHAINS.has(net) && /HTTP (400|404|501)\b/.test(msg)) { // le nœud ne connaît pas CosmWasm : pas de NFT de ce type ici
            await this.repos.settings.set(key, JSON.stringify({ codes: {}, contracts: [], at: this.now(), noWasm: true }));
            return null;
          }
          const own = [...addrs.values()].some((x) => x.own) || net === "cosmoshub";
          if (own && net !== "stargaze") c.errors.push(`${label} : recensement des collections impossible (${msg})`);
          else c.details!.push(`${label} : recensement des collections impossible (${msg})`);
          return census?.contracts ?? [];
        }
      })();
      // palier (Hub, tes chaînes, même clé, ancienne Stargaze) puis, dans un palier, la valeur détenue
      for (const [addr, { from, own }] of addrs) { pending.set(net, (pending.get(net) ?? 0) + 1); tasks.push({ prio: (net === "cosmoshub" ? 0 : net === "stargaze" ? 3 : own ? 1 : 2) * 1e12 - (netWorth.get(net) ?? 0), run: async () => {
        let ok = true;
        try {
          // adresse seulement déduite (même clé) et jamais utilisée sur cette chaîne : ni
          // recensement ni vérification de milliers de collections pour rien
          if (!NFT_WASM_CHAINS.has(net) && !manual.some((m) => m.startsWith(chain.prefix + "1"))) return; // pas de NFT CW721 sur cette chaîne
          if (!own && net !== "cosmoshub" && net !== "stargaze" && !(await this.accountExists(eps, addr))) return;
          if (net === "stargaze") state(label, "ancienne chaîne : lecture…");
          const all0 = await contractsOf();
          // chaîne sans NFT CosmWasm : rien à chercher, sauf collection ajoutée à la main ou wallet de cette chaîne
          if (all0 === null && net !== "stargaze" && !own && !manual.some((m) => m.startsWith(chain.prefix + "1"))) return;
          const all = (all0 ?? []).filter((x) => before.has(`${net}|${x}`)).concat((all0 ?? []).filter((x) => !before.has(`${net}|${x}`)));
          const info: StargazeReadInfo = { fromHistory: 0, fromIndexer: 0, fromManual: 0, checked: 0 };
          let done = 0;
          const silent: string[] = [];
          const got = await readStargazeNfts(nftFetch, eps, addr, {
            extraCollections: manual, info, chain: net, census: all,
            denom: chain.nativeDenom, symbol: def?.symbol ?? chain.nativeAsset.toUpperCase(), exponent: def?.exponent ?? 6,
            indexer: net === "stargaze" || net === "cosmoshub",
            explorer: MINTSCAN_SLUGS[net] ? `https://www.mintscan.io/${MINTSCAN_SLUGS[net]}/address/` : null,
            onChecked: () => { if (++done % 10 === 0 || done === info.checked) state(label, `${done} / ${info.checked} collections vérifiées…`); },
            onItems: (items) => { c.items.push(...items); push(); },
            onFailed: (contract, why) => { silent.push(`${contract.slice(0, 12)}…${contract.slice(-4)} (${why})`); },
          });
          const nb = c.items.filter((n) => n.chain === net).length;
          state(label, `${info.checked - silent.length} collection(s) vérifiée(s) — ${nb} NFT${info.held ? ` (dont ${info.held} dans un contrat : vente, staking…)` : ""}${silent.length ? ` — ${silent.length} sans réponse` : ""}`);
          if (silent.length) failed.add(net); // collections muettes : les NFT connus restent affichés
          if (silent.length && (own || net === "cosmoshub")) c.errors.push(`${label} : ${silent.length} collection(s) sans réponse, NFT peut-être manquants (« Relire » pour réessayer)`);
          if (silent.length) c.details!.push(`${label} · ${from} : collections sans réponse : ${silent.slice(0, 8).join(", ")}${silent.length > 8 ? "…" : ""}`);
          if (!got.length && !info.checked && !own) { delete c.status![label]; push(); return; } // rien à dire pour une adresse déduite sans NFT
          const noMeta = got.filter((n) => n.metaError);
          if (noMeta.length) c.details!.push(`${label} · ${from} : fiche (image) illisible pour ${noMeta.length} NFT — ${noMeta.slice(0, 3).map((n) => `${n.collection.slice(0, 12)}…#${n.tokenId} : ${n.metaError}`).join(" ; ")}`);
          const withImg = got.filter((n) => n.image || n.imageUri);
          if (withImg.length) c.details!.push(`${label} · ${from} : adresses d'image — ${withImg.slice(0, 3).map((n) => `#${n.tokenId} ${(n.imageUri ?? n.image)!.slice(0, 90)}`).join(" ; ")}`);
          const noImg = got.filter((n) => !n.metaError && !n.image && !n.imageUri);
          if (noImg.length) c.details!.push(`${label} · ${from} : ${noImg.length} NFT sans adresse d'image${noImg[0]!.metaUri ? ` (fiche : ${noImg[0]!.metaUri.slice(0, 70)})` : ""}`);
          c.sources.push(`${label} · ${from}`);
          c.details!.push(`${label} · ${from} (${addr.slice(0, 10)}…${addr.slice(-4)}) : ${info.checked} collection(s) vérifiée(s) — ${info.fromCensus ?? 0} recensée(s) sur la chaîne, ${info.fromHistory} trouvée(s) dans l'historique, ${info.fromIndexer} par l'indexeur Stargaze, ${info.fromManual} ajoutée(s) à la main — ${got.length} NFT détenu(s)${info.held ? `, dont ${info.held} dans un contrat` : ""}${info.retried ? ` — ${info.retried} collection(s) réessayée(s), ${info.failed ?? 0} toujours sans réponse` : ""}`);
        } catch (e) {
          ok = false;
          // ancienne chaîne Stargaze en cours d'arrêt, ou adresse seulement déduite : pas une alerte
          state(label, `injoignable (${(e as Error).message})`);
          if (own && net !== "stargaze") c.errors.push(`${label} (${from}) : ${(e as Error).message}`);
          else c.details!.push(`${label} · ${from} : injoignable (${(e as Error).message})${net === "stargaze" ? " — normal depuis la migration vers le Cosmos Hub" : ""}`);
        } finally {
          settle(net, ok); // y compris les sorties anticipées (rien à lire sur cette chaîne)
          push();
        }
      } }); }
    }
    for (const [addr, from] of evm) for (const [chain, cfg] of Object.entries(EVM_CHAINS)) {
      if (!cfg.blockscout || !evmNets.has(chain)) continue;
      const label = cfg.label;
      pending.set(chain, (pending.get(chain) ?? 0) + 1);
      tasks.push({ prio: 1e12 - (netWorth.get(chain) ?? 0), run: async () => {
        state(label, "lecture…");
        try { const got = await readEvmNfts(nftFetch, cfg.blockscout!, chain, addr); c.items.push(...got); c.sources.push(`${label} · ${from}`); settle(chain, true); state(label, `${got.length} NFT`); }
        catch (e) { settle(chain, false); c.errors.push(`${chain} (${from}) : ${(e as Error).message}`); state(label, `injoignable (${(e as Error).message})`); }
      } });
    }
    tasks.sort((a, b) => a.prio - b.prio);
    // chaînes lues en parallèle (serveurs différents) : une chaîne lente n'en retarde pas d'autres
    await pool(tasks, 8, (t) => t.run());
    c.at = this.now();
    c.items = unique();
    c.v = NFT_READER_VERSION;
    delete c.progress;
    await this.repos.settings.set("nft_cache", JSON.stringify(c));
    return c;
  }

  /**
   * Collection Stargaze ajoutée à la main : adresse du contrat (stars1…) ou lien d'un NFT
   * copié sur stargaze.zone (…/m/<contrat>/<numéro>). Pour les NFT anciens que ni les
   * nœuds publics ni l'indexeur ne retrouvent. Renvoie l'adresse retenue, ou null.
   */
  async addNftCollection(input: string): Promise<{ address: string } | { error: string }> {
    const txt = input.trim();
    let addr = /\b([a-z]{2,16}1[0-9a-z]{38,})/.exec(txt)?.[1] ?? null;
    if (!addr) {
      // lien avec le nom court de la collection (…/m/dragonsgdao/811) : demandé à l'indexeur Stargaze
      const slug = /\/m\/([A-Za-z0-9_-]+)/.exec(txt)?.[1] ?? (/^[A-Za-z0-9_-]{3,}$/.test(txt) ? txt : null);
      if (slug) addr = await resolveStargazeSlug(this.deps.fetchFn, slug);
      if (!addr) return { error: slug
        ? `Le lien donne le nom court « ${slug} », qu'Orbit n'arrive pas à traduire en adresse. Sur la page de la collection, copie l'adresse du contrat (cosmos1…) et colle-la ici.`
        : "Aucune adresse de collection (cosmos1…, stars1…, osmo1…) dans ce texte." };
    }
    let list: string[] = [];
    try { list = JSON.parse((await this.settings()).nft_collections ?? "[]") as string[]; } catch { list = []; }
    if (!list.includes(addr)) list.push(addr);
    await this.repos.settings.set("nft_collections", JSON.stringify(list));
    this.changed();
    return { address: addr };
  }


  /** nombre de transactions remplacées par la dernière relecture complète d'un wallet */
  private lastWipe = new Map<string, number>();

  /**
   * Envois encore inexpliqués depuis une chaîne Cosmos : on demande à Skip:Go leur trajet
   * (transaction d'arrivée). Résultat mémorisé (jamais redemandé). Au plus `limit` par passage.
   * Renvoie le nombre de trajets trouvés.
   */
  async resolveSkipRoutes(limit = 40): Promise<number> {
    const st = await this.settings();
    const wallets = new Map((await this.repos.wallets.all()).map((w) => [w.id, w]));
    const now = this.now();
    // trajet pas encore connu, ou encore en cours (Axelar : 20 min à quelques heures) : redemandé
    // toutes les 20 min pendant 3 jours après l'envoi, puis abandonné
    const due = (t: Transaction) => {
      const v = st[`skip_route:${t.txHash!.toUpperCase()}`];
      if (v === undefined) return true;
      // trajet lu avant la correction « adresse nulle » (tokens brûlés pris pour une arrivée) : relu une fois
      if (/"releaseTo":"0x0{40}"/i.test(v)) return true;
      // « introuvable » avant le suivi de Squid : redemandé une fois
      if (v === "none") return true;
      // trajet lu avant la priorité donnée à Squid (version 2) : relu une fois
      if (v.startsWith("{") && !v.includes('"v":2')) return true;
      const m = /^(?:pending|none)\|(\d+)$/.exec(v);
      return !!m && now - Number(m[1]) > 20 * 60_000 && now - Date.parse(t.timestamp) < 3 * 86400_000;
    };
    const act = await this.activeTransactions();
    // envois EVM / Solana : suivis par les protocoles entre chaînes (LI.FI, Mayan, deBridge, Across, THORChain)
    const xTodo = act
      .filter((t) => t.type === "TRANSFER_OUT" && t.txHash && t.walletId && !t.counterWalletId && !/^adj:/.test(t.id) && (EVM_CHAINS[wallets.get(t.walletId)?.network ?? ""] || wallets.get(t.walletId)?.network === "solana") && due(t))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, Math.min(limit, 15));
    let found = 0;
    const seenX = new Set<string>();
    await mapLimit(xTodo, 4, async (t) => {
      const key = `skip_route:${t.txHash!.toUpperCase()}`;
      if (seenX.has(key)) return;
      seenX.add(key);
      const w = wallets.get(t.walletId!)!;
      const r = await crossChainRoute(this.deps.fetchFn, { network: w.network, txHash: t.txHash!, from: w.address ?? "" }).catch(orRecord("app.ts:xchain", null));
      if (r) (r as SkipRoute & { v?: number }).v = 2;
      const fresh = now - Date.parse(t.timestamp) < 3 * 86400_000;
      await this.repos.settings.set(key, r && r.state !== "pending" ? JSON.stringify(r) : fresh ? `${r ? "pending" : "none"}|${now}` : "none|s");
      if (r && r.state !== "pending") found++;
    });
    const todo = act
      .filter((t) => (t.type === "TRANSFER_OUT" || (t.type === "SWAP" && /\[swap-ibc:estimé\]/.test(t.notes ?? ""))) && t.txHash && t.walletId && (t.type === "SWAP" || !t.counterWalletId) && COSMOS_CHAINS[wallets.get(t.walletId)?.network ?? ""] && due(t))
      .slice(0, limit);
    for (const t of todo) {
      const chain = COSMOS_CHAINS[wallets.get(t.walletId!)!.network]!;
      // échange Squid d'abord (reconnu à son mémo) : Skip le suit aussi, mais s'arrête au contrat de
      // Squid (WETH) au lieu de ce que TU as reçu (ETH) ; sinon Skip:Go
      const r = (await squidRoute(this.deps.fetchFn, chain.restEndpoints, (prefix) => Object.values(COSMOS_CHAINS).find((c) => c.prefix === prefix)?.restEndpoints ?? null, t.txHash!).catch(orRecord("app.ts:squid", null)))
        ?? (await skipRoute(this.deps.fetchFn, chain.chainId, t.txHash!).catch(orRecord("app.ts:1056", null)));
      if (r) (r as SkipRoute & { v?: number }).v = 2;
      const prev = st[`skip_route:${t.txHash!.toUpperCase()}`];
      // relecture sans réponse : l'ancien trajet connu est gardé (marqué relu)
      if (!r && prev?.startsWith("{")) { await this.repos.settings.set(`skip_route:${t.txHash!.toUpperCase()}`, prev.replace(/^\{/, '{"v":2,')); continue; }
      const fresh = now - Date.parse(t.timestamp) < 3 * 86400_000;
      await this.repos.settings.set(`skip_route:${t.txHash!.toUpperCase()}`, r && r.state !== "pending" ? JSON.stringify(r) : fresh ? `${r ? "pending" : "none"}|${now}` : "none|s");
      if (r && r.state !== "pending") found++;
    }
    return found;
  }

  /**
   * Envois de swap Cosmos (Skip, Keplr) synchronisés avant que leur numéro de paquet IBC soit noté :
   * la transaction qui accuse réception du paquet est retrouvée sur la chaîne. Si elle te livre un
   * token, c'est l'arrivée EXACTE du swap (réglage `ibc_arrival:<hash>`). Une seule lecture par envoi
   * (redemandée toutes les 20 min pendant 3 jours tant que l'accusé n'existe pas). Renvoie le nombre trouvé.
   */
  async resolveIbcArrivals(limit = 40): Promise<number> {
    const st = await this.settings();
    const wallets = new Map((await this.repos.wallets.all()).map((w) => [w.id, w]));
    const now = this.now();
    const due = (t: Transaction) => {
      const v = st[`ibc_arrival:${t.txHash!.toUpperCase()}`];
      if (v === undefined) return true;
      const m = /^none\|(\d+)$/.exec(v);
      return !!m && now - Number(m[1]) > 20 * 60_000 && now - Date.parse(t.timestamp) < 3 * 86400_000;
    };
    const todo = (await this.activeTransactions())
      .filter((t) => (t.type === "TRANSFER_OUT" || t.type === "SWAP") && /\[swap-ibc(:apparié)?\]/.test(t.notes ?? "") && !(t.notes ?? "").includes("[ibc-seq:")
        && t.txHash && t.walletId && COSMOS_CHAINS[wallets.get(t.walletId)?.network ?? ""] && wallets.get(t.walletId)?.address && due(t))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, limit);
    let found = 0;
    const get = async (eps: readonly string[], path: string) => {
      for (const ep of eps) {
        const r = await this.deps.fetchFn(`${ep.replace(/\/$/, "")}${path}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
        if (r?.ok) return (await r.json().catch(() => null)) as Record<string, unknown> | null;
      }
      return null;
    };
    type TxR = { txhash?: string; events?: { type: string; attributes: { key: string; value: string }[] }[] };
    await mapLimit(todo, 3, async (t) => {
      const w = wallets.get(t.walletId!)!;
      const eps = COSMOS_CHAINS[w.network]!.restEndpoints;
      const key = `ibc_arrival:${t.txHash!.toUpperCase()}`;
      const sent = (await get(eps, `/cosmos/tx/v1beta1/txs/${t.txHash}`))?.tx_response as TxR | undefined;
      if (!sent) return; // serveur injoignable : redemandé au prochain passage
      const packets = decodeEvents(sent.events as never).filter((e) => e.type === "send_packet").flatMap((e) => e.attrs).filter((a) => a.packet_src_channel && a.packet_sequence);
      let arrival: string | null = null;
      for (const p of packets) {
        const q = `acknowledge_packet.packet_src_channel='${p.packet_src_channel}' AND acknowledge_packet.packet_sequence='${p.packet_sequence}'`;
        const ack = ((await get(eps, `/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(q)}&limit=1&pagination.limit=1`))?.tx_responses as TxR[] | undefined)?.[0];
        // l'accusé ne compte comme arrivée que s'il te livre quelque chose (swap Osmosis réglé dans le même aller-retour)
        const toMe = ack && decodeEvents(ack.events as never).some((e) => e.type === "coin_received" && e.attrs.some((a) => a.receiver === w.address));
        if (ack?.txhash && toMe) { arrival = ack.txhash.toUpperCase(); break; }
      }
      await this.repos.settings.set(key, arrival ?? `none|${now}`);
      if (arrival) found++;
    });
    return found;
  }

  /** Décomposition du résultat du Dashboard (calcul : src/core/result.ts). */
  async resultSplit(): Promise<{ current: Dec; perps: Dec; rest: Dec }> {
    const d = await this.dashboard();
    return splitResult(d.global.result, d.report.positions, (await this.perpSummary()).eur);
  }

  /**
   * Un envoi est destiné à MON compte d'exchange : il devient un transfert interne (le token
   * reste à moi, avec son prix de revient). `remember` mémorise l'adresse de destination :
   * les envois suivants vers elle sont reconnus tout seuls.
   */
  async markSentToOwnAccount(txId: string, accountId: string, remember: boolean): Promise<{ address: string | null }> {
    const t = (await this.allTransactions()).find((x) => x.id === txId);
    if (!t) throw new Error("Transaction introuvable.");
    const address = destinationOf(t);
    await this.repos.settings.set(`cex_tx:${txId}`, accountId);
    if (remember && address) await this.addDepositAddress(accountId, address);
    this.changed();
    await this.rebuildReconciliation();
    return { address };
  }

  /**
   * Opération sur un compte (exchange, wallet sans lecture) en une seule saisie :
   * « j'ai donné X, j'ai reçu Y ». Euros donnés → achat ; euros reçus → vente ;
   * token contre token → échange. Le type est déduit, rien d'autre à choisir.
   */
  async addAccountOperation(input: { walletId: string; timestamp: string; given: { quantity: string; asset: string }; received: { quantity: string; asset: string }; fee?: { quantity: string; asset: string } | null }): Promise<void> {
    const s = await this.settings();
    const cur = (s.currency as string) || "EUR";
    const norm = (a: string) => { const x = a.trim().replace("€", "EUR"); return /^(eur|usd|chf|gbp)$/i.test(x) ? x.toUpperCase() : x.toLowerCase(); };
    const isFiat = (a: string) => /^[A-Z]{3}$/.test(a);
    const num = (q: string) => { const d = Dec.tryFrom(q.replace(/\s/g, "").replace(",", ".")); if (!d || !d.isPos()) throw new Error("Quantité invalide : un nombre positif, par exemple 1,25."); return d.toString(); };
    const g = { quantity: num(input.given.quantity), asset: norm(input.given.asset) };
    const r = { quantity: num(input.received.quantity), asset: norm(input.received.asset) };
    if (!g.asset || !r.asset) throw new Error("Indique ce que tu as donné et ce que tu as reçu.");
    if (isFiat(g.asset) && isFiat(r.asset)) throw new Error("Une opération doit faire intervenir au moins un token.");
    if (isFiat(g.asset) && g.asset !== cur || isFiat(r.asset) && r.asset !== cur) throw new Error(`Saisis le montant dans ta devise de référence (${cur}).`);
    const fee = input.fee && input.fee.quantity.trim() ? { feeAmount: num(input.fee.quantity), feeAsset: norm(input.fee.asset || g.asset) } : {};
    const base = { walletId: input.walletId, timestamp: input.timestamp, currency: cur as FiatCurrency, notes: "Saisie : opération sur le compte" };
    if (isFiat(g.asset)) await this.addTransaction({ ...base, type: "BUY", asset: r.asset, quantity: r.quantity, fiatValue: g.quantity, ...fee });
    else if (isFiat(r.asset)) await this.addTransaction({ ...base, type: "SELL", asset: g.asset, quantity: g.quantity, fiatValue: r.quantity, ...fee });
    else await this.addTransaction({ ...base, type: "SWAP", asset: g.asset, quantity: g.quantity, counterAsset: r.asset, counterQuantity: r.quantity, ...fee });
    // nouveau token (ex. TAO) : son identifiant de cours est relié tout de suite
    if (await this.ensurePriceIds().catch(orRecord("app.ts:addAccountOperation", 0))) this.changed();
  }

  /**
   * Transfert saisi entre un compte et un de mes wallets : « j'ai envoyé X depuis ce wallet
   * vers ce compte » (ou l'inverse). Les tokens restent à moi, avec leur prix de revient.
   */
  async addAccountTransfer(input: { accountId: string; otherWalletId: string; direction: "in" | "out"; quantity: string; asset: string; timestamp: string }): Promise<void> {
    if (!input.otherWalletId || input.otherWalletId === input.accountId) throw new Error("Choisis l'autre wallet.");
    const q = Dec.tryFrom(input.quantity.replace(/\s/g, "").replace(",", "."));
    if (!q || !q.isPos()) throw new Error("Quantité invalide : un nombre positif, par exemple 1,25.");
    const asset = input.asset.trim().toLowerCase();
    if (!asset) throw new Error("Indique le token transféré.");
    const s = await this.settings();
    const [from, to] = input.direction === "in" ? [input.otherWalletId, input.accountId] : [input.accountId, input.otherWalletId];
    await this.addTransaction({ walletId: from, counterWalletId: to, type: "INTERNAL_TRANSFER", asset, quantity: q.toString(), timestamp: input.timestamp, currency: ((s.currency as string) || "EUR") as FiatCurrency, notes: "Saisie : transfert entre mes comptes" });
    if (await this.ensurePriceIds().catch(orRecord("app.ts:addAccountTransfer", 0))) this.changed();
  }

  /**
   * PERFORMANCE D'UN VAULT (parts qui prennent de la valeur) : ce qui a été déposé, ce que les
   * parts valent aujourd'hui dans le token du vault, et ce qui a été gagné — comme l'affiche
   * l'interface du vault (« Earned to date »).
   *   déposé  = Σ dépôts − Σ retraits (dans le token déposé), lus dans l'historique ;
   *   valeur  = parts dont le dépôt est connu × valeur d'une part (lue sur le contrat) ;
   *   gagné   = valeur − déposé.
   * Les parts dont le dépôt n'a pas été retrouvé ne sont pas comptées (et c'est signalé).
   */
  async vaultPerformance(shareAsset: string): Promise<{ depositSymbol: string; perShare: Dec; heldShares: Dec; knownShares: Dec; deposited: Dec; underlyingNow: Dec; earned: Dec; earnedPct: Dec | null; depositPrice: Dec | null } | null> {
    const s = await this.settings();
    const raw = s[`vault_meta:${shareAsset}`];
    if (!raw || raw.includes('"kind":"lst"')) return null; // staking liquide (hATOM) : pas un vault → lstPerformance
    let meta: { depositAsset: string; underlyingPerShare: string };
    try { meta = JSON.parse(raw); } catch { return null; }
    const d = await this.dashboard();
    let shares = Dec.ZERO, deposited = Dec.ZERO;
    for (const t of await this.activeTransactions()) {
      if (t.type !== "SWAP") continue;
      if (t.counterAsset === shareAsset && t.asset === meta.depositAsset && t.counterQuantity) { shares = shares.add(t.counterQuantity); deposited = deposited.add(t.quantity); }
      else if (t.asset === shareAsset && t.counterAsset === meta.depositAsset && t.counterQuantity) { shares = shares.sub(t.quantity); deposited = deposited.sub(t.counterQuantity); }
    }
    const held = d.report.positions.find((p) => p.asset === shareAsset)?.quantity ?? Dec.ZERO;
    const knownShares = Dec.max(Dec.min(shares, held), Dec.ZERO);
    // retraits partiels : le « déposé » restant est ramené aux parts encore détenues
    const depositedKept = shares.isPos() ? Dec.max(deposited, Dec.ZERO).mul(knownShares).div(shares) : Dec.ZERO;
    const perShare = Dec.from(meta.underlyingPerShare);
    const underlyingNow = knownShares.mul(perShare);
    const earned = underlyingNow.sub(depositedKept);
    return {
      depositSymbol: vaultDepositSymbol(d.symbols.get(meta.depositAsset) ?? meta.depositAsset, d.symbols.get(shareAsset) ?? shareAsset),
      perShare, heldShares: held, knownShares, deposited: depositedKept, underlyingNow, earned,
      earnedPct: depositedKept.isPos() ? earned.div(depositedKept) : null,
      depositPrice: d.prices.get(meta.depositAsset)?.price ?? null,
    };
  }

  /** Ce vault est-il déclaré « alimenté par mes rewards » (parts à 0 €), et jusqu'à quelle date ? */
  async isRewardFunded(shareAsset: string): Promise<boolean> {
    return this.engineOpts(await this.settings()).rewardFunded.has(shareAsset);
  }
  async rewardFundedUntil(shareAsset: string): Promise<string | null> {
    const v = this.engineOpts(await this.settings()).rewardFunded.get(shareAsset);
    return v === undefined ? null : v;
  }
  /** Change la date limite (incluse) des dépôts « payés avec mes rewards ». */
  async setRewardFundedUntil(shareAsset: string, isoDate: string): Promise<void> {
    const until = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T23:59:59.999Z` : isoDate;
    const s = await this.settings();
    const ids = [shareAsset];
    try { const dep = (JSON.parse(s[`vault_meta:${shareAsset}`] || "{}") as { depositAsset?: string }).depositAsset; if (dep && /^(erc20[:/]|ibc\/|0x)/i.test(dep)) ids.push(dep); } catch { /* parts seules */ }
    for (const id of ids) await this.repos.settings.set(`reward_funded_until:${id}`, until);
    this.changed();
  }

  /** Déclare (ou non) un vault « alimenté par mes rewards » : ses parts, et son token dédié, coûtent 0 €. */
  async setRewardFunded(shareAsset: string, on: boolean): Promise<void> {
    const s = await this.settings();
    const set = new Set(this.engineOpts(s).rewardFunded.keys());
    const ids = [shareAsset];
    try {
      const dep = (JSON.parse(s[`vault_meta:${shareAsset}`] || "{}") as { depositAsset?: string }).depositAsset;
      // le token déposé n'est inclus que s'il est propre au vault (non reconnu) : jamais l'USDC ou l'ATOM en général
      if (dep && /^(erc20[:/]|ibc\/|0x)/i.test(dep)) ids.push(dep);
    } catch { /* métadonnée illisible : seules les parts sont concernées */ }
    // par défaut : jusqu'au DERNIER dépôt déjà connu ; les dépôts suivants (euros…) suivent la règle normale
    const last = (await this.activeTransactions()).filter((t) => t.type === "SWAP" && t.counterAsset === shareAsset).map((t) => t.timestamp).sort().pop() ?? new Date(this.now()).toISOString();
    for (const id of ids) {
      if (on) { set.add(id); await this.repos.settings.set(`reward_funded_until:${id}`, last); }
      else { set.delete(id); await this.repos.settings.set(`reward_funded_until:${id}`, ""); }
    }
    await this.setSetting("reward_funded", [...set].join(","));
  }

  /**
   * Dépôts d'un vault déclarés par l'utilisateur (copiés depuis l'interface du vault) :
   * une ligne par dépôt, « date montant ». Ceux qu'Orbit connaît déjà (même jour à 36 h
   * près, même montant à 1 % près) sont laissés tels quels ; les autres sont ajoutés comme
   * échanges « token déposé → parts » sur le wallet qui détient les parts. Les parts
   * inexpliquées du solde réel sont réparties entre eux, au prorata des montants.
   */
  async declareVaultDeposits(shareAsset: string, text: string): Promise<{ declared: number; known: number; added: number; shares: Dec }> {
    const s = await this.settings();
    let meta: { depositAsset: string };
    try { meta = JSON.parse(s[`vault_meta:${shareAsset}`] || ""); } catch { throw new Error("Ce token n'est pas un vault reconnu."); }
    const lines: { at: number; amount: Dec }[] = [];
    for (const raw of text.split(/\r?\n/)) {
      const d = /(\d{4})-(\d{2})-(\d{2})/.exec(raw) ?? null;
      const f = d ? null : /(\d{2})\/(\d{2})\/(\d{4})/.exec(raw);
      const iso = d ? `${d[1]}-${d[2]}-${d[3]}` : f ? `${f[3]}-${f[2]}-${f[1]}` : null;
      if (!iso) continue;
      const rest = raw.replace(d?.[0] ?? f?.[0] ?? "", " ");
      const m = /(\d+(?:[.,]\d+)?)/.exec(rest);
      const amount = m ? Dec.tryFrom(m[1]!.replace(",", ".")) : null;
      if (!amount || !amount.isPos()) continue;
      lines.push({ at: Date.parse(`${iso}T12:00:00.000Z`), amount });
    }
    if (!lines.length) throw new Error("Aucun dépôt reconnu : une ligne par dépôt, par exemple « 2026-08-28 15,03 ».");
    const act = await this.activeTransactions();
    const existing = act.filter((t) => t.type === "SWAP" && t.asset === meta.depositAsset && t.counterAsset === shareAsset);
    const used = new Set<string>();
    const missing = lines.filter((l) => {
      const twin = existing.find((t) => !used.has(t.id) && Math.abs(Date.parse(t.timestamp) - l.at) <= 36 * 3600_000 && Dec.from(t.quantity).sub(l.amount).abs().lte(l.amount.mul("0.01")));
      if (twin) used.add(twin.id);
      return !twin;
    });
    const d = await this.dashboard();
    const pos = d.report.positions.find((p) => p.asset === shareAsset);
    const held = pos?.quantity ?? Dec.ZERO;
    const perf = await this.vaultPerformance(shareAsset);
    const unexplained = Dec.max(held.sub(perf?.knownShares ?? Dec.ZERO), Dec.ZERO);
    const walletId = [...(pos?.byWallet ?? [])].sort((x, y) => y.quantity.cmp(x.quantity))[0]?.walletId ?? null;
    if (!missing.length || !unexplained.gt("0.000001") || !walletId) return { declared: lines.length, known: lines.length - missing.length, added: 0, shares: Dec.ZERO };
    const total = Dec.sum(missing.map((l) => l.amount));
    const cur = ((s.currency as string) || "EUR") as FiatCurrency;
    for (const l of missing) {
      await this.addTransaction({ walletId, type: "SWAP", asset: meta.depositAsset, quantity: l.amount.toString(), counterAsset: shareAsset, counterQuantity: unexplained.mul(l.amount).div(total).toString(), timestamp: new Date(l.at).toISOString(), currency: cur, notes: "[dépôt vault déclaré] Dépôt dans le vault, saisi d'après l'interface du vault" });
    }
    return { declared: lines.length, known: lines.length - missing.length, added: missing.length, shares: unexplained };
  }

  /** Toutes les saisies manuelles, tous wallets confondus (pour les gérer en un endroit). */
  async allManualOperations(): Promise<Transaction[]> {
    return (await this.transactions()).filter((t) => t.source === "manual").sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  /** Opérations saisies à la main sur un compte (pour les modifier ou les supprimer). */
  async manualOperations(accountId: string): Promise<Transaction[]> {
    return (await this.transactions())
      .filter((t) => t.source === "manual" && (t.walletId === accountId || t.counterWalletId === accountId))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  /**
   * Une réception vient de MON compte d'exchange (retrait OKX → wallet) : transfert interne du
   * compte vers le wallet (le token garde le prix de revient de l'achat sur l'exchange).
   * `remember` mémorise l'adresse d'envoi de l'exchange : les retraits suivants sont reconnus seuls.
   */
  async markReceivedFromOwnAccount(txId: string, accountId: string, remember: boolean): Promise<{ address: string | null }> {
    const t = (await this.allTransactions()).find((x) => x.id === txId);
    if (!t) throw new Error("Transaction introuvable.");
    const address = sourceOf(t);
    await this.repos.settings.set(`cex_rx:${txId}`, accountId);
    if (remember && address) {
      const key = `cex_withdraw:${accountId}`;
      let list: string[] = [];
      try { list = JSON.parse((await this.settings())[key] || "[]"); } catch { list = []; }
      if (!list.includes(address)) await this.repos.settings.set(key, JSON.stringify([...list, address]));
    }
    this.changed();
    await this.rebuildReconciliation();
    return { address };
  }
  async unmarkReceivedFromOwnAccount(txId: string, forgetAddress: boolean): Promise<void> {
    const t = (await this.allTransactions()).find((x) => x.id === txId);
    await this.repos.settings.set(`cex_rx:${txId}`, "");
    const address = t ? sourceOf(t) : null;
    if (forgetAddress && address) {
      const s = await this.settings();
      for (const [k, v] of Object.entries(s)) {
        if (!k.startsWith("cex_withdraw:") || !v) continue;
        let list: string[] = [];
        try { list = JSON.parse(v); } catch { list = []; }
        if (list.includes(address)) await this.repos.settings.set(k, JSON.stringify(list.filter((a) => a !== address)));
      }
    }
    this.changed();
    await this.rebuildReconciliation();
  }

  /** Annule l'association d'un envoi (et oublie son adresse si demandé). */
  async unmarkSentToOwnAccount(txId: string, forgetAddress: boolean): Promise<void> {
    const t = (await this.allTransactions()).find((x) => x.id === txId);
    await this.repos.settings.set(`cex_tx:${txId}`, "");
    const address = t ? destinationOf(t) : null;
    if (forgetAddress && address) for (const w of await this.repos.wallets.all()) await this.removeDepositAddress(w.id, address);
    this.changed();
    await this.rebuildReconciliation();
  }

  /** Adresses de dépôt d'un compte d'exchange (enregistrées avant ou après un envoi). */
  async depositAddresses(accountId: string): Promise<string[]> {
    const v = (await this.settings())[`cex_deposit:${accountId}`];
    try { return v ? (JSON.parse(v) as string[]) : []; } catch { return []; }
  }
  async addDepositAddress(accountId: string, address: string): Promise<void> {
    const a = address.trim();
    if (!/^[a-z0-9]{20,90}$/i.test(a)) throw new Error("Adresse invalide : colle l'adresse de dépôt telle que l'exchange l'affiche.");
    const list = await this.depositAddresses(accountId);
    if (!list.some((x) => x.toLowerCase() === a.toLowerCase())) list.push(a);
    await this.setSetting(`cex_deposit:${accountId}`, JSON.stringify(list));
    await this.rebuildReconciliation();
  }
  async removeDepositAddress(accountId: string, address: string): Promise<void> {
    const list = (await this.depositAddresses(accountId)).filter((x) => x.toLowerCase() !== address.toLowerCase());
    await this.setSetting(`cex_deposit:${accountId}`, list.length ? JSON.stringify(list) : "");
    await this.rebuildReconciliation();
  }

  /** Déclare un compte sans adresse (exchange) actif ou non : actif = ses avoirs comptent. */
  async setExchangeActive(walletId: string, active: boolean): Promise<void> {
    await this.setSetting(`exchange_active:${walletId}`, active ? "1" : "");
  }

  /** Solde affiché par l'exchange pour un token (contrôle) ; `null` efface le contrôle. */
  async setDeclaredBalance(walletId: string, asset: string, quantity: string | null): Promise<void> {
    const s = await this.settings();
    let m: Record<string, { q: string; at: string }> = {};
    try { m = JSON.parse(s[`exchange_declared:${walletId}`] || "{}"); } catch { m = {}; }
    if (quantity === null || quantity.trim() === "") delete m[asset];
    else m[asset] = { q: Dec.from(quantity.replace(",", ".")).toString(), at: new Date(this.now()).toISOString() };
    await this.setSetting(`exchange_declared:${walletId}`, JSON.stringify(m));
  }

  /**
   * Comptes d'exchange (wallets sans adresse) : avoirs CALCULÉS d'après les mouvements
   * (achats, dépôts, retraits, ventes), valeur, et écart avec le solde déclaré s'il existe.
   * Un exchange ne se lit pas sur une blockchain : ce contrôle est la seule vérification.
   */
  exchangeAccounts(): Promise<{ id: string; name: string; active: boolean; value: Dec; rows: { asset: string; symbol: string; quantity: Dec; value: Dec | null; declared: Dec | null; declaredAt: string | null; gap: Dec | null }[] }[]> {
    return this.memo("exchangeAccounts", () => this.exchangeAccountsImpl());
  }
  private async exchangeAccountsImpl(): Promise<{ id: string; name: string; active: boolean; value: Dec; rows: { asset: string; symbol: string; quantity: Dec; value: Dec | null; declared: Dec | null; declaredAt: string | null; gap: Dec | null }[] }[]> {
    const [wallets, s] = await Promise.all([this.repos.wallets.all(), this.settings()]);
    const d = await this.dashboard();
    // Quantités par compte, sans rejouer l'historique : ce que le rapport du Dashboard attribue
    // encore au compte (compte actif), plus ce qu'il en a sorti « hors suivi » (compte inactif).
    const held = new Map<string, Dec>(); // clé : wallet|token
    const add = (w: string, asset: string, q: Dec) => held.set(`${w}|${asset}`, (held.get(`${w}|${asset}`) ?? Dec.ZERO).add(q));
    for (const p of d.report.positions) for (const bw of p.byWallet) add(bw.walletId, p.asset, bw.quantity);
    for (const t of d.adjustments) if (t.source === "scope" && t.walletId) add(t.walletId, t.asset, Dec.from(t.quantity));
    const out = [];
    for (const w of wallets.filter((x) => isComputedAccount(x))) {
      let declared: Record<string, { q: string; at: string }> = {};
      try { declared = JSON.parse(s[`exchange_declared:${w.id}`] || "{}"); } catch { declared = {}; }
      const rows = [];
      const assets = new Set<string>(Object.keys(declared));
      for (const [k, q] of held) if (k.startsWith(`${w.id}|`) && q.gt("0.000000001")) assets.add(k.slice(w.id.length + 1));
      for (const asset of assets) {
        const quantity = Dec.max(held.get(`${w.id}|${asset}`) ?? Dec.ZERO, Dec.ZERO);
        const price = d.prices.get(asset)?.price ?? null;
        const dec = declared[asset] ? Dec.from(declared[asset]!.q) : null;
        rows.push({ asset, symbol: d.symbols.get(asset) ?? asset.toUpperCase(), quantity, value: price ? quantity.mul(price) : null, declared: dec, declaredAt: declared[asset]?.at ?? null, gap: dec ? quantity.sub(dec) : null });
      }
      rows.sort((a, b) => (b.value ?? Dec.ZERO).cmp(a.value ?? Dec.ZERO));
      out.push({ id: w.id, name: w.name, active: s[`exchange_active:${w.id}`] === "1", value: Dec.sum(rows.map((r) => r.value ?? Dec.ZERO)), rows });
    }
    return out;
  }

  /**
   * « Mes versements » : euros mis de ta poche (liquide, virements…), saisis ou importés par toi.
   * N'AJOUTENT RIEN au portefeuille (ni achat, ni token, ni fiscalité) : seulement à « Tu as versé »
   * et au résultat affichés (voir `dashboardContributions`).
   */
  async contributions(): Promise<{ id: string; date: string; amount: Dec; note: string }[]> {
    const s = await this.settings();
    try {
      const raw = JSON.parse(s.contributions || "[]") as { id: string; date: string; amount: string; note?: string }[];
      return raw.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.date) && Dec.tryFrom(c.amount)).map((c) => ({ id: c.id, date: c.date, amount: Dec.from(c.amount), note: c.note ?? "" })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    } catch { return []; }
  }

  async setContributions(list: { id?: string; date: string; amount: Dec | string; note?: string }[]): Promise<void> {
    const clean = list
      .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.date) && Dec.tryFrom(String(c.amount)))
      .map((c, i) => ({ id: c.id || `v${Date.now().toString(36)}${i}`, date: c.date, amount: Dec.from(String(c.amount)).toString(), note: (c.note ?? "").slice(0, 200) }));
    await this.setSetting("contributions", clean.length ? JSON.stringify(clean) : "");
  }

  /**
   * Référence d'affichage uniquement (ni registre, ni fiscalité). Par défaut, les versements saisis S'AJOUTENT aux
   * achats nets calculés : en saisir un ne remet jamais « Tu as versé » à zéro. Réglage `contribution_base` = "replace" :
   * la liste est complète et remplace les achats nets (choix explicite). Sans versement : null.
   * Espèces des exchanges : comptées avec une liste complète ; en ajout, au plus à hauteur des versements ajoutés
   * (le reste vient d'achats/ventes déjà pris en compte dans les achats nets).
   */
  async dashboardContributions() {
    const rows = await this.contributions();
    if (!rows.length) return null;
    const replace = (await this.settings()).contribution_base === "replace";
    const added = Dec.sum(rows.map(c => c.amount));
    const net = (await this.dashboard()).global.versed;
    const ex = await this.exchangeCash();
    const cap = (cash: Dec, upTo: Dec) => (replace || cash.lt(upTo) ? cash : upTo);
    return { rows, replace, added, net, total: replace ? added : net.add(added), cash: cap(ex.total, added), cashAccounts: ex.accounts,
      cashAtYearEnd: (year: number, addedThen: Dec) => cap(ex.atYearEnd(year), addedThen) };
  }

  /** La référence manuelle n'affecte ni le registre des transactions, ni la fiscalité, ni le TWR. */
  async dashboardHistory() {
    const [h, basis] = await Promise.all([this.history("ALL"), this.dashboardContributions()]);
    if (!basis) return { points: h.points, manual: false, replace: false };
    const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" });
    const byDay = new Map(h.points.map(p => [calendar.format(new Date(p.timestamp)), p]));
    const today = new Date(this.now()).toISOString();
    const dayNow = calendar.format(new Date(today));
    const dates = new Set([...byDay.keys(), ...basis.rows.map(c => c.date), dayNow]);
    const currentValue = (await this.dashboard()).global.value.add(basis.cash);
    let index = 0, total = Dec.ZERO, net = Dec.ZERO;
    const points = [...dates].sort().map(day => {
      while (index < basis.rows.length && basis.rows[index]!.date <= day) total = total.add(basis.rows[index++]!.amount);
      const point = byDay.get(day);
      const current = day === dayNow;
      // achats nets connus à cette date (gardés les jours ajoutés pour un versement)
      if (!basis.replace) net = current ? basis.net : point?.netInvested ?? net;
      return {
        timestamp: point?.timestamp ?? (current ? today : day + "T12:00:00.000Z"),
        // espèces des comptes d'exchange : comptées à chaque date (solde de fin d'année d'après les
        // relevés), pas seulement aujourd'hui — sinon la courbe fait un saut au dernier point
        value: current ? currentValue : point?.value != null ? point.value.add(basis.cashAtYearEnd(Number(day.slice(0, 4)), total)) : null,
        netInvested: net.add(total),
      };
    });
    // Jour ajouté seulement pour la marche d'un versement : aucune valeur ce jour-là. Plutôt qu'une
    // coupure de la courbe, il prend la valeur du segment déjà tracé entre les deux points connus qui
    // l'entourent (interpolation à la date) ; avant le premier point connu, la lacune reste visible.
    const known = points.map((p, i) => (p.value != null ? i : -1)).filter((i) => i >= 0);
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      if (p.value != null || byDay.has(calendar.format(new Date(p.timestamp)))) continue;
      const prev = [...known].reverse().find((k) => k < i), next = known.find((k) => k > i);
      if (prev === undefined || next === undefined) continue;
      const a = points[prev]!, b = points[next]!;
      const t = (Date.parse(p.timestamp) - Date.parse(a.timestamp)) / (Date.parse(b.timestamp) - Date.parse(a.timestamp));
      p.value = a.value!.add(b.value!.sub(a.value!).mul(Math.min(1, Math.max(0, t)).toFixed(6)));
    }
    return { points, manual: true, replace: basis.replace };
  }

  /**
   * Espèces (euros) restées sur les comptes d'exchange actifs, d'après leurs relevés : par compte, au
   * total et à une fin d'année. Relevés qui se chevauchent : le plus long fait foi ; relevé annulé : ignoré.
   */
  async exchangeCash(): Promise<{ total: Dec; accounts: { name: string; amount: Dec }[]; atYearEnd: (year: number) => Dec }> {
    const s = await this.settings();
    const undone = new Set((await this.repos.imports.all()).filter((b) => b.undone_at).map((b) => b.id));
    const wallets = await this.myWallets();
    type Cash = { batch: string; currency: string; total: string; first: string; last: string; byYearEnd: Record<string, string> };
    const per: { name: string; batches: Cash[] }[] = [];
    for (const w of wallets) {
      if (w.address || s[`exchange_active:${w.id}`] !== "1") continue;
      let list: Cash[] = [];
      try { list = JSON.parse(s[`exchange_cash:${w.id}`] || "[]") as Cash[]; } catch { /* illisible */ }
      list = list.filter((c) => !undone.has(c.batch) && c.currency === (s.currency || "EUR").toUpperCase());
      // relevés qui se chevauchent : le plus long d'abord, les autres seulement s'ils couvrent une autre période
      const kept: Cash[] = [];
      for (const c of list.sort((a, b) => (Date.parse(b.last) - Date.parse(b.first)) - (Date.parse(a.last) - Date.parse(a.first)))) {
        if (!kept.some((k) => c.first <= k.last && c.last >= k.first)) kept.push(c);
      }
      if (kept.length) per.push({ name: w.name, batches: kept });
    }
    const at = (c: Cash, year: number) => {
      const ys = Object.keys(c.byYearEnd).filter((y) => Number(y) <= year).sort();
      return ys.length ? Dec.from(c.byYearEnd[ys[ys.length - 1]!]!) : Dec.ZERO;
    };
    // solde négatif = relevé incomplet (dépôts plus anciens absents) : jamais compté, plutôt qu'un chiffre faux
    const accounts = per.map((p) => ({ name: p.name, amount: Dec.sum(p.batches.map((c) => Dec.from(c.total))) })).filter((a) => a.amount.isPos());
    return {
      total: Dec.sum(accounts.map((a) => a.amount)),
      accounts,
      atYearEnd: (year) => Dec.sum(per.map((p) => Dec.max(Dec.sum(p.batches.map((c) => at(c, year))), Dec.ZERO))),
    };
  }

  /** Même base que le tableau de bord, au total et à chaque fin d'année. */
  async contributionReport(): Promise<{ replace: boolean; net: Dec; added: Dec; total: Dec; value: Dec; cash: { name: string; amount: Dec }[]; cashTotal: Dec; result: Dec; pct: Dec | null; years: { year: number; versed: Dec; value: Dec | null; result: Dec | null }[] } | null> {
    const b = await this.dashboardContributions();
    if (!b) return null;
    const value = (await this.dashboard()).global.value.add(b.cash);
    const result = value.sub(b.total);
    const h = await this.history("ALL").catch(() => ({ points: [] as { timestamp: string; value: Dec; netInvested: Dec }[] }));
    const last = new Date(this.now()).getFullYear();
    const firstPoint = b.replace ? undefined : h.points[0]?.timestamp.slice(0, 4);
    const first = Math.min(Number(b.rows[0]!.date.slice(0, 4)), Number(firstPoint ?? last));
    const years: { year: number; versed: Dec; value: Dec | null; result: Dec | null }[] = [];
    for (let y = first; y <= last; y++) {
      const end = `${y}-12-31`;
      const added = Dec.sum(b.rows.filter((c) => c.date <= end).map((c) => c.amount));
      // valeur au 31 décembre (dernier point de l'année) ; année en cours : aujourd'hui
      const pt = [...h.points].reverse().find((p) => p.timestamp.slice(0, 10) <= end);
      const versed = y === last ? b.total : b.replace ? added : added.add(pt?.netInvested ?? Dec.ZERO);
      const v = y === last ? value : pt && pt.timestamp.slice(0, 4) === String(y) ? pt.value.add(b.cashAtYearEnd(y, added)) : null;
      years.push({ year: y, versed, value: v, result: v ? v.sub(versed) : null });
    }
    return { replace: b.replace, net: b.net, added: b.added, total: b.total, value, cash: b.cash.isPos() ? b.cashAccounts : [], cashTotal: b.cash, result, pct: b.total.isPos() ? result.div(b.total) : null, years };
  }

  /**
   * « Comprendre l'écart » d'un compte d'exchange : chaque mouvement de ce token sur ce compte,
   * EXACTEMENT comme le moteur le compte (même rejeu, observé), avec le total au fil du temps,
   * l'origine de chaque ligne (relevé importé, envoi d'un de tes wallets rapproché, saisie,
   * ajustement d'Orbit) et les doublons probables (même quantité entrée deux fois à quelques jours d'écart).
   */
  async exchangeMovements(accountId: string, asset: string): Promise<{ rows: { id: string; timestamp: string; type: string; delta: Dec; total: Dec; origin: "import" | "linked" | "manual" | "orbit"; detail: string; duplicate: boolean }[]; total: Dec }> {
    const s = await this.settings();
    const d = await this.dashboard();
    const txs = await this.activeTransactions();
    const names = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.name]));
    const eo = this.engineOpts(s);
    const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst, eo.rewardFunded);
    const per = new Map<string, { tx: Transaction; delta: Dec }>();
    ledger.walletTrace = (tx, w, a, delta) => {
      if (w !== accountId || a !== asset) return;
      const cur = per.get(tx.id);
      per.set(tx.id, { tx, delta: (cur?.delta ?? Dec.ZERO).add(delta) });
    };
    ledger.applyAll([...txs, ...spreadEstimatedRewards(d.adjustments, txs, this.now())]);
    let total = Dec.ZERO;
    const rows = [...per.values()].filter((r) => !r.delta.isZero()).sort((a, b) => (a.tx.timestamp < b.tx.timestamp ? -1 : a.tx.timestamp > b.tx.timestamp ? 1 : 0)).map(({ tx, delta }) => {
      total = total.add(delta);
      const other = tx.walletId === accountId ? tx.counterWalletId : tx.walletId;
      const origin: "import" | "linked" | "manual" | "orbit" =
        tx.source === "adjust" || tx.source === "scope" ? "orbit"
        : tx.walletId !== accountId ? "linked" // mouvement d'un de tes wallets relié à ce compte
        : tx.source === "manual" ? "manual"
        : "import";
      const detail = origin === "linked" ? `${names.get(other ?? "") ?? "un de tes wallets"}` : (tx.notes ?? "").replace(/\s*\[[^\]]*\]/g, "").slice(0, 140);
      // résultat de futures / perpétuels : nommé comme tel (ni vente, ni transfert)
      return { id: tx.id, timestamp: tx.timestamp, type: isPerpPnl(tx) ? (tx.type === "SELL" ? "PERP_LOSS" : "PERP_GAIN") : tx.type, delta, total, origin, detail, duplicate: false };
    });
    // doublons probables : deux entrées de même quantité (±0,5 %) à moins de 4 jours, d'origines différentes
    for (const a of rows) for (const b of rows) {
      if (a === b || !a.delta.isPos() || !b.delta.isPos() || a.origin === b.origin || a.type.startsWith("PERP_") || b.type.startsWith("PERP_")) continue;
      if (Math.abs(Date.parse(a.timestamp) - Date.parse(b.timestamp)) > 4 * 86400000) continue;
      if (a.delta.sub(b.delta).abs().lte(Dec.max(a.delta, b.delta).mul("0.005"))) { a.duplicate = true; b.duplicate = true; }
    }
    return { rows, total };
  }

  /**
   * Tokens à « coût d'acquisition manquant » (origine à justifier), par token : arrivés sans
   * achat retrouvé. Jamais comptés comme gratuits dans le PRU (voir core/cost.ts). Suivis par le moteur
   * (`AssetState.unknown`) : une vente en emporte sa part, au prorata, comme elle emporte sa part du coût.
   */
  async missingCost(): Promise<Map<string, Dec>> {
    const d = await this.dashboard();
    return new Map(d.report.positions.filter((p) => p.unknownQuantity.isPos()).map((p) => [p.asset, p.unknownQuantity]));
  }

  /**
   * Tokens à coût manquant, du plus gros au plus petit : `main` = assez gros pour compter (seuil des petits montants,
   * 1 € par défaut), `small` = le reste (poussières, ou sans cours donc sans effet sur une vente).
   */
  async missingCostRanked(): Promise<{ main: { asset: string; value: Dec }[]; small: number; symbols: Map<string, string>; held: Set<string> }> {
    const miss = await this.missingCost(), d = await this.dashboard();
    const dust = Dec.tryFrom((await this.settings()).dust_threshold || "1") ?? Dec.ONE;
    const all = [...miss].map(([asset, q]) => ({ asset, value: d.prices.get(asset)?.price?.mul(q) ?? Dec.ZERO }));
    const main = all.filter((x) => x.value.gte(dust)).sort((x, y) => y.value.cmp(x.value));
    return { main, small: all.length - main.length, symbols: d.symbols, held: new Set(d.report.positions.map((p) => p.asset)) };
  }

  /**
   * D'où vient un coût manquant, compte par compte, et ce qui peut le résoudre :
   * `history` = solde présent mais historique incomplet (relecture utile) ; `received` = réception précise, modifiable ; `other` = origine inconnue.
   */
  async missingCostWhere(asset: string): Promise<{ walletId: string | null; wallet: string; quantity: Dec; kind: "history" | "received" | "other"; pending: boolean; reread: string | null; txId: string | null; date: string }[]> {
    const d = await this.dashboard(), s = await this.settings(), names = new Map([...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].map((w) => [w.id, w.name]));
    const adj = new Set(d.adjustments.map((t) => t.id)), nets = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.network]));
    return [...(await this.activeTransactions()), ...d.adjustments]
      .filter((t) => t.asset === asset && (t.type === "TRANSFER_IN" || t.type === "DEPOSIT") && (t.notes ?? "").includes("[coût manquant]") && Dec.from(t.quantity).isPos())
      .map((t) => {
        const kind = (t.notes ?? "").includes("[écart non expliqué]") && ARCHIVE_REST[nets.get(t.walletId ?? "") ?? ""] ? "history" as const : adj.has(t.id) ? "other" as const : "received" as const;
        const at = Number(s[`archive_reread_at:${t.walletId}`] || "0");
        return { walletId: t.walletId, wallet: names.get(t.walletId ?? "") ?? "", quantity: Dec.from(t.quantity), kind, pending: s[`archive_reread:${t.walletId}`] === "1", reread: at ? new Date(at).toISOString() : null, txId: adj.has(t.id) ? null : t.id, date: t.timestamp };
      })
      .sort((a, b) => b.quantity.cmp(a.quantity));
  }
  /** Tokens échangés contre celui-ci alors qu'ils avaient, eux ou ce qui les a payés, un prix d'achat inconnu. */
  async missingCostFrom(asset: string): Promise<string[]> {
    const d = await this.dashboard(), unknown = new Set<string>(), from = new Set<string>();
    for (const t of [...(await this.activeTransactions()), ...d.adjustments].sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0))) {
      if ((t.type === "TRANSFER_IN" || t.type === "DEPOSIT") && (t.notes ?? "").includes("[coût manquant]")) unknown.add(t.asset);
      else if (t.type === "SWAP" && t.counterAsset && unknown.has(t.asset)) { unknown.add(t.counterAsset); if (t.counterAsset === asset && t.asset !== asset) from.add(t.asset); }
    }
    return [...from];
  }
  /** Relit l'ancien historique de ces wallets (téléchargement d'abord, remplacement ensuite). */
  async rereadWallets(ids: readonly string[]): Promise<void> {
    for (const id of ids) await this.repos.settings.set(`archive_reread:${id}`, "1");
    this.changed();
    // seulement ceux-là : l'ancien historique d'Arc (très lent) attend sa propre relecture
    await this.syncAll(undefined, undefined, [...ids], { archiveOnly: true, origin: "reread" });
  }

  /**
   * Nolus : leases d'un wallet, gardés tels que lus (réglage `nolus_leases:<wallet>`, JSON) pour
   * relier les transactions (apport, remboursements, retour à la fermeture) et pour l'affichage.
   * Crée aussi les fiches « SOL · lease Nolus » et « dette USDC · Nolus », cotées comme leur token.
   */
  async saveNolusLeases(walletId: string, leases: NolusLease[]): Promise<void> {
    await this.repos.settings.set(`nolus_leases:${walletId}`, JSON.stringify(leases));
    const all = new Map((await this.repos.assets.all()).map((a) => [a.id, a]));
    for (const l of leases) {
      for (const [id, base, label] of [[leaseAssetId(l.short ? l.downPayment.asset : l.asset), l.short ? l.downPayment.asset : l.asset, "lease Nolus"], ...(l.live ? [[debtAssetId(l.live.debtAsset), l.live.debtAsset, "dette Nolus"]] : [])] as [string, string, string][]) {
        if (all.has(id)) continue;
        const u = all.get(base);
        const sym = u?.symbol ?? base.toUpperCase();
        const KNOWN: Record<string, string> = { sol: "solana", usdc: "usd-coin", cbbtc: "coinbase-wrapped-btc", eth: "ethereum", wbtc: "wrapped-bitcoin", atom: "cosmos", osmo: "osmosis", nls: "nolus" };
        const a = { id, symbol: label === "lease Nolus" ? `${sym} lease` : sym, name: `${sym} · ${label}`, network: "nolus", contractAddress: null, coingeckoId: u?.coingeckoId ?? KNOWN[base] ?? null, decimals: u?.decimals ?? 6 };
        await this.repos.assets.upsert(a);
        all.set(id, a);
      }
    }
  }

  /** Leases Nolus de tous les wallets (dernière lecture). */
  async nolusLeases(): Promise<(NolusLease & { walletId: string; walletName: string })[]> {
    const s = await this.settings();
    const ws = new Map((await this.myWallets()).map((w) => [w.id, w]));
    const out: (NolusLease & { walletId: string; walletName: string })[] = [];
    for (const [k, v] of Object.entries(s)) {
      if (!k.startsWith("nolus_leases:") || !v) continue;
      const walletId = k.slice(13);
      if (!ws.has(walletId)) continue;
      try { for (const l of JSON.parse(v) as NolusLease[]) out.push({ ...l, walletId, walletName: ws.get(walletId)!.name }); } catch { /* illisible : ignoré */ }
    }
    return out.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
  }

  /** Ce que la suppression d'un wallet effacerait (pour la confirmation). */
  async walletFootprint(id: string): Promise<{ synced: number; imported: number; manual: number }> {
    const own = (await this.allTransactions()).filter((t) => t.walletId === id);
    return { synced: own.filter((t) => !t.source.startsWith("import:") && t.source !== "manual").length, imported: own.filter((t) => t.source.startsWith("import:")).length, manual: own.filter((t) => t.source === "manual").length };
  }

  /**
   * Suppression DÉFINITIVE : le wallet, toutes ses transactions (synchronisées,
   * importées, saisies), ses soldes et ses réglages. Les transferts de tes autres
   * wallets vers lui restent, sans lien. Irréversible (sauf sauvegarde).
   */
  async deleteWallet(id: string): Promise<void> {
    await this.repos.wallets.delete(id);
    const s = await this.settings();
    for (const k of Object.keys(s)) if (k.endsWith(`:${id}`) && /^(sync_status|unbonding|ledger_account|perp_hist_at|verify|import_wallet|lst_(locked|bonds|reread))/.test(k)) await this.repos.settings.set(k, "");
    this.changed();
    await this.rebuildReconciliation().catch(orRecord("app.ts:1101", 0));
  }

  /** Archive un wallet : il disparaît de la liste mais son historique reste. */
  async archiveWallet(id: string) {
    await this.repos.wallets.archive(id);
    this.changed();
  }

  private async ownedAddresses(): Promise<Map<string, string>> {
    const m = new Map<string, string>();
    const st = await this.settings();
    for (const w of await this.repos.wallets.all()) {
      if (w.isOwned === false || !w.address) continue;
      m.set(w.address, w.id);
      // compte Bitcoin par clé (xpub…) : toutes ses adresses utilisées sont aussi « à toi » — un envoi entre
      // deux comptes Ledger est alors reconnu comme transfert interne, pas comme une vente
      try { for (const a of JSON.parse(st[`btc_addresses:${w.id}`] || "[]") as string[]) if (!m.has(a)) m.set(a, w.id); } catch { /* aucun */ }
    }
    return m;
  }

  // ─────────────────────────── Synchronisation ────────────────────────

  /** Résultat de la dernière synchronisation d'un wallet (persistant). */
  async syncStatus(walletId: string): Promise<SyncStatus | null> {
    const s = await this.settings();
    const raw = s[`sync_status:${walletId}`];
    return raw ? (JSON.parse(raw) as SyncStatus) : null;
  }

  priceStatus() {
    return { ...priceStatus, refreshing: this.priceRefreshing };
  }

  /** « Soldes précédents conservés » : le dire, plutôt que « soldes à jour ». */
  private balancesWord(e: string) { return /Soldes précédents conservés/.test(e) ? "soldes précédents conservés" : /Ancien solde SOL/.test(e) ? "tokens à jour, ancien solde SOL conservé" : "soldes à jour"; }
  private withoutKept(e: string) { return e.replace(/\s*(Soldes précédents conservés|Ancien solde SOL conservé)\.?/g, "").trim(); }
  /** Historique lu, il en reste une partie (serveurs saturés, lecture par étapes) : pas une panne. */
  private partlyRead(e: string) { return !this.withoutKept(e) || /à relire|à compléter/.test(e); }
  async syncWallet(walletId: string, onProgress?: (m: string) => void, signal?: AbortSignal, opts: { finalize?: boolean; archiveOnly?: boolean } = { finalize: true }) {
    const at = new Date(this.now()).toISOString();
    const net = (await this.repos.wallets.all()).find((x) => x.id === walletId)?.network ?? "";
    try {
      const fresh = !!COSMOS_CHAINS[net] && !opts.archiveOnly && !(await this.repos.wallets.get(walletId))?.syncCursor;
      const r = await this.syncWalletInner(walletId, onProgress, signal, opts.archiveOnly);
      // Solana : une transaction par seconde environ (limite du serveur public) ; étapes enregistrées, enchaînées tant
      // que la lecture avance. Bittensor : même principe (serveurs d'archives au débit limité)
      if (net === "solana" || net === "bittensor") {
        const cursor = async () => (await this.repos.wallets.get(walletId))?.syncCursor ?? "";
        const t0 = Date.now();
        for (let from = ""; /à relire|à compléter/.test(r.historyError ?? "") && Date.now() - t0 < FIRST_READ_BUDGET_MS && !signal?.aborted;) {
          const at0 = await cursor();
          if (!at0 || at0 === from) break; // plus aucun progrès : la suite à la prochaine synchro
          from = at0;
          const x = await this.syncWalletInner(walletId, onProgress, signal, false, true);
          r.inserted += x.inserted; r.skipped += x.skipped; r.unpriced = x.unpriced; r.historyError = x.historyError; r.partialError = x.partialError;
        }
      }
      // Première lecture : l'historique ancien se lit PAR ÉTAPES, chacune enregistrée. Une fermeture de l'application
      // ne perd que l'étape en cours (quelques minutes au plus), pas toute la lecture.
      if (fresh) {
        const reached = async () => Number(((await this.settings())[`deep_from:${walletId}`] ?? "").split("|")[0]) || 0;
        const t0 = Date.now();
        for (let from = await reached(); from && !r.historyError && Date.now() - t0 < FIRST_READ_BUDGET_MS && !signal?.aborted;) {
          const x = await this.syncWalletInner(walletId, onProgress, signal, false, true);
          r.inserted += x.inserted; r.skipped += x.skipped; r.unpriced = x.unpriced; r.partialError = x.partialError; r.unknownDenoms = [...new Set([...r.unknownDenoms, ...x.unknownDenoms])];
          const now = await reached();
          if (x.historyError || !now || now >= from) break; // panne, fini, ou aucun progrès : la suite à la prochaine synchro
          from = now;
        }
      }
      if (opts.finalize) {
        onProgress?.("Rapprochement des transferts…");
        await this.repairUnknownAssets().catch(orRecord("app.ts:1135", 0));
        await this.rebuildReconciliation().catch(orRecord("app.ts:1136", 0));
        await this.autoClassify().catch(orRecord("app.ts:1137", 0));
      }
      const parts = r.historyError
        ? [`${this.balancesWord(r.historyError)} ; ${this.partlyRead(r.historyError) ? "lecture incomplète" : "historique des transactions indisponible sur ce serveur"} (${explainNetworkError(new Error(this.withoutKept(r.historyError) || "suite à la prochaine synchro")).replace(/\.$/, "")})`]
        : [`${r.inserted} nouvelle(s) transaction(s)`];
      if (r.skipped) parts.push(`${r.skipped} antérieure(s) à ton solde d'ouverture (visibles, hors calcul)`);
      if (r.ignoredSpam) parts.push(`${r.ignoredSpam} token(s) reçu(s) sans ton action ignoré(s) (spam)`);
      if (r.unpriced) parts.push(`${r.unpriced} sans prix`);
      if (r.partialError) parts.push(r.partialError);
      await this.repos.settings.set(`sync_status:${walletId}`, JSON.stringify({ at, ok: !unreadHistory(r.historyError), message: parts.join(" · ") } satisfies SyncStatus));
      // historique lu ou non : sans historique, l'absence d'arrivée d'un token ne prouve rien
      await this.repos.settings.set(`history_unread:${walletId}`, r.historyError ? "1" : "");
      const okNet = (await this.repos.wallets.all()).find((x) => x.id === walletId)?.network;
      if (okNet) { await this.repos.settings.set(`dead_count:${okNet}`, ""); await this.repos.settings.set(`dead_since:${okNet}`, ""); }
      this.changed();
      return r;
    } catch (e) {
      // arrêt voulu (bouton « Arrêter ») : pas un échec — l'état d'avant est gardé, aucune notification
      if (signal?.aborted && this.stoppedByUser(walletId)) throw new Error("Arrêtée à ta demande");
      const message = explainNetworkError(e);
      await this.repos.settings.set(`sync_status:${walletId}`, JSON.stringify({ at, ok: false, message } satisfies SyncStatus));
      this.changed(); // l'échec doit apparaître tout de suite (carte du wallet, alertes)
      this.changed();
      throw new Error(message);
    }
  }

  /**
   * Teste chaque service utilisé et explique ce qui bloque. Sert à
   * comprendre pourquoi prix ou synchronisation ne fonctionnent pas.
   */
  async diagnose(): Promise<{ service: string; ok: boolean; detail: string; ms: number }[]> {
    const s = await this.settings();
    const tests: { service: string; url: string }[] = [
      { service: "Prix (CoinGecko)", url: "https://api.coingecko.com/api/v3/simple/price?ids=cosmos&vs_currencies=eur" },
    ];
    for (const w of await this.repos.wallets.all()) {
      const chain = COSMOS_CHAINS[w.network];
      if (chain && w.address) {
        for (const base of chain.restEndpoints) {
          tests.push({ service: `${w.name} — solde (${new URL(base).host})`, url: `${base}/cosmos/bank/v1beta1/balances/${w.address}` });
          tests.push({ service: `${w.name} — historique (${new URL(base).host})`, url: `${base}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`message.sender='${w.address}'`)}&page=1&limit=1&order_by=ORDER_BY_DESC` });
        }
      }
      if (w.network === "bitcoin" && w.address) tests.push({ service: `${w.name} — mempool.space`, url: `https://mempool.space/api/address/${w.address}` });
    }
    const out = [];
    for (const t of tests) {
      const t0 = Date.now();
      try {
        const res = await this.deps.fetchFn(t.url);
        const body = await res.text();
        out.push({ service: t.service, ok: res.ok, ms: Date.now() - t0, detail: res.ok ? "OK" : explainNetworkError(new Error(`HTTP ${res.status} ${body.slice(0, 120)}`)) });
      } catch (e) {
        out.push({ service: t.service, ok: false, ms: Date.now() - t0, detail: explainNetworkError(e) });
      }
    }
    void s;
    return out;
  }

  /**
   * Version des règles d'identification des tokens. Quand elles s'améliorent
   * (ex. décimales des tokens Stride), les identifications en cache sont
   * oubliées une fois pour être refaites correctement.
   */
  // 12 : frais d'un compound REStake (MsgExec signé par le robot) jamais attribués à
  //      l'adresse quand le nœud ne donne pas « fee_payer » (transactions anciennes)
  // 13 : un token dont l'origine est invérifiable, ou dont le nom imite un vrai (« usdc »),
  //      n'est plus compté comme le vrai (faux USDC sur Osmosis compté 36 000 vrais USDC)
  static readonly DENOM_RULES = "13";
  private async refreshDenomRules() {
    const s = await this.settings();
    if (s.denom_rules === PortfolioApp.DENOM_RULES) return;
    await this.repos.assets.clearDenoms();
    // Les transactions déjà synchronisées ont pu être enregistrées avec une
    // mauvaise identification (ex. décimales) : chaque wallet sera re-téléchargé.
    for (const w of await this.repos.wallets.all()) if (w.address) await this.repos.settings.set(`resync_needed:${w.id}`, "1");
    await this.repos.settings.set("denom_rules", PortfolioApp.DENOM_RULES);
  }

  /** Durée d'une étape de l'historique ancien (défaut : celle du connecteur, 3 min) ; modifiable dans les tests. */
  deepStageMs: number | undefined = undefined;

  private async syncWalletInner(walletId: string, onProgress?: (m: string) => void, signal?: AbortSignal, archiveOnly = false, resuming = false) {
    await this.refreshDenomRules();
    // relecture complète programmée (écart non expliqué) : faite APRÈS la synchro normale, à part
    // (rereadScheduled) — elle ne retient plus les autres wallets ni les transactions du jour
    if (archiveOnly) {
      await this.repos.settings.set(`archive_reread:${walletId}`, "");
      await this.repos.settings.set(`archive_reread_at:${walletId}`, String(this.now()));
    }
    // Règles d'identification corrigées : transactions synchronisées re-téléchargées.
    // RIEN n'est supprimé avant que le nouveau téléchargement ait réussi, et les
    // transactions anciennes que les serveurs publics n'ont plus sont CONSERVÉES
    // (elles sont immuables : seul leur stockage chez les nœuds disparaît).
    // relecture complète demandée par l'utilisateur : uniquement sur le serveur d'archive, sans limite de temps
    // réseau sans indexeur (Arc) : la lecture « longue » en arrière-plan CONTINUE de remonter le
    // passé là où elle s'était arrêtée — rien n'est relu ni effacé
    const logsChain = !!EVM_CHAINS[(await this.repos.wallets.get(walletId))?.network ?? ""]?.logsFrom;
    // Injective : wallet lu autrefois sur les nœuds (quelques semaines d'historique) → une relecture complète,
    // une seule fois, sur l'indexeur officiel qui a tout l'historique
    const w0 = await this.repos.wallets.get(walletId);
    const injFull = w0?.network === "injective" && !!w0.syncCursor && (await this.settings())[`inj_full:${walletId}`] !== "1";
    const wipe = (archiveOnly && !logsChain) || (await this.settings())[`resync_needed:${walletId}`] === "1" || injFull;
    this.setWalletProgress(walletId, { phase: !w0?.syncCursor ? "first" : wipe ? "full" : "update" });
    if (archiveOnly && logsChain) onProgress?.("Historique ancien : lecture du passé (environ une heure au plus, en arrière-plan)…");
    else if (archiveOnly) onProgress?.("Relecture complète depuis le serveur d'archive (peut prendre de longues minutes)…");
    else if (wipe) onProgress?.("Nouveau téléchargement complet de l'historique…");
    // Les versions précédentes ne gardaient pas les transactions antérieures au
    // solde d'ouverture : une fois par wallet, on repart du début pour les récupérer.
    const st = await this.settings();
    if (st.history_start && st[`backfill_v1:${walletId}`] !== "1") {
      await this.repos.wallets.markSynced(walletId, null);
      await this.repos.settings.set(`backfill_v1:${walletId}`, "1");
    }
    const w = await this.repos.wallets.get(walletId);
    if (!w || !w.address) return { inserted: 0, skipped: 0, unpriced: 0, unknownDenoms: [] as string[], historyError: undefined as string | undefined, partialError: undefined as string | undefined, ignoredSpam: 0, rescued: undefined as number | undefined };
    const s = await this.settings();
    const store = {
      load: (n: string) => this.repos.assets.denoms(n),
      save: async (n: string, denom: string, info: { assetId: string; exponent: number }, symbol: string) => {
        await this.repos.assets.ensure(info.assetId, symbol);
        await this.repos.assets.saveDenom(n, denom, info.assetId, info.exponent);
      },
    };
    // Cosmos : les nœuds publics qui gardent le plus d'historique d'abord (classement mémorisé 7 jours)
    const chain = COSMOS_CHAINS[w.network];
    // au plus 10 s d'attente : sinon la synchro part avec les nœuds habituels et le
    // classement se termine en arrière-plan (il servira aux synchros suivantes)
    const ranking = chain ? await Promise.race([this.nodeRanking(w.network, w.address).catch(orRecord("app.ts:1239", null)), new Promise<null>((r) => setTimeout(() => r(null), 10000))]) : null;
    // archives connues d'abord (citizenweb3 : historique depuis 2019), puis le serveur le plus profond du classement
    const knownArchives = chain ? await this.archiveNodes(w.network) : [];
    const archives = chain ? [...new Set([...knownArchives, ...(ranking?.probes ?? []).filter((p) => p.ok && p.oldest).sort((a, b) => Date.parse(a.oldest!) - Date.parse(b.oldest!)).slice(0, 1).map((p) => p.base)])] : [];
    // synchro ordinaire : une archive disponible passe en tête (elle seule lit l'historique ancien) même si le
    // classement n'est pas encore prêt ; les autres serveurs ne lisent que les blocs récents. Une archive écartée
    // (pas de réponse depuis moins de 24 h) est laissée de côté : l'ancien historique sera lu à son retour.
    const deadNow = chain ? await this.deadNodes(w.network) : {};
    // première lecture du wallet (ou relecture complète) : TOUTES les archives d'office, même écartées par
    // un test raté — c'est le seul moment où l'historique ancien est lu en entier
    const firstRead = !w.syncCursor || wipe;
    const archiveFirst = chain ? knownArchives.filter((b) => firstRead || (!deadNow[b] && !ranking?.probes.some((p) => p.base === b && !p.ok))) : [];
    // Synchro courante (rien d'ancien à lire) : ménager les archives publiques. Un serveur ordinaire passe devant
    // seulement si le classement a VU qu'il remonte au-delà de la dernière synchro (9 jours de marge) ; sinon
    // l'archive reste en tête : un serveur trop court répondrait « rien » et une opération serait perdue.
    const pendingOld = !!Number((s[`deep_from:${w.id}`] ?? "").split("|")[0]) || !/^(\[\])?$/.test(s[`deep_gaps:${w.id}`] ?? "");
    const everyday = chain && !firstRead && !archiveOnly && !pendingOld && w.lastSync ? everydayNodes(ranking?.probes ?? [], w.lastSync, new Set(knownArchives), this.now()) : [];
    const endpoints = chain ? (archiveOnly && archives.length ? archives : [...new Set([...everyday, ...archiveFirst, ...(ranking?.endpoints.slice(0, 4) ?? []), ...chain.restEndpoints])]) : undefined;
    const c = createConnector(w.network, this.deps.fetchFn, store, w.network === "solana" && s.alchemy_api_key?.trim() ? [ALCHEMY_SOLANA, ...SOLANA_RPC] : endpoints);
    if (!c) throw new Error(`Réseau non supporté : ${w.network}`);
    // l'archive ne sert qu'à l'historique ; soldes, noms de tokens, staking… se lisent sur les serveurs ordinaires
    const ordinary = chain ? ordinaryFirst([...(ranking?.endpoints ?? []), ...chain.restEndpoints, ...(endpoints ?? [])], w.network) : [];
    if (c instanceof CosmosConnector) { const own = (s[`custom_rest:${w.network}`] ?? "").trim().replace(/\/+$/, ""); c.archiveEndpoints = new Set([...knownArchives, ...(own ? [own] : [])]); c.ordinaryEndpoints = ordinary; }
    const owned = await this.ownedAddresses();
    // dYdX : l'historique de trading (des milliers de points) est relu au plus une fois par 24 h,
    // sauf si le compte a des fonds (position possible) ; la valeur du compte est lue à chaque fois
    const lastPerp = Number((await this.settings())[`perp_hist_at:${w.id}`] || "0");
    const hasFunds = (await this.repos.balances.all()).some((b) => b.wallet_id === w.id && b.asset_id === "usdc" && Dec.from(b.liquid).gt("1"));
    // (relecture complète de l'adresse : l'historique de trading est toujours relu aussi)
    const perpHistory = w.network !== "dydx" || !w.syncCursor || !lastPerp || hasFunds || this.now() - lastPerp > 86400000;
    // historique ancien resté à lire (archive qui avait cessé de répondre) : repris de là
    const deepKey = `deep_from:${w.id}`;
    const deepFrom = wipe ? undefined : Number((s[deepKey] ?? "").split("|")[0]) || undefined;
    const gapsKey = `deep_gaps:${w.id}`;
    const gaps = wipe ? [] : (() => { try { return JSON.parse(s[gapsKey] || "[]") as [number, number][]; } catch { return []; } })();
    // Solana : comptes de tokens et de stake à relister depuis le début, une fois (voir solanaHoleOnce)
    const holeKey = `solana_hole:${w.id}`, relist = w.network === "solana" && !wipe && s[holeKey] === "1" && !!w.syncCursor?.includes("|A") && !/\|H/.test(w.syncCursor);
    const from = wipe ? null : relist ? `${w.syncCursor}|H` : w.syncCursor;
    const known = w.network === "solana" && from?.includes("|H") ? new Set((await this.repos.transactions.all()).filter((t) => t.walletId === w.id && t.txHash).map((t) => t.txHash!)) : undefined;
    const res = await c.sync({ walletId: w.id, address: w.address, cursor: from, known, ownedAddresses: owned, currency: s.currency as FiatCurrency, onProgress, signal, moonkitt: await this.moonkittOf(w, s), trackUnsolicited: s.track_unsolicited === "1", perpHistory, perpSince: w.network === "dydx" && !wipe ? (await this.repos.transactions.all()).filter((t) => t.walletId === w.id && t.source === "dydx:pnl").reduce<string | null>((m, t) => (!m || t.timestamp > m ? t.timestamp : m), null) : null, deepFrom, gaps, deepBudgetMs: archiveOnly ? 2 * 3600_000 : wipe && w.network === "solana" && w.syncCursor ? 40 * 60_000 : this.deepStageMs, patientDeep: !!chain && (firstRead || archiveOnly || resuming), nextStep: resuming });
    // arrêtée pendant la lecture : rien n'est enregistré (ni transactions ni curseur) — la synchro
    // suivante reprendra au même point
    if (signal?.aborted) throw new Error("Synchronisation arrêtée");
    if (w.network === "dydx" && perpHistory && !res.historyError && !res.partialError) await this.repos.settings.set(`perp_hist_at:${w.id}`, String(this.now()));
    const ignoredSpam = (c as { ignoredDenoms?: Set<string> }).ignoredDenoms?.size ?? 0;
    // REStake (recompound automatique) : autorisation de déléguer donnée à un robot, lue sans bloquer
    // attendu (quelques secondes au plus) : le statut est à jour dès la fin de la synchro
    if (chain && endpoints?.length) await this.readRestake(w.id, w.address, ordinary).catch(orRecord("app.ts:readRestake", undefined));
    // déstakings en cours (quantité + date de retour), rangés à part pour le suivi du staking
    const before = res.balancesIncomplete ? (await this.repos.balances.all()).filter((b) => b.wallet_id === w.id) : [];
    // Une seule partie manque (staking Solana) : elle seule garde son solde précédent. Avant, les tokens bien lus étaient jetés avec.
    const fresh = (id: string) => res.balances.filter((b) => b.assetId === id).reduce((a, b) => a.add(b.staked).add(b.unbonding), Dec.ZERO);
    // staking trouvé en partie : montré dès qu'il atteint ce qui était connu, jamais s'il ferait baisser le solde
    const held = res.keepAssets ? before.filter((b) => res.keepAssets!.includes(b.asset_id) && !(res.stakePart && fresh(b.asset_id).gte(Dec.from(b.staked).add(b.unbonding)))) : [];
    const keepBalances = before.length > 0 && !res.keepAssets;
    if (held.length) res.historyError = [res.historyError, "Ancien solde SOL conservé."].filter(Boolean).join(" ");
    if (keepBalances) res.historyError = [res.historyError, "Soldes précédents conservés."].filter(Boolean).join(" ");
    if (!keepBalances && !held.length) await this.repos.settings.set(`unbonding:${w.id}`, JSON.stringify(res.balances.filter((b) => b.assetId && b.unbondingEntries?.length).flatMap((b) => b.unbondingEntries!.map((e) => ({ asset: b.assetId, ...e })))));

    // Les prix historiques sont récupérés ENSUITE, en arrière-plan : la limite de
    // requêtes de CoinGecko ne ralentit plus la synchronisation.
    const missing = 0;
    // Les mouvements antérieurs au solde d'ouverture importé y sont déjà
    // inclus : les réimporter les compterait deux fois.
    // seulement si un solde d'ouverture est réellement actif (pas un import annulé)
    const cutoff = s.history_start && (await this.openingBalances()).length ? s.history_start : "";
    const imported = (await this.allTransactions()).filter(t => t.walletId === w.id && t.txHash && t.source.startsWith("import:"));
    let all = res.transactions;
    if (imported.length && chain) all = unmatchedCosmosEvents(all, imported);
    else if (imported.length) {
      // Les signatures Solana sont sensibles à la casse.
      const hashKey = (h: string) => w.network === "solana" ? h : h.toLowerCase();
      const known = new Set(imported.map(t => hashKey(t.txHash!)));
      all = all.filter(t => !t.txHash || !known.has(hashKey(t.txHash)));
    }
    // Antérieures au solde d'ouverture : enregistrées et visibles (pour retracer
    // l'historique), mais hors calcul — elles y sont déjà comptées.
    const cutoffLabel = cutoff ? new Date(cutoff).toLocaleDateString("fr-FR") : "";
    const final = all.map((t) =>
      cutoff && t.timestamp <= cutoff
        ? { ...t, excluded: true, status: "OK" as const, reviewReason: null, notes: [t.notes, `Hors calcul : antérieure au solde d'ouverture du ${cutoffLabel}`].filter(Boolean).join(" — ") }
        : t,
    );
    const skipped = final.filter((t) => t.excluded).length;
    for (const a of new Set(final.map((t) => t.asset))) await this.repos.assets.ensure(a);
    let kept: Transaction[] = [];
    // historique illisible : rien n'est remplacé, la relecture complète sera retentée
    // Bittensor : lecture par étapes, toujours refaisable depuis l'archive ; la première étape réussie remplace l'ancienne lecture
    const restart = w.network === "bittensor" && !!res.cursor;
    if (wipe && (!res.historyError || restart)) {
      const before = (await this.repos.transactions.all()).filter((t) => t.walletId === w.id && t.source.startsWith("sync:"));
      this.lastWipe.set(w.id, await this.repos.transactions.deleteSynced(w.id));
      kept = restart ? [] : keepPruned(before, final, res.historyError, res.oldestSeen);
    }
    if (EVM_CHAINS[w.network]?.blockscout && !wipe) await this.settleReread(w.id, w.network, final);
    const inserted = await this.repos.transactions.insertMany(final);
    // transactions déjà connues, relues : frais corrigés d'après la lecture actuelle (ex. compound
    // REStake : frais payés par le robot du validateur, comptés pour toi par d'anciennes versions)
    if (final.length > inserted) {
      const known = new Map((await this.repos.transactions.all()).filter((t) => t.walletId === w.id && t.source.startsWith("sync:")).map((t) => [t.externalId ?? t.id, t]));
      for (const f of final) {
        const o = known.get(f.externalId ?? f.id);
        if (!o) continue;
        const tag = /\[frais-tiers:[^\]]+\]/.exec(f.notes ?? "")?.[0];
        const addTag = !!tag && !(o.notes ?? "").includes(tag);
        if ((o.feeAmount ?? null) === (f.feeAmount ?? null) && (o.feeAsset ?? null) === (f.feeAsset ?? null) && !addTag) continue;
        await this.repos.transactions.update({ ...o, feeAmount: f.feeAmount ?? null, feeAsset: f.feeAsset ?? null, feeKind: f.feeKind ?? null, feeValue: f.feeAmount ? o.feeValue ?? null : null, notes: addTag ? [o.notes, tag].filter(Boolean).join(" ") : o.notes });
      }
    }
    if (kept.length) {
      await this.repos.transactions.insertMany(kept);
      onProgress?.(`${kept.length} transaction(s) ancienne(s) conservée(s) : les serveurs publics ne les fournissent plus`);
    }
    if (wipe && (!res.historyError || restart)) await this.repos.settings.set(`resync_needed:${w.id}`, "");
    if (res.rates?.length) await this.keepRates(res.rates);
    if (res.accrued) await this.repos.settings.set(`accrued:${w.id}`, JSON.stringify(res.accrued));
    if (w.network === "injective" && res.fullHistory) await this.repos.settings.set(`inj_full:${w.id}`, "1");
    if (res.ownedAddresses?.length) await this.repos.settings.set(`btc_addresses:${w.id}`, JSON.stringify(res.ownedAddresses));
    if (c instanceof CosmosConnector) await this.rereadLst(w, c, { walletId: w.id, address: w.address, cursor: null, ownedAddresses: owned, currency: s.currency as FiatCurrency, signal, trackUnsolicited: s.track_unsolicited === "1" }).catch(orRecord("app.ts:rereadLst", undefined));
    if (c instanceof CosmosConnector && c.bonds && !keepBalances) await this.repos.settings.set(`lst_bonds:${w.id}`, JSON.stringify(c.bonds));
    if (w.network === "cosmoshub" && !keepBalances) { const lock = res.balances.filter((b) => b.assetId && b.locked).map((b) => [b.assetId, b.locked]); if (lock.length || s[`lst_locked:${w.id}`]) await this.repos.settings.set(`lst_locked:${w.id}`, lock.length ? JSON.stringify(lock) : ""); }
    await this.applyTokenMeta(w.network, res.balances);
    if (res.tokens?.length) await this.applyHistoryTokens(w.network, res.tokens);
    if (res.nolusLeases) await this.saveNolusLeases(w.id, res.nolusLeases);
    if (!keepBalances) await this.repos.balances.replaceForWallet(w.id, [...aggregateBalances(res.balances).filter((b) => !held.some((x) => x.asset_id === b.asset_id)), ...held.map(({ wallet_id: _w, updated_at: _u, ...b }) => b)]);
    await this.logPending().catch(orRecord("app.ts:pending_log", undefined));
    // progression notée APRÈS les transactions : une fermeture entre les deux fait relire (sans doublon) ; l'inverse
    // oublierait des blocs pour toujours
    if (!res.historyError && res.gaps && (res.gaps.length || s[gapsKey])) await this.repos.settings.set(gapsKey, res.gaps.length ? JSON.stringify(res.gaps) : "");
    if (!res.historyError && res.deepFrom !== undefined) {
      if (res.deepFrom) {
        // date atteinte (plus ancienne transaction lue), pour l'affichage « remonte au … »
        const reached = [...res.transactions.map((t) => t.timestamp), ...(await this.allTransactions()).filter((t) => t.walletId === w.id).map((t) => t.timestamp)].sort()[0] ?? "";
        await this.repos.settings.set(deepKey, `${res.deepFrom}|${reached}`);
      } else if (s[deepKey]) await this.repos.settings.set(deepKey, "");
    }
    // relecture complète qui a échoué : l'ancien point de reprise est gardé (avant, il était perdu et tout repartait de zéro),
    // et la relecture reste proposée au lieu de passer pour faite pendant 7 jours
    await this.repos.wallets.markSynced(w.id, wipe && res.historyError && !res.cursor ? w.syncCursor : res.cursor);
    if (res.stakeUnread !== undefined && (s[`stake_unread:${w.id}`] === "1") !== res.stakeUnread) await this.repos.settings.set(`stake_unread:${w.id}`, res.stakeUnread ? "1" : "");
    if (s[holeKey] === "1" && w.network === "solana") await this.repos.settings.set(holeKey, "");
    if (archiveOnly && !logsChain && res.historyError) {
      await this.repos.settings.set(`archive_reread:${w.id}`, "1");
      await this.repos.settings.set(`archive_reread_at:${w.id}`, "");
    }
    this.changed();
    void this.valueInBackground(final.filter((t) => !t.fiatValue));
    // Seconde source : soldes et transactions récentes confirmés par un nœud d'un autre
    // hébergeur. Plafonné à quelques secondes ; ne bloque jamais la synchro.
    // Au plus une fois par jour (les données d'une blockchain ne changent pas entre-temps),
    // ou tout de suite s'il y a eu de nouvelles transactions
    const verifyRaw = (await this.settings())[`verify:${w.id}`];
    const prevVerify = (() => { try { return JSON.parse(verifyRaw || "null") as { at?: number } | null; } catch { return null; } })();
    const verifyDue = inserted > 0 || !prevVerify?.at || this.now() - prevVerify.at > 86400000;
    if (chain && endpoints?.length && verifyDue) {
      const recent = [...new Set(final.filter((t) => t.txHash && Date.parse(t.timestamp) > this.now() - 30 * 86400000).map((t) => t.txHash!))];
      const v = await Promise.race([
        crossVerify(this.deps.fetchFn, endpoints[0]!, secondSource([...endpoints, ...ordinary]), w.address, recent, this.now()),
        new Promise<null>((r) => setTimeout(() => r(null), 12000)),
      ]).catch(orRecord("app.ts:1294", null));
      if (v) await this.repos.settings.set(`verify:${w.id}`, JSON.stringify(v));
    }
    // Relecture demandée, archives en panne : les serveurs ordinaires donnent ce qu'ils gardent encore. Seules les
    // opérations absentes sont ajoutées ; rien n'est remplacé, et la relecture reste proposée pour le reste.
    let rescued: number | undefined;
    if (archiveOnly && c instanceof CosmosConnector && (res.historyError || res.deepFrom)) {
      const known = new Set(knownArchives);
      const bases = [...new Set([...(ranking?.endpoints ?? []), ...chain!.restEndpoints])].filter((b) => !known.has(b)).slice(0, 3);
      onProgress?.("Archives indisponibles : lecture de ce que les serveurs ordinaires gardent encore…");
      const kept = await c.readKept({ walletId: w.id, address: w.address, cursor: null, ownedAddresses: owned, currency: s.currency as FiatCurrency, onProgress, signal, trackUnsolicited: s.track_unsolicited === "1" }, bases).catch(orRecord("app.ts:readKept", null));
      if (signal?.aborted) throw new Error("Synchronisation arrêtée");
      if (kept) {
        const had = (await this.allTransactions()).filter((t) => t.walletId === w.id && t.txHash);
        const fresh = missingOperations(unmatchedCosmosEvents(kept.transactions, had.filter((t) => t.source.startsWith("import:"))), had)
          .map((t) => (cutoff && t.timestamp <= cutoff ? { ...t, excluded: true, status: "OK" as const, reviewReason: null } : t));
        for (const a of new Set(fresh.map((t) => t.asset))) await this.repos.assets.ensure(a);
        rescued = await this.repos.transactions.insertMany(fresh);
        if (rescued) { this.changed(); void this.valueInBackground(fresh.filter((t) => !t.fiatValue)); }
      }
    }
    return { inserted: inserted + (rescued ?? 0), skipped, unpriced: missing, unknownDenoms: res.unknownDenoms, historyError: res.historyError, partialError: res.partialError, ignoredSpam, rescued };
  }

  /**
   * Classement des nœuds publics d'une chaîne par profondeur d'historique :
   * calculé une fois par chaîne (même si plusieurs wallets y sont), mémorisé 7 jours.
   */
  private rankings = new Map<string, Promise<NodeRanking>>();
  /** Serveurs écartés d'une chaîne (adresse → date de l'échec), encore valables (30 jours). */
  /**
   * Nœuds qui gardent l'historique ancien, pour TOUTE chaîne Cosmos : archives publiques connues
   * (ARCHIVE_REST) + nœuds que le classement a vus remonter loin (≥ 4 mois de plus que la normale),
   * mémorisés dans `node_deep:<réseau>`. Ils sont protégés : écartés 24 h seulement s'ils ne répondent
   * pas, ressondés ensuite, et placés en tête pour lire l'ancien historique.
   */
  private async archiveNodes(network: string): Promise<string[]> {
    let deep: Record<string, string> = {};
    try { deep = JSON.parse((await this.settings())[`node_deep:${network}`] || "{}"); } catch { /* aucun */ }
    return [...new Set([...(ARCHIVE_REST[network] ?? []), ...Object.keys(deep)])].filter((b) => !CLOSED_ARCHIVES.has(b.replace(/:443$/, "")));
  }

  private async deadNodes(network: string): Promise<Record<string, number>> {
    try {
      const all = JSON.parse((await this.settings())[`node_dead:${network}`] || "{}") as Record<string, number>;
      // nœud d'archive : écarté 24 h seulement (lent ou en maintenance, il revient — et lui seul a l'historique
      // ancien ; avant, un seul délai dépassé l'écartait 30 jours et l'historique s'arrêtait à ~3 mois)
      const archive = new Set(await this.archiveNodes(network));
      return Object.fromEntries(Object.entries(all).filter(([b, at]) => this.now() - at < (archive.has(b) ? 86400000 : 30 * 86400000)));
    } catch { return {}; }
  }
  async nodeRanking(network: string, address: string, force = false): Promise<NodeRanking> {
    const key = `node_rank:${network}`;
    if (!force) {
      const raw = (await this.settings())[key];
      try {
        const cached = raw ? (JSON.parse(raw) as NodeRanking) : null;
        // un nœud d'archive ajouté depuis le dernier classement : on reclasse tout de suite
        const dead = await this.deadNodes(network);
        const known = await this.archiveNodes(network);
        const archivesTried = known.every((b) => dead[b] || cached?.probes.some((p) => p.base === b));
        // une archive qui n'avait pas répondu est ressondée au bout de 24 h (sans attendre les 7 jours du classement)
        const archiveRetry = !!cached && this.now() - cached.at > 86400000 && known.some((b) => !dead[b] && cached.probes.some((p) => p.base === b && !p.ok));
        if (cached && cached.v === RANK_VERSION && this.now() - cached.at < RANK_TTL_MS && cached.endpoints.length && archivesTried && !archiveRetry) return cached;
      } catch { /* recalcul */ }
      const pending = this.rankings.get(network);
      if (pending) return pending;
    }
    const chain = COSMOS_CHAINS[network]!;
    const job = (async () => {
      const fromRegistry = chain.registry ? await registryRestEndpoints(this.deps.fetchFn, chain.registry) : [];
      // Ton nœud personnel (Réglages), puis les nœuds d'archive publics connus, puis les autres
      const custom = ((await this.settings())[`custom_rest:${network}`] ?? "").trim().replace(/\/+$/, "");
      // Serveurs qui n'ont pas répondu au dernier essai : écartés 30 jours (ni essayés, ni
      // affichés) — la place va aux nœuds d'archive et aux serveurs qui marchent.
      const dead = await this.deadNodes(network);
      const known = await this.archiveNodes(network);
      const candidates = [...known, ...chain.restEndpoints, ...fromRegistry].filter((b) => !dead[b]);
      const r = await rankEndpoints(this.deps.fetchFn, [...new Set([...(custom ? [custom] : []), ...candidates])].slice(0, 16), address, this.now(), new Set(known));
      // nœuds qui remontent loin : retenus comme « archives » de cette chaîne (la normale d'un nœud élagué : ~3 mois)
      const deepAt = this.now() - 210 * 86400000;
      const deepSeen = Object.fromEntries(r.probes.filter((p) => p.ok && p.oldest && Date.parse(p.oldest) < deepAt && p.base !== custom).map((p) => [p.base, p.oldest!]));
      if (Object.keys(deepSeen).length) {
        let prev: Record<string, string> = {};
        try { prev = JSON.parse((await this.settings())[`node_deep:${network}`] || "{}"); } catch { /* aucun */ }
        await this.repos.settings.set(`node_deep:${network}`, JSON.stringify({ ...prev, ...deepSeen }));
      }
      for (const p of r.probes) {
        if (p.base === custom) continue; // ton nœud : toujours essayé
        if (p.ok) delete dead[p.base];
        else dead[p.base] = this.now();
      }
      await this.repos.settings.set(`node_dead:${network}`, JSON.stringify(dead));
      await this.repos.settings.set(key, JSON.stringify(r));
      // Un nœud remonte plus loin que l'historique déjà lu : relecture complète, une seule fois
      const deepest = r.probes.find((p) => p.oldest)?.oldest;
      if (deepest) {
        for (const wl of (await this.repos.wallets.all()).filter((x) => x.network === network && x.address && x.lastSync)) {
          const first = (await this.allTransactions()).filter((t) => t.walletId === wl.id && t.source.startsWith("sync:")).map((t) => t.timestamp).sort()[0];
          // une seule relecture complète par « profondeur » découverte : si elle n'a pas pu
          // remonter plus loin (serveur limité, historique effacé), on ne recommence pas à
          // chaque lancement — avant, les chiffres changeaient à chaque synchro
          const tried = (await this.settings())[`resync_tried:${wl.id}`];
          if (first && Date.parse(deepest) < Date.parse(first) - 30 * 86400000 && tried !== deepest) {
            await this.repos.settings.set(`resync_needed:${wl.id}`, "1");
            await this.repos.settings.set(`resync_tried:${wl.id}`, deepest);
          }
        }
      }
      return r;
    })().finally(() => this.rankings.delete(network));
    this.rankings.set(network, job);
    return job;
  }

  /** Attend la fin de la récupération des prix en arrière-plan. */
  async idle(): Promise<void> {
    while (this.valuation) await new Promise((r) => setTimeout(r, 20));
  }

  private syncLock: Promise<{ wallet: string; ok: boolean; message: string }[]> | null = null;
  /** Une seule synchro à la fois : un second appel attend la fin de la première au lieu d'en lancer une autre. */
  /**
   * Écart non expliqué sur un réseau à archive (Cosmos Hub, Osmosis) : relecture complète de
   * l'historique depuis le serveur d'archive à la synchro suivante — une fois par semaine au plus,
   * pour retrouver les rewards et transferts manquants au lieu de les estimer.
   */
  async scheduleArchiveRereads(): Promise<number> {
    const d = await this.dashboard();
    const st = await this.settings();
    let n = 0;
    for (const t of d.adjustments) {
      if (!t.walletId || !(t.notes ?? "").includes("[écart non expliqué]")) continue;
      const last = Number(st[`archive_reread_at:${t.walletId}`] || "0");
      if (st[`archive_reread:${t.walletId}`] === "1" || this.now() - last < 7 * 86400_000) continue;
      await this.repos.settings.set(`archive_reread:${t.walletId}`, "1");
      n++;
    }
    return n;
  }

  /** Synchro en cours : file d'attente (modifiable), arrêt global et arrêt wallet par wallet. */
  private syncQueue: string[] = [];
  private syncAbort: AbortController | null = null;
  private walletAbort = new Map<string, AbortController>();
  private lastReviveCheck = 0;
  private lastReviveKey = "";
  /** vérification en arrière-plan des chaînes arrêtées (attendue par les tests) */
  reviving: Promise<string[]> = Promise.resolve([]);
  /** vrai tant que la file de la synchro en cours accepte encore des wallets */
  private queueOpen = false;

  /** Arrête toute la synchro : les wallets en cours s'interrompent, ceux en attente ne partent pas. */
  /** wallets arrêtés À TA DEMANDE pendant la synchro en cours : jamais comptés comme des échecs */
  private userStopped = new Set<string>();
  private userStoppedAll = false;
  private stoppedByUser(walletId: string): boolean { return this.userStoppedAll || this.userStopped.has(walletId); }

  stopSync(): void {
    if (!this.progress.running) return;
    this.userStoppedAll = true;
    this.syncQueue = [];
    this.syncAbort?.abort();
    for (const c of this.walletAbort.values()) c.abort();
    for (const w of this.progress.wallets) if (w.status === "pending") this.setWalletProgress(w.id, { status: "error", step: "Arrêté", message: "Arrêté avant de commencer" });
  }

  /** Arrête un seul wallet (ex. dYdX bloqué) : les autres continuent. */
  stopWalletSync(walletId: string): void {
    this.userStopped.add(walletId);
    this.syncQueue = this.syncQueue.filter((x) => x !== walletId);
    this.walletAbort.get(walletId)?.abort();
    const w = this.progress.wallets.find((x) => x.id === walletId);
    if (w?.status === "pending") this.setWalletProgress(walletId, { status: "error", step: "Arrêté", message: "Arrêté avant de commencer" });
  }

  /**
   * Synchroniser CE wallet, même pendant une synchro globale : il passe en tête de la file
   * (ou y est rajouté s'il est déjà terminé). Sans synchro en cours : synchro de ce seul wallet.
   * Renvoie « queued » quand il rejoint la synchro en cours.
   */
  async syncOne(walletId: string, opts: { archiveOnly?: boolean } = {}): Promise<{ wallet: string; ok: boolean; message: string }[] | "queued" | "running"> {
    // synchro globale en train de se terminer (rapprochement) : ce wallet part juste après
    if (this.syncLock && (!this.queueOpen || opts.archiveOnly)) {
      await this.syncLock.catch(() => undefined);
      return this.syncAll(undefined, undefined, [walletId], opts);
    }
    if (this.progress.running && this.syncLock) {
      const cur = this.progress.wallets.find((x) => x.id === walletId);
      if (cur?.status === "running") return "running";
      this.syncQueue = [walletId, ...this.syncQueue.filter((x) => x !== walletId)];
      const w = await this.repos.wallets.get(walletId);
      if (cur) this.setWalletProgress(walletId, { status: "pending", step: "En tête de file", message: undefined });
      else if (w) this.emitProgress({ wallets: [...this.progress.wallets.filter((x) => x.id !== "__final"), { id: w.id, name: w.name, status: "pending", step: "En tête de file" }, ...this.progress.wallets.filter((x) => x.id === "__final")] });
      return "queued";
    }
    return this.syncAll(undefined, undefined, [walletId], opts);
  }

  async syncAll(onProgress?: (m: string) => void, signal?: AbortSignal, onlyIds?: string[], opts: { archiveOnly?: boolean; origin?: SyncOrigin } = {}) {
    if (this.syncLock) return this.syncLock;
    this.syncOrigin = opts.origin ?? "manual";
    const ctrl = new AbortController();
    this.syncAbort = ctrl;
    signal?.addEventListener("abort", () => ctrl.abort(), { once: true });
    this.syncLock = this.syncAllInner(onProgress, ctrl.signal, onlyIds, opts.archiveOnly).then(async (r) => {
      await this.mergeLedgerDuplicates().catch(orRecord("app.ts:1355", 0));
      return r;
    }).finally(() => {
      this.syncLock = null;
      this.syncAbort = null;
      this.syncQueue = [];
      this.queueOpen = false;
      this.walletAbort.clear();
      // suivi des échanges entre chaînes (API des protocoles) : EN ARRIÈRE-PLAN, après la synchro —
      // il ne retient plus la synchro (un clic sur « Synchroniser » semblait sans effet tant qu'il tournait)
      void this.resolveRoutesInBackground();
      // relectures complètes programmées : plus jamais lancées seules (notification « en attente »)
    });
    return this.syncLock;
  }

  /**
   * Adresse EVM (0x…) suivie sur une chaîne : si elle a de l'activité sur une autre chaîne EVM gérée
   * (Ethereum, Arbitrum, Base), un wallet y est ajouté (« Ethereum 1 · Base »). Avant, un envoi depuis
   * Base n'apparaissait nulle part tant que tu n'avais pas ajouté l'adresse sur Base toi-même.
   */
  async addEvmSiblings(): Promise<number> {
    const s = await this.settings();
    if (this.now() - Number(s.evm_siblings_at || "0") < 86400_000) return 0;
    await this.repos.settings.set("evm_siblings_at", String(this.now()));
    const all = await this.repos.wallets.all();
    const evm = all.filter((w) => w.address && EVM_CHAINS[w.network]);
    const has = new Set(evm.map((w) => `${w.network}|${w.address!.toLowerCase()}`));
    const todo: { w: Wallet; chain: string }[] = [];
    for (const w of evm) for (const [chain, cfg] of Object.entries(EVM_CHAINS)) {
      const k = `${chain}|${w.address!.toLowerCase()}`;
      if (cfg.blockscout && !has.has(k) && !s[`evm_sibling_no:${k}`]) { has.add(k); todo.push({ w, chain }); }
    }
    let added = 0;
    await mapLimit(todo, 4, async ({ w, chain }) => {
      const cfg = EVM_CHAINS[chain]!;
      try {
        const used = await usedOnChain(this.deps.fetchFn, chain, w.address!);
        if (used === null) return; // inconnue de l'explorateur (jamais utilisée) ou explorateur indisponible : réessayé demain
        if (!used) { await this.repos.settings.set(`evm_sibling_no:${chain}|${w.address!.toLowerCase()}`, String(this.now())); return; }
        await this.addWallet({ name: `${w.name} · ${cfg.label}`, network: chain, address: w.address!, isOwned: w.isOwned });
        added++;
      } catch { /* réessayé demain */ }
    });
    return added;
  }

  /** Wallets dont une relecture complète depuis l'archive est en attente (écart non expliqué,
   *  historique ancien encore à lire) : proposée dans une notification, jamais lancée seule. */
  async pendingRereads(): Promise<string[]> {
    const s = await this.settings();
    const ids = Object.keys(s).filter((k) => k.startsWith("archive_reread:") && s[k] === "1").map((k) => k.slice(15));
    for (const w of await this.repos.wallets.all()) if (EVM_CHAINS[w.network]?.logsFrom && s[`deep_from:${w.id}`] && !ids.includes(w.id)) ids.push(w.id);
    const live = new Set((await this.repos.wallets.all()).map((w) => w.id));
    return ids.filter((id) => live.has(id));
  }
  /** Lance les relectures en attente (à ta demande, depuis la notification). */
  async runScheduledRereads(): Promise<void> {
    return this.rereadScheduled();
  }
  /** Relectures complètes depuis l'archive programmées (écart non expliqué). */
  private async rereadScheduled(): Promise<void> {
    const s = await this.settings();
    const ids = Object.keys(s).filter((k) => k.startsWith("archive_reread:") && s[k] === "1").map((k) => k.slice(15));
    // Arc (journaux du RPC, ≈ 1 requête/s) : le passé encore à lire continue ici, sans limite de 90 s
    for (const w of await this.repos.wallets.all()) if (EVM_CHAINS[w.network]?.logsFrom && s[`deep_from:${w.id}`] && !ids.includes(w.id)) ids.push(w.id);
    if (!ids.length || this.syncLock) return;
    await this.syncAll(undefined, undefined, ids, { archiveOnly: true, origin: "reread" }).catch(orRecord("app.ts:reread", []));
  }
  private routesRunning = false;
  private async resolveRoutesInBackground() {
    if (this.routesRunning) return;
    this.routesRunning = true;
    try {
      const n = (await this.resolveIbcArrivals().catch(orRecord("app.ts:ibcack", 0))) + (await this.resolveSkipRoutes().catch(orRecord("app.ts:1356", 0)));
      if (n > 0) await this.rebuildReconciliation().catch(orRecord("app.ts:1356", 0));
    }
    finally { this.routesRunning = false; }
  }
  isSyncing(): boolean {
    return !!this.syncLock || this.progress.running;
  }
  private async syncAllInner(onProgress?: (m: string) => void, signal?: AbortSignal, onlyIds?: string[], archiveOnly = false) {
    if (this.progress.running) return [];
    this.userStopped.clear();
    this.userStoppedAll = false;
    // la barre de progression apparaît TOUT DE SUITE (avant : rien pendant les vérifications ci-dessous)
    this.emitProgress({ running: true, origin: this.syncOrigin, wallets: [{ id: "__prep", name: "Préparation", status: "running", step: "Préparation de la synchro…" }] });
    await this.retireDeadChains();
    // chaînes arrêtées qui auraient redémarré : vérifiées EN ARRIÈRE-PLAN, une fois par jour au plus
    // (avant : une par une, jusqu'à 24 s chacune, avant le premier wallet — la synchro semblait bloquée)
    const st0 = await this.settings();
    const deadKey = Object.keys(st0).filter((k) => k.startsWith("dead_chain:") && st0[k] === "1").sort().join(",");
    if (deadKey && (deadKey !== this.lastReviveKey || this.now() - this.lastReviveCheck > 86400_000)) {
      this.lastReviveCheck = this.now();
      this.lastReviveKey = deadKey;
      this.reviving = this.reviveChains().catch(orRecord("app.ts:reviveChains", []));
    }
    // synchro complète : tes adresses EVM actives sur une autre chaîne (Base, Arbitrum) y sont
    // ajoutées d'elles-mêmes (une fois par jour au plus, 6 s maximum)
    if (!onlyIds) await this.addEvmSiblings().catch(orRecord("app.ts:evmSiblings", 0));
    this.settingsSnapshot = await this.settings();
    const stClosed = await this.settings();
    let list = (await this.repos.wallets.all()).filter((w) => w.address && !this.isDeadNetwork(w.network, this.settingsSnapshot) && !stClosed[`wallet_closed:${w.id}`] && (!onlyIds || onlyIds.includes(w.id)));
    // Wallet INACTIF (aucun solde, rien de nouveau depuis 60 jours) : dans une synchro complète,
    // vérifié au plus une fois par jour — beaucoup de chaînes Keplr sont vides. Une synchro
    // demandée sur ce wallet précis le vérifie toujours.
    let skipped: Wallet[] = [];
    if (!onlyIds) {
      const [bal, txs, st, tips] = await Promise.all([this.repos.balances.all(), this.activeTransactions(), this.settings(), this.tipWallets()]);
      const lastTx = new Map<string, string>();
      for (const t of txs) if (t.walletId && (!lastTx.has(t.walletId) || t.timestamp > lastTx.get(t.walletId)!)) lastTx.set(t.walletId, t.timestamp);
      const dormant = (w: Wallet) => {
        // wallet de tips : souvent vide jusqu'au prochain don — toujours vérifié (sinon un tip arrivé
        // dans la journée n'était vu que le lendemain)
        if (tips.has(w.id)) return false;
        const hasBalance = bal.some((b) => b.wallet_id === w.id && (Dec.from(b.liquid).isPos() || Dec.from(b.staked).isPos() || Dec.from(b.unbonding).isPos()));
        const last = lastTx.get(w.id);
        const quiet = !last || this.now() - Date.parse(last) > 60 * 86400000;
        // vérifié avec SUCCÈS dans les dernières 24 h (un échec ne compte pas comme une vérification)
        const status = (() => { try { return JSON.parse(st[`sync_status:${w.id}`] || "null") as { ok?: boolean; at?: string } | null; } catch { return null; } })();
        const checkedToday = !!status?.ok && !!status.at && this.now() - Date.parse(status.at) < 86400000;
        return !hasBalance && quiet && checkedToday;
      };
      skipped = list.filter((w) => dormant(w));
      list = list.filter((w) => !dormant(w));
    }
    // Ordre : les wallets où tu as le plus d'argent d'abord (dernier prix connu), les petits à la fin
    try {
      const st = await this.settings();
      const bal = await this.repos.balances.all();
      const price = new Map<string, number>();
      for (const a of new Set(bal.map((b) => b.asset_id))) {
        const p = await this.repos.prices.latest(a, st.currency).catch(() => null);
        price.set(a, p ? Number(p.price) : 0);
      }
      const worth = new Map<string, number>();
      for (const b of bal) worth.set(b.wallet_id, (worth.get(b.wallet_id) ?? 0) + (Number(b.liquid) + Number(b.staked) + Number(b.unbonding)) * (price.get(b.asset_id) ?? 0));
      list = [...list].sort((a, b) => (worth.get(b.id) ?? 0) - (worth.get(a.id) ?? 0));
    } catch { /* ordre d'origine */ }
    const results: { wallet: string; ok: boolean; message: string }[] = [];
    // wallets vides déjà vérifiés aujourd'hui : affichés comme tels (ils ne semblent plus « oubliés »)
    this.emitProgress({ running: true, wallets: [
      ...list.map((w) => ({ id: w.id, name: w.name, status: "pending" as const, step: "En attente" })),
      ...skipped.map((w) => ({ id: w.id, name: w.name, status: "done" as const, step: "Vide, déjà vérifié aujourd'hui : rien de nouveau" })),
    ] });
    try {
      // Chaînes différentes = serveurs différents : 3 wallets en parallèle
      // 5 wallets à la fois : des chaînes différentes, donc des serveurs différents
      // File d'attente (et non liste figée) : un wallet demandé pendant la synchro passe en tête
      // premières lectures (longues) après les mises à jour courtes, et jamais sur tous les créneaux
      // (Arc : le plus lent de tous, une lecture par seconde : toujours en dernier)
      const long = new Set((await this.repos.wallets.all()).filter((w) => (!w.syncCursor && !!COSMOS_CHAINS[w.network]) || !!EVM_CHAINS[w.network]?.logsFrom).map((w) => w.id));
      this.syncQueue = list.map((w) => w.id).sort((a, b) => Number(long.has(a)) - Number(long.has(b)));
      this.queueOpen = true;
      const byId = new Map(list.map((w) => [w.id, w]));
      const doOne = async (w: Wallet) => {
        const wc = new AbortController();
        this.walletAbort.set(w.id, wc);
        const onAbort = () => wc.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        // garde-fou : un wallet qui ne finit pas (serveur qui ne répond plus, appli mise en veille)
        // ne bloque plus toute la synchro — arrêté après 6 min (2 h pour une relecture complète, 45 min pour la
        // première lecture d'une adresse Cosmos : l'archive doit pouvoir donner tout l'historique d'un coup)
        const limitMin = archiveOnly ? 120 : w.network === "solana" || (!w.syncCursor && COSMOS_CHAINS[w.network]) ? 45 : 6;
        let tooLong = false;
        const watchdog = setTimeout(() => { tooLong = true; wc.abort(); }, limitMin * 60_000);
        const stopped = new Promise<never>((_, rej) => wc.signal.addEventListener("abort", () => rej(new Error(tooLong ? `Trop long (plus de ${limitMin} min) : arrêté, reprise au même point à la prochaine synchro` : signal?.aborted ? "Synchronisation arrêtée" : "Arrêté à ta demande")), { once: true }));
        stopped.catch(() => undefined);
        // durée attendue = celle de sa dernière synchro (sinon 45 s) : la barre avance pendant la lecture
        const lastMs = Number((await this.repos.settings.all())[`sync_ms:${w.id}`] ?? "") || 45_000;
        this.setWalletProgress(w.id, { status: "running", step: "Démarrage…", message: undefined, startedAt: Date.now(), expectedMs: Math.max(3_000, lastMs) });
        const t0 = Date.now();
        const took = () => { const sec = Math.round((Date.now() - t0) / 1000); return sec < 1 ? "< 1 s" : sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${sec % 60} s`; };
        try {
          // arrêt : la synchro de ce wallet est abandonnée TOUT DE SUITE (requêtes annulées ; ce qui
          // arriverait encore après est ignoré à la synchro suivante, rien n'est perdu ni doublé)
          const r = await Promise.race([this.syncWallet(
            w.id,
            (m) => {
              if (wc.signal.aborted) return;
              this.setWalletProgress(w.id, { step: m, retrying: /nouvel essai dans/.test(m) });
              onProgress?.(`${w.name} — ${m}`);
            },
            wc.signal,
            { finalize: false, archiveOnly },
          ), stopped]);
          // historique non lu (serveur indisponible…) : dit clairement, jamais un « 0 nouvelle » trompeur
          const unread = unreadHistory(r.historyError);
          const why = this.withoutKept(r.historyError ?? "") || "suite à la prochaine synchro";
          const msg = r.historyError ? `${this.balancesWord(r.historyError)}, ${this.partlyRead(r.historyError) ? "lecture incomplète" : "historique non lu"} (${unread ? explainNetworkError(new Error(why)).replace(/\.$/, "") : why.slice(0, 160)})${r.rescued ? ` · ${r.rescued} opération(s) retrouvée(s) sur les serveurs ordinaires` : ""} · ${took()}` : `${r.inserted} nouvelle(s) transaction(s)${r.partialError ? ` · ${r.partialError}` : ""} · ${took()}`;
          await this.repos.settings.set(`sync_ms:${w.id}`, String(Date.now() - t0));
          // jamais « ✓ » quand l'historique n'a pas pu être lu
          this.setWalletProgress(w.id, unread ? { status: "error", step: "Historique non lu", message: msg } : { status: "done", step: "Terminé", message: msg });
          results.push({ wallet: w.name, ok: !unread, message: msg });
        } catch (e) {
          if (this.stoppedByUser(w.id) && !tooLong) {
            // arrêtée à ta demande : rien d'enregistré comme échec, la reprise se fera au même point
            this.setWalletProgress(w.id, { status: "error", step: "Arrêtée", message: "Arrêtée à ta demande" });
            results.push({ wallet: w.name, ok: false, message: "Arrêtée à ta demande" });
            return;
          }
          // Un wallet en échec ne bloque pas les autres.
          this.setWalletProgress(w.id, { status: "error", step: "Échec", message: `${(e as Error).message} · ${took()}` });
          await this.repos.settings.set(`sync_ms:${w.id}`, String(Date.now() - t0));
          results.push({ wallet: w.name, ok: false, message: (e as Error).message });
        } finally {
          clearTimeout(watchdog);
          signal?.removeEventListener("abort", onAbort);
          this.walletAbort.delete(w.id);
        }
      };
      // au plus quatre premières lectures à la fois : le cinquième créneau reste libre pour une mise à jour demandée ensuite
      let active = 0;
      const workers = Array.from({ length: 5 }, async (_, slot) => {
        for (;;) {
          if (signal?.aborted) return;
          const i = slot < 4 ? 0 : this.syncQueue.findIndex((id) => !long.has(id));
          if (i < 0 || !this.syncQueue.length) {
            if (!active) return;
            await new Promise((r) => setTimeout(r, 100));
            continue;
          }
          const [id] = this.syncQueue.splice(i, 1);
          active++;
          try {
            const w = byId.get(id!) ?? (await this.repos.wallets.get(id!));
            if (!w) continue;
            byId.set(id!, w);
            await doOne(w);
          } finally { active--; }
        }
      });
      await Promise.all(workers);
      this.queueOpen = false;
      list = [...byId.values()];
      // Chaîne en échec deux synchros de suite alors que d'autres répondent (internet fonctionne) :
      // considérée comme arrêtée et retirée (plus de synchro, d'erreur ni d'alerte)
      const failedNets = new Set<string>(), okNets = new Set<string>();
      for (const w of list) {
        const st = this.progress.wallets.find((x) => x.id === w.id)?.status;
        const pw = this.progress.wallets.find((x) => x.id === w.id);
        if (st === "error" && COSMOS_CHAINS[w.network] && !/arrêt/i.test(pw?.message ?? "")) failedNets.add(w.network);
        if (st === "done") okNets.add(w.network);
      }
      if (okNets.size) {
        // jamais une chaîne où tu détiens quelque chose (une chaîne en pause pour une mise à jour,
        // comme le Hub, n'est pas morte) ; sinon seulement après 7 jours d'échecs continus
        const balancesAll = await this.repos.balances.all();
        const holds = (n: string) => list.some((w) => w.network === n && balancesAll.some((b) => b.wallet_id === w.id && (Dec.from(b.liquid || "0").isPos() || Dec.from(b.staked || "0").isPos() || Dec.from(b.unbonding || "0").isPos())));
        for (const n of failedNets) {
          if (okNets.has(n) || holds(n)) continue;
          const st0 = await this.settings();
          const c = Number(st0[`dead_count:${n}`] || "0") + 1;
          const since = Number(st0[`dead_since:${n}`] || "0") || this.now();
          await this.repos.settings.set(`dead_count:${n}`, String(c));
          await this.repos.settings.set(`dead_since:${n}`, String(since));
          if (c >= 3 && this.now() - since > 7 * 86400_000) await this.repos.settings.set(`dead_chain:${n}`, "1");
        }
        if (failedNets.size) await this.retireDeadChains();
      }
      // Une seule fois pour tous les wallets
      this.emitProgress({ wallets: [...this.progress.wallets, { id: "__final", name: "Rapprochement entre wallets", status: "running", step: "Transferts internes et swaps…" }] });
      // synchro arrêtée : seulement le rapprochement local (rien qui attende le réseau)
      if (!signal?.aborted) {
        await this.repairUnknownAssets().catch(orRecord("app.ts:1435", 0));
        await this.syncLidoRewards().catch(orRecord("app.ts:lido", 0));
      }
      await this.rebuildReconciliation().catch(orRecord("app.ts:1436", 0));
      await this.autoClassify().catch(orRecord("app.ts:1437", 0));
      await this.scheduleArchiveRereads().catch(orRecord("app.ts:archiveReread", 0));
      void this.refreshLogos(false, true).catch(orRecord("app.ts:1438", 0)); // logos des nouveaux tokens, sans attendre
      // prix rafraîchis avec la synchro (plus de bouton « Actualiser » : ils se mettent aussi à jour seuls)
      if (!signal?.aborted) void this.refreshPricesIfDue(true).catch(orRecord("app.ts:syncPrices", false));
      // NFT : plus relus avec la synchro — seulement sur demande (Collection → « Actualiser »), pour ne pas
      // interroger des réseaux inutilement
      await this.recordSnapshot().catch(orRecord("app.ts:1439", undefined));
      this.setWalletProgress("__final", { status: "done", step: "Terminé" });
    } finally {
      this.emitProgress({ running: false });
      this.notify(); // fin de synchro : l'écran affiche tout de suite l'état final
    }
    return results;
  }

  /**
   * Réconciliation : quantité reconstruite depuis l'historique vs solde
   * observé on-chain. Un écart signale un historique incomplet.
   */
  async reconciliation(report: PortfolioReport) {
    const balances = await this.myBalances();
    const out: { walletId: string; asset: string; onChain: Dec; computed: Dec; gap: Dec }[] = [];
    for (const b of balances) {
      const onChain = Dec.from(b.liquid).add(b.staked).add(b.unbonding);
      const pos = report.positions.find((p) => p.asset === b.asset_id);
      const computed = pos?.byWallet.find((x) => x.walletId === b.wallet_id)?.quantity ?? Dec.ZERO;
      const gap = onChain.sub(computed);
      if (gap.abs().gt("0.000001")) out.push({ walletId: b.wallet_id, asset: b.asset_id, onChain, computed, gap });
    }
    return out;
  }

  // ─────────────────────────── Import ─────────────────────────────────

  async importFingerprints() {
    await this.settled();
    return new Set((await this.allTransactions()).map(fingerprint));
  }

  /** Opérations venues d'un fichier : pour reconnaître la même opération dans un autre fichier de la plateforme. */
  async importedOperations(): Promise<Transaction[]> {
    await this.settled();
    return (await this.allTransactions()).filter((t) => !!t.importBatchId && t.source.startsWith("import:"));
  }

  async commitImport(fileName: string, grid: Cell[][], mapping: ColumnMapping, opts: ImportOptions, headerRow: number, includeDuplicates = false) {
    const batchId = newId("imp");
    const existing = await this.importFingerprints();
    const preview = buildPreview(grid, mapping, opts, headerRow, existing, batchId, await this.importedOperations());
    const txs = transactionsToImport(preview, includeDuplicates);
    await this.convertImportCurrency(txs, opts.currency);
    await this.repos.imports.create(batchId, fileName, txs.length, { mapping, headerRow, opts });
    for (const a of new Set(txs.flatMap((t) => [t.asset, t.counterAsset].filter((x): x is string => !!x)))) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(txs)) + (await this.repos.transactions.reviveUndone(txs, batchId));
    // Rewards importés sans prix : recherche du prix à réception
    const pe = await this.priceEngine();
    const { updated } = await pe.valueTransactions(txs).catch(() => ({ updated: [] as Transaction[] }));
    for (const t of updated) await this.repos.transactions.update(t);
    await this.autoClassify();
    this.changed();
    await this.rebuildReconciliation().catch(orRecord("app.ts:1486", 0)); // tout le rapprochement refait avec ce nouveau fichier
    return { batchId, inserted, valued: updated.length };
  }

  /**
   * Fichier aux prix en dollars (CoinMarketCap, exports US) : montants convertis dans la devise du portefeuille
   * au cours du jour de chaque opération (cours de l'USDC). Sans cours trouvé, l'opération garde ses dollars,
   * avec une note — jamais un taux inventé.
   */
  private async convertImportCurrency(txs: Transaction[], from: FiatCurrency) {
    const to = (await this.settings()).currency as FiatCurrency;
    if (from === to || from !== "USD") return;
    const need = txs.filter((t) => t.fiatValue || t.priceAtTransaction || t.feeAsset === from);
    if (!need.length) return;
    const pe = await this.priceEngine();
    await pe.prefetch(need.map((t) => ({ assetId: "usdc", iso: t.timestamp }))).catch(orRecord("app.ts : cours du dollar pour l'import", undefined));
    for (const t of need) {
      const rate = await pe.cachedAt("usdc", t.timestamp).catch(() => null);
      if (!rate || !rate.isPos()) {
        t.notes = [t.notes, "Prix en dollars : cours du dollar introuvable à cette date, montant non converti"].filter(Boolean).join(" — ");
        continue;
      }
      const conv = (v: string | null | undefined) => (v ? Dec.from(v).mul(rate).toString() : v ?? null);
      const usd = t.fiatValue;
      t.priceAtTransaction = conv(t.priceAtTransaction);
      t.fiatValue = conv(t.fiatValue);
      t.feeValue = conv(t.feeValue);
      if (t.feeAsset === from) (t.feeAmount = conv(t.feeAmount)), (t.feeAsset = to);
      t.currency = to;
      if (usd) t.notes = [t.notes, `Converti depuis ${Dec.from(usd).toFixed(2)} $ (1 $ = ${rate.toFixed(4)} ${to === "EUR" ? "€" : to})`].filter(Boolean).join(" — ");
    }
  }

  /**
   * Importe un tableau de positions comme soldes d'ouverture et fixe la date
   * de début d'historique : la synchronisation ignorera ce qui précède.
   */
  async commitSnapshot(fileName: string, grid: Cell[][], headerRow: number, m: SnapshotMapping, o: SnapshotOptions) {
    const batchId = newId("snap");
    const p = buildSnapshotPreview(grid, headerRow, m, o, batchId);
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { snapshot: true, m, o });
    for (const t of p.transactions) await this.repos.assets.ensure(t.asset);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    const s = await this.settings();
    if (!s.history_start || s.history_start < o.date) await this.repos.settings.set("history_start", o.date);
    await this.autoClassify();
    this.changed();
    return { batchId, inserted };
  }

  // ─────────────────────────── Noms & logos des tokens ────────────────


  /** Symboles simplifiés pour l'affichage. */
  /** Symboles mémorisés jusqu'à la prochaine modification (appelé à chaque page de transactions). */
  private symCache: { v: number; n: number; m: Map<string, string> } | null = null;
  async tokenSymbols(assets?: Awaited<ReturnType<Repos["assets"]["all"]>>, extraIds: string[] = []): Promise<Map<string, string>> {
    const list = assets ?? (await this.repos.assets.all());
    if (this.symCache && this.symCache.v === this.version && this.symCache.n === list.length) {
      const m = this.symCache.m;
      for (const id of new Set(extraIds)) if (!m.has(id)) m.set(id, simplifyTokenName({ id, symbol: id.toUpperCase(), name: id }).symbol);
      return m;
    }
    const s = await this.settings();
    const m = new Map(list.map((a) => [a.id, simplifyTokenName(a, vaultLabel(s, a.id)).symbol]));
    for (const id of new Set(extraIds)) if (!m.has(id)) m.set(id, simplifyTokenName({ id, symbol: id.toUpperCase(), name: id }).symbol);
    // token déposé dans un vault et non reconnu (« ERC20:0x… ») : nom repris de la part (ivUSDC → USDC)
    for (const [k, v] of Object.entries(s)) {
      if (!k.startsWith("vault_meta:") || !v || v.includes('"kind":"lst"')) continue; // staking liquide (hATOM) : l'ATOM garde son nom
      try {
        const dep = (JSON.parse(v) as { depositAsset?: string }).depositAsset;
        const share = k.slice("vault_meta:".length);
        if (dep && m.has(dep)) m.set(dep, vaultDepositSymbol(m.get(dep)!, m.get(share) ?? share));
        else if (dep) m.set(dep, vaultDepositSymbol(dep.toUpperCase(), m.get(share) ?? share));
      } catch { /* métadonnée illisible : nom inchangé */ }
    }
    this.symCache = { v: this.version, n: list.length, m };
    return m;
  }

  /** Nom lisible + logo de chaque token. */
  async tokenInfo(): Promise<Record<string, { symbol: string; name: string; logo: string | null; under?: string | null }>> {
    const s = await this.settings();
    const out: Record<string, { symbol: string; name: string; logo: string | null; under?: string | null }> = {};
    for (const a of await this.repos.assets.all()) {
      const info = simplifyTokenName(a, vaultLabel(s, a.id));
      // produits Hydro (parts de vaults Inflow, hATOM) : logo officiel de Hydro, token sous-jacent en médaillon
      // hATOM : son propre logo officiel (registre des chaînes Cosmos)
      if (/^tf:hatom:/.test(a.id)) { out[a.id] = { ...info, logo: s[`logo:${a.id}`] || HATOM_LOGO }; continue; }
      const lst = lstOfAsset(a.id);
      if (lst) { out[a.id] = { ...info, logo: s[`logo:${a.id}`] || lstLogo(info.symbol) }; continue; }
      const hydro = isHydroToken(s, a.id);
      out[a.id] = hydro ? { ...info, logo: HYDRO_MARK, under: hydro === true ? null : s[`logo:${hydro}`] || null } : { ...info, logo: s[`logo:${a.id}`] || null };
    }
    return out;
  }

  /** Tokens affichés dans le Portfolio même sans prix (choix de l'utilisateur, clic droit). */
  async pinnedAssets(): Promise<Set<string>> {
    return new Set(JSON.parse((await this.settings()).portfolio_pinned ?? "[]") as string[]);
  }

  async setAssetPinned(id: string, pinned: boolean): Promise<void> {
    const set = await this.pinnedAssets();
    pinned ? set.add(id) : set.delete(id);
    await this.setSetting("portfolio_pinned", JSON.stringify([...set]));
  }

  /**
   * Logos officiels (une fois par jour) : CoinGecko pour les tokens cotés,
   * chain-registry Cosmos pour les autres. Ne bloque jamais l'affichage.
   */
  private logosRunning = false;
  private logosAt = 0;
  private logosVersion = -1;

  /**
   * Logos officiels, cherchés AUTOMATIQUEMENT pour tout token détenu (historique
   * ou solde on-chain) qui n'en a pas encore — dès qu'il apparaît :
   *  1. CoinGecko (tokens cotés) ;
   *  2. registre officiel Cosmos (chain-registry) de la chaîne d'origine du
   *     token, ou de la chaîne où il est détenu (tokens IBC, factory) ;
   *  3. Blockscout pour les ERC-20 (déjà fourni à la synchronisation).
   * Chaque token n'est tenté qu'une fois, puis de nouveau 24 h après un échec.
   */
  /**
   * Logos des tokens Moonkitt détenus, présents et futurs, choisis par leur créateur. Une demande par jour au plus ; un token sans
   * logo encore (nouveau) : une par heure au plus. Aucun token Moonkitt : aucune demande.
   */
  private async refreshMoonkittLogos(held: ReadonlySet<string>, s: Record<string, string | undefined>): Promise<number> {
    const mine = [...held].filter((id) => lstOfAsset(id)?.issuer === "Moonkitt");
    if (!mine.length) return 0;
    const age = this.now() - Number(s.moonkitt_logos_at || 0);
    if (age < (mine.some((id) => !s[`logo:${id}`]) ? 3600_000 : 86_400_000)) return 0;
    await this.repos.settings.set("moonkitt_logos_at", String(this.now()));
    const client = new CosmwasmVaultClient(this.deps.fetchFn, COSMOS_CHAINS.cosmoshub!.restEndpoints), contract = new Map<string, string>();
    for (const f of MOONKITT_FACTORIES) for (const t of await moonkittTokens((c, m) => client.smart(c, m), f).catch(orRecord("app.ts:moonkittTokens", []))) { const id = factoryAssetId(t.denom); if (mine.includes(id)) contract.set(id, t.token); }
    const logos = contract.size ? await moonkittLogos((u) => this.deps.fetchFn(u), [...contract.values()]) : null;
    let n = 0;
    if (logos) for (const [id, c] of contract) {
      const url = logos.get(c), old = s[`logo:${id}`];
      if (url && url !== old && (!old || isMoonkittLogo(old))) { await this.repos.settings.set(`logo:${id}`, url); n++; }
    }
    return n;
  }

  async refreshLogos(force = false, afterSync = false): Promise<number> {
    if (this.logosRunning) return 0;
    // relu à chaque affichage du tableau de bord : parcourir tout l'historique au plus toutes les
    // 10 min (les nouveaux tokens d'une synchro passent par force=true)
    // (données inchangées depuis le dernier passage, il y a moins de 10 min : rien de neuf à chercher)
    if (!force && !afterSync && this.version === this.logosVersion && Date.now() - this.logosAt < 600_000) return 0;
    this.logosAt = Date.now(); this.logosVersion = this.version;
    this.logosRunning = true;
    try {
      const s = await this.settings();
      const now = this.now();
      const held = new Set<string>([
        ...(await this.allTransactions()).flatMap((t) => [t.asset, t.counterAsset]).filter((x): x is string => !!x),
        ...(await this.repos.balances.all()).map((b) => b.asset_id),
      ]);
      const mk = await this.refreshMoonkittLogos(held, s).catch(orRecord("app.ts:moonkittLogos", 0));
      if (mk) this.changed();
      const todo = (await this.repos.assets.all()).filter((a) => {
        // Moonkitt : seul son site a ces logos, inutile de chercher ailleurs
        if (lstOfAsset(a.id)?.issuer === "Moonkitt") return false;
        if (!held.has(a.id) || s[`logo:${a.id}`] || a.id.startsWith("fake:") || a.id.startsWith("unverified:") || a.id.startsWith("unknown:")) return false;
        const tried = Number(s[`logo_try:${a.id}`] ?? 0);
        return force || now - tried > 24 * 3600_000;
      });
      if (todo.length === 0) return mk;
      for (const a of todo) await this.repos.settings.set(`logo_try:${a.id}`, String(now));
      let found = 0;
      const save = async (id: string, url: string) => {
        await this.repos.settings.set(`logo:${id}`, url);
        found++;
      };
      // 1) CoinGecko : un seul appel pour tous les tokens cotés
      const cg = todo.filter((a) => a.coingeckoId && !a.coingeckoId.startsWith("llama:"));
      if (cg.length) {
        try {
          const res = await this.deps.fetchFn(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&per_page=250&ids=${cg.map((a) => a.coingeckoId).join(",")}`);
          if (res.ok) for (const m of (await res.json()) as { id: string; image?: string }[]) {
            for (const a of cg.filter((x) => x.coingeckoId === m.id)) if (m.image) await save(a.id, m.image);
          }
        } catch {
          /* hors ligne : nouvel essai plus tard */
        }
      }
      // 2) chain-registry : registre de la chaîne d'origine (tokens natifs) ou de détention (IBC, factory)
      const missing = new Set(todo.map((a) => a.id).filter((id) => !found || true));
      const after = await this.settings();
      for (const id of [...missing]) if (after[`logo:${id}`]) missing.delete(id);
      if (missing.size) {
        const wanted = new Map<string, { id: string; denom: string }[]>(); // registre → tokens
        for (const d of CHAIN_DEFS) if (missing.has(d.asset)) (wanted.get(d.registry) ?? wanted.set(d.registry, []).get(d.registry)!).push({ id: d.asset, denom: d.denom });
        for (const d of CHAIN_DEFS) {
          for (const [denom, info] of await this.repos.assets.denoms(d.network)) {
            if (missing.has(info.assetId) && !CHAIN_DEFS.some((x) => x.asset === info.assetId)) (wanted.get(d.registry) ?? wanted.set(d.registry, []).get(d.registry)!).push({ id: info.assetId, denom });
          }
        }
        await mapLimit([...wanted], 4, async ([registry, items]) => {
          try {
            const res = await this.deps.fetchFn(`${CHAIN_REGISTRY}/${registry}/assetlist.json`);
            if (!res.ok) return;
            const reg = ((await res.json()) as { assets?: RegistryAsset[] }).assets ?? [];
            for (const it of items) {
              const hit = reg.find((r) => r.base === it.denom);
              const logo = hit ? registryLogo(hit) : null;
              if (logo && !(await this.settings())[`logo:${it.id}`]) await save(it.id, logo);
            }
          } catch {
            /* registre injoignable */
          }
        });
      }
      if (found) this.changed();
      return found;
    } finally {
      this.logosRunning = false;
    }
  }

  /**
   * Doublons probables : même wallet + même hash + même token + même quantité,
   * ou même jour + token + quantité + type venant de deux sources (import et synchro).
   */
  async possibleDuplicates(): Promise<{ keep: Transaction; duplicate: Transaction; reason: string }[]> {
    // Pendant une synchro, puis pendant le rapprochement, l'historique est provisoire : des doublons qu'Orbit
    // va régler seul y apparaissent un instant. On ne montre que ce qui reste une fois tout fini.
    await this.settled();
    if (this.progress.running) return [];
    const out: { keep: Transaction; duplicate: Transaction; reason: string }[] = [];
    const seen = new Map<string, Transaction>();
    for (const t of await this.activeTransactions()) {
      const q = Dec.from(t.quantity).toFixed(8);
      const keys: [string, string][] = [];
      if (t.txHash) keys.push([`h|${t.walletId}|${t.txHash}|${t.asset}|${q}|${t.type}`, "même hash de transaction"]);
      keys.push([`d|${t.walletId}|${t.timestamp.slice(0, 10)}|${t.asset}|${q}|${t.type}`, "même jour, même token, même quantité, sources différentes"]);
      for (const [k, reason] of keys) {
        const prev = seen.get(k);
        if (prev && (k.startsWith("h|") || prev.source !== t.source)) {
          out.push({ keep: prev, duplicate: t, reason });
          break;
        }
        if (!prev) seen.set(k, t);
      }
    }
    return out;
  }

  /**
   * Rattache à un wallet les transactions importées sans wallet (ex. soldes
   * d'ouverture d'un tableur) pour les tokens indiqués. Indispensable pour
   * comparer l'historique au solde on-chain de ce wallet.
   */
  async assignToWallet(walletId: string, assetIds: string[]): Promise<number> {
    let n = 0;
    for (const t of await this.allTransactions()) {
      if (t.walletId || !assetIds.includes(t.asset)) continue;
      await this.repos.transactions.update({ ...t, walletId });
      n++;
    }
    this.changed();
    return n;
  }

  // ─────────────────────────── Historique complet ─────────────────────

  /** Rapproche les sorties et entrées entre tes wallets (Binance ↔ on-chain…). */
  async reconcileTransfers(): Promise<number> {
    // instantané pris une fois (originaux), sauvegarde une fois à la fin
    await this.recLoad();
    this.recSnapshot = new Map((await this.repos.transactions.all()).map((t) => [t.id, t]));
    try {
      return await this.reconcileTransfersInner();
    } finally {
      this.recSnapshot = null;
      await this.recSave();
    }
  }
  private recSnapshot: Map<string, Transaction> | null = null;

  private async reconcileTransfersInner(): Promise<number> {
    // 000) saisie manuelle doublée par un import ou une synchro (même compte, même token,
    //      même quantité à 0,5 % près, à 36 h près) : la saisie s'efface au profit de l'import
    {
      const act = await this.activeTransactions();
      const others = act.filter((t) => t.source !== "manual" && t.source !== "adjust" && t.source !== "scope");
      const used = new Set<string>();
      let n = 0;
      for (const m of act.filter((t) => t.source === "manual")) {
        const q = Dec.from(m.quantity);
        const twin = others.find((o) => !used.has(o.id) && o.walletId === m.walletId && o.type === m.type && o.asset === m.asset
          && (m.type !== "SWAP" || o.counterAsset === m.counterAsset)
          && Dec.from(o.quantity).sub(q).abs().lte(q.mul("0.005"))
          && Math.abs(Date.parse(o.timestamp) - Date.parse(m.timestamp)) <= 36 * 3600_000);
        if (!twin) continue;
        used.add(twin.id);
        await this.recDelete(m.id);
        n++;
      }
      if (n) this.changed();
    }
    // 000a) opération importée d'un fichier PUIS relue par la synchro : une fois l'import rattaché à un retrait
    //       d'exchange, la synchro ne le voyait plus et ajoutait la même opération une seconde fois. La ligne
    //       importée est gardée (règle habituelle), la relecture est écartée.
    {
      const twice = readTwice(await this.activeTransactions());
      for (const t of twice) await this.recDelete(t.id);
      if (twice.length) this.changed();
    }
    // 000b) annulation d'un déstaking (MsgCancelUnbondingDelegation) lue par une ancienne version : les tokens
    //       restaient en staking, mais une sortie du même montant avait été comptée. La fausse sortie est retirée.
    {
      const act = await this.activeTransactions();
      const cancels = act.filter((t) => t.type === "UNDELEGATE" && t.txHash && /^MsgCancelUnbondingDelegation\b/.test(t.notes ?? ""));
      const left = new Map<string, Dec>(); // ce qui reste de la sortie (plusieurs annulations dans une transaction)
      for (const c of cancels) {
        await this.recUpdate({ ...c, type: "DELEGATE" });
        const of = (t: Transaction) => left.get(t.id) ?? Dec.from(t.quantity);
        const out = act.find((t) => t.type === "TRANSFER_OUT" && t.walletId === c.walletId && t.asset === c.asset && t.txHash === c.txHash && of(t).gte(c.quantity));
        if (!out) continue;
        const rest = of(out).sub(c.quantity);
        left.set(out.id, rest);
        if (rest.isPos()) await this.recUpdate({ ...out, quantity: rest.toString() });
        else await this.recDelete(out.id);
      }
      if (cancels.length) this.changed();
    }
    // 00) envois vers MES comptes d'exchange : par adresse de dépôt enregistrée, ou par
    //     association explicite d'un envoi → transfert interne (le token reste à moi)
    {
      const s = await this.settings();
      const byAddress = new Map<string, string>();
      for (const [k, v] of Object.entries(s)) {
        if (!k.startsWith("cex_deposit:") || !v) continue;
        let list: string[] = [];
        try { list = JSON.parse(v); } catch { list = []; }
        for (const a of list) byAddress.set(a.toLowerCase(), k.slice("cex_deposit:".length));
      }
      const known = new Set((await this.repos.wallets.all()).map((w) => w.id));
      let n = 0;
      for (const t of await this.activeTransactions()) {
        if (t.type !== "TRANSFER_OUT" || t.counterWalletId) continue;
        const to = destinationOf(t);
        const account = s[`cex_tx:${t.id}`] || (to ? byAddress.get(to) : undefined);
        if (!account || !known.has(account) || account === t.walletId) continue;
        await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", counterWalletId: account, status: "OK", reviewReason: null, notes: [t.notes, "[vers mon compte d'exchange]"].filter(Boolean).join(" — ") });
        n++;
      }
      if (n) this.changed();
    }
    // 00b) réceptions venues de MES comptes d'exchange (retraits) : par adresse d'envoi enregistrée
    //      ou par association explicite → transfert interne du compte vers le wallet
    {
      const s = await this.settings();
      const bySource = new Map<string, string>();
      for (const [k, v] of Object.entries(s)) {
        if (!k.startsWith("cex_withdraw:") || !v) continue;
        let list: string[] = [];
        try { list = JSON.parse(v); } catch { list = []; }
        for (const a of list) bySource.set(a.toLowerCase(), k.slice("cex_withdraw:".length));
      }
      const known = new Set((await this.repos.wallets.all()).map((w) => w.id));
      let n = 0;
      for (const t of await this.activeTransactions()) {
        if (t.type !== "TRANSFER_IN" || t.counterWalletId || !t.walletId) continue;
        const from = sourceOf(t);
        const account = s[`cex_rx:${t.id}`] || (from ? bySource.get(from) : undefined);
        if (!account || !known.has(account) || account === t.walletId) continue;
        await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", walletId: account, counterWalletId: t.walletId, status: "OK", reviewReason: null, notes: [t.notes, "[depuis mon compte d'exchange]"].filter(Boolean).join(" — ") });
        n++;
      }
      if (n) this.changed();
    }
    // 00d) dépôts sur un exchange notés « depuis un wallet inconnu » qu'un envoi d'un de tes wallets explique
    {
      const m = matchOrphanDeposits(await this.activeTransactions());
      for (const { out, deposit } of m) {
        await this.recUpdate({ ...out, type: "INTERNAL_TRANSFER", counterWalletId: deposit.counterWalletId, status: "OK", reviewReason: null, notes: [out.notes, `Rapproché du dépôt du ${deposit.timestamp.slice(0, 10)}`].filter(Boolean).join(" — ") });
        await this.recDelete(deposit.id);
      }
      if (m.length) this.changed();
    }
    // 00c) mécanique interne du staking et adresses de TA clé
    //  - mouvements avec les comptes « module » du staking (mint, pools de délégation) : ce sont tes
    //    propres ATOM stakés qui changent de forme (parts LSM, Stride…), jamais un achat ni une vente
    //    (ex. des ATOM « reçus » du module mint puis rendus au pool 2 min après) ;
    //  - envoi vers une adresse de ta clé sur une autre chaîne (stride1…, même suite de caractères que
    //    ton cosmos1…) non suivie ou archivée : les tokens restent à toi (en transit)
    {
      const core = (a: string) => { const i = a.lastIndexOf("1"); return i > 0 && a.length - i > 20 ? a.slice(i + 1, -6).toLowerCase() : null; };
      const all = [...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].filter((w) => w.isOwned !== false);
      const tracked = new Set((await this.myWallets()).filter((w) => w.address).map((w) => w.address!.toLowerCase()));
      const mine = new Map<string, string | null>(); // cœur d'adresse → wallet archivé éventuel
      for (const w of all) { const c = w.address ? core(w.address) : null; if (c && !mine.has(c)) mine.set(c, null); }
      for (const w of await this.repos.wallets.archived()) if (w.address && w.isOwned !== false) mine.set(`${core(w.address)}|${w.address.split("1")[0]}`, w.id);
      let n = 0;
      for (const t of await this.activeTransactions()) {
        if ((t.type !== "TRANSFER_IN" && t.type !== "TRANSFER_OUT") || t.counterWalletId || !t.walletId) continue;
        const addr = t.type === "TRANSFER_IN" ? sourceOf(t) : destinationOf(t);
        if (!addr) continue;
        const c = core(addr);
        if (c && STAKING_MODULE_CORES.has(c)) {
          await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", counterWalletId: t.walletId, status: "OK", reviewReason: null, notes: [t.notes, "[staking interne : tes ATOM stakés changent de forme, ni achat ni vente]"].filter(Boolean).join(" — ") });
          n++;
        } else if (t.type === "TRANSFER_OUT" && c && mine.has(c) && !tracked.has(addr)) {
          const archived = mine.get(`${c}|${addr.split("1")[0]}`) ?? null;
          await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", counterWalletId: archived, status: "OK", reviewReason: null, notes: [t.notes, "[vers une adresse de ta clé]"].filter(Boolean).join(" — ") });
          n++;
        }
      }
      if (n) this.changed();
    }
    // 0) réceptions déjà expliquées par un transfert interne existant
    const covered = coveredReceptions(await this.activeTransactions());
    for (const t of covered) await this.recDelete(t.id);
    if (covered.length) this.changed(); // copie en mémoire périmée : on relit
    // 1) transferts entre tes wallets (Binance ↔ Keplr, Hub ↔ Osmosis…)
    const matches = matchTransfers(await this.activeTransactions());
    for (const m of matches) {
      await this.recUpdate(toInternal(m));
      await this.recDelete(m.in.id);
      await this.repos.settings.set(`absorbed:${m.out.id}`, m.in.id);
    }
    if (matches.length) this.changed();
    // 1b) envois entre deux de TES adresses du même réseau, lus avant l'ajout de l'une d'elles : l'autre lecture
    //     ne note pas l'arrivée (« déjà représentée »), et l'envoi restait compté comme une sortie. Même
    //     réseau seulement : dans une même transaction, l'arrivée est certaine.
    {
      const own = new Map((await this.myWallets()).filter((w) => w.address).map((w) => [`${w.network}|${w.address!.toLowerCase()}`, w.id]));
      const net = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.network]));
      const act = await this.activeTransactions();
      const legs = new Set(act.filter((t) => t.txHash && t.walletId && (t.type === "TRANSFER_IN" || t.type === "TRANSFER_OUT" || t.type === "INTERNAL_TRANSFER")).map((t) => `${t.txHash}|${t.walletId}|${t.asset}`));
      let n = 0;
      for (const t of act) {
        if ((t.type !== "TRANSFER_OUT" && t.type !== "TRANSFER_IN") || t.counterWalletId || !t.walletId || !t.txHash || !t.source.startsWith("sync:") || (t.notes ?? "").includes("[swap")) continue;
        const addr = t.type === "TRANSFER_OUT" ? destinationOf(t) : sourceOf(t);
        const other = addr ? own.get(`${net.get(t.walletId)}|${addr}`) : undefined;
        if (!other || other === t.walletId || legs.has(`${t.txHash}|${other}|${t.asset}`)) continue;
        const [from, to] = t.type === "TRANSFER_OUT" ? [t.walletId, other] : [other, t.walletId];
        await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", walletId: from, counterWalletId: to, status: "OK", reviewReason: null, notes: [t.notes, "[entre deux de tes wallets]"].filter(Boolean).join(" — ") });
        n++;
      }
      if (n) this.changed();
    }
    // 2) swaps cross-chain lancés depuis Keplr (départ d'un token, arrivée d'un autre)
    const stA = await this.settings();
    const arrivals = new Map<string, string>();
    for (const [k, v] of Object.entries(stA)) if (k.startsWith("ibc_arrival:") && v && /^[0-9A-F]{64}$/.test(v)) arrivals.set(k.slice(12), v);
    const swaps = matchCrossChainSwaps(await this.activeTransactions(), 2, arrivals);
    for (const m of swaps) {
      await this.recUpdate(toCrossSwap(m));
      await this.recDelete(m.in.id);
      await this.markSwapRemainders(m.in.txHash, m.out.asset, m.in.asset);
    }
    if (swaps.length) this.changed();
    // 2·0) échange entre chaînes connu de Skip:Go : la transaction d'arrivée est donnée
    //      exactement (hash) — appariement certain, quel que soit le délai ou l'écart de valeur
    {
      const st = await this.settings();
      const act = await this.activeTransactions();
      // une transaction d'arrivée peut contenir PLUSIEURS réceptions (le token échangé + un petit reste
      // rendu, ex. 0,0005 USDC) : toutes sont gardées par hash
      const byHash = new Map<string, Transaction[]>();
      for (const t of act) if (t.type === "TRANSFER_IN" && t.txHash) { const k = t.txHash.toUpperCase(); byHash.set(k, [...(byHash.get(k) ?? []), t]); }
      for (const o of act.filter((t) => t.type === "TRANSFER_OUT" && t.txHash && st[`skip_route:${t.txHash.toUpperCase()}`]?.startsWith("{"))) {
        let route: SkipRoute | null = null;
        try { route = JSON.parse(st[`skip_route:${o.txHash!.toUpperCase()}`]!) as SkipRoute; } catch { route = null; }
        const cands = (route?.receiveTxHashes ?? []).flatMap((h) => byHash.get(h.toUpperCase()) ?? []).filter((t) => t.asset !== o.asset && t.id !== o.id);
        if (!cands.length) continue;
        // l'arrivée = le token que le trajet dit livré (adresse du contrat, quantité exacte), sinon la plus grosse réception
        const rel = route?.release;
        const relQ = rel && route?.releaseDecimals != null ? Dec.fromRaw(BigInt(rel.amount) * 10n ** BigInt(18 - Math.min(18, route.releaseDecimals))) : null;
        const relTail = rel && rel.denom !== "native" ? rel.denom.toLowerCase().slice(-6) : null;
        const arrival = cands.find((t) => relTail && t.asset.endsWith(relTail))
          ?? cands.find((t) => relQ && Dec.from(t.quantity).sub(relQ).abs().lte(relQ.mul("0.01")))
          ?? cands.find((t) => route?.releaseSymbol && t.asset.toLowerCase().includes(route.releaseSymbol.toLowerCase()))
          ?? [...cands].sort((a, b) => Number(b.fiatValue ?? 0) - Number(a.fiatValue ?? 0))[0]!;
        await this.recUpdate({ ...o, type: "SWAP", counterAsset: arrival.asset, counterQuantity: arrival.quantity, counterWalletId: arrival.walletId, status: "OK", reviewReason: null, notes: [o.notes, `[swap-skip] Échangé via Skip:Go contre ${arrival.quantity} ${arrival.asset.toUpperCase()} (arrivée confirmée par Skip)`].filter(Boolean).join(" — ") });
        await this.recDelete(arrival.id);
        // les autres réceptions de la même transaction : le reste rendu par l'échange (pas un retrait d'exchange)
        await this.markSwapRemainders(arrival.txHash, o.asset, arrival.asset);
        for (const h of route?.receiveTxHashes ?? []) byHash.delete(h.toUpperCase());
        this.changed();
      }
      // arrivée sur une adresse EVM que tu ne suis pas (ex. ton adresse Ethereum Keplr), ou échange
      // échoué à l'arrivée (USDC rendus au lieu du stETH) : Skip dit ce que tu as réellement reçu
      // → enregistré comme échange, tokens « sans wallet » en attendant que l'adresse soit ajoutée
      const allW = await this.myWallets();
      const walletAt = new Map(allW.filter((w) => w.address).map((w) => [w.address!.toLowerCase(), w.id]));
      for (const o of (await this.activeTransactions()).filter((t) => t.type === "TRANSFER_OUT" && t.txHash && st[`skip_route:${t.txHash.toUpperCase()}`]?.startsWith("{"))) {
        let route: SkipRoute | null = null;
        try { route = JSON.parse(st[`skip_route:${o.txHash!.toUpperCase()}`]!) as SkipRoute; } catch { route = null; }
        const rel = route?.release;
        if (!route || !rel || !route.releaseTo || !route.releaseNetwork || /^0x0{40}$/i.test(route.releaseTo)) continue;
        // adresse d'arrivée suivie : l'échange y aboutit (et sa réception, si elle est déjà lue, en fait partie)
        const destWallet = walletAt.get(route.releaseTo.toLowerCase()) ?? null;
        const native = rel.denom === "native";
        const net = route.releaseNetwork;
        const known = !native ? knownToken(net, rel.denom) : undefined;
        const spl = net === "solana" && !native ? KNOWN_SPL[rel.denom] : undefined;
        // jeton natif du réseau d'arrivée (ETH, SOL, BTC, ATOM…) et ses décimales
        const cosmosNative = COSMOS_CHAINS[net] ? BASE_DENOMS[COSMOS_CHAINS[net]!.nativeDenom] : undefined;
        const nativeAsset = EVM_CHAINS[net]?.native ?? (net === "solana" ? "sol" : net === "bitcoin" ? "btc" : cosmosNative?.assetId ?? null);
        const nativeDec = EVM_CHAINS[net] ? 18 : net === "solana" ? 9 : net === "bitcoin" ? 8 : cosmosNative?.exponent ?? null;
        const decimals = route.releaseDecimals ?? (native ? nativeDec : known?.decimals ?? null);
        if (decimals == null || (native && !nativeAsset)) continue;
        const asset = native ? nativeAsset! : net === "solana" ? (spl?.assetId ?? splAssetId(rel.denom, route.releaseSymbol ?? "token")) : tokenAssetId(net, rel.denom, known?.symbol ?? route.releaseSymbol ?? "token");
        if (asset === o.asset) continue;
        await this.repos.assets.ensure(asset, known?.symbol ?? route.releaseSymbol ?? undefined);
        const q = Dec.fromRaw(BigInt(rel.amount) * 10n ** BigInt(18 - Math.min(18, decimals))).toString();
        const failed = route.state === "error";
        const sym = (known?.symbol ?? spl?.symbol ?? route.releaseSymbol ?? asset).toUpperCase();
        const via = (route as SkipRoute & { protocol?: string }).protocol;
        await this.recUpdate({ ...o, type: "SWAP", counterAsset: asset, counterQuantity: q, counterWalletId: destWallet, status: "OK", reviewReason: null,
          notes: [o.notes, `[swap-skip] ${failed ? "Échange échoué à l'arrivée : " : "Échange entre chaînes : "}${q} ${sym} reçus sur ${route.releaseTo} (${route.releaseNetwork}${destWallet ? "" : ", adresse non suivie"})${via ? ` via ${via}` : ""}${destWallet ? "" : ` [dest-non-suivie:${route.releaseNetwork}:${route.releaseTo}]`}`].filter(Boolean).join(" — ") });
        if (destWallet) {
          // la réception lue sur ce wallet (même token, même quantité à 1 % près, dans les 6 h) est l'arrivée de l'échange
          const t0 = Date.parse(o.timestamp), qd = Dec.from(q);
          const arrival = (await this.activeTransactions()).find((t) => t.type === "TRANSFER_IN" && t.walletId === destWallet && t.asset === asset
            && Date.parse(t.timestamp) >= t0 - 60_000 && Date.parse(t.timestamp) - t0 <= 6 * 3600_000 && Dec.from(t.quantity).sub(qd).abs().lte(qd.mul("0.01")));
          if (arrival) { await this.recDelete(arrival.id); await this.markSwapRemainders(arrival.txHash, o.asset, asset); }
        }
        // reste rendu dans une transaction d'arrivée connue du trajet
        for (const h of route.receiveTxHashes ?? []) await this.markSwapRemainders(h, o.asset, asset);
        this.changed();
      }
    }
    // 2·) swap d'une blockchain à l'autre (ex. stETH sur Ethereum → ATOM sur Cosmos) :
    //     envoi puis arrivée d'un autre token de même valeur, dans l'heure
    for (const m of matchValueSwaps(await this.activeTransactions())) {
      await this.recUpdate({ ...m.out, type: "SWAP", counterAsset: m.in.asset, counterQuantity: m.in.quantity, counterWalletId: m.in.walletId, status: "OK", reviewReason: null, notes: [m.out.notes, `[swap-xchain] Échangé contre ${m.in.quantity} ${m.in.asset.toUpperCase()} arrivés sur un autre de tes wallets (valeur équivalente)`].filter(Boolean).join(" — ") });
      await this.recDelete(m.in.id);
      await this.markSwapRemainders(m.in.txHash, m.out.asset, m.in.asset);
      this.changed();
    }
    // 2a) achat par carte (MoonPay, Transak…) + sa livraison on-chain : une seule opération
    for (const m of matchPurchaseDeliveries(await this.activeTransactions())) {
      await this.recUpdate({ ...m.buy, quantity: m.delivery.quantity, txHash: m.delivery.txHash ?? null, notes: [m.buy.notes, "Livraison retrouvée sur la blockchain"].filter(Boolean).join(" — ") });
      await this.recDelete(m.delivery.id);
      this.changed();
    }
    // 2b) swap estimé dont la vraie réception apparaît : quantité réelle
    for (const m of refineEstimatedSwaps(await this.activeTransactions())) {
      await this.recUpdate({ ...m.swap, counterQuantity: m.in.quantity, counterWalletId: m.in.walletId, notes: (m.swap.notes ?? "").replace(/\[swap-ibc:(estimé|exact)\]/, "[swap-ibc:apparié]").replace(" (adresse non suivie)", "") });
      await this.recDelete(m.in.id);
      await this.markSwapRemainders(m.in.txHash, m.swap.asset, m.in.asset);
      this.changed();
    }
    // 2c) swap Keplr sans réception visible depuis plus de 2 h : enregistré comme swap (quantité minimale)
    const wallets = await this.myWallets();
    const st2 = await this.settings();
    for (const o of (await this.activeTransactions()).filter((t) => t.type === "TRANSFER_OUT" && (t.notes ?? "").includes("[swap-ibc]") && this.now() - Date.parse(t.timestamp) > 2 * 3600_000)) {
      const intent = readIntent(o.notes);
      const base = intent ? BASE_DENOMS[intent.denomOut] : undefined;
      if (!intent || !base) continue;
      // le token de l'intention n'est qu'une étape quand l'échange repart vers Axelar (Ethereum…) ;
      // le trajet réel (Skip, Squid) donne ce qui est vraiment arrivé : rien d'estimé ici
      if (intent.to?.startsWith("axelar1")) continue;
      const known = o.txHash ? st2[`skip_route:${o.txHash.toUpperCase()}`] : undefined;
      if (known?.startsWith("{") || known?.startsWith("pending|")) continue;
      const dest = intent.to ? wallets.find((w) => w.address === intent.to)?.id ?? null : null;
      const est = estimateSwapFromIntent(o, base.assetId, base.exponent, dest);
      if (est) {
        await this.recUpdate(est);
        this.changed();
      }
    }
    // 3) retraits mis « en attente » expliqués par une réception on-chain : on les relie
    const relinked = relinkParked(await this.activeTransactions());
    for (const m of relinked) {
      await this.recUpdate(toInternal(m));
      await this.recDelete(m.in.id);
      await this.repos.settings.set(`absorbed:${m.out.id}`, m.in.id);
    }
    if (relinked.length) this.changed();
    // 4) relevé d'exchange : ce qui reste non rapproché ne doit ni « rendre » du
    //    capital (retrait = tes tokens partent vers un de tes wallets), ni en
    //    inventer (dépôt externe qui n'est pas un retour = gratuit : airdrop, rewards)
    const parked = await this.parkExchangeTransfers();
    if (matches.length || swaps.length || relinked.length || parked) this.changed();
    if (swaps.length) void this.valueInBackground(swaps.map((m) => toCrossSwap(m)), { rebuild: false });
    return matches.length + swaps.length + relinked.length;
  }

  // ─────────────────────────── Keplr multi-chaînes ────────────────────

  /**
   * Adresses Keplr déduites d'une adresse cosmos1… : même clé, autre préfixe.
   * Les chaînes à clé de type Ethereum (Dymension…) ne peuvent pas être déduites.
   */
  async keplrAddresses(cosmosAddress: string) {
    if (!bech32Decode(cosmosAddress)) throw new Error("Adresse invalide");
    const existing = new Set((await this.repos.wallets.all()).map((w) => `${w.network}|${w.address}`));
    const s = await this.settings();
    return sameKeyChains().filter((c) => !this.isDeadNetwork(c.network, s)).map((c) => {
      const address = convertPrefix(cosmosAddress, c.prefix)!;
      return { network: c.network, label: c.displayName, address, already: existing.has(`${c.network}|${address}`) };
    });
  }

  /**
   * Adresses Keplr des chaînes à clé de type Ethereum (Injective, Dymension,
   * Evmos, Canto) déduites d'une adresse 0x… : mêmes 20 octets, autre préfixe.
   * Valable si l'adresse 0x et le compte Keplr viennent de la même phrase secrète.
   */
  async ethKeyAddresses(evmAddress: string) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(evmAddress)) throw new Error("Adresse 0x… invalide");
    const bytes = Uint8Array.from(evmAddress.slice(2).match(/../g)!.map((h) => parseInt(h, 16)));
    const existing = new Set((await this.repos.wallets.all()).map((w) => `${w.network}|${w.address}`));
    return ethKeyChains().map((c) => {
      const address = bech32Encode(c.prefix, bytes);
      return { network: c.network, label: c.displayName, address, already: existing.has(`${c.network}|${address}`) };
    });
  }

  /**
   * AJOUT EN UNE FOIS — à partir d'UNE adresse collée, toutes les adresses de la même clé :
   *  - cosmos1… / osmo1… / … (clé type Cosmos Hub) → toutes les chaînes de cette clé ;
   *  - 0x… ou inj1… / dym1… (clé type Ethereum) → réseaux EVM + chaînes Cosmos à clé Ethereum ;
   *  - autre (bc1…, Solana, terra1…, secret1…) → ce seul réseau.
   */
  async walletCandidates(input: string): Promise<{ network: string; label: string; address: string; already: boolean; family: string; detect: boolean }[]> {
    const a = input.trim();
    const net = detectNetwork(a);
    if (!net) return [];
    const existing = new Set((await this.repos.wallets.all()).map((w) => `${w.network}|${(w.address ?? "").toLowerCase()}`));
    const has = (n: string, ad: string) => existing.has(`${n}|${ad.toLowerCase()}`);
    const info = (id: string) => NETWORKS.find((n) => n.id === id);
    const chain = COSMOS_CHAINS[net];
    let bytes: Uint8Array | null = null;
    if (/^0x[0-9a-fA-F]{40}$/.test(a)) bytes = Uint8Array.from(a.slice(2).match(/../g)!.map((h) => parseInt(h, 16)));
    else if (chain && chain.coinType === 60) bytes = bech32Decode(a)?.bytes ?? null;
    if (bytes) {
      const hex = "0x" + [...bytes].map((x) => x.toString(16).padStart(2, "0")).join("");
      const evm = Object.keys(EVM_CHAINS).map((id) => ({ network: id, label: EVM_CHAINS[id]!.label, address: hex, already: has(id, hex), family: "evm", detect: true }));
      const cos = ethKeyChains().filter((c) => !this.isDeadNetwork(c.network)).map((c) => { const ad = bech32Encode(c.prefix, bytes!); return { network: c.network, label: c.displayName, address: ad, already: has(c.network, ad), family: "cosmos", detect: true }; });
      return [...evm, ...cos];
    }
    if (chain && (chain.coinType ?? 118) === 118) {
      return (await this.keplrAddresses(a)).map((c) => ({ ...c, already: has(c.network, c.address), family: "cosmos", detect: true }));
    }
    return [{ network: net, label: info(net)?.label ?? net, address: a, already: has(net, a), family: info(net)?.family ?? "other", detect: false }];
  }

  /** « Utilisée » ou non, pour chaque adresse candidate (Cosmos : soldes/staking ; EVM : solde ou transactions). */
  async detectUsage(list: { network: string; address: string; family: string }[], onEach?: (network: string, state: "active" | "empty" | "error") => void) {
    const cos = list.filter((c) => c.family === "cosmos");
    const evm = list.filter((c) => c.family === "evm");
    await Promise.all([
      cos.length ? this.detectActiveChains(cos, onEach) : null,
      mapLimit(evm, 6, async ({ network, address }) => {
        let state: "active" | "empty" | "error" = "error";
        for (const url of [...(EVM_CHAINS[network]?.rpc ?? []), ...(alchemyUrl(network) ? [alchemyUrl(network)!] : [])]) {
          try {
            const call = (method: string) => this.deps.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [address, "latest"] }), ...(typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(7000) } : {}) }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))) as Promise<{ result?: string }>;
            const [bal, nonce] = await Promise.all([call("eth_getBalance"), call("eth_getTransactionCount")]);
            const used = (bal.result && BigInt(bal.result) > 0n) || (nonce.result && BigInt(nonce.result) > 0n);
            state = used ? "active" : "empty";
            break;
          } catch { /* nœud suivant */ }
        }
        onEach?.(network, state);
      }),
    ]);
  }

  /**
   * Repère les chaînes réellement utilisées : une adresse est « active » si
   * elle détient quelque chose (solde ou tokens stakés). Requêtes en parallèle,
   * sans nouvelle tentative, pour une réponse rapide.
   */
  async detectActiveChains(list: { network: string; address: string }[], onEach?: (network: string, state: "active" | "empty" | "error") => void) {
    const res = new Map<string, "active" | "empty" | "error">();
    await mapLimit(list, 6, async ({ network, address }) => {
      const chain = COSMOS_CHAINS[network];
      let state: "active" | "empty" | "error" = "error";
      if (chain) {
        for (const base of chain.restEndpoints) {
          try {
            // 7 s par serveur : un serveur en panne ne bloque pas la détection, on passe au suivant
            const sig = () => (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(7000) } : undefined);
            const [b, d] = await Promise.all([
              this.deps.fetchFn(`${base}/cosmos/bank/v1beta1/balances/${address}?pagination.limit=5`, sig()).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
              // Neutron, Stride… (sécurisées par le Hub) n'ont pas de module de staking : pas une panne
              this.deps.fetchFn(`${base}/cosmos/staking/v1beta1/delegations/${address}`, sig()).then((r) => (r.ok ? r.json() : { delegation_responses: [] })).catch(() => ({ delegation_responses: [] })),
            ]);
            let has = ((b as { balances?: unknown[] }).balances ?? []).length > 0 || ((d as { delegation_responses?: unknown[] }).delegation_responses ?? []).length > 0;
            // dYdX : des fonds peuvent n'exister que dans les comptes de trading (sous-comptes)
            if (!has && network === "dydx") {
              const r = await this.deps.fetchFn(`https://indexer.dydx.trade/v4/addresses/${address}`).catch(orRecord("app.ts:1803", null));
              has = !!r?.ok && (((await r.json()) as { subaccounts?: unknown[] }).subaccounts ?? []).length > 0;
            }
            state = has ? "active" : "empty";
            break;
          } catch {
            /* nœud suivant */
          }
        }
      }
      res.set(network, state);
      onEach?.(network, state);
    });
    return res;
  }

  /**
   * Tes propres adresses (même clé Keplr) vers lesquelles tu as envoyé des
   * tokens mais qui ne sont pas suivies : souvent l'adresse Osmosis où tu fais
   * tes swaps. Les ajouter rend ces swaps visibles.
   */
  async untrackedOwnDestinations(): Promise<{ network: string; label: string; address: string; count: number }[]> {
    const wallets = await this.myWallets();
    const tracked = new Set(wallets.map((w) => w.address).filter(Boolean) as string[]);
    const derived = new Map<string, { network: string; label: string }>();
    for (const w of wallets.filter((x) => x.network === "cosmoshub" && x.address)) {
      for (const c of await this.keplrAddresses(w.address!)) if (!tracked.has(c.address) && !this.isDeadNetwork(c.network)) derived.set(c.address, { network: c.network, label: c.label });
    }
    const counts = new Map<string, number>();
    for (const t of await this.activeTransactions()) {
      if (t.type !== "TRANSFER_OUT" && t.type !== "SWAP") continue;
      // destination directe (« Vers … ») ou finale d'un swap (adresse indiquée dans le mémo)
      const dests = [/Vers ([a-z]+1[02-9ac-hj-np-z]{20,})/.exec(t.notes ?? "")?.[1], readIntent(t.notes)?.to].filter(Boolean) as string[];
      const dest = dests.find((d) => derived.has(d));
      if (dest) counts.set(dest, (counts.get(dest) ?? 0) + 1);
      // arrivée d'un échange entre chaînes sur une adresse EVM non suivie (lue par Skip:Go)
      const evm = /\[dest-non-suivie:([a-z]+):(0x[0-9a-fA-F]{40})\]/.exec(t.notes ?? "");
      if (evm && !/^0x0{40}$/i.test(evm[2]!) && !tracked.has(evm[2]!) && ![...tracked].some((a) => a.toLowerCase() === evm[2]!.toLowerCase())) {
        derived.set(evm[2]!, { network: evm[1]!, label: evm[1]![0]!.toUpperCase() + evm[1]!.slice(1) });
        counts.set(evm[2]!, (counts.get(evm[2]!) ?? 0) + 1);
      }
    }
    return [...counts].map(([address, count]) => ({ ...derived.get(address)!, address, count }));
  }

  /** Date de la plus ancienne transaction trouvée pour un wallet. */
  async earliestActivity(walletId: string): Promise<string | null> {
    const t = (await this.allTransactions()).filter((x) => x.walletId === walletId || x.counterWalletId === walletId);
    return t.length ? t.map((x) => x.timestamp).sort()[0]! : null;
  }

  /** Transactions sans prix après essai : id → [nombre d'échecs, prochain essai (ms)]. */
  private async priceRetry(): Promise<Record<string, [number, number]>> {
    // nouvelles sources de prix (DefiLlama, tokens Stride) : les prix introuvables jusqu'ici sont réessayés tout de suite
    const st = await this.settings();
    if (st.price_sources_v !== "2") { await this.repos.settings.set("price_retry", "{}"); await this.repos.settings.set("price_sources_v", "2"); return {}; }
    try { return JSON.parse((await this.settings()).price_retry ?? "{}") as Record<string, [number, number]>; } catch { return {}; }
  }
  private async notePriceRetry(failed: string[], ok: string[]): Promise<void> {
    if (!failed.length && !ok.length) return;
    const r = await this.priceRetry();
    const DELAYS = [3600000, 6 * 3600000, 86400000, 7 * 86400000];
    for (const id of ok) delete r[id];
    for (const id of failed) {
      const n = (r[id]?.[0] ?? 0) + 1;
      r[id] = [n, this.now() + DELAYS[Math.min(n, DELAYS.length) - 1]!];
    }
    await this.repos.settings.set("price_retry", JSON.stringify(r));
  }

  /** Avancement de la valorisation en arrière-plan (null = rien en cours). */
  valuation: { done: number; total: number } | null = null;

  /** Transactions arrivées pendant une valorisation en cours : traitées juste après (jamais perdues). */
  private valuationQueue = new Map<string, Transaction>();
  /** valorisations demandées par le rapprochement lui-même : elles ne le relancent jamais */
  private noRebuild = new Set<string>();
  async valueInBackground(txs: Transaction[], opts: { rebuild?: boolean } = {}): Promise<number> {
    txs = txs.filter((t) => !t.fiatValue);
    if (!txs.length) return 0;
    if (opts.rebuild === false) for (const t of txs) this.noRebuild.add(t.id);
    if (this.valuation) {
      for (const t of txs) this.valuationQueue.set(t.id, t);
      return 0;
    }
    let ran = false;
    this.valuation = { done: 0, total: 1 }; // pris tout de suite : deux appels simultanés ne lancent qu'un passage
    try {
      // sans prix trouvable et pas encore l'heure de réessayer : rien à faire (sinon chaque
      // synchro relançait la recherche des mêmes prix introuvables, sans fin)
      const retry = await this.priceRetry();
      txs = txs.filter((t) => (retry[t.id]?.[1] ?? 0) <= this.now());
      if (!txs.length) return 0;
      ran = true;
      this.emitProgress({ valuation: this.valuation });
      const pe = await this.priceEngine();
      await this.priceRates(pe).catch(orRecord("app.ts:rates", undefined));
      const { updated } = await pe.valueTransactions(txs, (done, total) => {
        this.valuation = { done, total };
        this.emitProgress({ valuation: this.valuation });
      });
      // transactions restées sans prix : réessayées de plus en plus rarement (1 h, 6 h, 1 jour,
      // puis 1 semaine) — un token sans cours connu ne fait plus tourner la synchro en boucle
      const got = new Set(updated.map((t) => t.id));
      await this.notePriceRetry(txs.filter((t) => !got.has(t.id)).map((t) => t.id), [...got]);
      const current = new Map((await this.allTransactions()).map((t) => [t.id, t]));
      let written = 0;
      for (const t of updated) {
        const c = current.get(t.id);
        // ne jamais écraser une correction faite entre-temps
        if (c && !c.fiatValue) { await this.repos.transactions.update({ ...c, priceAtTransaction: t.priceAtTransaction, fiatValue: t.fiatValue }); written++; await this.breathe(); }
      }
      // De nouveaux prix permettent de reconnaître des échanges entre deux wallets (envoi
      // d'un token, réception d'un autre de même valeur) : les rapprochements sont refaits —
      // seulement si un prix a VRAIMENT été enregistré. (Les échanges entre wallets que ce
      // rapprochement valorise ne sont pas des transactions enregistrées : refaire le
      // rapprochement pour eux relançait la valorisation, qui relançait le rapprochement… sans fin.)
      const relevant = updated.some((t) => !this.noRebuild.has(t.id));
      for (const t of txs) this.noRebuild.delete(t.id);
      if (written && relevant) { this.changed(); await this.rebuildReconciliation().catch(orRecord("app.ts:1874", 0)); }
      else if (written) this.changed();
      return written;
    } catch {
      return 0;
    } finally {
      this.valuation = null;
      if (ran) { this.emitProgress({ valuation: null }); this.changed(); }
      // file d'attente : ce qui est arrivé pendant ce passage
      if (this.valuationQueue.size) {
        const next = [...this.valuationQueue.values()];
        this.valuationQueue.clear();
        void this.valueInBackground(next);
      }
    }
  }

  /**
   * Rattrapage au démarrage : toute transaction encore sans valeur (rewards,
   * airdrops, réceptions, échanges…) est valorisée en arrière-plan — y compris
   * celles importées avant l'arrivée des cours historiques Binance (au-delà d'un an).
   */
  private caughtUpAt = 0;
  /**
   * Relancé à l'ouverture puis toutes les 10 minutes tant qu'il reste des
   * transactions sans prix (un service de prix peut refuser temporairement).
   */
  async valueMissing(): Promise<number> {
    if (this.valuation || this.now() - this.caughtUpAt < 30 * 60000) return 0;
    this.caughtUpAt = this.now();
    const retry = await this.priceRetry();
    const need = (await this.activeTransactions()).filter((t) => !t.fiatValue && !t.priceAtTransaction && ["STAKING_REWARD", "AIRDROP", "SWAP", "TRANSFER_IN", "TRANSFER_OUT", "WITHDRAWAL", "DEPOSIT"].includes(t.type)
      && (retry[t.id]?.[1] ?? 0) <= this.now());
    if (need.length) void this.valueInBackground(need);
    return need.length;
  }

  /**
   * Transferts d'un relevé d'exchange restés sans contrepartie :
   *  - retrait → transfert interne vers « tes autres wallets » (coût conservé,
   *    pas de capital récupéré) ; relié plus tard au wallet qui les reçoit ;
   *  - dépôt → retour de tokens retirés auparavant si possible, sinon entrée
   *    gratuite (coût 0 €, aucun capital ajouté).
   */
  private async parkExchangeTransfers(): Promise<number> {
    const outer = !this.recSnapshot;
    if (outer) { await this.recLoad(); this.recSnapshot = new Map((await this.repos.transactions.all()).map((t) => [t.id, t])); }
    try { return await this.parkExchangeTransfersInner(); } finally { if (outer) { this.recSnapshot = null; await this.recSave(); } }
  }
  private async parkExchangeTransfersInner(): Promise<number> {
    const EXCH = /^import:(binance|swissborg)$/;
    const txs = (await this.activeTransactions()).filter((t) => EXCH.test(t.source) && !exchangeLoan(t) && (t.type === "TRANSFER_OUT" || t.type === "TRANSFER_IN"));
    if (txs.length === 0) return 0;
    const pool = new Map<string, Dec>(); // tokens partis vers tes autres wallets, par actif
    for (const t of (await this.activeTransactions()).filter((x) => x.type === "INTERNAL_TRANSFER" && !x.counterWalletId && EXCH.test(x.source))) {
      pool.set(t.asset, (pool.get(t.asset) ?? Dec.ZERO).add(t.quantity));
    }
    let n = 0;
    for (const t of txs.sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1))) {
      if (t.type === "TRANSFER_OUT") {
        const gross = Dec.from(t.quantity).add(t.feeAsset === t.asset && t.feeAmount ? t.feeAmount : "0");
        await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", counterWalletId: null, quantity: t.quantity, status: "OK", reviewReason: null, notes: [t.notes, "Retrait vers un de tes wallets (pas encore rapproché d'une réception) : tokens toujours à toi, coût conservé"].filter(Boolean).join(" — ") });
        pool.set(t.asset, (pool.get(t.asset) ?? Dec.ZERO).add(gross));
      } else {
        const avail = pool.get(t.asset) ?? Dec.ZERO;
        const q = Dec.from(t.quantity);
        if (avail.gte(q)) {
          await this.recUpdate({ ...t, type: "INTERNAL_TRANSFER", walletId: null, counterWalletId: t.walletId, status: "OK", reviewReason: null, notes: [t.notes, "Retour sur Binance de tokens retirés auparavant (coût d'origine conservé)"].filter(Boolean).join(" — ") });
          pool.set(t.asset, avail.sub(q));
        } else {
          await this.recUpdate({ ...t, costBasisOverride: "0", fiatValue: null, status: "OK", reviewReason: null, notes: [t.notes, "[coût manquant] Reçu de l'extérieur sans achat (airdrop, rewards on-chain) : coût 0 €"].filter(Boolean).join(" — ") });
        }
      }
      n++;
    }
    return n;
  }

  /** Wallet « SwissBorg » (créé s'il n'existe pas). */
  async swissborgWallet(): Promise<string> {
    const w = (await this.repos.wallets.all()).find((x) => x.network === "manual" && /swissborg/i.test(x.name));
    if (w) return w.id;
    return (await this.addWallet({ name: "SwissBorg", network: "manual", address: "" })).id;
  }

  /** Relevé SwissBorg : achats en euros, échanges, retraits — reconnu et importé automatiquement. */
  async importSwissborg(fileName: string, grid: Cell[][]) {
    const s = await this.settings();
    const walletId = await this.swissborgWallet();
    const batchId = newId("sb");
    const p = parseSwissborg(grid, { walletId, currency: s.currency as FiatCurrency, batchId });
    if (!p) throw new Error("Ce fichier n'est pas un relevé SwissBorg.");
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { swissborg: true });
    for (const a of new Set(p.transactions.flatMap((t) => [t.asset, t.counterAsset]).filter(Boolean) as string[])) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    await this.parkExchangeTransfers();
    this.changed();
    const matched = await this.rebuildReconciliation().catch(orRecord("app.ts:1969", 0));
    await this.autoClassify();
    return { inserted, rows: p.rows, fiatDeposited: p.fiatDeposited, matched, batchId, unread: p.unread };
  }

  /**
   * Contrôle d'un import juste après coup (période couverte, trous dans l'historique, soldes comparés à
   * ceux déclarés par la plateforme, opérations à vérifier) — voir services/import-check.ts.
   */
  async importCheck(batchId: string) {
    const all = await this.allTransactions();
    const batch = all.filter((t) => t.importBatchId === batchId);
    const walletId = batch[0]?.walletId;
    const s = await this.settings();
    let declared: Record<string, string> = {};
    try { declared = Object.fromEntries(Object.entries(JSON.parse(s[`exchange_declared:${walletId}`] || "{}") as Record<string, { q: string }>).map(([a, v]) => [a, v.q])); } catch { declared = {}; }
    const assets = new Map((await this.repos.assets.all()).map((a) => [a.id, a.symbol]));
    const wallet = walletId ? await this.repos.wallets.get(walletId) : null;
    return { wallet: wallet?.name ?? "", items: checkImport(all, { batchId, now: this.now(), declared, accountOpen: s[`exchange_closed:${walletId}`] !== "1", symbol: (a) => assets.get(a) ?? a.toUpperCase() }) };
  }

  /** Compte « Kraken » (créé s'il n'existe pas, compté dans la valeur comme compte d'exchange). */
  async krakenWallet(): Promise<string> {
    const w = (await this.repos.wallets.all()).find((x) => !x.address && /kraken/i.test(x.name));
    if (w) return w.id;
    const id = (await this.addWallet({ name: "Kraken", network: "manual", address: "" })).id;
    await this.repos.settings.set(`exchange_active:${id}`, "1");
    return id;
  }

  /**
   * Export « Ledgers » de Kraken (nouveau format à 16 colonnes ou ancien) : achats, ventes, échanges,
   * dépôts, retraits, récompenses — reconnu et importé automatiquement. Les derniers soldes du fichier
   * sont retenus comme soldes déclarés (contrôle : calculé par Orbit = affiché par Kraken ?).
   */
  async importKraken(fileName: string, grid: Cell[][]) {
    const s = await this.settings();
    const walletId = await this.krakenWallet();
    const batchId = newId("kr");
    const p = parseKraken(grid, { walletId, currency: s.currency as FiatCurrency, batchId });
    if (!p) throw new Error("Ce fichier n'est pas un export « Ledgers » de Kraken.");
    await this.convertImportCurrency(p.transactions.filter((t) => t.currency === "USD"), "USD"); // achats et ventes en dollars
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { kraken: true, format: p.format });
    for (const a of new Set(p.transactions.flatMap((t) => [t.asset, t.counterAsset]).filter(Boolean) as string[])) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    for (const [sym, q] of Object.entries(p.balances)) await this.setDeclaredBalance(walletId, binanceAsset(sym), q).catch(orRecord("app.ts:krakenSolde", undefined));
    await this.parkExchangeTransfers();
    this.changed();
    const matched = await this.rebuildReconciliation().catch(orRecord("app.ts:kraken", 0));
    await this.autoClassify();
    return { inserted, rows: p.rows, fiatDeposited: p.fiatDeposited, matched, toReview: p.toReview, format: p.format, batchId };
  }

  /**
   * Valeur en € (monnaie de l'utilisateur) de chaque résultat de trading, au cours du jour du résultat
   * (à 5 jours près) ; null si aucun cours connu — jamais un cours inventé.
   */
  async perpValues(perps: readonly Transaction[], currency: string): Promise<Map<string, Dec | null>> {
    const r = await this.perpRates(perps, currency);
    return new Map(perps.map((t) => [t.id, r.get(t.id)?.eur ?? null]));
  }

  /**
   * Cours utilisé pour chaque résultat de trading (1 USDT, 1 BTC… en €, le jour où le résultat a été
   * réalisé) et valeur signée en € ; absent si aucun cours connu à 5 jours près.
   */
  async perpRates(perps: readonly Transaction[], currency: string): Promise<Map<string, { rate: Dec; eur: Dec; at: string }>> {
    const out = new Map<string, { rate: Dec; eur: Dec; at: string }>();
    for (const t of perps) {
      const q = t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity);
      const h = await this.repos.prices.nearest(t.asset, currency, t.timestamp, 5 * 86400000).catch(orRecord("app.ts:perpRates", null));
      if (h) out.set(t.id, { rate: Dec.from(h.price), eur: q.mul(Dec.from(h.price)), at: h.timestamp });
    }
    return out;
  }

  /** Futures et perpétuels d'une année : par plateforme et monnaie de règlement, en quantité et en €. */
  async derivativesOfYear(d: readonly Transaction[], currency: string) {
    const signed = (t: Transaction) => (t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity));
    const vals = await this.perpValues(d, currency);
    const keys = [...new Set(d.map((t) => `${perpPlatform(t)}|${t.asset}`))];
    const byPlatform = keys.map((k) => {
      const [platform, asset] = k.split("|") as [string, string];
      const mine = d.filter((t) => perpPlatform(t) === platform && t.asset === asset);
      const unpriced = mine.filter((t) => vals.get(t.id) == null).length;
      return { platform, asset: asset.toUpperCase(), net: Dec.sum(mine.map(signed)), eur: Dec.sum(mine.map((t) => vals.get(t.id) ?? Dec.ZERO)), unpriced };
    });
    // le total « en dollars » n'additionne que les stablecoins (jamais des BTC avec des USDT) ; le total en € additionne tout
    const usd = d.filter((t) => USD_STABLES.has(t.asset.toUpperCase()));
    return {
      events: new Set(d.map((t) => taxDay(t.timestamp))).size,
      net: Dec.sum(usd.map(signed)),
      eur: Dec.sum(byPlatform.map((p) => p.eur)),
      unpriced: byPlatform.reduce((n, p) => n + p.unpriced, 0),
      byPlatform,
    };
  }

  /**
   * Export de futures / perpétuels d'un exchange (Binance, Bybit, OKX, Bitget…) : un résultat par jour et par
   * monnaie de règlement, rangé comme le trading dYdX / Hyperliquid (source « perp:<plateforme> »). Attribué au
   * compte d'exchange de la plateforme (créé s'il n'existe pas).
   */
  async importDerivatives(fileName: string, grid: Cell[][]) {
    const s = await this.settings();
    const batchId = newId("fut");
    const probe = parseDerivatives(grid, { walletId: "", currency: s.currency as FiatCurrency, batchId, fileName });
    if (!probe) throw new Error("Ce fichier n'est pas un export de futures / perpétuels reconnu.");
    const name = probe.platform === "Futures" ? "Futures" : probe.platform;
    const found = (await this.repos.wallets.all()).find((x) => !x.address && x.name.toLowerCase().startsWith(name.toLowerCase()));
    let walletId = found?.id;
    if (!walletId) {
      walletId = (await this.addWallet({ name, network: "manual", address: "" })).id;
      await this.repos.settings.set(`exchange_active:${walletId}`, "1");
    }
    const p = parseDerivatives(grid, { walletId, currency: s.currency as FiatCurrency, batchId, fileName })!;
    // gains : valeur au cours du jour dès l'import (sinon le moteur les compterait à 0 € en attendant,
    // et ils apparaîtraient aussi en plus-value latente : double compte) ; sans cours connu, valorisés
    // en arrière-plan juste après
    for (const t of p.transactions) {
      if (t.type !== "TRANSFER_IN") continue;
      const h = await this.repos.prices.nearest(t.asset, s.currency, t.timestamp, 5 * 86400000).catch(orRecord("app.ts:importDerivatives", null));
      if (h) t.fiatValue = Dec.from(t.quantity).mul(Dec.from(h.price)).toFixed(2);
    }
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { derivatives: true, platform: p.platform });
    for (const a of new Set(p.transactions.map((t) => t.asset))) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    this.changed();
    const unvalued = p.transactions.filter((t) => t.type === "TRANSFER_IN" && !t.fiatValue);
    if (unvalued.length) void this.valueInBackground(unvalued).catch(orRecord("app.ts:importDerivatives-valeur", 0));
    return { inserted, platform: p.platform, account: name, byCoin: p.byCoin, days: p.days, rows: p.rows, skipped: p.skipped, batchId };
  }

  /**
   * Export Ledger Live : historique des comptes qu'Orbit ne lit pas lui-même
   * (Ethereum, Bitcoin). Les comptes Cosmos, déjà synchronisés, sont ignorés.
   */
  async importLedgerLive(fileName: string, grid: Cell[][]) {
    const s = await this.settings();
    const wallets = await this.repos.wallets.all();
    const batchId = newId("ll");
    const known = new Set((await this.allTransactions()).map((t) => t.txHash).filter(Boolean) as string[]);
    const extra = new Map<string, string>(); // comptes Ledger sans wallet Orbit (Bitcoin xpub…)
    const header = (grid[0] ?? []).map(c => String(c ?? "").trim().toLowerCase());
    const [xp, ac, ticker] = ["account xpub", "account name", "currency ticker"].map(k => header.indexOf(k));
    for (const r of grid.slice(1)) {
      const xpub = String(r[xp!] ?? "").trim(), acc = String(r[ac!] ?? "").trim(), tk = String(r[ticker!] ?? "").trim();
      if (!xpub || wallets.some((w) => w.address?.toLowerCase() === xpub.toLowerCase()) || extra.has(xpub)) continue;
      if (/^(ATOM|OSMO|TIA|INJ|DYDX|AKT)$/i.test(tk)) continue; // chaînes Cosmos : ajoute plutôt l'adresse
      const lw = await this.addWallet({ name: `Ledger · ${acc}`, network: "manual", address: "" });
      extra.set(xpub, lw.id);
      // l'adresse du compte (pour Ethereum, l'« xpub » de Ledger Live EST l'adresse 0x…) :
      // retenue pour fusionner dès que tu ajoutes cette adresse, dans n'importe quel ordre
      await this.repos.settings.set(`ledger_account:${lw.id}`, xpub);
    }
    const p = parseLedgerLive(grid, {
      walletFor: (_acc, xpub) => wallets.find((w) => w.address?.toLowerCase() === xpub.toLowerCase())?.id ?? extra.get(xpub) ?? null,
      // comptes déjà lus depuis la blockchain par Orbit (Cosmos) : jamais réimportés
      // Aucun compte n'est plus ignoré : les serveurs publics des blockchains effacent leur
      // historique ancien, l'export Ledger Live le conserve. Les doublons (même hash) sont
      // écartés à l'import, et la synchro n'ajoute jamais une transaction déjà importée.
      skipAccount: () => false,
      currency: s.currency as FiatCurrency,
      batchId,
      knownHashes: known,
    });
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { ledger: true });
    for (const a of new Set(p.transactions.flatMap((t) => [t.asset, t.counterAsset]).filter(Boolean) as string[])) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    this.changed();
    const matched = await this.rebuildReconciliation().catch(orRecord("app.ts:2009", 0));
    await this.autoClassify();
    return { inserted, skipped: p.skipped, unread: p.unread, matched, batchId };
  }

  /**
   * Historique complet d'une adresse exporté depuis un service externe (type
   * stake.tax) : comble l'historique que les nœuds publics ne gardent plus.
   * Les transactions déjà lues depuis la blockchain (même hash) sont ignorées.
   */
  /**
   * Export au format d'un logiciel fiscal (Koinly, CSV générique…) pour UNE
   * adresse : prise dans la colonne adresse, sinon dans le nom du fichier, sinon l'unique
   * wallet Cosmos Hub — ou celle choisie par l'utilisateur (walletId).
   */
  async importTaxSoftwareCsv(fileName: string, grid: Cell[][], walletId?: string) {
    const s = await this.settings();
    const wallets = await this.repos.wallets.all();
    const inName = fileName.match(/[a-z]{2,12}1[02-9ac-hj-np-z]{38,58}/)?.[0];
    const hubs = wallets.filter((w) => w.network === "cosmoshub" && w.address);
    const fallback = walletId ?? (inName ? wallets.find((w) => w.address === inName)?.id : undefined) ?? (hubs.length === 1 ? hubs[0]!.id : undefined);
    const walletFor = (a: string | null) => (a ? wallets.find((w) => w.address?.toLowerCase() === a.toLowerCase())?.id ?? null : fallback ?? null);
    const batchId = newId("tx");
    const known = new Set((await this.allTransactions()).map((t) => t.txHash?.toUpperCase()).filter(Boolean) as string[]);
    const p = parseTaxSoftwareCsv(grid, { walletFor, currency: s.currency as FiatCurrency, batchId, knownHashes: known, source: "import:taxcsv" });
    if (!p.transactions.length && p.noWallet) {
      const err = new Error("WALLET_CHOICE") as Error & { candidates?: { id: string; name: string }[] };
      err.candidates = hubs.map((w) => ({ id: w.id, name: `${w.name} (${w.address!.slice(0, 12)}…)` }));
      throw err;
    }
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { chainExport: true });
    for (const a of new Set(p.transactions.flatMap((t) => [t.asset, t.counterAsset, t.feeAsset]).filter(Boolean) as string[])) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    this.changed();
    const matched = await this.rebuildReconciliation().catch(orRecord("app.ts:2043", 0));
    await this.autoClassify();
    void this.valueInBackground(p.transactions.filter((t) => !t.fiatValue));
    return { inserted, skipped: p.skipped, matched, batchId };
  }

  async importChainExport(fileName: string, grid: Cell[][]) {
    const s = await this.settings();
    const wallets = await this.repos.wallets.all();
    const batchId = newId("ce");
    const known = new Set((await this.allTransactions()).map((t) => t.txHash?.toUpperCase()).filter(Boolean) as string[]);
    const p = parseChainExport(grid, { walletFor: (a) => wallets.find((w) => w.address === a)?.id ?? null, currency: s.currency as FiatCurrency, batchId, knownHashes: known });
    if (!p.transactions.length && p.noWallet) throw new Error("L'adresse de cet export n'est pas dans tes wallets : ajoute-la d'abord dans Wallets.");
    await this.repos.imports.create(batchId, fileName, p.transactions.length, { chainExport: true });
    for (const a of new Set(p.transactions.flatMap((t) => [t.asset, t.counterAsset, t.feeAsset]).filter(Boolean) as string[])) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(p.transactions)) + (await this.repos.transactions.reviveUndone(p.transactions, batchId));
    this.changed();
    const matched = await this.rebuildReconciliation().catch(orRecord("app.ts:2060", 0));
    await this.autoClassify();
    void this.valueInBackground(p.transactions.filter((t) => !t.fiatValue));
    return { inserted, skipped: p.skipped, noWallet: p.noWallet, matched, batchId };
  }

  /** Wallet « Binance » (créé s'il n'existe pas). */
  async binanceWallet(): Promise<string> {
    const w = (await this.repos.wallets.all()).find((x) => x.network === "manual" && /binance/i.test(x.name));
    if (w) return w.id;
    return (await this.addWallet({ name: "Binance", network: "manual", address: "" })).id;
  }

  /**
   * Importe le relevé Binance complet, valorise les swaps au prix du jour de
   * l'opération, puis rapproche les retraits/dépôts avec tes wallets.
   */
  async importBinance(fileName: string, grid: Cell[][], onProgress?: (m: string) => void): Promise<BinanceImport & { inserted: number; valued: number; matched: number; batchId: string }> {
    const s = await this.settings();
    // Relevé reconnu par son contenu (export en français, en anglais…) puis remis au format standard
    const norm = normalizeBinanceStatement(grid);
    if (!norm) throw new Error("Colonnes Binance ambiguës ou absentes. Télécharge le relevé complet de l'historique des transactions.");
    const walletId = await this.binanceWallet();
    const batchId = newId("bnb");
    if (norm.tzOffsetHours) {
      // déjà importé quand le fuseau du PDF n'était pas lu : mêmes opérations, à d'autres heures → tout serait en double
      const live = new Set((await this.repos.transactions.all()).map((t) => t.externalId).filter(Boolean));
      const as = (tz: number) => parseBinance(norm.grid, { walletId, currency: s.currency as FiatCurrency, batchId, tzOffsetHours: tz }).transactions;
      const seen = (l: Transaction[]) => l.filter((t) => live.has(t.externalId!)).length;
      const old = as(0);
      if (seen(old) > old.length / 2 && seen(as(norm.tzOffsetHours)) < old.length / 2) throw new Error("Ce relevé a déjà été importé avec un décalage horaire (corrigé depuis). Annule d'abord l'ancien import dans « Tes imports », puis réimporte-le.");
    }
    const read = (tz: number) => parseBinance(norm.grid, { walletId, currency: s.currency as FiatCurrency, batchId, tzOffsetHours: tz });
    let parsed = read(norm.tzOffsetHours);
    // fuseau non annoncé : tes retraits et dépôts retrouvés sur la blockchain donnent le décalage exact
    const shift = norm.tzOffsetHours ? null : detectClockShift(parsed.transactions, await this.allTransactions());
    if (shift) {
      parsed = read(shift.hours);
      // ancien import encore actif, à la mauvaise heure : remis à l'heure d'abord, sinon tout serait en double
      await this.fixBinanceClock();
    }
    await this.repos.imports.create(batchId, fileName, parsed.transactions.length, { binance: true });
    for (const a of new Set(parsed.transactions.flatMap((t) => [t.asset, t.counterAsset, t.feeAsset]).filter((x): x is string => !!x && !/^[A-Z]{3}$/.test(x)))) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(parsed.transactions)) + (await this.repos.transactions.reviveUndone(parsed.transactions, batchId));
    // Des dépôts/retraits importés auparavant depuis un export partiel sont
    // maintenant couverts par le relevé complet : on retire les doublons.
    const partials = (await this.allTransactions()).filter((t) => t.source === "import:binance-partial");
    for (const p of partials) {
      const row = { time: p.timestamp, asset: p.asset, amount: Dec.from(p.quantity), fee: Dec.from(p.feeAmount ?? "0"), txid: p.txHash ?? null };
      if (alreadyKnown(row, parsed.transactions)) await this.repos.transactions.softDelete(p.id);
    }
    // Détail des euros versés, conservé pour l'afficher (cumulé si plusieurs relevés)
    const prev = JSON.parse((await this.settings()).binance_fiat || "null") as BinanceImport["fiat"]["byLabel"] | null;
    const merged = new Map((prev ?? []).map((x) => [x.label, x]));
    for (const x of parsed.fiat.byLabel) {
      const o = merged.get(x.label);
      merged.set(x.label, !o ? x : x.first >= o.first && x.last <= o.last ? o : x.count > o.count ? x : o);
    }
    await this.repos.settings.set("binance_fiat", JSON.stringify([...merged.values()]));
    // espèces du compte d'après ce relevé (rangées par import : un relevé annulé ne compte plus)
    if (parsed.cash) {
      const k = `exchange_cash:${walletId}`;
      const raw = (await this.settings())[k] || "[]";
      let list: { batch: string }[] = [];
      try { list = (JSON.parse(raw) as { batch: string }[]).filter((x) => x.batch !== batchId); } catch { list = []; }
      list.push({ batch: batchId, ...parsed.cash });
      await this.repos.settings.set(k, JSON.stringify(list));
    }
    this.changed();
    await this.ensurePriceIds().catch(orRecord("app.ts:importBinance:priceIds", 0)); // avant la valorisation
    onProgress?.("Rapprochement avec tes wallets…");
    const matched = await this.rebuildReconciliation();
    await this.autoClassify();
    void this.refreshLogos().catch(orRecord("app.ts:2106", 0));
    // Valorisation au prix historique (rewards, swaps) : en arrière-plan,
    // l'import est utilisable immédiatement.
    void this.valueInBackground(parsed.transactions);
    return { ...parsed, inserted, valued: 0, matched, batchId };
  }

  /** Relevé Binance déjà importé à la mauvaise heure (fuseau non annoncé) : décalage prouvé par la blockchain, ou null. */
  async binanceClockShift(): Promise<{ hours: number; matched: number } | null> {
    const all = await this.allTransactions();
    const mine = all.filter((t) => t.source === "import:binance");
    return mine.length ? detectClockShift(mine, all) : null;
  }
  /** Remet le relevé Binance à l'heure sans le réimporter : rien d'autre ne change (corrections, liens, montants). */
  async fixBinanceClock(): Promise<number> {
    const shift = await this.binanceClockShift();
    if (!shift) return 0;
    const mine = (await this.allTransactions()).filter((t) => t.source === "import:binance");
    for (const t of mine) {
      const at = new Date(Date.parse(t.timestamp) - shift.hours * 3600_000).toISOString();
      // l'identifiant d'origine contient l'heure : corrigé aussi, pour qu'un réimport ne crée pas de doublon
      const externalId = t.externalId?.replace(/^binance:(\d{4}-[^Z]+Z)/, (_, d: string) => `binance:${new Date(Date.parse(d) - shift.hours * 3600_000).toISOString()}`) ?? t.externalId;
      await this.repos.transactions.update({ ...t, timestamp: at, externalId });
    }
    this.changed();
    await this.rebuildReconciliation();
    return mine.length;
  }

  /**
   * Abandonne les soldes d'ouverture du tableur au profit de l'historique
   * complet : relevé Binance + synchronisation on-chain depuis le début.
   * Rien n'est détruit (suppression logique, annulable via l'import).
   */
  async switchToFullHistory(onProgress?: (m: string) => void) {
    const ob = await this.openingBalances();
    for (const t of ob) await this.repos.transactions.softDelete(t.id);
    await this.repos.settings.set("history_start", "");
    await this.repos.settings.set("historical_capital", "");
    for (const w of await this.repos.wallets.all()) if (w.address) await this.repos.wallets.markSynced(w.id, null);
    this.changed();
    const results = await this.syncAll(onProgress);
    const matched = await this.rebuildReconciliation();
    return { removedOpening: ob.length, results, matched };
  }

  /**
   * D'où viennent les tokens d'un actif : achats en euros, swaps (depuis
   * quel token, à quel prix), staking, airdrops, transferts non expliqués.
   */
  async assetOrigins(assetId: string) {
    const txs = await this.activeTransactions();
    const report = (await this.dashboard()).report;
    const e = (id: string) => report.effects.get(id);
    const sum = (f: (t: Transaction) => boolean, v: (t: Transaction) => Dec) => txs.filter(f).reduce((a, t) => a.add(v(t)), Dec.ZERO);
    const q = (t: Transaction) => Dec.from(t.quantity);
    const swapsIn = txs.filter((t) => t.type === "SWAP" && t.counterAsset === assetId);
    const swapsOut = txs.filter((t) => t.type === "SWAP" && t.asset === assetId);
    return {
      // Montant réellement payé en euros (frais en euros inclus)
      bought: {
        qty: sum((t) => t.asset === assetId && t.type === "BUY", q),
        cost: sum((t) => t.asset === assetId && t.type === "BUY", (t) => Dec.from(t.fiatValue ?? "0").add(t.feeAsset && /^[A-Z]{3}$/.test(t.feeAsset) && t.feeAmount ? t.feeAmount : "0")),
      },
      swappedIn: swapsIn.map((t) => ({ date: t.timestamp, from: t.asset, fromQty: q(t), qty: Dec.from(t.counterQuantity ?? "0"), value: t.fiatValue ? Dec.from(t.fiatValue) : null, txId: t.id })),
      swappedOut: swapsOut.map((t) => ({ date: t.timestamp, to: t.counterAsset!, toQty: Dec.from(t.counterQuantity ?? "0"), qty: q(t), value: t.fiatValue ? Dec.from(t.fiatValue) : null, realized: e(t.id)?.realizedPnl ?? null, txId: t.id })),
      staking: sum((t) => t.asset === assetId && t.type === "STAKING_REWARD", q),
      airdrops: sum((t) => t.asset === assetId && t.type === "AIRDROP", q),
      deposits: sum((t) => t.asset === assetId && (t.type === "TRANSFER_IN" || t.type === "DEPOSIT"), q),
      sold: { qty: sum((t) => t.asset === assetId && t.type === "SELL", q), proceeds: sum((t) => t.asset === assetId && t.type === "SELL", (t) => Dec.from(t.fiatValue ?? "0")) },
      withdrawals: sum((t) => t.asset === assetId && (t.type === "TRANSFER_OUT" || t.type === "WITHDRAWAL"), q),
    };
  }

  /**
   * Écarts entre la quantité reconstruite depuis l'historique et le solde
   * réellement lu sur la blockchain, par wallet synchronisé et par token coté.
   *  - plus on-chain que dans l'historique (rewards anciens, airdrops, opérations
   *    introuvables chez les nœuds publics) → entrée à coût 0 : aucun capital inventé ;
   *  - moins on-chain → sortie au coût (aucun P&L inventé).
   * Transactions virtuelles, jamais enregistrées : recalculées à chaque affichage.
   */
  /**
   * Quantités qui ne sont sur AUCUNE de tes adresses publiques suivies
   * (wallet Binance, tokens importés sans wallet, retraits vers une adresse
   * non ajoutée) : sorties virtuelles au coût, pour que le portefeuille ne
   * montre que ce que tes adresses détiennent réellement.
   */
  /**
   * Wallet « Mes wallets non suivis » (sans adresse) : destination des envois vers une adresse à toi
   * qu'Orbit ne suit pas. Créé au premier usage, un seul.
   */
  async untrackedOwnWallet(): Promise<string> {
    const s = await this.settings();
    const known = s.own_untracked_wallet ? await this.repos.wallets.get(s.own_untracked_wallet) : null;
    if (known) return known.id;
    const w = await this.addWallet({ name: "Mes wallets non suivis", network: "manual", address: "", isOwned: true });
    await this.setSetting("own_untracked_wallet", w.id);
    return w.id;
  }

  async outOfScopeExits(report: PortfolioReport): Promise<Transaction[]> {
    const all = await this.repos.wallets.all();
    const tracked = new Set(all.filter((w) => w.address && w.lastSync).map((w) => w.id));
    if (tracked.size === 0) return []; // aucune adresse synchronisée : on garde l'historique tel quel
    const exchange = new Set(all.filter((w) => isComputedAccount(w)).map((w) => w.id));
    const s = await this.settings();
    // Compte d'exchange ACTIF (déclaré par l'utilisateur) : ses avoirs, calculés d'après ses
    // mouvements, comptent dans le portefeuille — ils ne sont pas « hors suivi ».
    const active = new Set(all.filter((w) => isComputedAccount(w) && s[`exchange_active:${w.id}`] === "1").map((w) => w.id));
    const now = new Date(this.now()).toISOString();
    const out: Transaction[] = [];
    for (const p of report.positions) {
      for (const bw of p.byWallet) {
        if (tracked.has(bw.walletId) || active.has(bw.walletId) || !bw.quantity.gt("0.000000001")) continue;
        out.push({
          id: `scope:${bw.walletId}:${p.asset}`,
          walletId: bw.walletId === "__unassigned__" ? null : bw.walletId,
          timestamp: now,
          type: "WITHDRAWAL",
          asset: p.asset,
          quantity: bw.quantity.toString(),
          currency: s.currency as FiatCurrency,
          source: "scope",
          status: "OK",
          // où ces tokens ont été vus en dernier : encore sur l'exchange, ou retirés ailleurs
          notes: bw.walletId === s.own_untracked_wallet ? "Hors suivi [à moi] : envoyé vers un de tes wallets non suivis dans Orbit (sorti au prix d'achat, sans gain ni perte)" : exchange.has(bw.walletId) ? "Hors suivi [exchange] : encore sur l'exchange d'après ton relevé (sorti au prix d'achat)" : "Hors suivi [retiré] : retiré vers une adresse que tu n'as pas ajoutée (sorti au prix d'achat)",
        });
      }
    }
    return out;
  }



  /**
   * Résumé du staking pour l'affichage : par token, quantité reçue (dont
   * estimée), valeur actuelle, et rewards en attente de réclamation.
   */
  stakingSummary(d: { adjustments: Transaction[]; report: PortfolioReport; prices: Map<string, { price: Dec | null }> }, balances: { asset_id: string; pending_rewards: string }[]) {
    const est = new Map<string, Dec>();
    for (const t of d.adjustments.filter((x) => x.source === "adjust" && x.type === "STAKING_REWARD")) est.set(t.asset, (est.get(t.asset) ?? Dec.ZERO).add(t.quantity));
    const byAsset = d.report.positions
      .filter((p) => p.staking.heldQuantity.isPos())
      .map((p) => ({ asset: p.asset, quantity: p.staking.heldQuantity, estimated: Dec.min(est.get(p.asset) ?? Dec.ZERO, p.staking.heldQuantity), value: p.price ? p.staking.heldQuantity.mul(p.price) : null }))
      .sort((a, b) => (b.value?.toNumber() ?? 0) - (a.value?.toNumber() ?? 0));
    let pending = Dec.ZERO;
    for (const b of balances) {
      const p = d.prices.get(b.asset_id)?.price;
      if (p && Dec.from(b.pending_rewards).isPos()) pending = pending.add(Dec.from(b.pending_rewards).mul(p));
    }
    return { byAsset, pending, total: d.report.summary.staking.contribution ?? Dec.ZERO, estimatedAny: [...est.values()].some((x) => x.isPos()) };
  }

  /**
   * Détail des tokens hors suivi : quantité, coût d'achat, valeur actuelle si
   * on la connaît, et où ils ont été vus pour la dernière fois.
   */
  outOfScopeDetail(d: { adjustments: Transaction[]; report: PortfolioReport; prices: Map<string, { price: Dec | null }> }) {
    const rows = new Map<string, { asset: string; quantity: Dec; cost: Dec; onExchange: Dec; withdrawn: Dec }>();
    for (const t of d.adjustments.filter((x) => x.source === "scope")) {
      const r = rows.get(t.asset) ?? { asset: t.asset, quantity: Dec.ZERO, cost: Dec.ZERO, onExchange: Dec.ZERO, withdrawn: Dec.ZERO };
      const q = Dec.from(t.quantity);
      r.quantity = r.quantity.add(q);
      r.cost = r.cost.add(d.report.effects.get(t.id)?.investedDelta?.abs() ?? Dec.ZERO);
      if ((t.notes ?? "").includes("[exchange]")) r.onExchange = r.onExchange.add(q); // resté sur l'exchange d'après le relevé
      else r.withdrawn = r.withdrawn.add(q); // retiré vers une adresse non ajoutée
      rows.set(t.asset, r);
    }
    return [...rows.values()]
      .map((r) => ({ ...r, value: d.prices.get(r.asset)?.price ? r.quantity.mul(d.prices.get(r.asset)!.price!) : null }))
      .filter((r) => r.cost.gt("0.5") || (r.value && r.value.gt("0.5")))
      .sort((a, b) => b.cost.cmp(a.cost));
  }

  /** Coût total des tokens sortis du suivi (pour l'expliquer à l'écran). */
  outOfScopeCost(d: { adjustments: Transaction[]; report: PortfolioReport }): Dec {
    return Dec.sum(d.adjustments.filter((t) => t.source === "scope").map((t) => d.report.effects.get(t.id)?.investedDelta?.abs() ?? Dec.ZERO));
  }

  async balanceAdjustments(report: PortfolioReport, prices: ReadonlyMap<string, Dec | null>): Promise<Transaction[]> {
    const hidden = await this.hiddenAssets();
    // wallets archivés compris : leur historique est figé, mais leur dernier solde lu fait foi
    // (sinon un historique incomplet les laisse en négatif dans « Où sont tes … »)
    const synced = new Map([...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].filter((w) => w.lastSync && w.address && w.isOwned !== false).map((w) => [w.id, w]));
    const s = await this.settings();
    const now = new Date(this.now()).toISOString();
    const out: Transaction[] = [];
    const balances = await this.myBalances();
    // Tous les couples (wallet synchronisé, token) connus : solde lu OU quantité reconstruite
    const keys = new Set<string>(balances.filter((b) => synced.has(b.wallet_id)).map((b) => `${b.wallet_id}|${b.asset_id}`));
    for (const p of report.positions) for (const bw of p.byWallet) if (synced.has(bw.walletId)) keys.add(`${bw.walletId}|${p.asset}`);
    // Quantités importées sans wallet (ex. stETH du tableur) : disponibles pour
    // expliquer un solde on-chain avant de supposer des tokens « nouveaux ».
    // Réserve : tokens de l'historique qui ne sont sur AUCUNE adresse suivie (importés sans
    // wallet, restés « sur Binance », retirés vers une adresse non ajoutée). Elle sert à
    // expliquer un solde trouvé sur une adresse avant de supposer des tokens « gratuits ».
    const pool = new Map<string, { from: string | null; qty: Dec }[]>();
    for (const p of report.positions) {
      for (const bw of p.byWallet) {
        if (synced.has(bw.walletId) || !bw.quantity.gt("0.000000001")) continue;
        // Seulement des tokens dont le départ est PROUVÉ (retrait réel dont l'arrivée n'est pas
        // visible, ou import sans wallet) — jamais un simple reste calculé sur un exchange :
        // il n'explique rien et reste affiché « écart non expliqué ».
        if (bw.walletId !== "__unassigned__") continue;
        (pool.get(p.asset) ?? pool.set(p.asset, []).get(p.asset)!).push({ from: null, qty: bw.quantity });
      }
    }
    // Arrivées réelles de chaque token sur chaque adresse, d'après l'HISTORIQUE seul
    // (avant toute liaison) : sans aucune arrivée, un solde est un airdrop de genèse.
    const inboundHist = new Set<string>();
    for (const t of await this.activeTransactions()) {
      if ((t.type === "TRANSFER_IN" || t.type === "BUY" || t.type === "STAKING_REWARD" || t.type === "AIRDROP" || t.type === "DEPOSIT") && t.walletId) inboundHist.add(`${t.walletId}|${t.asset}`);
      if (t.type === "INTERNAL_TRANSFER" && t.counterWalletId) inboundHist.add(`${t.counterWalletId}|${t.asset}`);
      if (t.type === "SWAP" && t.counterAsset) inboundHist.add(`${t.counterWalletId ?? t.walletId}|${t.counterAsset}`);
    }
    // seulement pour les adresses dont Orbit lit l'historique (Cosmos…) : une adresse
    // Ethereum, dont seuls les soldes sont lus, n'a jamais d'« arrivée » visible
    const withHistory = new Set(this.networks().filter((n) => n.historySupported !== false).map((n) => n.id));
    const netOf = new Map([...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].map((w) => [w.id, w.network]));
    // tokens en attente d'être reliés, AVANT que les liaisons ne les consomment
    const poolHad = new Set([...pool].filter(([, es]) => es.some((e) => e.qty.isPos())).map(([a]) => a));
    const outboundHist = new Set<string>();
    const anyTx = new Set<string>();
    for (const t of await this.activeTransactions()) {
      if (t.walletId) anyTx.add(t.walletId);
      if (t.counterWalletId) anyTx.add(t.counterWalletId);
      if (t.walletId && ["TRANSFER_OUT", "INTERNAL_TRANSFER", "SWAP", "SELL", "WITHDRAWAL"].includes(t.type)) outboundHist.add(`${t.walletId}|${t.asset}`);
    }
    // Airdrop de genèse, seulement dans deux cas sûrs :
    //  1. l'adresse a ENVOYÉ ce token sans jamais l'avoir reçu (ex. TIA envoyés vers Binance) ;
    //  2. l'adresse n'a aucun historique et aucun token de ce type n'attend d'être relié
    //     ailleurs (ex. ATONE distribué à la création d'AtomOne).
    // Sinon, on relie normalement les retraits en attente (historique ancien élagué…).
    const sAdj = await this.settings();
    const genesis = (walletId: string, asset: string, diff: Dec) => {
      const k = `${walletId}|${asset}`;
      if (!diff.isPos() || !withHistory.has(netOf.get(walletId) ?? "") || inboundHist.has(k)) return false;
      // historique non lu (serveur indisponible, bloqué…) : l'absence d'arrivée ne prouve rien
      if (sAdj[`history_unread:${walletId}`] === "1") return false;
      // une allocation de genèse n'existe que sur les chaînes Cosmos (AtomOne, Celestia…), jamais sur Theta ou EVM
      if (!COSMOS_CHAINS[netOf.get(walletId) ?? ""]) return false;
      if (outboundHist.has(k)) return true;
      return !anyTx.has(walletId) && !poolHad.has(asset);
    };
    const todo: { walletId: string; asset: string; diff: Dec; base: Omit<Transaction, "id" | "type" | "quantity"> }[] = [];
    for (const k of keys) {
      const [walletId, asset] = k.split("|") as [string, string];
      if (hidden.has(asset) || isAaveDebt(asset) || isNolusDebt(asset) || asset.startsWith("fake:") || asset.startsWith("unverified:") || !prices.get(asset)) continue; // spam, faux tokens, sans prix
      const b = balances.find((x) => x.wallet_id === walletId && x.asset_id === asset);
      const onChain = b ? Dec.from(b.liquid).add(b.staked).add(b.unbonding) : Dec.ZERO;
      const hist = report.positions.find((p) => p.asset === asset)?.byWallet.find((x) => x.walletId === walletId)?.quantity ?? Dec.ZERO;
      const diff = onChain.sub(hist);
      if (diff.abs().lte("0.000001")) continue;
      const base = { walletId, timestamp: now, asset, currency: s.currency as FiatCurrency, source: "adjust", status: "OK" as const };
      todo.push({ walletId, asset, diff, base });
    }
    // Deux passes : d'abord le même token partout (stETH ↔ stETH), ensuite seulement
    // les équivalents (ETH ↔ stETH). Sinon un petit solde d'ETH natif pourrait
    // « consommer » du stETH acheté et lui faire perdre une partie de son coût.
    const rests = new Map<string, Dec>(todo.map((x) => [`${x.walletId}|${x.asset}`, x.diff]));
    for (const pass of ["same", "peg"] as const) {
      for (const { walletId, asset, base } of todo) {
        // stETH déjà reçu sur cette adresse : son surplus est le rendement Lido, pas de l'ETH
        if (pass === "peg" && (REBASING.has(asset) || isAaveSupply(asset)) && inboundHist.has(`${walletId}|${asset}`)) continue;
        let rest = rests.get(`${walletId}|${asset}`)!;
        const sources = pass === "same" ? [asset] : (PEGGED.find((g) => g.includes(asset)) ?? []).filter((x) => x !== asset);
        for (const src of sources) {
        for (const e of pool.get(src) ?? []) {
          if (!rest.isPos() || !e.qty.isPos()) continue;
          const take = Dec.min(rest, e.qty);
          e.qty = e.qty.sub(take);
          rest = rest.sub(take);
          out.push(
            src === asset
              ? { ...base, id: `adj:link:${walletId}:${asset}:${e.from ?? "x"}`, walletId: e.from, counterWalletId: walletId, type: "INTERNAL_TRANSFER", quantity: take.toString(), notes: "Ajustement : tokens de ton historique retrouvés sur cette adresse (coût d'origine conservé)" }
              : { ...base, id: `adj:peg:${walletId}:${src}:${asset}:${e.from ?? "x"}`, walletId: e.from, counterWalletId: walletId, type: "SWAP", asset: src, quantity: take.toString(), counterAsset: asset, counterQuantity: take.toString(), notes: `Ajustement : ${asset.toUpperCase()} trouvé sur cette adresse, issu de tes ${src.toUpperCase()} (équivalent 1 pour 1, coût d'origine conservé)` },
          );
        }
        }
        rests.set(`${walletId}|${asset}`, rest);
      }
    }
    // Bittensor : mettre des TAO dans un sous-réseau les échange contre son alpha. Les TAO saisis mais plus présents
    // passent donc dans les alphas du même wallet, au plus à hauteur de leur valeur actuelle : le coût suit.
    for (const { walletId, asset, base } of todo) {
      const lack = rests.get(`${walletId}|${asset}`)!.neg();
      if (asset !== "tao" || netOf.get(walletId) !== "bittensor" || !lack.isPos()) continue;
      const tao = prices.get("tao")!, alphas = todo.filter((x) => x.walletId === walletId && isAlphaAsset(x.asset) && rests.get(`${walletId}|${x.asset}`)!.isPos());
      const worth = (a: string) => rests.get(`${walletId}|${a}`)!.mul(prices.get(a)!).div(tao);
      const total = Dec.sum(alphas.map((x) => worth(x.asset)));
      if (!total.isPos()) continue;
      const part = Dec.min(Dec.ONE, lack.div(total));
      let left = lack;
      for (const { asset: a } of alphas) {
        const key = `${walletId}|${a}`, give = worth(a).mul(part), take = rests.get(key)!.mul(part);
        out.push({ ...base, id: `adj:alpha:${walletId}:${a}`, type: "SWAP", asset: "tao", quantity: give.toString(), counterAsset: a, counterQuantity: take.toString(), counterWalletId: walletId, notes: "Ajustement : TAO placés dans un sous-réseau Bittensor, d'après les soldes (coût d'origine conservé)" });
        rests.set(key, rests.get(key)!.sub(take)); left = left.sub(give);
      }
      rests.set(`${walletId}|tao`, left.neg());
    }
    // Ce token est-il staké sur cette adresse (délégations ou rewards en attente) ?
    const stakes = (walletId: string, asset: string) => {
      const b = balances.find((x) => x.wallet_id === walletId && x.asset_id === asset);
      return !!b && (Dec.from(b.staked).isPos() || Dec.from(b.pending_rewards).isPos());
    };
    // Plafond de vraisemblance : un staking ne peut pas avoir rapporté plus que
    // quantité stakée × ((1 + 20 %)^années − 1), 20 %/an étant déjà généreux.
    const firstSeen = new Map<string, number>();
    for (const t of await this.activeTransactions()) {
      for (const w of [t.walletId, t.counterWalletId]) if (w) firstSeen.set(w, Math.min(firstSeen.get(w) ?? Infinity, Date.parse(t.timestamp)));
    }
    // arrivées connues de chaque token sur chaque adresse (réceptions, swaps, transferts internes)
    const inbound = new Set<string>();
    for (const t of await this.activeTransactions()) {
      if ((t.type === "TRANSFER_IN" || t.type === "BUY" || t.type === "STAKING_REWARD" || t.type === "AIRDROP" || t.type === "DEPOSIT") && t.walletId) inbound.add(`${t.walletId}|${t.asset}`);
      if (t.type === "INTERNAL_TRANSFER" && t.counterWalletId) inbound.add(`${t.counterWalletId}|${t.asset}`);
      if (t.type === "SWAP" && t.counterAsset) inbound.add(`${t.counterWalletId ?? t.walletId}|${t.counterAsset}`);
    }
    for (const x of out) inbound.add(`${x.counterWalletId ?? x.walletId}|${x.counterAsset ?? x.asset}`); // liaisons déjà faites
    const plausible = (walletId: string, asset: string) => {
      const b = balances.find((x) => x.wallet_id === walletId && x.asset_id === asset);
      const staked = b ? Dec.from(b.staked) : Dec.ZERO;
      const years = Math.min(6, Math.max(0.25, (this.now() - (firstSeen.get(walletId) ?? this.now() - 365 * 86400000)) / (365 * 86400000)));
      return staked.mul(Dec.from((Math.pow(1.2, years) - 1).toFixed(6)));
    };
    // Theta : le staking de THETA rapporte du TFUEL ; des THETA en plus sur l'adresse sont
    // (presque toujours) ces rewards TFUEL réclamés puis échangés en THETA
    const thetaSwap = (walletId: string, asset: string) => (asset === "theta" && netOf.get(walletId) === "theta" ? "THETA obtenus en échangeant tes rewards TFUEL du staking. " : "");
    // Période des rewards estimés, écrite en clair dans leur explication : de la première
    // opération visible de l'adresse jusqu'à aujourd'hui (la même que pour le plafond et la courbe)
    const period = (walletId: string) => {
      const f = firstSeen.get(walletId);
      if (!f || !Number.isFinite(f)) return "";
      const months = Math.max(1, Math.round((this.now() - f) / (30.44 * 86400000)));
      return ` · accumulés du ${new Date(f).toLocaleDateString("fr-FR")} à aujourd'hui (≈ ${months} mois ; dates exactes inconnues, réparties mois par mois dans la courbe)`;
    };
    for (const { walletId, asset, diff, base } of todo) {
      const rest = rests.get(`${walletId}|${asset}`)!;
      if (diff.isPos() ? rest.lte("0.000001") : rest.abs().lte("0.000001")) continue;
      // Aucune arrivée de ce token sur cette adresse dans l'historique : c'est une
      // allocation reçue directement (airdrop, genèse d'une chaîne, ex. AtomOne)
      if (rest.isPos() && genesis(walletId, asset, diff)) {
        // daté juste AVANT la première opération de l'adresse : un airdrop de genèse
        // précède forcément les envois qui l'utilisent (ex. TIA envoyés vers Binance)
        const first = firstSeen.get(walletId);
        out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "AIRDROP", quantity: rest.toString(), timestamp: first && Number.isFinite(first) ? new Date(first - 1000).toISOString() : base.timestamp, notes: "Airdrop estimé : tokens présents sans aucune arrivée dans l'historique (airdrop, allocation de genèse)" });
        continue;
      }
      // Theta : les rewards du staking de THETA sont versés en TFUEL (sans transaction visible)
      if (rest.isPos() && asset === "tfuel" && netOf.get(walletId) === "theta") {
        const th = balances.find((x) => x.wallet_id === walletId && x.asset_id === "theta");
        if (th && Dec.from(th.staked).add(th.unbonding).isPos()) {
          out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: rest.toString(), notes: "Rewards du staking de THETA (Guardian), versés en TFUEL" });
          continue;
        }
      }
      // Lease Nolus ouvert : le token acheté (apport + emprunt), à son prix d'achat. La dette est
      // déduite à part (dashboard) ; l'apport est sorti du wallet par une transaction réelle.
      if (rest.isPos() && isNolusLease(asset)) {
        let leases: NolusLease[] = [];
        try { leases = JSON.parse(sAdj[`nolus_leases:${walletId}`] ?? "[]") as NolusLease[]; } catch { /* illisible */ }
        const mine = leases.filter((l) => l.status === "open" && leaseAssetId(l.short ? l.downPayment.asset : l.asset) === asset);
        const usd = Dec.sum(mine.map((l) => Dec.from(l.downPayment.usd).add(l.loan.usd)));
        // daté à l'OUVERTURE du lease (pas aujourd'hui) et payé au cours de l'USDC de ce jour-là : le
        // token acheté fait partie du portefeuille dès ce moment (valeur globale de la case 212, courbe)
        const opened = mine.map((l) => l.openedAt).filter((x) => x && Number.isFinite(Date.parse(x))).sort()[0];
        const then = opened ? await this.repos.prices.nearest("usdc", sAdj.currency || "EUR", opened, 5 * 86400000).catch(orRecord("app.ts:lease-usdc", null)) : null;
        const eurPerUsd = then ? Dec.from(then.price) : prices.get("usdc") ?? prices.get("ndebt-usdc") ?? null; // 1 USDC en euros
        const what = mine.map((l) => `${l.ticker}${l.leverage ? ` ×${Number(l.leverage).toFixed(1).replace(".0", "").replace(".", ",")}` : ""} ouvert le ${new Date(l.openedAt).toLocaleDateString("fr-FR")}`).join(", ");
        out.push(eurPerUsd && usd.isPos()
          ? { ...base, ...(opened ? { timestamp: new Date(opened).toISOString() } : {}), id: `adj:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: rest.toString(), costBasisOverride: usd.mul(eurPerUsd).toString(), notes: `Lease Nolus (${what || "position ouverte"}) : token acheté avec ton apport et l'emprunt, en dépôt à ton nom ; la dette est déduite de ta valeur` }
          : { ...base, ...(opened ? { timestamp: new Date(opened).toISOString() } : {}), id: `adj:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: rest.toString(), costBasisOverride: "0", notes: `[coût manquant] Lease Nolus (${what || "position ouverte"}) : prix d'achat inconnu pour le moment` });
        continue;
      }
      if (rest.isPos() && REBASING.has(asset)) {
        out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: rest.toString(), notes: "Rendement Lido : le solde de stETH grossit chaque jour (rebase), sans transaction" });
        continue;
      }
      if (rest.isPos() && isAaveSupply(asset)) {
        out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: rest.toString(), notes: `Intérêts Aave : ton dépôt (${aaveOfAsset(asset)!.underlying}) grossit chaque seconde avec les intérêts, sans transaction` });
        continue;
      }
      // Bittensor : les récompenses du mois en cours sont mesurées par la lecture (hausse du staking depuis la dernière
      // date de contrôle). Au-delà, rien n'est supposé : l'origine est à indiquer.
      if (rest.isPos() && netOf.get(walletId) === "bittensor") {
        const full = sAdj[`history_unread:${walletId}`] !== "1", won = full ? Dec.min(rest, Dec.from((JSON.parse(sAdj[`accrued:${walletId}`] || "{}") as Record<string, string>)[asset] ?? "0")) : Dec.ZERO, over = rest.sub(won);
        if (won.isPos()) out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: won.toString(), notes: "Récompenses de staking Bittensor gagnées depuis le dernier relevé mensuel (hausse du staking, sans opération de ta part)" });
        if (over.gt("0.000001")) out.push({ ...base, id: `adj:unk:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: over.toString(), costBasisOverride: "0", notes: full ? "[coût manquant] Présent sur ton wallet Bittensor, absent des opérations retrouvées : indique son origine pour donner son coût" : "[coût manquant] Historique Bittensor pas encore lu en entier : la suite à la prochaine synchro" });
        continue;
      }
      // Réseau dont l'historique complet est lisible sur un serveur d'archive (Cosmos Hub, Osmosis) :
      // AUCUN reward estimé. Les rewards se lisent transaction par transaction ; un surplus on-chain
      // est un écart non expliqué (historique pas encore relu en entier), et une relecture complète
      // depuis l'archive est programmée (archive_reread) pour retrouver les vraies transactions.
      if (rest.isPos() && ARCHIVE_REST[netOf.get(walletId) ?? ""]) {
        out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: rest.toString(), costBasisOverride: "0", notes: "[coût manquant] [écart non expliqué] Présent on-chain mais absent de l'historique lu : relecture complète depuis le serveur d'archive programmée (aucun reward estimé)" });
        continue;
      }
      if (rest.isPos() && stakes(walletId, asset)) {
        const cap = plausible(walletId, asset);
        if (rest.gt(cap)) {
          // au-delà du plausible : pas des rewards, une origine inconnue (achat Transak, transfert…)
          if (cap.isPos()) out.push({ ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: cap.toString(), notes: `${thetaSwap(walletId, asset)}Rewards de staking estimés, plafonnés à ce que ton staking a pu rapporter (20 %/an au plus)${period(walletId)}` });
          out.push({ ...base, id: `adj:unk:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: rest.sub(cap).toString(), costBasisOverride: "0", notes: "[coût manquant] Origine inconnue : au-delà de ce que le staking a pu rapporter (achat Transak / MoonPay, transfert d'une adresse non suivie…) — coût 0 €" });
          continue;
        }
      }
      out.push(
        rest.isPos()
          ? stakes(walletId, asset)
            // Adresse qui stake ce token : le surplus, ce sont (presque toujours) des rewards
            // accumulés dont l'historique n'est plus disponible chez les nœuds publics.
            ? { ...base, id: `adj:${walletId}:${asset}`, type: "STAKING_REWARD", quantity: rest.toString(), notes: `${thetaSwap(walletId, asset)}Rewards de staking estimés : tokens en plus de ton historique sur une adresse qui stake (anciens rewards non retrouvés)${period(walletId)}` }
            : { ...base, id: `adj:${walletId}:${asset}`, type: "TRANSFER_IN", quantity: rest.toString(), costBasisOverride: "0", notes: "[coût manquant] Ajustement : présent on-chain mais absent de l'historique (rewards ou airdrops anciens probables) — coût 0 €" }
          : { ...base, id: `adj:${walletId}:${asset}`, type: "WITHDRAWAL", quantity: (diff.isNeg() ? rest.abs() : diff.abs()).toString(), notes: "Ajustement : absent on-chain alors que l'historique le compte (sortie non retrouvée) — sorti au coût" },
      );
    }
    return out;
  }

  /**
   * Classement automatique : plus rien n'est laissé « à vérifier ». Chaque
   * transaction reçoit la règle par défaut la plus prudente (réception externe
   * valorisée au prix du jour, envoi externe = sortie, swap détecté accepté,
   * spam masqué) ; la raison est conservée dans la note, visible et modifiable.
   */
  async autoClassify(): Promise<number> {
    const s = await this.settings();
    if (s.auto_classify === "0") return 0;
    const todo = (await this.allTransactions()).filter((t) => t.status === "NEEDS_REVIEW");
    for (const t of todo) {
      const why = t.reviewReason ? ` (${t.reviewReason.split(":")[0]!.slice(0, 80)})` : "";
      await this.repos.transactions.update({
        ...t,
        status: "OK",
        reviewReason: null,
        notes: [t.notes, `Classé automatiquement${why}`].filter(Boolean).join(" — "),
      });
    }
    if (todo.length) this.changed();
    return todo.length;
  }

  /**
   * Tokens découverts sur un wallet (ERC-20) : nom officiel, logo, spam
   * masqué d'office, prix (CoinGecko, ou prix Blockscout converti en euros).
   */
  /** Tokens vus dans l'historique (même revendus depuis) : fiche et identifiant de cours (DefiLlama par contrat). */
  private async applyHistoryTokens(network: string, tokens: NonNullable<import("../blockchain/common/connector").SyncResult["tokens"]>) {
    const all = new Map((await this.repos.assets.all()).map((a) => [a.id, a]));
    for (const t of tokens) {
      const prev = all.get(t.assetId) ?? null;
      // fiche créée d'avance avec l'identifiant pour tout nom (« ERC20:ABC:1A2B3C ») : le vrai nom la remplace
      const named = (x?: string | null) => (x && !(t.assetId.includes(":") && x === t.assetId.toUpperCase()) ? x : null);
      if (prev?.coingeckoId && prev.contractAddress) continue;
      const known = knownToken(network, t.contract)?.coingeckoId ?? KNOWN_SPL[t.contract]?.coingeckoId ?? null;
      await this.repos.assets.upsert({ id: t.assetId, symbol: named(prev?.symbol) || t.symbol, name: named(prev?.name) || t.name, network: prev?.network ?? network, contractAddress: t.contract, coingeckoId: prev?.coingeckoId || known || llamaPriceId(network, t.contract), decimals: t.decimals });
    }
  }

  /**
   * Réseaux EVM : la dernière demi-heure est relue à chaque synchro, car l'indexeur range certains mouvements en retard. Une
   * transaction d'abord vue à moitié (frais seuls, ou envoi sans le token reçu) est remplacée par sa lecture complète, jamais ajoutée en double.
   */
  private async settleReread(walletId: string, network: string, read: readonly Transaction[]) {
    const now = new Map(read.map((t) => [t.id, t])), hashes = new Set(read.map((t) => t.txHash));
    for (const o of await this.repos.transactions.all()) {
      if (o.walletId !== walletId || o.source !== `sync:${network}` || !o.txHash || !hashes.has(o.txHash)) continue;
      const f = now.get(o.id);
      if (!f) { await this.repos.transactions.softDelete(o.id); continue; }
      // déjà reliée par Orbit ou qualifiée par toi (échange entre deux réseaux, transfert interne, paiement…) : on n'y touche plus
      if (o.type !== f.type) continue;
      if (o.asset === f.asset && Dec.from(o.quantity).eq(f.quantity) && (o.counterAsset ?? null) === (f.counterAsset ?? null) && Dec.from(o.counterQuantity ?? "0").eq(f.counterQuantity ?? "0")) continue;
      await this.repos.transactions.update({ ...o, asset: f.asset, quantity: f.quantity, counterAsset: f.counterAsset ?? null, counterQuantity: f.counterQuantity ?? null, fiatValue: null, priceAtTransaction: null });
    }
  }

  private async applyTokenMeta(network: string, balances: OnChainBalance[]) {
    const withMeta = balances.filter((b) => b.meta && b.assetId);
    if (withMeta.length === 0) return;
    const s = await this.settings();
    const hidden = await this.hiddenAssets();
    let usdEur: Dec | null = null;
    const needUsd = withMeta.some((b) => !b.meta!.coingeckoId && b.meta!.usdRate);
    if (needUsd) usdEur = (await (await this.priceEngine()).current(["usdc"]).catch(orRecord("app.ts:2457", new Map()))).get("usdc")?.price ?? null;
    const now = new Date(this.now()).toISOString();
    const priceRows = [];
    const allAssets = new Map((await this.repos.assets.all()).map((a) => [a.id, a]));
    for (const b of withMeta) {
      const m = b.meta!;
      // identifiant de cours : CoinGecko, sinon celui déjà connu, sinon DefiLlama par l'adresse du contrat
      const prev = allAssets.get(b.assetId!) ?? null;
      const priceId = m.coingeckoId ?? (prev?.coingeckoId || null) ?? (m.spam ? null : llamaPriceId(network, m.contract));
      await this.repos.assets.upsert({ id: b.assetId!, symbol: m.symbol, name: m.name, network, contractAddress: m.contract, coingeckoId: priceId, decimals: m.decimals });
      if (m.logo && !s[`logo:${b.assetId}`]) await this.repos.settings.set(`logo:${b.assetId}`, m.logo);
      if (m.spam) hidden.add(b.assetId!);
      if (!m.coingeckoId && m.usdRate && usdEur) {
        priceRows.push({ asset_id: b.assetId!, timestamp: now, price: Dec.from(m.usdRate).mul(usdEur).toString(), currency: s.currency, source: "blockscout" });
      }
    }
    if (priceRows.length) await this.repos.prices.save(priceRows);
    const pegs = withMeta.filter((b) => b.meta!.peg !== undefined);
    if (pegs.length) {
      // sans cours connu cette fois : l'ancien taux ne doit pas servir
      for (const b of pegs) await this.repos.settings.set(`peg_rate:${b.assetId}`, b.meta!.peg ? JSON.stringify(b.meta!.peg) : "");
      await (await this.priceEngine()).current([...new Set(pegs.flatMap((b) => (b.meta!.peg ? [b.meta!.peg.asset] : [])))]).catch(orRecord("app.ts:peg", new Map()));
      await this.repricePegs(pegs.map((b) => b.assetId!));
    }
    await this.repos.settings.set("hidden_assets", JSON.stringify([...hidden]));
  }

  /**
   * Garde-fou : positions dont la quantité semble absurde — très grosse valeur
   * pour un token quasi sans prix, sans aucun coût d'achat. Signature typique
   * d'une erreur de décimales (ex. 395 070 139 CMDX au lieu de 395,070139).
   */
  suspiciousPositions(report: PortfolioReport) {
    return report.positions.filter((p) => p.price && p.price.lt("0.01") && p.currentValue && p.currentValue.gt("1000") && p.costBasis.lt(p.currentValue.mul("0.01")));
  }

  /** Re-télécharge toutes les transactions synchronisées, avec l'identification actuelle. */
  async resyncAllFromScratch(onProgress?: (m: string) => void) {
    await this.repos.assets.clearDenoms();
    for (const w of await this.repos.wallets.all()) if (w.address) await this.repos.settings.set(`resync_needed:${w.id}`, "1");
    return this.syncAll(onProgress);
  }

  // ─────────────────────────── Prix en continu ────────────────────────

  private priceRefreshing = false;
  private lastPriceRefresh = 0;

  /**
   * Actualise les prix actuels de tout ce que tu détiens (historique + soldes
   * on-chain) si le dernier rafraîchissement date de plus que l'intervalle
   * réglé. Appelée en continu par l'interface (minuterie, retour sur l'app).
   * Les pages ne sont recalculées que si un prix a réellement changé.
   */
  async refreshPricesIfDue(force = false): Promise<boolean> {
    const interval = await this.priceRefreshMs();
    if (this.priceRefreshing || (!force && this.now() - this.lastPriceRefresh < interval)) return false;
    this.priceRefreshing = true;
    try {
      // seulement ce que tu DÉTIENS (soldes lus, comptes d'exchange) : une seule requête rapide,
      // au lieu de tous les tokens jamais croisés (spam et tokens inconnus compris)
      const held = new Set((await this.repos.balances.all()).filter((b) => Number(b.liquid) + Number(b.staked) + Number(b.unbonding) + Number(b.pending_rewards) > 0).map((b) => b.asset_id));
      if (this.reportCache) { for (const p of this.reportCache.report.positions) if (p.quantity.isPos()) held.add(p.asset); }
      else for (const t of await this.activeTransactions()) held.add(t.asset); // tout premier calcul : positions pas encore connues
      const ids = [...held].filter((id) => !id.startsWith("unknown:"));
      const pe = await this.priceEngine();
      const cur = (await this.settings()).currency;
      const before = new Map<string, string | undefined>();
      for (const id of ids) before.set(id, (await this.repos.prices.latest(id, cur))?.price);
      const now = await pe.current(ids, true);
      this.lastPriceRefresh = this.now();
      const changed = ids.some((id) => now.get(id)?.price?.toString() !== before.get(id));
      if (changed) { await this.repriceVaults(ids); await this.repricePegs(ids); this.pricesMoved(); }
      return changed;
    } catch {
      return false;
    } finally {
      this.priceRefreshing = false;
    }
  }

  /**
   * REPARTIR DE ZÉRO sur l'historique Binance : le capital versé devient
   * exactement les euros déposés sur Binance (tous libellés confondus), et les
   * coûts suivent ces euros à travers les swaps. Sont retirés (récupérables
   * par annulation) : soldes d'ouverture et imports de tableur, saisies
   * manuelles, capital saisi à la main. Les wallets sont re-téléchargés.
   */
  async resetToBinanceBaseline(onProgress?: (m: string) => void) {
    const txs = await this.allTransactions();
    if (!txs.some((t) => t.source === "import:binance")) throw new Error("Importe d'abord ton relevé Binance (onglet Importer) : il sert de base au calcul.");
    const removed = txs.filter((t) => t.source === "manual" || (t.source.startsWith("import:") && t.source !== "import:binance"));
    for (const t of removed) await this.repos.transactions.softDelete(t.id);
    const s = await this.settings();
    await this.repos.settings.set("reset_backup", JSON.stringify({ ids: removed.map((t) => t.id), history_start: s.history_start ?? "", historical_capital: s.historical_capital ?? "", swap_mode: s.swap_mode ?? "" }));
    await this.repos.settings.set("history_start", "");
    await this.repos.settings.set("historical_capital", "");
    await this.repos.settings.set("swap_mode", "carryover"); // coûts = euros suivis à travers les swaps
    for (const w of await this.repos.wallets.all()) if (w.address) await this.repos.settings.set(`resync_needed:${w.id}`, "1");
    this.changed();
    onProgress?.("Nouveau téléchargement de tes wallets…");
    await this.syncAll(onProgress).catch(orRecord("app.ts:2543", []));
    return { removed: removed.length, capital: (await this.dashboard()).report.summary.capitalIn };
  }

  /** Annule « Repartir de zéro » : les éléments retirés reviennent. */
  async undoReset() {
    const b = JSON.parse((await this.settings()).reset_backup || "null") as { ids: string[]; history_start: string; historical_capital: string; swap_mode: string } | null;
    if (!b) return 0;
    for (const id of b.ids) await this.repos.transactions.restore(id);
    await this.repos.settings.set("history_start", b.history_start);
    await this.repos.settings.set("historical_capital", b.historical_capital);
    await this.repos.settings.set("swap_mode", b.swap_mode);
    await this.repos.settings.set("reset_backup", "");
    this.changed();
    return b.ids.length;
  }



  // ─────────────────────────── Fiscalité française ────────────────────

  /**
   * Rapport fiscal d'une année (revenus de l'année `year`, déclarés au
   * printemps suivant) : cessions imposables ligne par ligne (annexe 2086),
   * plus/moins-value nette, impôt estimé, comptes à déclarer (3916-bis),
   * rewards reçus. La valeur globale du portefeuille à chaque cession est
   * calculée depuis l'historique ; elle peut être saisie à la main.
   */
  /**
   * Traitement fiscal des rewards de staking et airdrops (réglage `tax_rewards_mode`) :
   * Aucun choix par défaut : la page Fiscalité le demande (`income.choiceNeeded`) avant tout document ; calcul à 0 € en attendant.
   *  - "zero" : acquis à titre gratuit, prix d'acquisition 0 € ; imposés seulement
   *    lors d'une vente en euros (via l'annexe 2086) ;
   *  - "income" : revenus imposables à la réception (BNC non professionnels, 2042-C-PRO case 5KU,
   *    micro-BNC : abattement de 34 %) ; leur valeur à la réception entre dans le prix total
   *    d'acquisition (annexe 2086, case 220), ce qui réduit les plus-values des ventes suivantes.
   * Le choix vaut pour TOUT l'historique (le prix d'acquisition se construit depuis le début).
   */
  static rewardsMode(s: Record<string, string | undefined>): "zero" | "income" {
    return s.tax_rewards_mode === "income" ? "income" : "zero";
  }

  /**
   * Simulateur : « si je vends pour `amount` € aujourd'hui » — la plus-value de cette vente avec la
   * méthode du portefeuille global (prix total d'acquisition net × part vendue de la valeur du
   * portefeuille d'aujourd'hui), et l'impôt de l'année avant / après. Rien n'est enregistré.
   */
  async simulateSale(amount: Dec, fees: Dec = Dec.ZERO) {
    const now = new Date(this.now()).toISOString();
    const year = yearOf(now);
    const d = await this.dashboard();
    // même règle que la case 212 : valeur de tous les actifs détenus, dettes (leases, Aave) NON déduites
    const vgp = Dec.from(d.global.value ?? "0").add(d.global.debt ?? Dec.ZERO);
    const base = await this.taxReport(year);
    const after = await this.taxReport(year, { extraCession: { date: now, price: amount, fees, portfolioValue: vgp } });
    requireCompleteTax(after);
    const line = after.lines.find((l) => l.txId === "__simulation__") ?? null;
    return { year, vgp, line, base, after };
  }

  /** Rapports fiscaux déjà calculés : revenir sur Fiscalité est instantané (vidé dès qu'une donnée change, 60 s au plus). */
  private taxCache = new Map<string, { at: number; p: Promise<Awaited<ReturnType<PortfolioApp["taxReportImpl"]>>> }>();
  async taxReport(year: number, opts: { fetchMissing?: boolean; rewardsMode?: "zero" | "income"; extraCession?: { date: string; price: Dec; fees: Dec; portfolioValue: Dec } } = {}) {
    if (opts.extraCession) return this.taxReportImpl(year, opts); // simulation : jamais mémorisée
    // un cours du moment ne change rien à l'impôt (seuls comptent ceux d'avant chaque opération) : calcul gardé
    const past = (this.repos.prices as Partial<Pick<PriceMemory, "pastRevision">>).pastRevision?.(), data = past === undefined ? `v${this.version}` : `d${this.dataVersion}.${past}`;
    const key = `${data}|${year}|${opts.rewardsMode ?? ""}|${opts.fetchMissing ? 1 : 0}`;
    const hit = this.taxCache.get(key);
    if (hit && this.now() - hit.at < (past === undefined ? 60_000 : 10 * 60_000)) return hit.p;
    for (const [k] of this.taxCache) if (!k.startsWith(`${data}|`)) this.taxCache.delete(k);
    const p = this.taxReportImpl(year, opts);
    this.taxCache.set(key, { at: this.now(), p });
    p.catch(() => this.taxCache.delete(key));
    return p;
  }

  private async taxReportImpl(year: number, opts: { fetchMissing?: boolean; rewardsMode?: "zero" | "income"; extraCession?: { date: string; price: Dec; fees: Dec; portfolioValue: Dec } } = {}) {
    const txs = await this.activeTransactions();
    const s = await this.settings();
    const rewardsMode = opts.rewardsMode ?? PortfolioApp.rewardsMode(s);
    const isReward = (t: Transaction) => t.type === "STAKING_REWARD" || t.type === "AIRDROP";
    const relevant = sortTransactions(txs.filter(t => yearOf(t.timestamp) <= year));
    const operations = new Map(relevant.flatMap(t => { const o = readTaxOperation(s[`tax_operation:${t.id}`]); return o ? [[t.id, o] as const] : []; }));
    const sells = relevant.filter(t => !isPerpPnl(t) && (t.type === "SELL" || operations.get(t.id)?.kind === "payment" || operations.get(t.id)?.kind === "gift_sent"));
    const leaseAdj = sells.length ? [...(await this.dashboard()).adjustments.filter(t => isNolusLease(t.asset)), ...(await this.closedLeaseEntries())] : [];
    const held = sortTransactions([...relevant, ...leaseAdj]);
    const actual = new Set(relevant.map(t => t.id));
    const assets = [...new Set(held.flatMap(t => [t.asset, t.counterAsset, t.feeAsset, t.currency === "EUR" ? "" : t.currency === "USD" ? "usdc" : t.currency.toLowerCase()].filter(Boolean) as string[]))];
    if (opts.fetchMissing && relevant.length) {
      // Ne change pas la devise d'affichage : moteur de prix dédié à l'EUR.
      const pe = await this.priceEngine("EUR");
      await pe.prefetch([...assets.flatMap(a => sells.map(t => ({ assetId: a, iso: t.timestamp }))), ...relevant.filter(t => t.feeAsset && t.feeAmount && !t.feeValue).map(t => ({ assetId: t.feeAsset!, iso: t.timestamp })), ...relevant.filter(t => t.currency === "USD" && t.fiatValue).map(t => ({ assetId: "usdc", iso: t.timestamp }))]).catch(orRecord("app.ts:tax", undefined));
    }
    await this.screenFirst();
    const byAsset = await this.priceLists("EUR", relevant.length ? new Date(Date.parse(relevant[0]!.timestamp) - 86400000).toISOString() : new Date(this.now()).toISOString());
    this.aliasLeasePrices(byAsset, leaseAdj.map(t => t.asset));
    const days = new Map<string, Map<string, { t: number; p: Dec }[]>>();
    for (const [asset, list] of byAsset) {
      await this.screenFirst();
      const m = new Map<string, { t: number; p: Dec }[]>();
      for (const item of list) {
        const day = taxDay(item.t);
        (m.get(day) ?? m.set(day, []).get(day)!).push(item);
      }
      days.set(asset, m);
    }
    // Cours du jour (Paris) ; à défaut le dernier connu, 3 jours avant au plus (week-end des monnaies, trou d'un service) — signalé,
    // jamais un cours postérieur au jour. Dollar : cours de l'USDC, comme à l'import (convertImportCurrency).
    const nearby = new Map<string, { date: string; asset: string }>();
    const price = (asset: string, iso: string): Dec | null => {
      const t = Date.parse(iso), same = nearestBefore(days.get(asset)?.get(taxDay(iso)), t);
      if (same) return same;
      const list = byAsset.get(asset), before = list?.length && list[0]!.t <= t ? nearestBefore(list, t) : null;
      if (before) { nearby.set(`${asset}|${taxDay(iso)}`, { date: iso, asset }); return before; }
      return asset === "usd" ? price("usdc", iso) : null;
    };
    const eur = (t: Transaction, value = t.fiatValue) => taxEur(value, t.currency, t.timestamp, price);
    const inputIssues: { txId: string; date: string; asset: string; reason: string }[] = [];
    const issue = (t: Transaction, reason: string) => inputIssues.push({ txId: t.id, date: t.timestamp, asset: t.asset, reason });
    /** Signalé sans bloquer : l'oubli ne peut qu'augmenter légèrement la plus-value, ou est déjà écrit à côté du total. */
    const inputWarnings: typeof inputIssues = [];
    const warn = (t: Transaction, reason: string) => inputWarnings.push({ txId: t.id, date: t.timestamp, asset: t.asset, reason });
    // Une qualification explicite sur un mouvement masqué / hors calcul ne doit pas disparaître
    // silencieusement. Pas de double compte : l'utilisateur doit lever cette contradiction.
    if (Object.keys(s).some(k => k.startsWith("tax_operation:") && s[k])) {
      const foreign = await this.foreignWallets();
      for (const t of await this.allTransactions()) {
        if (yearOf(t.timestamp) <= year && !actual.has(t.id) && !foreign.has(t.walletId ?? "") && readTaxOperation(s[`tax_operation:${t.id}`])) {
          issue(t, "Mouvement fiscal qualifié mais hors calcul");
        }
      }
    }
    // Réponses de l'utilisateur aux prix introuvables : utilisées seulement là où le cours manque, et consignées
    const estimates: TaxEstimate[] = [];
    const lastKnown = (asset: string, iso: string) => {
      const t = Date.parse(iso);
      let best: { t: number; p: Dec } | null = null;
      for (const x of byAsset.get(asset) ?? []) if (x.t <= t && x.p.isPos()) best = x; // triés du plus ancien au plus récent
      return best;
    };
    const answered = (asset: string, t: Transaction): Dec | null => {
      const one = `tax_price:${asset}|${t.id}`, all = `tax_price:${asset}`;
      const a = readTaxPrice(s[one]) ?? readTaxPrice(s[all]);
      if (!a) return null;
      const known = a.kind === "last" ? lastKnown(asset, t.timestamp) : null;
      if (a.kind === "last" && !known) return null;
      const value = a.kind === "value" ? Dec.from(a.price) : known ? known.p : Dec.ZERO;
      estimates.push({ key: a.kind === "value" ? one : all, date: t.timestamp, asset, how: a.kind, price: value.toString(), priceDate: known ? new Date(known.t).toISOString() : null });
      return value;
    };
    const acquisitions: { date: string; amount: Dec }[] = [];
    const cessions: TaxCessionInput[] = [];
    const eo = this.engineOpts(s);
    const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst);
    // Même ordre que le moteur, photo avant CHAQUE vente, y compris au même instant.
    let turn = 0;
    for (const t of held) {
      if (++turn % 200 === 0) await this.screenFirst();
      if (yearOf(t.timestamp) > year) break;
      // une réception ou un envoi à vérifier ne change ni un prix d'achat ni un prix de vente : compté ailleurs, sans bloquer
      const op = actual.has(t.id) ? operations.get(t.id) : undefined;
      const validOp = op && taxKinds(t).includes(op.kind);
      const opValue = op?.valueEur ? parseTaxPortfolioValue(op.valueEur) : null;
      if (op && !validOp) issue(t, "Qualification fiscale incompatible avec le mouvement");
      else if (op && !opValue) issue(t, "Valeur fiscale en euros manquante");
      if (validOp && op.kind === "gift_received" && opValue) acquisitions.push({ date: t.timestamp, amount: opValue });
      if (actual.has(t.id) && t.status === "NEEDS_REVIEW" && (t.type === "BUY" || t.type === "SELL" || op) && !isPerpPnl(t)) issue(t, "Opération à vérifier");
      if (actual.has(t.id) && !op && !isPerpPnl(t) && (t.type === "BUY" || t.type === "DEPOSIT" && (t.investedOverride || t.costBasisOverride) || isTip(t) || rewardsMode === "income" && isReward(t))) {
        const reward = isReward(t) && !isTip(t);
        let amount = eur(t, t.type === "DEPOSIT" && !isTip(t) ? t.investedOverride ?? t.costBasisOverride : t.fiatValue);
        if (amount === null && !reward && s[`tax_estimate:${t.id}`] === "zero") {
          amount = Dec.ZERO;
          estimates.push({ key: `tax_estimate:${t.id}`, date: t.timestamp, asset: t.asset, how: "purchase-zero", price: "0", priceDate: null });
        }
        const fee = t.type === "BUY" ? taxFee(t, price) : Dec.ZERO;
        if (amount === null) (reward ? warn : issue)(t, reward ? "Reward sans cours en euros" : "Prix d'acquisition en euros manquant");
        else if (fee === null) warn(t, "Frais sans cours en euros, non comptés");
        if (amount !== null) acquisitions.push({ date: t.timestamp, amount: amount.add(fee ?? Dec.ZERO) });
      }
      if (actual.has(t.id) && !isPerpPnl(t) && (!op && t.type === "SELL" || validOp && op.kind !== "gift_received" && opValue)) {
        let gross = op ? opValue : eur(t);
        const market = !op && !gross?.isPos() ? price(t.asset, t.timestamp) : null;
        if (market?.isPos() && s[`tax_estimate:${t.id}`] === "market") {
          gross = Dec.from(t.quantity).mul(market).round(2);
          estimates.push({ key: `tax_estimate:${t.id}`, date: t.timestamp, asset: t.asset, how: "sale-market", price: market.toString(), priceDate: t.timestamp });
        }
        const known = op?.kind === "gift_sent" ? Dec.ZERO : taxFee(t, price), fee = known ?? Dec.ZERO;
        if (!known && gross?.isPos()) warn(t, "Frais sans cours en euros, non comptés");
        if (!gross?.isPos() || fee.isNeg() || fee.gt(gross)) issue(t, "Prix de vente ou frais en euros manquants ou incohérents");
        else {
          const manual = parseTaxPortfolioValue(s[`tax_vgp:${t.id}`] ?? "");
          const prices = new Map([...ledger.assets.keys()].map(a => [a, price(a, t.timestamp)]));
          let { summary } = valuate(ledger, prices);
          let estimated = false;
          if (!manual && !summary.complete) {
            for (const a of summary.missingPrices) { const v = answered(a, t); if (v) { prices.set(a, v); estimated = true; } }
            if (estimated) summary = valuate(ledger, prices).summary;
          }
          const auto = summary.complete && summary.currentValue.isPos() ? summary.currentValue : null;
          cessions.push({ kind: op?.kind === "payment" || op?.kind === "gift_sent" ? op.kind : undefined, txId: t.id, date: t.timestamp, asset: t.asset, quantity: Dec.from(t.quantity),
            price: gross, fees: fee, portfolioValue: manual ?? auto,
            portfolioValueSource: manual ? "saisie" : auto ? estimated ? "estimée" : "calculée" : "inconnue",
            missingPrices: manual ? [] : summary.missingPrices });
        }
      }
      ledger.apply(t);
    }
    if (opts.extraCession) {
      const x = opts.extraCession;
      cessions.push({ txId: "__simulation__", date: x.date, asset: "", quantity: Dec.ZERO, price: x.price, fees: x.fees, portfolioValue: x.portfolioValue, portfolioValueSource: "calculée" });
    }
    // sans aucune vente, un achat incomplet n'empêche rien : il n'y a pas de plus-value à calculer
    const blocking = sells.length || opts.extraCession ? inputIssues
      : inputIssues.filter(i => operations.has(i.txId) || i.reason === "Mouvement fiscal qualifié mais hors calcul");
    const invalidFrom = blocking.map(i => i.date).sort()[0];
    await this.screenFirst();
    const result = computeFrenchTax(acquisitions, cessions, year, invalidFrom, s.tax_rates);
    const symbols = new Map((await this.repos.assets.all()).map(a => [a.id, a.symbol]));
    const missingValuations = cessions.filter(c => (!c.portfolioValue?.isPos() || c.portfolioValue.lt(c.price)) && yearOf(c.date) <= year)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(c => ({ txId: c.txId, date: c.date, contradictory: c.portfolioValue !== null && c.portfolioValue.lt(c.price), assets: (c.missingPrices ?? []).map(a => symbols.get(a) || a),
        prices: (c.missingPrices ?? []).map(a => { const k = lastKnown(a, c.date); return { asset: a, symbol: symbols.get(a) || a, last: k ? { price: k.p, date: new Date(k.t).toISOString() } : null }; }) }));
    await this.screenFirst();
    // achat ou vente sans prix : la réponse possible, avec le montant qu'elle donnerait
    const byId = new Map(relevant.map(t => [t.id, t]));
    const issueChoices = new Map<string, { value: "zero" | "market"; amount: Dec }>();
    for (const i of inputIssues) {
      const t = byId.get(i.txId);
      if (!t || operations.has(t.id)) continue;
      if (i.reason === "Prix d'acquisition en euros manquant") issueChoices.set(t.id, { value: "zero", amount: Dec.ZERO });
      const m = t.type === "SELL" && !eur(t)?.isPos() ? price(t.asset, t.timestamp) : null;
      if (m?.isPos()) issueChoices.set(t.id, { value: "market", amount: Dec.from(t.quantity).mul(m).round(2) });
    }
    await this.screenFirst();
    const inYear = (t: Transaction) => yearOf(t.timestamp) === year;
    const rewards = txs.filter((t) => inYear(t) && isReward(t));
    // Revenus de l'année (rewards reçus), détaillés par token et par mois : la base à déclarer en
    // mode « revenus », et une information utile dans l'autre mode
    const wById = new Map((await this.repos.wallets.all()).map((w) => [w.id, w]));
    const rewardRows = rewards.map((t) => ({
      id: t.id, date: t.timestamp, type: t.type as "STAKING_REWARD" | "AIRDROP", asset: t.asset, quantity: t.quantity,
      value: eur(t),
      price: Dec.from(t.quantity).isPos() ? eur(t)?.div(Dec.from(t.quantity)) ?? null : null,
      wallet: wById.get(t.walletId ?? "")?.name ?? "", network: wById.get(t.walletId ?? "")?.network ?? "",
    })).sort((a, b) => (a.date < b.date ? -1 : 1));
    const sumBy = (key: (r: (typeof rewardRows)[number]) => string) => {
      const m = new Map<string, { key: string; count: number; qty: Dec; value: Dec; unpriced: number }>();
      for (const r of rewardRows) {
        const k = key(r); const e = m.get(k) ?? { key: k, count: 0, qty: Dec.ZERO, value: Dec.ZERO, unpriced: 0 };
        e.count++; e.qty = e.qty.add(Dec.from(r.quantity)); if (r.value) e.value = e.value.add(r.value); else e.unpriced++;
        m.set(k, e);
      }
      return [...m.values()];
    };
    const rewardsValue = Dec.sum(rewardRows.map((r) => r.value ?? Dec.ZERO));
    const MICRO_BNC_ABATTEMENT = Dec.from("0.34");
    const taxableBase = Dec.max(rewardsValue.sub(Dec.max(rewardsValue.mul(MICRO_BNC_ABATTEMENT), Dec.from(305))), Dec.ZERO).round(2);
    const income = {
      mode: rewardsMode,
      /** récompenses reçues mais aucun choix fait : l'utilisateur décide, Orbit ne tranche pas à sa place (calcul à 0 € en attendant) */
      choiceNeeded: !s.tax_rewards_mode && txs.some((t) => isReward(t) && !isTip(t) && yearOf(t.timestamp) <= year),
      count: rewardRows.length,
      value: rewardsValue.round(2),
      unpriced: rewardRows.filter((r) => !r.value).length,
      rows: rewardRows,
      byToken: sumBy((r) => r.asset).sort((a, b) => b.value.cmp(a.value)),
      byMonth: sumBy((r) => monthKey(r.date)).sort((a, b) => (a.key < b.key ? -1 : 1)),
      /** micro-BNC : 34 % d'abattement, base imposable = 66 % des recettes (case 5KU) */
      // micro-BNC (art. 102 ter) : abattement de 34 %, avec un minimum de 305 € (jamais une base négative)
      taxableBase,
      /** estimation : base × (tranche marginale + prélèvements sociaux) */
      estimate: (tmi: number) => (rewardsMode === "income" ? taxableBase.mul(Dec.from(tmi).div(100).add(result.rates.ps)).round(2) : Dec.ZERO),
    };
    await this.screenFirst();
    const wallets = [...await this.repos.wallets.all(), ...await this.repos.wallets.archived()].filter((w) => w.isOwned !== false);
    const platforms = platformList(s.platforms_3916);
    // Comptes de plateformes : la réponse de l'utilisateur d'abord, sinon le classement du catalogue (société de l'année)
    const firstOf = new Map<string, string>();
    for (const t of txs) for (const id of [t.walletId, t.counterWalletId]) if (id && !(firstOf.get(id)! <= t.timestamp)) firstOf.set(id, t.timestamp);
    const accountCandidates = wallets.filter(w => w.network === "manual" && !w.address).map(w => {
      const said = readTaxAccount(s[`tax_account:${w.id}`]), guess = classifyAccount(w.name, year, platforms), auto = said.status === "unknown" && guess.status !== "unknown";
      return { id: w.id, name: w.name, ...said, ...(auto ? { status: guess.status } : {}),
        /** la clôture indiquée dans Wallets vaut aussi ici : dernière année à déclarer, puis plus rien */
        closed: said.closed || (s[`wallet_closed:${w.id}`] ?? "").slice(0, 10),
        /** classé par Orbit, modifiable */ auto, platform: guess.platform, selfCustody: isSelfCustody(w.name), firstOperation: firstOf.get(w.id) ?? null };
    });
    // sans date d'ouverture, un compte classé d'office ne compte pas pour les années d'avant sa première opération
    const during = (a: (typeof accountCandidates)[number]) => taxAccountInYear(a, year) && !(a.auto && !a.opened && a.firstOperation && yearOf(a.firstOperation) > year);
    const exchanges = accountCandidates.filter(a => a.status === "foreign" && during(a)).map(a => ({ ...a, closed: a.closed <= `${year}-12-31` ? a.closed : "" }));
    const unclassifiedAccounts = accountCandidates.filter(a => a.status === "unknown" && during(a));
    const giftsReceived = relevant.filter(t => inYear(t) && operations.get(t.id)?.kind === "gift_received").map(t => ({ txId: t.id, date: t.timestamp, asset: t.asset, value: readTaxOperation(s[`tax_operation:${t.id}`])?.valueEur ?? null }));
    const selfCustody = wallets.filter((w) => w.address).length;
    return {
      ...result,
      missingValuations,
      inputIssues,
      inputWarnings,
      issueChoices,
      /** estimations acceptées par l'utilisateur, à garder avec le dossier */
      estimates: estimates.map(e => ({ ...e, symbol: symbols.get(e.asset) || e.asset })),
      /** cours pris un autre jour que l'opération (au plus 3 jours avant) */
      nearbyPrices: [...nearby.values()].map(n => ({ ...n, asset: symbols.get(n.asset) || n.asset })),
      euroValues: new Map(relevant.map(t => [t.id, { value: operations.has(t.id) ? parseTaxPortfolioValue(operations.get(t.id)?.valueEur ?? "") : eur(t), fee: taxFee(t, price) }])),
      rewards: { count: rewards.length, value: rewardsValue },
      income,
      // Futures et perpétuels : résultat de l'année par plateforme et monnaie, et sa valeur en € au cours de chaque jour
      derivatives: await this.derivativesOfYear(txs.filter((t) => inYear(t) && isPerpPnl(t)), "EUR"),
      exchanges,
      /** jour de vérification de la liste des sociétés (3916-bis) */
      platformsChecked: platforms.checked,
      accountCandidates, unclassifiedAccounts, operations, giftsReceived,
      selfCustody,
      hasHistory: txs.some((t) => yearOf(t.timestamp) <= year),
    };
  }

  async setTaxAccount(id: string, account: TaxAccount) {
    if (!validTaxAccount(account)) throw new Error("Dates du compte invalides : indique l’ouverture et une clôture éventuelle postérieure.");
    await this.setSetting(`tax_account:${id}`, JSON.stringify(account));
  }

  async setTaxOperation(id: string, op: TaxOperation | null) {
    if (op) {
      const t = (await this.allTransactions()).find(t => t.id === id);
      if (!t || !taxKinds(t).includes(op.kind)) throw new Error("Qualification fiscale incompatible avec le mouvement");
      if (op.valueEur !== null && !parseTaxPortfolioValue(op.valueEur)) throw new Error("Valeur fiscale en euros manquante");
    }
    await this.setSetting(`tax_operation:${id}`, op ? JSON.stringify(op) : "");
  }

  /** Prix introuvable : réponse de l'utilisateur (`null` = annuler). `sale` : pour une seule vente. */
  async setTaxPrice(asset: string, answer: TaxPriceAnswer | null, sale?: string) {
    if (answer?.kind === "value" && (!sale || !parseTaxPortfolioValue(answer.price))) throw new Error("Indique un prix strictement positif.");
    await this.setSetting(`tax_price:${asset}${answer?.kind === "value" ? `|${sale}` : ""}`, answer ? JSON.stringify(answer) : "");
  }
  async setTaxEstimate(txId: string, value: "zero" | "market" | null) {
    await this.setSetting(`tax_estimate:${txId}`, value ?? "");
  }

  /** Valeur globale du portefeuille saisie à la main pour une cession (ou effacée). */
  async setTaxPortfolioValue(txId: string, value: string | null) {
    const parsed = value === null ? null : parseTaxPortfolioValue(value);
    if (value !== null && !parsed) throw new Error("Indique une valeur du portefeuille strictement positive.");
    await this.repos.settings.set(`tax_vgp:${txId}`, parsed?.toString() ?? "");
    this.changed();
  }

  /**
   * Export CSV des rewards de staking et airdrops reçus dans l'année : une ligne par réception
   * (date, token, quantité, cours et valeur en euros ce jour-là), puis les totaux par mois et le
   * montant à déclarer. Format français (« ; », virgule décimale) lisible directement dans Excel.
   */
  async exportRewardsCsv(year: number, lang?: DocLang): Promise<string> {
    const { t: tx, loc, dec, n2: f2, nq: fq, csvRows } = taxDoc(lang ?? "fr");
    const r = await this.taxReport(year);
    const d = await this.dashboard().catch(() => null);
    const sym = (a: string) => d?.symbols.get(a) ?? a.toUpperCase();
    const day = (iso: string) => new Date(iso).toLocaleString(loc, { timeZone: "Europe/Paris", dateStyle: lang === "en" ? "medium" : "short", timeStyle: "short" });
    const inc = r.income;
    const rows: string[][] = [
      [tx`Rewards de staking et airdrops reçus en ${year}`],
      [inc.mode === "income" ? tx("Traitement choisi : revenus imposables à la réception (BNC non professionnels, 2042-C-PRO case 5KU)") : tx("Traitement choisi : prix d'acquisition 0 € — l’administration classe le staking en BNC ; ce choix s’en écarte.")],
      [],
      [tx("Date (heure de Paris)"), "Type", "Token", tx("Quantité reçue"), tx("Cours du jour (€)"), tx("Valeur à la réception (€)"), "Wallet", tx("Réseau")],
      ...inc.rows.map((x) => [day(x.date), x.type === "AIRDROP" ? "Airdrop" : tx("Récompense (staking, intérêts)"), sym(x.asset), fq(x.quantity), x.price ? dec(x.price.toFixed(6)) : "", x.value ? f2(x.value) : tx("cours inconnu"), x.wallet, x.network]),
      [],
      [tx("Totaux par mois"), "", "", tx("Réceptions"), "", tx("Valeur (€)")],
      ...inc.byMonth.map((m) => [new Date(m.key + "-15").toLocaleDateString(loc, { month: "long", year: "numeric" }), "", "", String(m.count), "", f2(m.value)]),
      [],
      [tx("Totaux par token"), "", "Token", tx("Quantité"), "", tx("Valeur (€)")],
      ...inc.byToken.map((t) => ["", "", sym(t.key), fq(t.qty.toString()), "", f2(t.value)]),
      [],
      [tx("Total de l'année"), "", "", String(inc.count), "", f2(inc.value)],
      ...(inc.mode === "income" && r.complete ? [[tx("Case 5KU (recettes, avant abattement)"), "", "", "", "", f2(inc.value)], [tx("Base imposable après abattement de 34 %, au moins 305 € (calculée par l'administration)"), "", "", "", "", f2(inc.taxableBase)]] : []),
      ...(!r.complete ? [[tx("DOCUMENT DE TRAVAIL — NE PAS DÉCLARER"), tx("Calcul incomplet")]] : []),
      ...(inc.unpriced ? [[tx`Attention : ${inc.unpriced} réception(s) sans cours connu, non comptée(s) dans les totaux`]] : []),
    ];
    return csvRows(rows);
  }

  /** Export CSV des lignes de l'annexe 2086 (une ligne par cession). */
  /**
   * Annexe 2086 comme sur impots.gouv : une ligne par case (211 → 224), une colonne par cession,
   * montants en euros entiers (comme la déclaration), puis le report 3AN / 3BN et le détail exact.
   */
  async exportForm2086Csv(year: number, opts: { draft?: boolean; lang?: DocLang; translate?: (s: string) => string } = {}): Promise<string> {
    const { t, dec, shortDay, csvRows } = taxDoc(opts.lang ?? "fr", opts.translate);
    const r = await this.taxReport(year);
    if (!opts.draft) requireCompleteTax(r);
    const whole = (d: Dec | null) => (d ? String(Math.round(d.toNumber())) : t("à compléter"));
    const exact = (d: Dec | null) => (d ? dec(d.toFixed(2)) : t("à compléter"));
    const L = r.lines;
    const rows: string[][] = [
      ...(opts.draft ? [[t("DOCUMENT DE TRAVAIL — NE PAS DÉCLARER"), r.complete ? t("Calcul complet, export de travail") : t("Calcul incomplet")],
        ...r.inputIssues.map(i => [t(i.reason), i.date, i.asset]), ...r.missingValuations.map(v => [t("Valeur 212 à compléter"), shortDay(v.date), v.assets.join(", ") || t("Historique à vérifier")])] : []),
      [t("Annexe 2086"), ...L.map((_, i) => t`Cession ${i + 1}`)],
      [r.exempt && r.complete ? t("Nombre de cessions exonérées") : t("Nombre de cessions imposables"), String(L.length)],
      ...(!r.exempt || !r.complete ? [[t("211 Date de la cession"), ...L.map((l) => shortDay(l.l211))],
      [t("212 Valeur globale du portefeuille au moment de la cession"), ...L.map((l) => whole(l.l212))]] : []),
      [t("213 Prix de cession"), ...L.map((l) => whole(l.l213))],
      [t("214 Frais de cession"), ...L.map((l) => whole(l.l214))],
      [t("215 Prix de cession net des frais"), ...L.map((l) => whole(l.l215))],
      [t("216 Soulte reçue ou versée lors de la cession"), ...L.map(() => "0")],
      [t("217 Prix de cession net des soultes"), ...L.map((l) => whole(l.l217))],
      [t("218 Prix de cession net des frais et soultes"), ...L.map((l) => whole(l.l218))],
      [t("51 Total des cessions nettes"), r.complete ? whole(r.totalCessions) : t("à compléter")],
      ...(!r.exempt || !r.complete ? [[t("220 Prix total d'acquisition"), ...L.map((l) => whole(l.l224 === null ? null : l.l220))],
      [t("221 Fractions de capital initial contenues dans le prix total d'acquisition"), ...L.map((l) => whole(l.l224 === null ? null : l.l221))],
      [t("222 Soultes reçues en contrepartie de remises de titres antérieures"), ...L.map(() => "0")],
      [t("223 Prix total d'acquisition net"), ...L.map((l) => whole(l.l224 === null ? null : l.l223))],
      [t("224 Plus-values et moins-values"), ...L.map((l) => whole(l.l224))],
      [],
      ...(r.complete ? [[r.net.isNeg() ? t("Case 3BN (moins-value nette, sans signe)") : t("Case 3AN (plus-value nette)"), whole(r.net.abs())]]
        : [[t("Case 3AN (plus-value nette)"), t("à compléter")], [t("Case 3BN (moins-value nette, sans signe)"), t("à compléter")]]),
      ...(year >= 2023 ? [[t("Case 3CN"), t("à cocher seulement pour le barème au lieu de la flat tax")]] : []),
      [],
      [t("Détail exact (centimes)"), ...L.map((_, i) => t`Cession ${i + 1}`)],
      [t("Token cédé"), ...L.map((l) => `${dec(l.quantity.toString())} ${l.asset.toUpperCase()}`)],
      [t("Nature"), ...L.map(l => l.kind === "payment" ? t("Paiement en crypto") : t("Vente"))],
      [t("212 exacte"), ...L.map((l) => exact(l.l212))], [t("213 exacte"), ...L.map((l) => exact(l.l213))], [t("214 exacte"), ...L.map((l) => exact(l.l214))],
      [t("223 exacte"), ...L.map((l) => exact(l.l224 === null ? null : l.l223))], [t("224 exacte"), ...L.map((l) => exact(l.l224))],
      [t("Origine de la valeur 212"), ...L.map((l) => t(l.portfolioValueSource))]] : []),
    ];
    // comme les autres fichiers du dossier : BOM (accents lisibles dans Excel) et fins de ligne Windows
    return "\uFEFF" + csvRows(rows) + "\r\n";
  }


  /**
   * Taux d'affichage : combien de $ et de ₿ pour 1 €. Le dollar est déduit
   * du prix de l'USDC (≈ 1 $), le bitcoin de son prix en euros.
   */
  async displayRates(): Promise<{ USD: number | null; BTC: number | null }> {
    const pe = await this.priceEngine();
    const p = await pe.current(["usdc", "btc"], false, true).catch(orRecord("app.ts:2657", new Map()));
    const usd = p.get("usdc")?.price?.toNumber();
    const btc = p.get("btc")?.price?.toNumber();
    return { USD: usd ? 1 / usd : null, BTC: btc ? 1 / btc : null };
  }

  /**
   * Taux d'affichage à des dates passées (graphiques) : 1 € valait combien
   * de $ ou de ₿ à chaque date. Repli sur le taux actuel si l'historique manque.
   */
  async historicalRates(isos: string[], unit: "USD" | "BTC"): Promise<number[]> {
    const asset = unit === "USD" ? "usdc" : "btc";
    const s = await this.settings();
    if (isos.length === 0) return [];
    const pe = await this.priceEngine();
    await pe.prefetch(isos.map((iso) => ({ assetId: asset, iso }))).catch(orRecord("app.ts:2672", undefined));
    const rows = await this.repos.prices.series(s.currency, new Date(Math.min(...isos.map((i) => Date.parse(i))) - 3 * 86400000).toISOString(), asset);
    const list = rows.map((r) => ({ t: Date.parse(r.timestamp), p: Dec.from(r.price) }));
    const current = (await this.displayRates())[unit];
    return isos.map((iso) => {
      const p = nearestBefore(list, Date.parse(iso));
      return p && p.isPos() ? 1 / p.toNumber() : current ?? 1;
    });
  }

  /** Soldes d'ouverture importés (tableau de positions). */
  async openingBalances(): Promise<Transaction[]> {
    return (await this.allTransactions()).filter((t) => t.externalId?.startsWith("snapshot:") && t.type === "DEPOSIT");
  }

  /**
   * Déclare le capital fiat réellement versé avant le début du suivi.
   * Il est réparti sur les soldes d'ouverture au prorata de leur coût ; la
   * différence coût − capital devient la plus-value historique réinjectée.
   * `null` rétablit le comportement par défaut (capital = coût).
   */
  async setHistoricalCapital(amount: string | null): Promise<{ count: number; totalCost: Dec }> {
    const ob = await this.openingBalances();
    const totalCost = Dec.sum(ob.map((t) => Dec.from(t.costBasisOverride ?? "0")));
    const capital = amount === null ? null : Dec.from(amount);
    let allocated = Dec.ZERO;
    for (let i = 0; i < ob.length; i++) {
      const t = ob[i]!;
      let share: Dec | null = null;
      if (capital) {
        // la dernière ligne prend le reste : la somme est exacte au centime près
        share = i === ob.length - 1 ? capital.sub(allocated) : totalCost.isPos() ? capital.mul(Dec.from(t.costBasisOverride ?? "0")).div(totalCost).round(8) : Dec.ZERO;
        allocated = allocated.add(share);
      }
      await this.repos.transactions.update({ ...t, investedOverride: share?.toString() ?? null });
    }
    await this.repos.settings.set("historical_capital", capital?.toString() ?? "");
    this.changed();
    return { count: ob.length, totalCost };
  }

  /**
   * Annule un import : ses transactions sont retirées (réversible avec
   * « Rétablir »), et les réceptions on-chain qu'elles avaient absorbées lors
   * d'un rapprochement réapparaissent.
   */
  /**
   * Supprime des imports : chacun est d'abord annulé s'il est actif (ses transactions sortent
   * des calculs), puis retiré de la liste avec son fichier d'origine conservé. Réimporter le
   * même fichier plus tard le rétablit proprement, sans doublon.
   */
  async deleteImports(batchIds: readonly string[]): Promise<{ deleted: number; transactions: number }> {
    const batches = await this.repos.imports.all();
    let deleted = 0, transactions = 0;
    for (const id of batchIds) {
      const b = batches.find((x) => x.id === id);
      if (!b) continue;
      if (!b.undone_at) transactions += await this.undoImport(id);
      await this.repos.imports.delete(id);
      await this.repos.settings.set(`import_file:${id}`, "");
      deleted++;
    }
    if (deleted) { this.changed(); await this.rebuildReconciliation().catch(orRecord("app.ts:deleteImports", 0)); }
    return { deleted, transactions };
  }

  async undoImport(batchId: string) {
    const batchTx = (await this.repos.transactions.all()).filter((t) => t.importBatchId === batchId);
    const s = await this.settings();
    for (const t of batchTx) {
      const absorbed = s[`absorbed:${t.id}`];
      if (absorbed) {
        await this.repos.transactions.restore(absorbed);
        await this.repos.settings.set(`absorbed:${t.id}`, "");
      }
    }
    const n = await this.repos.transactions.softDeleteBatch(batchId);
    await this.repos.imports.markUndone(batchId, true);
    await this.repairOpeningCutoff(); // un solde d'ouverture annulé libère sa date de départ
    this.changed();
    return n;
  }

  /**
   * Date de départ d'un solde d'ouverture qui n'existe plus (import annulé) :
   * on la libère et on remet dans les calculs les transactions marquées
   * « hors calcul » à cause d'elle.
   */
  /**
   * Tokens enregistrés avec de mauvaises décimales (allETH d'Osmosis lu à 6 au lieu de 18) :
   * dénomination et quantités corrigées une fois. Rien à faire si tout est juste.
   */
  async fixKnownDecimals(): Promise<number> {
    let n = 0;
    for (const net of ["osmosis"]) {
      for (const [denom, d] of await this.repos.assets.denoms(net)) {
        const exp = knownFactoryExponent(denom);
        if (exp === null || exp === d.exponent) continue;
        const k = Dec.from(10n ** BigInt(Math.abs(exp - d.exponent)));
        const fix = (q: string | null | undefined) => (q ? (exp > d.exponent ? Dec.from(q).div(k) : Dec.from(q).mul(k)).toString() : q);
        for (const t of await this.repos.transactions.all()) {
          const a = t.asset === d.assetId, c = t.counterAsset === d.assetId, f = t.feeAsset === d.assetId;
          if (!a && !c && !f) continue;
          await this.repos.transactions.update({ ...t, quantity: a ? fix(t.quantity)! : t.quantity, counterQuantity: c ? fix(t.counterQuantity) ?? null : t.counterQuantity, feeAmount: f ? fix(t.feeAmount) ?? null : t.feeAmount });
          n++;
        }
        await this.repos.assets.saveDenom(net, denom, d.assetId, exp);
      }
    }
    if (n) this.changed();
    return n;
  }

  async repairOpeningCutoff(): Promise<number> {
    const s = await this.settings();
    if (!s.history_start || (await this.openingBalances()).length) return 0;
    await this.repos.settings.set("history_start", "");
    let n = 0;
    for (const t of await this.repos.transactions.all()) {
      if (!t.excluded) continue;
      await this.repos.transactions.update({ ...t, excluded: false, notes: (t.notes ?? "").replace(/( — )?Hors calcul : antérieure au solde d'ouverture du [0-9/]+/, "") || null });
      n++;
    }
    if (n) this.changed();
    return n;
  }

  /**
   * Export PARTIEL Binance (dépôts ou retraits) absorbé automatiquement :
   * ce qui est déjà dans ton relevé complet est reconnu et ignoré, le reste
   * est ajouté puis rapproché de tes wallets. Rien à paramétrer.
   */
  async importBinancePartial(fileName: string, grid: Cell[][], kind: "deposit" | "withdrawal") {
    const s = await this.settings();
    const walletId = await this.binanceWallet();
    const rows = parseBinanceTransfers(grid);
    const existing = await this.activeTransactions();
    const known = rows.filter((r) => alreadyKnown(r, existing));
    const fresh = rows.filter((r) => !known.includes(r));
    const batchId = newId("bio");
    const txs = fresh.map((r) => partialToTx(r, kind, walletId, s.currency as FiatCurrency, batchId));
    await this.repos.imports.create(batchId, fileName, txs.length, { binancePartial: kind });
    for (const a of new Set(txs.map((t) => t.asset))) await this.repos.assets.ensure(a);
    const inserted = (await this.repos.transactions.insertMany(txs)) + (await this.repos.transactions.reviveUndone(txs, batchId));
    this.changed();
    const matched = await this.rebuildReconciliation();
    await this.autoClassify();
    return { rows: rows.length, alreadyIncluded: known.length, inserted, matched, batchId, kind };
  }


  // ───────────── Rapprochement reproductible (indépendant de l'ordre d'import) ─────────────
  // Chaque transaction modifiée ou absorbée par un rapprochement garde sa version d'origine
  // (telle qu'importée ou synchronisée). rebuildReconciliation() restaure tout, puis refait
  // l'ensemble des rapprochements dans un ordre fixe avec toutes les données disponibles.
  private recOrig: Record<string, Transaction> | null = null;
  private recDeleted: Set<string> | null = null;
  private async recLoad() {
    if (this.recOrig && this.recDeleted) return;
    const s = await this.settings();
    try { this.recOrig = JSON.parse(s.rec_orig || "{}"); } catch { this.recOrig = {}; }
    try { this.recDeleted = new Set(JSON.parse(s.rec_del || "[]")); } catch { this.recDeleted = new Set(); }
  }
  private async recSave() {
    await this.repos.settings.set("rec_orig", JSON.stringify(this.recOrig ?? {}));
    await this.repos.settings.set("rec_del", JSON.stringify([...(this.recDeleted ?? [])]));
  }
  /** Toutes les 50 écritures, on laisse le navigateur afficher et réagir (la page ne se fige plus). */
  private writes = 0;
  private async breathe() {
    if (++this.writes % 50 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  /**
   * Autres réceptions de la MÊME transaction que l'arrivée d'un échange (ex. 0,0005 USDC rendus
   * avec le stETH) : le reste de l'échange, pas un retrait d'exchange ni un achat.
   */
  private async markSwapRemainders(hash: string | null | undefined, from: string, to: string) {
    if (!hash) return;
    const H = hash.toUpperCase();
    for (const r of (await this.activeTransactions()).filter((t) => t.type === "TRANSFER_IN" && t.txHash?.toUpperCase() === H && !(t.notes ?? "").includes("[reste-échange]"))) {
      await this.recUpdate({ ...r, notes: [r.notes, `[reste-échange] Reste de l'échange ${from.toUpperCase()} → ${to.toUpperCase()}, rendu dans la même transaction`].filter(Boolean).join(" — ") });
    }
  }

  private async recUpdate(t: Transaction) {
    await this.breathe();
    await this.recLoad();
    if (!this.recOrig![t.id]) {
      const before = this.recSnapshot?.get(t.id) ?? (await this.repos.transactions.all()).find((x) => x.id === t.id);
      if (before) this.recOrig![t.id] = before;
    }
    await this.repos.transactions.update(t);
  }
  private async recDelete(id: string) {
    await this.breathe();
    await this.recLoad();
    this.recDeleted!.add(id);
    await this.repos.transactions.softDelete(id);
  }

  /**
   * Repartir proprement : retire tous les imports (wallets et réglages conservés)
   * et relance une synchro fraîche des adresses. On redépose ensuite ses
   * relevés, dans n'importe quel ordre : tout est rapproché depuis zéro.
   */
  async cleanSlateImports(): Promise<number> {
    const n = await this.repos.transactions.purgeImports();
    for (const k of ["rec_orig", "rec_del", "history_start"]) await this.repos.settings.set(k, k === "rec_orig" ? "{}" : k === "rec_del" ? "[]" : "");
    for (const k of Object.keys(await this.settings())) if (k.startsWith("absorbed:") || k.startsWith("import_file:")) await this.repos.settings.set(k, "");
    this.recOrig = {};
    this.recDeleted = new Set();
    await this.repos.settings.set("clean_slate_v2", "1");
    // synchro fraîche de chaque adresse, en arrière-plan (le bouton répond tout de suite)
    for (const w of (await this.repos.wallets.all()).filter((x) => x.address)) await this.repos.settings.set(`resync_needed:${w.id}`, "1");
    this.changed();
    void this.syncAll(undefined, undefined, undefined, { origin: "reset" }).catch(orRecord("app.ts:2830", []));
    return n;
  }

  /**
   * Identifiants de prix connus pour des tokens qui n'en avaient pas (ATONE,
   * SAGA, TFUEL…) : ajoutés aux tokens déjà enregistrés, sans attendre une
   * migration. Sans eux, ces tokens valaient 0 € (et leurs airdrops aussi).
   */
  /** Options du moteur d'après les réglages : méthode, échanges, « payé avec mes rewards ». */
  engineOpts(s: Settings): { method: CostBasisMethod; swapMode: "market" | "carryover"; rewardsFirst: ReadonlySet<string>; rewardFunded: ReadonlyMap<string, string> } {
    // UNE seule méthode (décision 5) : coût moyen pondéré, et report du coût dans les
    // échanges entre cryptos — le PRU ne dépend d'aucun réglage.
    void s.cost_basis_method; void s.swap_mode;
    return {
      method: "AVERAGE_COST" as CostBasisMethod,
      swapMode: "carryover",
      // « rewards d'abord » : par défaut sur TOUS les tokens (échanges et frais pris d'abord dans les
      // rewards et airdrops, gratuits) ; un token peut en être retiré (rewards_first_off)
      rewardsFirst: new RewardsFirstSet(s.rewards_first_all !== "0", (s.rewards_first ?? "").split(",").map((x) => x.trim()).filter(Boolean), (s.rewards_first_off ?? "").split(",").map((x) => x.trim()).filter(Boolean)),
      rewardFunded: new Map((s.reward_funded ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((id) => [id, s[`reward_funded_until:${id}`] ?? ""] as [string, string])),
    };
  }
  /**
   * Effet prévu de la règle « payé avec mes rewards » sur un token, AVANT de
   * l'activer (ou de la retirer) : prix de revient de ce token et des tokens
   * obtenus en l'échangeant.
   */
  async rewardsFirstPreview(asset: string): Promise<{ on: boolean; changes: { asset: string; before: Dec | null; after: Dec | null }[] }> {
    const s = await this.settings();
    const d = await this.dashboard();
    const act = await this.activeTransactions();
    const txs = [...act, ...spreadEstimatedRewards(d.adjustments, act, this.now())];
    const base = this.engineOpts(s);
    const on = base.rewardsFirst.has(asset);
    const toggled = this.engineOpts({ ...s, ...this.rewardsFirstSettings(s, asset, !on) }).rewardsFirst;
    const before = computePortfolio(txs, new Map(), base);
    const after = computePortfolio(txs, new Map(), { ...base, rewardsFirst: toggled });
    const cost = (r: typeof before, a: string) => r.positions.find((p) => p.asset === a && p.quantity.gt("0.000001"))?.averageCost ?? null;
    const touched = new Set([asset, ...txs.filter((t) => t.type === "SWAP" && t.asset === asset && t.counterAsset).map((t) => t.counterAsset!)]);
    const changes = [...touched]
      .map((a) => ({ asset: a, before: cost(before, a), after: cost(after, a) }))
      .filter((c) => c.before !== null || c.after !== null)
      .filter((c) => !c.before || !c.after || c.before.sub(c.after).abs().gt(c.before.abs().mul("0.001")) || c.asset === asset);
    return { on, changes: changes.sort((x, y) => (x.asset === asset ? -1 : y.asset === asset ? 1 : 0)) };
  }

  /**
   * D'OÙ VIENT LE PRIX DE REVIENT d'un token : relecture de l'historique (mêmes données
   * et mêmes règles que le calcul affiché) en suivant, origine par origine, la quantité
   * et le coût qui restent — achats en euros, échanges contre tel token, rewards (réels
   * ou estimés), airdrops, origine inconnue. Le total est le prix de revient affiché.
   */
  costOrigins(asset: string) {
    return this.memo(`costOrigins:${asset}`, () => this.costOriginsImpl(asset));
  }
  private async costOriginsImpl(asset: string): Promise<{ rows: { label: string; quantity: Dec; cost: Dec }[]; quantity: Dec; cost: Dec }> {
    const s = await this.settings();
    const d = await this.dashboard();
    const act = await this.activeTransactions();
    const all = [...act, ...spreadEstimatedRewards(d.adjustments, act, this.now())];
    const eo = this.engineOpts(s);
    const sym = (a: string) => d.symbols.get(a) ?? a.toUpperCase();
    const W = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.name]));
    const label = (t: Transaction): string => {
      if (t.type === "SWAP" && t.counterAsset === asset) return `Reçu contre du ${sym(t.asset)}`;
      if (t.type === "BUY") return `Acheté en euros${t.walletId && W.get(t.walletId) ? ` (${W.get(t.walletId)})` : ""}`;
      if (t.type === "STAKING_REWARD") return t.source === "adjust" ? "Rewards de staking estimés (historique manquant)" : "Rewards de staking";
      if (t.type === "AIRDROP") return t.source === "adjust" ? "Airdrop estimé" : "Airdrops";
      if (t.type === "TRANSFER_IN" || t.type === "DEPOSIT") return t.source === "adjust" ? "Origine inconnue (présent sur l'adresse, arrivée non retrouvée)" : "Reçu d'une adresse non suivie";
      return "Autres mouvements";
    };
    return computeCostOrigins(asset, all, eo, label);
  }


  /** Active ou retire la règle « payé avec mes rewards » pour un token. */
  async setRewardsFirst(asset: string, on: boolean): Promise<void> {
    for (const [k, v] of Object.entries(this.rewardsFirstSettings(await this.settings(), asset, on))) await this.repos.settings.set(k, v);
    this.changed();
  }
  /** Réglages après activation / retrait de la règle pour un token (liste d'exceptions quand elle vaut pour tous). */
  private rewardsFirstSettings(s: Settings, asset: string, on: boolean): Record<string, string> {
    const list = (k: string) => new Set((s[k] ?? "").split(",").map((x) => x.trim()).filter(Boolean));
    if (s.rewards_first_all !== "0") { const off = list("rewards_first_off"); if (on) off.delete(asset); else off.add(asset); return { rewards_first_off: [...off].sort().join(",") }; }
    const l = list("rewards_first"); if (on) l.add(asset); else l.delete(asset); return { rewards_first: [...l].sort().join(",") };
  }

  /**
   * Passage unique au mode « report du coût » (cohérent avec l'impôt français :
   * un échange crypto → crypto n'est pas une vente). Réversible dans les Réglages.
   */
  /**
   * Une fois : relecture complète des adresses Cosmos (nouvelle lecture par hauteur de
   * bloc, qui va jusqu'au bout de l'historique là où l'ancienne s'arrêtait en route).
   */
  async deepHistoryOnce(): Promise<number> {
    const s = await this.settings();
    if (s.deep_history_v1 === "1") return 0;
    let n = 0;
    for (const w of await this.repos.wallets.all()) if (w.address && COSMOS_CHAINS[w.network]) { await this.repos.settings.set(`resync_needed:${w.id}`, "1"); n++; }
    await this.repos.settings.set("deep_history_v1", "1");
    return n;
  }

  /**
   * Une fois : les adresses Solana sont relues en entier (réceptions de tokens qui ne citent pas le wallet, anciens
   * stakings clôturés pris pour des envois). Téléchargement d'abord, remplacement ensuite.
   */
  async solanaHistoryOnce(): Promise<number> {
    const s = await this.settings();
    if (s.solana_history_v2 === "1") return 0;
    let n = 0;
    for (const w of await this.repos.wallets.all()) if (w.network === "solana" && w.address && w.syncCursor) { await this.repos.settings.set(`resync_needed:${w.id}`, "1"); n++; }
    await this.repos.settings.set("solana_history_v2", "1");
    return n;
  }

  /**
   * Une fois : quand la liste des comptes de tokens ou de stake ne répondait pas, le repère avançait quand même et ce
   * que ces comptes avaient reçu n'était plus jamais lu. Ils sont relistés depuis le début à la prochaine synchro ;
   * les transactions déjà enregistrées ne sont pas relues.
   */
  async solanaHoleOnce(): Promise<number> {
    const s = await this.settings();
    if (s.solana_hole_v1 === "1") return 0;
    let n = 0;
    for (const w of await this.repos.wallets.all()) if (w.network === "solana" && w.address && w.syncCursor) { await this.repos.settings.set(`solana_hole:${w.id}`, "1"); n++; }
    await this.repos.settings.set("solana_hole_v1", "1");
    return n;
  }

  /**
   * Une fois : adresses Cosmos lues pour la première fois depuis la panne des archives (fin novembre 2026).
   * Archives hors d'usage, la première lecture insistait sur un serveur ordinaire, qui répondait « rien » sur
   * l'ancien historique : il passait pour complet, sans reprise prévue. Ces adresses sont relues en entier à la
   * prochaine synchro (historique ancien noté « à lire » tant que l'archive ne répond pas).
   */
  async archiveOutageRecheckOnce(): Promise<number> {
    const s = await this.settings();
    if (s.archive_outage_v1 === "1") return 0;
    let n = 0;
    for (const w of await this.repos.wallets.all()) {
      if (!w.address || !w.syncCursor || !COSMOS_CHAINS[w.network] || !ARCHIVE_REST[w.network]?.length) continue;
      if (w.createdAt < "2026-11-20" || s[`deep_from:${w.id}`]) continue;
      await this.repos.settings.set(`resync_needed:${w.id}`, "1"); n++;
    }
    await this.repos.settings.set("archive_outage_v1", "1");
    return n;
  }

  /**
   * Une fois : deux wallets du même réseau Cosmos partageaient l'identifiant d'une même transaction (robot
   * REStake qui recompose les deux d'un coup) et la seconde lecture était perdue en partie. Le rapprochement est
   * refait (annulations de déstaking, envois entre tes wallets), et la relecture de l'archive est PROPOSÉE pour
   * les wallets concernés — jamais lancée seule. Seul ce qui manque sera ajouté.
   */
  async sharedTxRepairOnce(): Promise<number> {
    if ((await this.settings()).shared_tx_v1 === "1") return 0;
    const byNet = new Map<string, Wallet[]>();
    for (const w of await this.repos.wallets.all()) if (w.address && w.syncCursor && COSMOS_CHAINS[w.network]) byNet.set(w.network, [...(byNet.get(w.network) ?? []), w]);
    // trace de la perte : dans une transaction, la première opération gardée ne porte pas le numéro 0
    const first = new Map<string, number>();
    for (const t of await this.repos.transactions.all()) {
      const m = t.walletId && t.txHash && t.source.startsWith("sync:") ? /:(\d+)$/.exec(t.id) : null;
      if (m) { const k = `${t.walletId}|${t.txHash}`; first.set(k, Math.min(first.get(k) ?? Infinity, Number(m[1]))); }
    }
    const lost = new Set([...first].filter(([, i]) => i > 0).map(([k]) => k.split("|")[0]!));
    let n = 0;
    for (const list of byNet.values()) {
      if (list.length < 2) continue;
      const oldest = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]!;
      for (const w of list) if (lost.has(w.id) || w.id !== oldest.id) { await this.repos.settings.set(`archive_reread:${w.id}`, "1"); n++; }
    }
    await this.rebuildReconciliation();
    await this.repos.settings.set("shared_tx_v1", "1");
    this.changed();
    return n;
  }

  /**
   * Une fois : les exports Ledger Live déjà importés sont relus depuis leur fichier
   * d'origine conservé — les comptes suivis sur la blockchain (Cosmos…) étaient ignorés
   * avant, alors que leur historique ancien n'est plus disponible sur les serveurs.
   * Seul ce qui manque est ajouté (doublons écartés par leur hash).
   */
  async reimportLedgerOnce(): Promise<number> {
    const s = await this.settings();
    if (s.ledger_full_v1 === "1") return 0;
    await this.repos.settings.set("ledger_full_v1", "1");
    let added = 0;
    for (const b of (await this.repos.imports.all()).filter((x) => !x.undone_at)) {
      const f = await this.getImportFile(b.id);
      if (!f || !/\.csv$/i.test(f.name)) continue;
      const bin = atob(f.data);
      const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      if (!/account xpub/i.test(text.split(/\r?\n/, 1)[0] ?? "")) continue; // pas un export Ledger Live
      const r = await this.importLedgerLive(`${f.name} (complément)`, parseCsv(text)).catch(orRecord("app.ts:2946", null));
      added += r?.inserted ?? 0;
    }
    return added;
  }

  /** Une fois : les classements de nœuds mémorisés sont effacés pour que les nœuds d'archive soient essayés. */
  async refreshNodeRankingsOnce(): Promise<void> {
    const s = await this.settings();
    // v2 : la profondeur se mesure désormais sur les envois ET les réceptions → nouveau classement
    // v3 : nœud d'archive Citizen Web3 (Cosmos Hub) ajouté → nouveau classement, et la
    // relecture complète des adresses peut de nouveau être tentée avec ce nœud
    if (s.archive_nodes_v3 === "1") return;
    for (const k of Object.keys(s)) {
      if (k.startsWith("node_rank:")) await this.repos.settings.set(k, "");
      if (k.startsWith("resync_tried:")) await this.repos.settings.set(k, "");
    }
    await this.repos.settings.set("archive_nodes_v3", "1");
  }

  /** Passage unique à la synchro manuelle (version navigateur : la base n'a pas de migrations SQL). */
  async applyManualSyncDefault(): Promise<void> {
    const s = await this.settings();
    if (s.auto_sync_v2 === "1") return;
    await this.repos.settings.set("auto_sync_v2", "1");
    if ((s.auto_sync_minutes ?? "30") === "30") await this.repos.settings.set("auto_sync_minutes", "0");
  }

  async applyCostCarryoverDefault(): Promise<boolean> {
    const s = await this.settings();
    if (s.swap_mode_v2 === "1") return false;
    await this.repos.settings.set("swap_mode_v2", "1");
    if (s.swap_mode !== "carryover") { await this.repos.settings.set("swap_mode", "carryover"); this.changed(); return true; }
    return false;
  }

  /**
   * Recherche d'un token sur CoinGecko (nom ou symbole) pour le choisir dans une liste
   * plutôt que de le taper : vrai nom, logo et cours connus d'emblée.
   */
  async searchCoins(query: string): Promise<CoinHit[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await this.deps.fetchFn(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error(`CoinGecko ne répond pas (HTTP ${res.status})`);
    const j = (await res.json()) as { coins?: { id: string; name: string; symbol: string; thumb?: string; large?: string; market_cap_rank?: number | null }[] };
    return (j.coins ?? []).slice(0, 12).map((c) => ({ id: c.id, name: c.name, symbol: c.symbol, thumb: c.thumb ?? null, large: c.large ?? null, rank: c.market_cap_rank ?? null }));
  }

  /**
   * Token choisi dans la recherche CoinGecko : enregistré avec son vrai nom, son logo
   * et son identifiant de cours. Réutilise le token déjà connu s'il existe (même
   * identifiant CoinGecko, ou même symbole encore sans cours). Renvoie l'identifiant interne.
   */
  async adoptCoin(c: CoinHit): Promise<string> {
    const assets = await this.repos.assets.all();
    const same = assets.find((a) => a.coingeckoId === c.id);
    let id = same?.id;
    if (!id) {
      const sym = c.symbol.trim().toLowerCase();
      const taken = assets.find((a) => a.id === sym);
      id = taken && taken.coingeckoId && taken.coingeckoId !== c.id ? c.id : sym;
      const prev = assets.find((a) => a.id === id);
      await this.repos.assets.upsert({ id, symbol: c.symbol.toUpperCase(), name: c.name, network: prev?.network ?? null, contractAddress: prev?.contractAddress ?? null, coingeckoId: c.id, decimals: prev?.decimals ?? 18 });
    }
    const logo = c.large || c.thumb;
    if (logo && !(await this.settings())[`logo:${id}`]) await this.repos.settings.set(`logo:${id}`, logo);
    this.priceMisses.clear();
    this.changed();
    return id;
  }

  /**
   * Les ~250 plus grosses cryptos (CoinGecko, classement par capitalisation) : nom,
   * symbole, logo. Mémorisé 7 jours ; sert à reconnaître un token du premier coup
   * (saisie, import) et à les proposer dans la liste de choix.
   */
  private topCoinsFailAt = 0;
  async topCoins(): Promise<CoinHit[]> {
    const raw = (await this.settings()).top_coins;
    let cached: { at: number; list: CoinHit[] } | null = null;
    try { cached = raw ? JSON.parse(raw) : null; } catch { cached = null; }
    if (cached && this.now() - cached.at < 7 * 86400000 && cached.list.length) return cached.list;
    if (this.now() - this.topCoinsFailAt < 30 * 60000) return cached?.list ?? []; // échec récent : pas d'insistance
    try {
      const res = await this.deps.fetchFn("https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&order=market_cap_desc&per_page=250&page=1");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = ((await res.json()) as { id: string; name: string; symbol: string; image?: string; market_cap_rank?: number | null }[])
        .map((c) => ({ id: c.id, name: c.name, symbol: c.symbol, thumb: c.image ?? null, large: c.image ?? null, rank: c.market_cap_rank ?? null }));
      if (list.length) await this.repos.settings.set("top_coins", JSON.stringify({ at: this.now(), list }));
      return list;
    } catch (e) {
      this.topCoinsFailAt = this.now();
      recordError("app.ts:topCoins", e);
      return cached?.list ?? [];
    }
  }

  async ensurePriceIds(): Promise<number> {
    const known: Record<string, string> = { atone: "atomone", saga: "saga-2", tfuel: "theta-fuel", theta: "theta-token", tao: "bittensor",
      // monnaies courantes des exchanges : connues d'avance (un import hors ligne ou une réponse refusée de CoinGecko ne les laisse plus sans prix)
      usdt: "tether", fdusd: "first-digital-usd", busd: "binance-usd", dai: "dai", bnb: "binancecoin", xrp: "ripple", ada: "cardano", doge: "dogecoin",
      dot: "polkadot", trx: "tron", ltc: "litecoin", bch: "bitcoin-cash", avax: "avalanche-2", shib: "shiba-inu", near: "near", uni: "uniswap",
      matic: "matic-network", pol: "polygon-ecosystem-token", xlm: "stellar", algo: "algorand", aave: "aave", arb: "arbitrum", op: "optimism", cro: "crypto-com-chain" };
    let n = 0;
    const assets = await this.repos.assets.all();
    for (const a of assets) {
      const id = known[a.id];
      if (id && !a.coingeckoId) {
        await this.repos.assets.upsert({ ...a, coingeckoId: id });
        n++;
      }
    }
    // Token saisi ou importé sans identifiant de cours (ex. « HYPE ») : reconnu par son
    // symbole parmi les plus grosses cryptos (la mieux classée si plusieurs), avec son
    // vrai nom et son logo. Seuls les identifiants simples (pas les jetons IBC, factory…).
    const plain = assets.filter((a) => !a.coingeckoId && !known[a.id] && /^[a-z0-9]{2,12}$/.test(a.id));
    if (plain.length) {
      const top = await this.topCoins();
      const taken = new Set(assets.map((a) => a.coingeckoId).filter(Boolean));
      for (const a of plain) {
        const hit = top.filter((c) => c.symbol.toLowerCase() === a.id && !taken.has(c.id)).sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9))[0];
        if (!hit) continue;
        await this.repos.assets.upsert({ ...a, symbol: hit.symbol.toUpperCase(), name: hit.name, coingeckoId: hit.id });
        if (hit.large && !(await this.settings())[`logo:${a.id}`]) await this.repos.settings.set(`logo:${a.id}`, hit.large);
        taken.add(hit.id);
        n++;
      }
    }
    if (n) { this.priceMisses.clear(); this.changed(); }
    return n;
  }

  /**
   * Export Ledger importé AVANT d'ajouter l'adresse : Orbit avait créé un wallet
   * « Ledger · … » à part, puis la synchro de l'adresse relit les mêmes
   * transactions → doublons. Fusion : mêmes hashes retirés, le reste rattaché à
   * l'adresse suivie, wallet en double retiré. Sans effet s'il n'y a rien à fusionner.
   */
  async mergeLedgerDuplicates(): Promise<number> {
    let wallets = await this.repos.wallets.all();
    let byAccount = 0;
    const s0 = await this.settings();
    for (const lw of wallets.filter((w) => !w.address && /^ledger\s*·/i.test(w.name) && !s0[`ledger_account:${w.id}`])) {
      // l'import qui a créé ce wallet, et son fichier d'origine
      const batchId = (await this.activeTransactions()).find((t) => t.walletId === lw.id && t.importBatchId)?.importBatchId;
      const f = batchId ? await this.getImportFile(batchId) : null;
      if (!f) continue;
      try {
        const bin = atob(f.data);
        const grid = parseCsv(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
        const h = (grid[0] ?? []).map((x) => String(x).trim().toLowerCase());
        const ia = h.indexOf("account name"), ix = h.indexOf("account xpub");
        const acc = lw.name.replace(/^ledger\s*·\s*/i, "");
        const row = grid.slice(1).find((r) => String(r[ia] ?? "").trim() === acc && String(r[ix] ?? "").trim());
        if (row) await this.repos.settings.set(`ledger_account:${lw.id}`, String(row[ix]).trim());
      } catch { /* fichier illisible : la fusion par transactions communes prend le relais */ }
    }
    const s1 = await this.settings();
    for (const target of wallets.filter((w) => w.address)) {
      for (const lw of wallets.filter((w) => !w.address && (s1[`ledger_account:${w.id}`] ?? "").toLowerCase() === target.address!.toLowerCase())) {
        await this.moveWalletInto(lw.id, target.id);
        byAccount++;
      }
    }
    if (byAccount) wallets = await this.repos.wallets.all();
    const ledgerW = wallets.filter((w) => !w.address && /^ledger\s*·/i.test(w.name));
    if (!ledgerW.length) return 0;
    const all = await this.activeTransactions();
    const hashesOf = (id: string) => new Set(all.filter((t) => t.walletId === id && t.txHash).map((t) => t.txHash!.toLowerCase()));
    let merged = 0;
    for (const lw of ledgerW) {
      const mine = hashesOf(lw.id);
      if (mine.size < 3) continue;
      // l'adresse suivie qui partage le plus de transactions avec ce wallet
      let best: { id: string; n: number } | null = null;
      for (const w of wallets.filter((x) => x.address)) {
        const other = hashesOf(w.id);
        const n = [...mine].filter((h) => other.has(h)).length;
        if (n >= 3 && (!best || n > best.n)) best = { id: w.id, n };
      }
      if (!best) continue;
      const target = hashesOf(best.id);
      for (const t of all.filter((x) => x.walletId === lw.id || x.counterWalletId === lw.id)) {
        if (t.walletId === lw.id && t.txHash && target.has(t.txHash.toLowerCase())) { await this.repos.transactions.softDelete(t.id); continue; }
        await this.repos.transactions.update({ ...t, walletId: t.walletId === lw.id ? best.id : t.walletId, counterWalletId: t.counterWalletId === lw.id ? best.id : t.counterWalletId });
      }
      await this.repos.wallets.archive(lw.id);
      merged++;
    }
    merged += byAccount;
    if (merged) { this.changed(); await this.rebuildReconciliation().catch(orRecord("app.ts:3054", 0)); }
    return merged;
  }

  /**
   * Diagnostic de l'app, sans aucune adresse : réglages, wallets (réseau, synchro,
   * transactions par source), imports, corrections appliquées par la synchro,
   * chiffres clés. À coller dans la conversation pour comprendre un écart.
   */
  async appDiagnostic(): Promise<string> {
    const [s, wallets, imports, d] = await Promise.all([this.settings(), this.repos.wallets.all(), this.repos.imports.all(), this.dashboard()]);
    const all = await this.allTransactions();
    const act = await this.activeTransactions();
    const g = d.global;
    const sym = (a: string) => d.symbols.get(a) ?? a.toUpperCase();
    const L: string[] = [];
    L.push(`Orbit · diagnostic · ${new Date(this.now()).toISOString()}`);
    L.push(`Réglages : échanges=${s.swap_mode ?? "(défaut : report du coût)"} · méthode=${s.cost_basis_method} · rewards d'abord=${s.rewards_first || "aucun"} · soldes on-chain=${s.onchain_truth === "0" ? "non" : "oui"} · tokens masqués=${(s.hidden_assets ?? "").split(",").filter(Boolean).length} · seuil petits montants=${s.hide_dust === "0" ? "désactivé" : (s.dust_threshold ?? "1")} € · règles=${s.denom_rules ?? "?"}`);
    L.push(`Chiffres : versé ${g.versed.toFixed(2)} € · valeur ${g.value.toFixed(2)} € · résultat ${g.result.toFixed(2)} € · transactions ${act.length} actives / ${all.length} au total`);
    const perf = (globalThis as { __orbitPerf?: { count: number; total: number; max: number; slow: { at: string; ms: number; during: string }[] } }).__orbitPerf;
    if (perf) L.push(`Gels de l'interface depuis l'ouverture : ${perf.count} · ${Math.round(perf.total)} ms au total · le plus long ${Math.round(perf.max)} ms${perf.slow.length ? ` · plus longs : ${perf.slow.map((x) => `${x.ms} ms (${x.during})`).join(" ; ")}` : ""}`);
    const slow = wallets.map((w) => ({ name: w.name, ms: Number(s[`sync_ms:${w.id}`] || "0") })).filter((x) => x.ms > 0).sort((a, b) => b.ms - a.ms).slice(0, 5);
    if (slow.length) L.push(`Synchros les plus longues (dernière fois) : ${slow.map((x) => `${x.name} ${Math.round(x.ms / 1000)} s`).join(" · ")}`);
    const errs = recentErrors();
    if (errs.length) L.push(`Erreurs récentes (non bloquantes) : ${errs.length}`, ...errs.slice(-10).map((e) => `  ${e.at.slice(11, 19)} ${e.where} — ${e.message}`));
    // Ce qui est détenu, token par token : où, et d'où ça vient (pour expliquer un montant)
    L.push("", "DÉTENU (≥ 10 €) : quantité × cours, comptes, puis mouvements de ce token par type et source");
    const wname = new Map(wallets.map((w) => [w.id, `${w.name} (${w.network})`]));
    const held = d.report.positions.filter((p) => p.quantity.gt("0.000001") && (p.currentValue ?? Dec.ZERO).gte("10")).sort((a, b) => (b.currentValue ?? Dec.ZERO).cmp(a.currentValue ?? Dec.ZERO));
    for (const p of held) {
      L.push(`${sym(p.asset)} : ${p.quantity.toFixed(4)} × ${p.price?.toFixed(4) ?? "?"} = ${p.currentValue?.toFixed(2) ?? "?"} € · coût ${p.costBasis.toFixed(2)} € · résultat ${p.totalPnl?.toFixed(2) ?? "?"} €`);
      const balAll = await this.repos.balances.all();
      L.push(`  comptes : ${p.byWallet.filter((w) => w.quantity.gt("0.000001")).map((w) => {
        const wl = wallets.find((x) => x.id === w.walletId);
        const onc = wl?.address ? Dec.sum(balAll.filter((b) => b.wallet_id === w.walletId && b.asset_id === p.asset).map((b) => Dec.from(b.liquid || "0").add(b.staked || "0").add(b.unbonding || "0"))) : null;
        return `${wname.get(w.walletId) ?? w.walletId} ${w.quantity.toFixed(4)}${onc !== null ? ` (blockchain ${onc.toFixed(4)})` : " (calculé)"}`;
      }).join(" · ") || "?"}`);
      const g = new Map<string, { n: number; q: Dec; v: Dec }>();
      for (const t of [...act, ...d.adjustments]) {
        let k: string | null = null, q = Dec.ZERO;
        if (t.asset === p.asset) { k = `${t.type}${t.type === "SWAP" && t.counterAsset ? `→${sym(t.counterAsset)}` : ""} [${t.source.split(":").slice(0, 2).join(":")}${t.costBasisOverride ? `, coût imposé ${t.costBasisOverride}` : ""}]`; q = Dec.from(t.quantity).neg(); if (["BUY", "TRANSFER_IN", "DEPOSIT", "STAKING_REWARD", "AIRDROP"].includes(t.type)) q = q.neg(); if (t.type === "INTERNAL_TRANSFER") q = Dec.ZERO; }
        else if (t.type === "SWAP" && t.counterAsset === p.asset && t.counterQuantity) { k = `SWAP depuis ${sym(t.asset)} [${t.source.split(":").slice(0, 2).join(":")}]`; q = Dec.from(t.counterQuantity); }
        if (!k) continue;
        const e = g.get(k) ?? { n: 0, q: Dec.ZERO, v: Dec.ZERO };
        e.n++; e.q = e.q.add(q); e.v = e.v.add(t.fiatValue ?? "0");
        g.set(k, e);
      }
      for (const [k, e] of [...g].sort((a, b) => b[1].q.abs().cmp(a[1].q.abs())).slice(0, 14)) L.push(`  ${k} : ${e.n} fois, ${e.q.isPos() ? "+" : ""}${e.q.toFixed(4)} (${e.v.toFixed(2)} €)`);
    }
    L.push("", "WALLETS (sans adresse)");
    for (const w of wallets) {
      const own = act.filter((t) => t.walletId === w.id);
      const bySrc = new Map<string, number>();
      for (const t of own) { const k = t.source.split(":")[0] === "sync" ? "blockchain" : t.source; bySrc.set(k, (bySrc.get(k) ?? 0) + 1); }
      const first = own.map((t) => t.timestamp).sort()[0];
      const st = (() => { try { return JSON.parse(s[`sync_status:${w.id}`] ?? "null") as { ok?: boolean; message?: string } | null; } catch { return null; } })();
      L.push(`- ${w.name} · ${w.network}${w.address ? "" : " (sans adresse)"} · synchro ${w.lastSync ? w.lastSync.slice(0, 16) : "jamais"}${st ? (st.ok ? " ✓" : ` ✗ ${String(st.message ?? "").slice(0, 80)}`) : ""} · ${own.length} tx (${[...bySrc].map(([k, n]) => `${k} ${n}`).join(", ") || "aucune"})${first ? ` · depuis ${first.slice(0, 10)}` : ""}`);
    }
    L.push("", "IMPORTS");
    for (const b of imports) L.push(`- ${b.file_name} · ${b.row_count} lignes · ${b.imported_at.slice(0, 16)}${b.undone_at ? " · ANNULÉ" : ""}`);
    // doublons possibles : même hash présent sur deux wallets différents
    const byHash = new Map<string, Set<string>>();
    for (const t of act) if (t.txHash && t.walletId) { const k = t.txHash.toLowerCase(); (byHash.get(k) ?? byHash.set(k, new Set()).get(k)!).add(t.walletId); }
    const dup = [...byHash.values()].filter((x) => x.size > 1).length;
    L.push("", `Même transaction sur deux wallets (doublons possibles) : ${dup}`);
    L.push("", "CORRECTIONS APPLIQUÉES PAR LES SOLDES (par token)");
    const adj = new Map<string, Dec>();
    for (const t of d.adjustments) { const k = `${sym(t.asset)} · ${t.type}${t.source === "scope" ? " (hors suivi)" : ""}`; adj.set(k, (adj.get(k) ?? Dec.ZERO).add(t.quantity)); }
    for (const [k, v] of [...adj].sort((a, b) => b[1].cmp(a[1])).slice(0, 25)) L.push(`- ${k} : ${v.toFixed(4)}`);
    try {
      const h = await this.history("ALL");
      const peak = h.points.reduce((m, p) => (p.value.gt(m.value) ? p : m), h.points[0]!);
      if (peak) {
        const bd = await this.historyBreakdown(peak.timestamp);
        L.push("", `PIC DE LA COURBE : ${peak.value.toFixed(0)} € le ${peak.timestamp.slice(0, 10)} (versé à cette date : ${peak.netInvested.toFixed(0)} €)`);
        for (const r of bd.rows.slice(0, 10)) L.push(`- ${r.symbol} · ${r.value ? r.value.toFixed(0) + " €" : "prix ?"}${r.atCost ? " (AU PRIX DE REVIENT, prix inconnu)" : ""} · ${r.byWallet.map((w) => `${w.wallet.replace(/\s*\(.*\)/, "")} ${w.quantity.toFixed(2)}`).join(" | ")}`);
      }
    } catch { /* courbe indisponible */ }
    L.push("", "PRINCIPAUX TOKENS");
    for (const p of d.report.positions.filter((x) => x.currentValue?.gt(5)).sort((a, b) => b.currentValue!.cmp(a.currentValue!)).slice(0, 15)) L.push(`- ${sym(p.asset)} · ${p.quantity.toFixed(4)} · ${p.currentValue!.toFixed(0)} € · coût ${p.costBasis.toFixed(0)} €`);
    return L.join("\n");
  }

  /**
   * Diagnostic d'un wallet : réponses brutes des services publics interrogés
   * (aucune donnée privée), pour comprendre un solde manquant.
   */
  async diagnoseWallet(walletId: string): Promise<string> {
    const w = (await this.repos.wallets.all()).find((x) => x.id === walletId);
    if (!w?.address) return "Wallet sans adresse.";
    const urls: string[] = [];
    const a = w.address.toLowerCase();
    if (w.network === "theta") for (const base of ["https://explorer-api.thetatoken.org/api"]) urls.push(`${base}/account/${a}`, `${base}/stake/${a}`, `${base}/accounttx/${a}?type=-1&pageNumber=1&limitNumber=5&isEqualType=false`, `${base}/accounttx/${a}?type=2&pageNumber=1&limitNumber=5&isEqualType=true`);
    else if (w.network === "dydx") return this.diagnoseDydx(w.name, w.address);
    else if (EVM_CHAINS[w.network]?.blockscout) { const b = EVM_CHAINS[w.network]!.blockscout; urls.push(`${b}/api/v2/addresses/${w.address}`, `${b}/api/v2/addresses/${w.address}/transactions`, `${b}/api/v2/addresses/${w.address}/token-transfers?type=ERC-20`); }
    else if (w.network === "hyperliquid") {
      const out0: string[] = [];
      for (const type of ["clearinghouseState", "userFillsByTime", "userFunding", "userNonFundingLedgerUpdates"]) {
        try {
          const r = await this.deps.fetchFn("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, user: a, startTime: 0 }) });
          out0.push(`\n== ${type} → HTTP ${r.status}\n${(await r.text()).slice(0, 2500)}`);
        } catch (e) { out0.push(`\n== ${type} → ERREUR ${(e as Error).message}`); }
      }
      return [`Orbit · diagnostic ${w.name} (hyperliquid) ${w.address}`, ...out0].join("\n");
    }
    const out: string[] = [`Orbit · diagnostic ${w.name} (${w.network}) ${w.address} · ${new Date(this.now()).toISOString()}`];
    const bal = (await this.repos.balances.all()).filter((b) => b.wallet_id === walletId);
    out.push(`Soldes enregistrés : ${JSON.stringify(bal)}`);
    for (const u of urls) {
      try {
        const r = await this.deps.fetchFn(u);
        out.push(`\n== ${u} → HTTP ${r.status}\n${(await r.text()).slice(0, 3000)}`);
      } catch (e) {
        out.push(`\n== ${u} → ERREUR ${(e as Error).message}`);
      }
    }
    return out.join("\n");
  }

  /**
   * dYdX : chaque étape de la synchro, chronométrée — serveurs de la chaîne (dernier bloc, soldes,
   * recherche des transactions récentes puis anciennes) et indexer des comptes de trading. Dit
   * lequel répond, lequel est lent, lequel refuse.
   */
  private async diagnoseDydx(name: string, address: string): Promise<string> {
    const out: string[] = [`Orbit · diagnostic ${name} (dydx) · ${new Date(this.now()).toISOString()}`];
    const timed = async (label: string, url: string, show = 300) => {
      const t0 = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30_000);
      try {
        const r = await this.deps.fetchFn(url, { headers: { accept: "application/json" }, signal: ctrl.signal });
        const body = await r.text();
        out.push(`${label} → HTTP ${r.status} en ${((Date.now() - t0) / 1000).toFixed(1)} s · ${body.length} car. · ${body.slice(0, show).replace(/\s+/g, " ")}`);
        return r.ok ? body : null;
      } catch (e) {
        out.push(`${label} → ERREUR après ${((Date.now() - t0) / 1000).toFixed(1)} s : ${(e as Error).message}`);
        return null;
      } finally { clearTimeout(timer); }
    };
    const chain = COSMOS_CHAINS.dydx!;
    const nodes = [...new Set([...(ARCHIVE_REST.dydx ?? []), ...chain.restEndpoints])].slice(0, 5);
    for (const base of nodes) {
      out.push(`\n== ${base}`);
      const latestTxt = await timed("dernier bloc", `${base}/cosmos/base/tendermint/v1beta1/blocks/latest`, 0);
      const latest = Number((latestTxt && JSON.parse(latestTxt)?.block?.header?.height) || 0);
      out.push(`   hauteur : ${latest || "?"}`);
      await timed("soldes", `${base}/cosmos/bank/v1beta1/balances/${address}?pagination.limit=500`, 160);
      if (latest) {
        for (const [label, lo] of [["envoyées, 30 derniers jours", latest - 2_400_000], ["envoyées, depuis le début", 1]] as const) {
          const q = encodeURIComponent(`message.sender='${address}' AND tx.height>=${Math.max(1, lo)} AND tx.height<=${latest}`);
          const body = await timed(`transactions ${label}`, `${base}/cosmos/tx/v1beta1/txs?query=${q}&order_by=ORDER_BY_DESC&page=1&limit=5`, 0);
          if (body) { try { const j = JSON.parse(body); out.push(`   ${j.tx_responses?.length ?? 0} transaction(s) lue(s), total annoncé ${j.total ?? j.pagination?.total ?? "?"}`); } catch { /* réponse non JSON */ } }
        }
      }
    }
    out.push("\n== indexer dYdX (comptes de trading)");
    const idx = "https://indexer.dydx.trade/v4";
    const acc = await timed("comptes", `${idx}/addresses/${address}`, 400);
    const subs = (() => { try { return (JSON.parse(acc ?? "{}").subaccounts ?? []) as { subaccountNumber: number }[]; } catch { return []; } })();
    for (const sa of subs.slice(0, 3)) {
      await timed(`résultat, sous-compte ${sa.subaccountNumber}`, `${idx}/historical-pnl?address=${address}&subaccountNumber=${sa.subaccountNumber}&limit=1000`, 0);
      await timed(`transferts, sous-compte ${sa.subaccountNumber}`, `${idx}/transfers?address=${address}&subaccountNumber=${sa.subaccountNumber}&limit=1000`, 0);
    }
    const st = await this.settings();
    const w = (await this.repos.wallets.all()).find((x) => x.address === address && x.network === "dydx");
    if (w) out.push(`\nDernière synchro : ${w.lastSync ?? "jamais"} · historique ancien à reprendre : ${(st as Record<string, string | undefined>)[`deep_from:${w.id}`] ?? "—"}`);
    return out.join("\n");
  }

  // ─────────────────────────── Chaînes arrêtées ───────────────────────────
  private settingsSnapshot: Settings | null = null;
  /** Chaîne arrêtée : déclarée dans le registre, ou détectée (serveurs introuvables). */
  isDeadNetwork(network: string, s?: Settings | null): boolean {
    return DEAD_NETWORKS.has(network) || (s ?? this.settingsSnapshot)?.[`dead_chain:${network}`] === "1";
  }
  /** Retire tout de suite une chaîne (bouton « Retirer » sur une ligne en échec). Réversible : rajouter l'adresse. */
  async retireNetwork(network: string): Promise<number> {
    await this.repos.settings.set(`dead_chain:${network}`, "1");
    await this.repos.settings.set(`user_retired:${network}`, "1"); // ton choix : jamais réveillée toute seule
    return this.retireDeadChains();
  }

  /** Retire (archive) les wallets des chaînes arrêtées : plus d'erreur, d'alerte ni d'affichage. */
  async retireDeadChains(): Promise<number> {
    const s = await this.settings();
    this.settingsSnapshot = s;
    let n = 0;
    const notice = this.deadNoticeRaw(s);
    for (const w of await this.repos.wallets.all()) if (this.isDeadNetwork(w.network, s)) {
      await this.repos.wallets.archive(w.id);
      await this.repos.settings.set(`auto_retired:${w.id}`, "1"); // retiré avec sa chaîne : revient si elle repart
      // retenu pour le dire clairement (notification « chaîne arrêtée »), sauf si c'est ton choix
      if (s[`user_retired:${w.network}`] !== "1") (notice[w.network] ??= []).includes(w.name) || notice[w.network]!.push(w.name);
      n++;
    }
    if (n) { await this.repos.settings.set("dead_notice", JSON.stringify(notice)); this.changed(); }
    return n;
  }

  private deadNoticeRaw(s: Settings): Record<string, string[]> {
    try { const v = JSON.parse((s as Record<string, string | undefined>).dead_notice || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
  }
  /** Chaînes arrêtées dont des wallets viennent d'être retirés : à annoncer clairement. */
  async deadChainNotices(): Promise<{ network: string; name: string; note: string | null; wallets: string[] }[]> {
    const raw = this.deadNoticeRaw(await this.settings());
    return Object.entries(raw).filter(([, ws]) => ws.length).map(([network, wallets]) => ({ network, name: COSMOS_CHAINS[network]?.displayName ?? network, note: COSMOS_CHAINS[network]?.deadNote ?? null, wallets }));
  }
  /** Notification lue : n'est plus affichée (les wallets restent archivés, historique conservé). */
  async dismissDeadChainNotice(network: string): Promise<void> {
    const raw = this.deadNoticeRaw(await this.settings());
    delete raw[network];
    await this.setSetting("dead_notice", JSON.stringify(raw));
  }

  /**
   * Chaîne retirée (déclarée arrêtée par Orbit) qui produit de nouveau des blocs : elle revient,
   * avec ses wallets — ceux retirés avec elle, et ceux qui avaient un solde (cas du Hub arrêté
   * quelques heures pour une mise à jour). Les chaînes arrêtées du registre ne sont pas concernées.
   */
  async reviveChains(): Promise<string[]> {
    const s = await this.settings();
    const nets = Object.keys(s).filter((k) => k.startsWith("dead_chain:") && s[k] === "1").map((k) => k.slice(11)).filter((n) => COSMOS_CHAINS[n] && !DEAD_NETWORKS.has(n) && s[`user_retired:${n}`] !== "1");
    if (!nets.length) return [];
    const archived = await this.repos.wallets.archived();
    const balances = await this.repos.balances.all();
    const revived: string[] = [];
    const aliveNets = new Set<string>();
    await mapLimit(nets, 6, async (n) => {
      for (const ep of COSMOS_CHAINS[n]!.restEndpoints.slice(0, 3)) {
        try {
          const r = await Promise.race([this.deps.fetchFn(`${ep.replace(/\/$/, "")}/cosmos/base/tendermint/v1beta1/blocks/latest`), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("délai")), 8000))]);
          if (!r.ok) continue;
          const t = ((await r.json()) as { block?: { header?: { time?: string } } }).block?.header?.time;
          if (t && this.now() - Date.parse(t) < 6 * 3600_000) { aliveNets.add(n); return; }
        } catch { /* nœud suivant */ }
      }
    });
    for (const n of nets) {
      if (!aliveNets.has(n)) continue;
      await this.repos.settings.set(`dead_chain:${n}`, "");
      await this.repos.settings.set(`dead_count:${n}`, "");
      await this.repos.settings.set(`dead_since:${n}`, "");
      for (const w of archived.filter((x) => x.network === n)) {
        const hadValue = balances.some((b) => b.wallet_id === w.id && (Dec.from(b.liquid || "0").isPos() || Dec.from(b.staked || "0").isPos()));
        if (s[`auto_retired:${w.id}`] === "1" || hadValue) {
          await this.repos.wallets.unarchive(w.id, w.name);
          await this.repos.settings.set(`auto_retired:${w.id}`, "");
        }
      }
      revived.push(n);
    }
    if (revived.length) { this.settingsSnapshot = await this.settings(); this.changed(); }
    return revived;
  }

  // ─────────────────────── Fichiers d'origine des imports ───────────────────────
  /** Conserve le fichier importé tel quel (pour le retélécharger plus tard). */
  async saveImportFile(batchId: string, name: string, mime: string, base64: string) {
    await this.repos.settings.set(`import_file:${batchId}`, JSON.stringify({ name, mime, data: base64 }));
  }
  async getImportFile(batchId: string): Promise<{ name: string; mime: string; data: string } | null> {
    const raw = (await this.settings())[`import_file:${batchId}`];
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  /**
   * Résultat du trading de contrats perpétuels, par plateforme : USDC gagnés ou
   * perdus (connus jour par jour par la plateforme) × cours de l'USDC ce jour-là.
   * Ne dépend PAS du prix d'achat des USDC, qui change avec les rapprochements.
   */
  perpSummary() {
    return this.memo(`perpSummary`, () => this.perpSummaryImpl());
  }
  private async perpSummaryImpl(): Promise<{ byPlatform: { platform: string; asset: string; usdc: Dec; eur: Dec; unpriced: boolean }[]; usdc: Dec; eur: Dec }> {
    const s = await this.settings();
    const perps = (await this.activeTransactions()).filter(isPerpPnl);
    const d = await this.dashboard();
    // par plateforme ET monnaie de règlement (USDC chez dYdX, USDT chez Binance, BTC pour un contrat inverse)
    const by = new Map<string, { platform: string; asset: string; usdc: Dec; eur: Dec; unpriced: boolean }>();
    for (const t of perps) {
      const q = t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity);
      const hist = await this.repos.prices.nearest(t.asset, s.currency, t.timestamp, 5 * 86400000).catch(orRecord("app.ts:3194", null));
      const now = d.prices.get(t.asset)?.price ?? null;
      // cours du jour du résultat ; à défaut, celui d'aujourd'hui ; jamais un cours inventé (signalé « sans cours »)
      const rate = hist ? Dec.from(hist.price) : now;
      const k = `${perpPlatform(t)}|${t.asset}`;
      const e = by.get(k) ?? { platform: perpPlatform(t), asset: t.asset, usdc: Dec.ZERO, eur: Dec.ZERO, unpriced: false };
      e.usdc = e.usdc.add(q);
      if (rate) e.eur = e.eur.add(q.mul(rate)); else e.unpriced = true;
      by.set(k, e);
    }
    const byPlatform = [...by.values()].sort((a, b) => a.eur.cmp(b.eur));
    const stable = byPlatform.filter((x) => USD_STABLES.has(x.asset.toUpperCase()));
    return { byPlatform, usdc: Dec.sum(stable.map((x) => x.usdc)), eur: Dec.sum(byPlatform.map((x) => x.eur)) };
  }

  /**
   * État du staking, token par token : disponible, staké (y compris staking
   * liquide : stETH, stATOM…), en cours de déstaking (avec date de retour) et
   * rewards à réclamer — d'après les soldes lus sur la blockchain.
   */
  async stakingStatus() {
    const [balances, wallets, d, s] = await Promise.all([this.myBalances(), this.repos.wallets.all(), this.dashboard(), this.settings()]);
    const W = new Map(wallets.map((w) => [w.id, w]));
    const price = (a: string) => d.prices.get(a)?.price ?? null;
    type Row = { asset: string; liquid: Dec; staked: Dec; unbonding: Dec; pending: Dec; liquidStaking: boolean; byWallet: { wallet: string; liquid: Dec; staked: Dec; unbonding: Dec; pending: Dec }[]; returns: { wallet: string; quantity: Dec; until: string | null }[] };
    const rows = new Map<string, Row>();
    for (const b of balances) {
      if (!W.has(b.wallet_id)) continue;
      const lst = LIQUID_STAKING.has(b.asset_id) || !!lstOfAsset(b.asset_id);
      const r = rows.get(b.asset_id) ?? { asset: b.asset_id, liquid: Dec.ZERO, staked: Dec.ZERO, unbonding: Dec.ZERO, pending: Dec.ZERO, liquidStaking: lst, byWallet: [], returns: [] };
      // un token de staking liquide (stETH…) rapporte en permanence : compté comme staké
      const liquid = lst ? Dec.ZERO : Dec.from(b.liquid), staked = Dec.from(b.staked).add(lst ? b.liquid : "0"), unb = Dec.from(b.unbonding), pend = Dec.from(b.pending_rewards || "0");
      r.liquid = r.liquid.add(liquid); r.staked = r.staked.add(staked); r.unbonding = r.unbonding.add(unb); r.pending = r.pending.add(pend);
      if (!liquid.add(staked).add(unb).add(pend).isZero()) r.byWallet.push({ wallet: W.get(b.wallet_id)!.name, liquid, staked, unbonding: unb, pending: pend });
      rows.set(b.asset_id, r);
    }
    for (const w of wallets) {
      try {
        for (const e of JSON.parse(s[`unbonding:${w.id}`] || "[]") as { asset: string; quantity: string; until: string | null }[]) rows.get(e.asset)?.returns.push({ wallet: w.name, quantity: Dec.from(e.quantity), until: e.until });
      } catch { /* ignoré */ }
    }
    const out = [...rows.values()]
      .filter((r) => r.staked.isPos() || r.unbonding.isPos() || r.pending.isPos())
      .map((r) => {
        const p = price(r.asset);
        const total = r.liquid.add(r.staked).add(r.unbonding).add(r.pending);
        return { ...r, total, price: p, value: p ? total.mul(p) : null, returns: r.returns.sort((a, b) => ((a.until ?? "") < (b.until ?? "") ? -1 : 1)), symbol: d.symbols.get(r.asset) ?? r.asset.toUpperCase() };
      })
      .sort((a, b) => (b.value ?? Dec.ZERO).cmp(a.value ?? Dec.ZERO));
    return out;
  }

  /**
   * Ton nœud (d'archive) personnel pour une chaîne : utilisé en priorité. À
   * l'enregistrement, les nœuds sont reclassés et les adresses de cette chaîne
   * relues entièrement si ce nœud remonte plus loin.
   */
  async setCustomNode(network: string, url: string): Promise<{ ok: boolean; oldest: string | null; message: string }> {
    const clean = url.trim().replace(/\/+$/, "");
    if (clean && !/^https:\/\/[^\s]+$/i.test(clean)) return { ok: false, oldest: null, message: "L'adresse doit commencer par https://" };
    await this.repos.settings.set(`custom_rest:${network}`, clean);
    await this.repos.settings.set(`node_rank:${network}`, "");
    const w = (await this.repos.wallets.all()).find((x) => x.network === network && x.address);
    if (!clean) return { ok: true, oldest: null, message: "Nœud personnel retiré" };
    if (!w) return { ok: true, oldest: null, message: "Enregistré : il servira dès que tu ajouteras une adresse sur cette chaîne" };
    const r = await this.nodeRanking(network, w.address!, true);
    const mine = r.probes.find((p) => p.base === clean);
    if (!mine?.ok) return { ok: false, oldest: null, message: await diagnoseNode(this.deps.fetchFn, clean, w.address!) };
    return { ok: true, oldest: mine.oldest, message: mine.oldest ? `Ce nœud remonte jusqu'au ${new Date(mine.oldest).toLocaleDateString("fr-FR")}` : "Ce nœud répond" };
  }

  /** Défait tous les rapprochements puis les refait depuis zéro, dans un ordre fixe. */
  /**
   * Barrière de lecture : un rebuild défait puis refait tous les rapprochements ; entre les
   * deux, les données sont dans un état intermédiaire. Les lectures de l'interface
   * (dashboard, liste des transactions) attendent la fin du rebuild en cours.
   */
  private rebuilding: Promise<unknown> | null = null;
  private async settled(): Promise<void> {
    // l'échec éventuel d'un rebuild est remonté à celui qui l'a lancé ; ici on attend seulement sa fin
    while (this.rebuilding) await this.rebuilding.catch(() => undefined);
  }
  rebuildReconciliation(): Promise<number> {
    // enchaîné après le rebuild en cours, même s'il a échoué (son erreur est remontée à son propre appelant)
    const run = (this.rebuilding ?? Promise.resolve()).catch(() => undefined).then(() => this.rebuildReconciliationImpl());
    const tracked = run.finally(() => { if (this.rebuilding === tracked) this.rebuilding = null; });
    this.rebuilding = tracked;
    return run;
  }
  private async rebuildReconciliationImpl(): Promise<number> {
    await this.recLoad();
    const all = new Map((await this.repos.transactions.all()).map((t) => [t.id, t]));
    // 1) versions d'origine restaurées (seulement si la transaction existe encore : un import annulé reste annulé)
    for (const [id, orig] of Object.entries(this.recOrig!)) if (all.has(id)) await this.repos.transactions.update({ ...orig, excluded: all.get(id)!.excluded });
    // 2) réceptions absorbées remises en place (la lecture normale ne renvoie pas les
    //    transactions supprimées : on restaure chaque identifiant, puis on écarte de
    //    nouveau celles dont l'import a été annulé entre-temps)
    const undone = new Set((await this.repos.imports.all()).filter((b) => b.undone_at).map((b) => b.id));
    for (const id of this.recDeleted!) await this.repos.transactions.restore(id);
    if (undone.size) for (const t of await this.repos.transactions.all()) if (this.recDeleted!.has(t.id) && t.importBatchId && undone.has(t.importBatchId)) await this.repos.transactions.softDelete(t.id);
    this.recOrig = {};
    this.recDeleted = new Set();
    await this.recSave();
    for (const k of Object.keys(await this.settings())) if (k.startsWith("absorbed:")) await this.repos.settings.set(k, "");
    this.changed();
    // tes corrections manuelles d'abord : les rapprochements partent de ta version
    await this.applyTxOverrides();
    // 3) tout est refait d'un coup, avec toutes les données
    const n = await this.reconcileTransfers();
    // 4) tes décisions « à vérifier » survivent au recalcul ; et, par défaut, ce qu'Orbit ne sait
    //    pas mieux classer est accepté d'office (la raison reste dans la note, modifiable)
    await this.applyReviewDecisions();
    await this.applyTxOverrides();
    await this.autoClassify().catch(orRecord("app.ts:rebuildAuto", 0));
    return n;
  }

  /** Décisions prises sur les transactions à vérifier (validées), réappliquées après chaque recalcul. */
  private async applyReviewDecisions() {
    let ok: string[] = [];
    try { ok = JSON.parse((await this.settings()).review_ok || "[]"); } catch { ok = []; }
    if (!ok.length) return;
    const set = new Set(ok);
    for (const t of await this.allTransactions()) if (t.status === "NEEDS_REVIEW" && set.has(t.id)) await this.repos.transactions.update({ ...t, status: "OK", reviewReason: null });
  }

  /**
   * Transactions à vérifier, en lot : valider (classement accepté), rejeter (hors calcul :
   * pas à toi, spam, doublon) ou changer le type. Les décisions sont retenues.
   */
  async reviewBulk(ids: string[], action: "ok" | "reject" | { type: Transaction["type"] }): Promise<number> {
    const set = new Set(ids);
    const txs = (await this.allTransactions()).filter((t) => set.has(t.id));
    let ok: string[] = [];
    try { ok = JSON.parse((await this.settings()).review_ok || "[]"); } catch { ok = []; }
    for (const t of txs) {
      if (action === "ok") await this.repos.transactions.update({ ...t, status: "OK", reviewReason: null });
      else if (action === "reject") await this.repos.transactions.update({ ...t, excluded: true, status: "OK", reviewReason: null, notes: [t.notes, "[rejetée : hors calcul]"].filter(Boolean).join(" — ") });
      else await this.repos.transactions.update({ ...t, type: action.type, status: "OK", reviewReason: null, notes: [t.notes, "[type corrigé à la main]"].filter(Boolean).join(" — ") });
    }
    await this.repos.settings.set("review_ok", JSON.stringify([...new Set([...ok, ...txs.map((t) => t.id)])]));
    this.changed();
    return txs.length;
  }

  /** Rétablit un import annulé. */
  async redoImport(batchId: string) {
    const n = await this.repos.transactions.restoreBatch(batchId);
    await this.repos.imports.markUndone(batchId, false);
    this.changed();
    await this.rebuildReconciliation().catch(orRecord("app.ts:3287", 0));
    return n;
  }

  // ─────────────────────────── Export ─────────────────────────────────

  async exportJson(): Promise<string> {
    return JSON.stringify(
      {
        format: "portfoliox-export",
        version: 1,
        exportedAt: new Date(this.now()).toISOString(),
        wallets: await this.repos.wallets.all(),
        assets: await this.repos.assets.all(),
        transactions: await this.allTransactions(),
      },
      null,
      2,
    );
  }

  /**
   * Transactions en CSV : toutes, ou celles d'UN wallet (adresse par adresse : ce qui part de lui
   * ou y arrive). Colonnes « symbol » et « wallet_name » lisibles en plus des identifiants.
   */
  async exportCsv(walletId?: string | null, lang: CsvLang = "en", /** pour un comptable : sans les wallets qui ne sont pas à toi */ mine = false): Promise<string> {
    const { report, symbols } = await this.dashboard();
    const names = new Map((await this.repos.wallets.all()).map((w) => [w.id, w.name]));
    const all = await this.allTransactions();
    const txs = (mine ? mineOnly(all, await this.foreignWallets()) : all).filter(t => walletId === undefined || (walletId === null ? t.walletId === null && !t.counterWalletId : t.walletId === walletId || t.counterWalletId === walletId));
    return writeOrbitCsv(txs, lang, names, symbols, report.effects);
  }

  /** Un CSV de transactions n'est pas une sauvegarde de la configuration des wallets. */
  async importOrbitCsv(fileName: string, grid: Cell[][]) {
    const txs = readOrbitCsv(grid);
    await this.settled();
    const ids = new Set([...(await this.repos.wallets.all()), ...(await this.repos.wallets.archived())].map(w => w.id));
    if (txs.some(t => [t.walletId, t.counterWalletId].some(id => id && !ids.has(id)))) {
      throw new Error("Des wallets de ce CSV Orbit sont absents. Restaure la sauvegarde Orbit correspondante avant de réimporter.");
    }
    const batchId = newId("imp");
    await this.repos.imports.create(batchId, fileName, txs.length, { orbitCsv: true });
    const incoming = txs.map(t => ({ ...t, importBatchId: batchId }));
    for (const asset of new Set(txs.flatMap(t => [t.asset, t.counterAsset, t.feeAsset].filter((a): a is string => !!a)))) {
      await this.repos.assets.ensure(asset);
    }
    // Ne jamais réécrire une opération déjà connue (même id, ou même source + externalId).
    // Pas de conversion de devise, recherche de prix, ou reclassement du journal exporté.
    const inserted = (await this.repos.transactions.insertMany(incoming)) + (await this.repos.transactions.reviveOrbitCsvUndone(incoming, batchId));
    this.changed();
    return { batchId, inserted, skipped: txs.length - inserted };
  }

  networks() {
    return NETWORKS;
  }
}


/** Résultat de trading de contrats perpétuels (dYdX, Hyperliquid…) : produits dérivés. */
export const isPerpPnl = (t: { source: string }) => t.source === "dydx:pnl" || t.source.startsWith("perp:");
/** Plateforme d'un résultat de trading de perpétuels. */
export const perpPlatform = (t: { source: string }) => (t.source === "dydx:pnl" ? "dYdX" : t.source === "perp:hyperliquid" ? "Hyperliquid" : t.source.slice(5) || "autre");

/** Tokens de staking liquide : ils rapportent en permanence, comptés comme stakés. */
const LIQUID_STAKING = new Set(["steth", "wsteth", "reth", "statom", "stosmo", "sttia", "stdydx", "stinj", "stkatom", "qatom", "datom", "milktia"]);

/** Tokens dont le solde grossit tout seul avec le rendement du staking (rebase). */
const REBASING = new Set(["steth"]);
/** Jours de taux connus nécessaires pour une projection ; sous 7 jours, l'écran la dit provisoire. */
const MIN_GROWTH_DAYS = 2;

/** Token de base d'un token de staking liquide rebasé (même valeur, sans le rendement). */
const LIQUID_BASE: Record<string, string> = { steth: "eth" };

/** Tokens équivalents 1 pour 1 : un solde de l'un peut provenir de l'autre. */
const PEGGED: string[][] = [
  ["eth", "steth", "weth"],
  ["usdc", "usdt", "fdusd", "dai", "busd"],
];

/**
 * Appellations des vaults Hydro (Inflow), par token déposé. Hydro ne publie pas l'adresse
 * de chaque vault : l'utilisateur choisit le sien une fois, le nom est ensuite repris partout.
 */
export const HYDRO_VAULTS: Record<string, string[]> = {
  USDC: ["Hydro · Steady (Risk 1)", "Hydro · Balanced (Risk 2)", "Hydro · Frontier (Risk 3)"],
  ATOM: ["Hydro · ATOM"],
  BTC: ["Hydro · BTC"],
};

/** Token qu'évoque une part de vault d'après son nom (ivUSDC → USDC), ou null. */
function shareToken(id: string): string | null {
  const m = /(usdc|usdt|atom|btc|eth|tia|osmo)/i.exec(id);
  return m ? m[1]!.toUpperCase() : null;
}

/**
 * Nom d'un vault : celui que l'utilisateur lui a donné ; sinon un nom neutre et juste.
 * Le libellé brut du contrat n'est gardé que s'il ne contredit pas le token déposé
 * (un contrat « Inflow ATOM Vault » qui reçoit de l'USDC s'affiche « Hydro · USDC »).
 */
const vaultMetaLabel = new Map<string, string | null>(); // lu une fois par contenu (appelé pour chaque token, à chaque calcul)
const vaultLabel = (s: Settings, id: string): string | null => {
  const custom = s[`vault_name:${id}`];
  if (custom) return custom;
  const raw = s[`vault_meta:${id}`];
  if (!raw || raw.includes('"kind":"lst"')) return null; // staking liquide (hATOM) : garde son nom
  let label = vaultMetaLabel.get(raw);
  if (label === undefined) { label = (JSON.parse(raw) as { label?: string | null }).label ?? null; vaultMetaLabel.set(raw, label); }
  const token = shareToken(id);
  if (!label) return token ? `Vault · ${token}` : null;
  const other = /(usdc|usdt|atom|btc|eth)/i.exec(label)?.[1]?.toUpperCase();
  if (token && other && other !== token) return `${/inflow|hydro/i.test(label) ? "Hydro" : "Vault"} · ${token}`;
  return /inflow/i.test(label) && token ? `Hydro · ${token}` : label;
};

/**
 * Token Hydro ? (part de vault Inflow ou hATOM) → id du token sous-jacent (ou true s'il est inconnu) ;
 * false sinon.
 */
function isHydroToken(s: Settings, id: string): string | true | false {
  const raw = s[`vault_meta:${id}`];
  const meta = raw ? (JSON.parse(raw) as VaultMeta) : null;
  const hydro = /^tf:hatom:|^tf:inflow/i.test(id) || /hydro|inflow|hatom/i.test(`${meta?.label ?? ""} ${s[`vault_name:${id}`] ?? ""}`) || meta?.kind === "lst" && /hatom/i.test(id);
  if (!hydro) return false;
  return meta?.depositAsset ?? (/atom/i.test(id) ? "atom" : /usdc/i.test(id) ? "usdc" : true);
}

/** Réseau probable d'une adresse publique, d'après son format. */
export function detectNetwork(address: string): string | null {
  const a = address.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return "ethereum";
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,87}$/.test(a)) return "bitcoin";
  if (/^[xyzXYZ]pub[1-9A-HJ-NP-Za-km-z]{100,112}$/.test(a)) return "bitcoin"; // clé publique étendue (Ledger)
  if (bittensorKey(a)) return "bittensor";
  // adresse Cosmos (bech32) d'abord : certaines s'écrivent aussi en base58 valide
  const d = bech32Decode(a);
  if (!d) return isSolanaAddress(a) ? "solana" : null;
  return Object.values(COSMOS_CHAINS).find((c) => c.prefix === d.prefix)?.network ?? null;
}

/** Nom évoquant une part de vault / pool de liquidité (valeur possible). */
export const looksLikeShare = (assetId: string) => /share|vault|pool|(^|[_:-])lp([_:-]|$)|gamm/i.test(assetId);

/**
 * Un même token peut exister sous plusieurs dénominations (ATOM natif + ATOM
 * reçu par IBC, USDC.noble + USDC.injective…) : une seule ligne par token.
 */
export function aggregateBalances(list: OnChainBalance[]) {
  const m = new Map<string, { asset_id: string; liquid: Dec; staked: Dec; unbonding: Dec; pending: Dec; detail: { denom: string; qty: string }[] }>();
  for (const b of list) {
    if (!b.assetId) continue;
    const r = m.get(b.assetId) ?? { asset_id: b.assetId, liquid: Dec.ZERO, staked: Dec.ZERO, unbonding: Dec.ZERO, pending: Dec.ZERO, detail: [] };
    r.liquid = r.liquid.add(b.liquid);
    r.staked = r.staked.add(b.staked);
    r.unbonding = r.unbonding.add(b.unbonding);
    r.pending = r.pending.add(b.pendingRewards);
    const q = Dec.from(b.liquid).add(b.staked).add(b.unbonding);
    if (!q.isZero()) r.detail.push({ denom: b.denom, qty: q.toString() });
    m.set(b.assetId, r);
  }
  return [...m.values()].map((r) => ({
    asset_id: r.asset_id,
    liquid: r.liquid.toString(),
    staked: r.staked.toString(),
    unbonding: r.unbonding.toString(),
    pending_rewards: r.pending.toString(),
    detail: JSON.stringify(r.detail),
  }));
}

function nearestBefore(list: { t: number; p: Dec }[] | undefined, t: number): Dec | null {
  if (!list || list.length === 0) return null;
  let lo = 0,
    hi = list.length - 1;
  if (list[0]!.t > t) return list[0]!.t - t < 2 * 86400000 ? list[0]!.p : null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid]!.t <= t) lo = mid;
    else hi = mid - 1;
  }
  return t - list[lo]!.t < 3 * 86400000 ? list[lo]!.p : null;
}

function hourlyPoints(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 3600000) out.push(new Date(t).toISOString());
  return out;
}


/**
 * Opérations relues qui manquent vraiment à un wallet. Transaction jamais vue : tout est ajouté. Transaction déjà
 * connue : seulement le DÉBUT perdu (identifiant partagé par deux wallets, avant la V1.38.3), jamais une autre
 * lecture de ce qui est enregistré — un lecteur amélioré la découpe parfois autrement, elle serait comptée deux fois.
 */
export function missingOperations(read: readonly Transaction[], had: readonly Transaction[]): Transaction[] {
  const index = (t: Transaction) => { const m = /:(\d+)$/.exec(t.externalId ?? ""); return m ? Number(m[1]) : 0; };
  const first = new Map<string, number>();
  for (const t of had) if (t.txHash) { const h = t.txHash.toLowerCase(); first.set(h, Math.min(first.get(h) ?? Infinity, t.source.startsWith("sync:") ? index(t) : 0)); }
  return read.filter((t) => { const f = t.txHash ? first.get(t.txHash.toLowerCase()) : undefined; return f === undefined || index(t) < f; });
}

/**
 * Relecture complète d'un wallet : parmi les transactions synchronisées d'AVANT,
 * celles à garder. Une transaction antérieure à la plus ancienne que les serveurs
 * renvoient encore a été effacée chez eux (élagage), pas annulée : on la garde.
 * Dans la période encore couverte, une transaction absente a été écartée
 * volontairement par les règles actuelles (spam…) : on ne la ressuscite pas.
 * Historique illisible, ou serveur qui ne renvoie plus rien du tout : tout est gardé.
 */
export function keepPruned(before: Transaction[], fresh: Transaction[], historyError?: string, oldestSeen?: string): Transaction[] {
  const ids = new Set(fresh.map((t) => t.id));
  const hashes = new Set(fresh.filter((t) => t.txHash).map((t) => t.txHash!.toLowerCase()));
  const oldest = fresh.reduce((m, t) => (t.timestamp < m ? t.timestamp : m), oldestSeen ?? "\uffff");
  const all = !!historyError || oldest === "\uffff";
  return before
    .filter((t) => !ids.has(t.id) && !(t.txHash && hashes.has(t.txHash.toLowerCase())))
    .filter((t) => all || t.timestamp < oldest)
    .map((t) => ({ ...t, notes: t.notes?.includes("Conservée par Orbit") ? t.notes : [t.notes, "Conservée par Orbit : les serveurs publics ne fournissent plus cette transaction"].filter(Boolean).join(" — ") }));
}

/** Un résultat de recherche CoinGecko. */
export interface CoinHit { id: string; name: string; symbol: string; thumb: string | null; large: string | null; rank: number | null }

/** Restake automatique d'un wallet : actif, jusqu'à quand (null = sans échéance), robot(s) autorisé(s). */
/** Tokens soumis à « rewards d'abord » : tous (sauf exceptions) ou une liste. */
export class RewardsFirstSet extends Set<string> {
  private all = false;
  private off = new Set<string>();
  constructor(all: boolean, list: string[], off: string[]) { super(list); this.all = all; this.off = new Set(off); }
  override has(a: string): boolean { return this.all ? !this.off.has(a) : super.has(a); }
}

export interface RestakeInfo { on: boolean; until: string | null; grantees: string[]; grants?: { grantee: string; until: string | null; validators: string[] }[]; /** autorisations envers des validateurs où tu n'es plus délégué (sans effet) */ dormant?: number; at: number }

/** NFT détenus, avec les adresses lues et les échecs éventuels. */
/**
 * Chaînes Cosmos qui ont des contrats (CosmWasm), donc des collections NFT CW721 lisibles.
 * Les autres ne sont jamais interrogées pour les NFT (sauf collection ajoutée à la main).
 * Secret Network : contrats chiffrés, illisibles sans clé.
 */
export const NFT_WASM_CHAINS = new Set(["cosmoshub", "stargaze", "osmosis", "juno", "neutron", "archway", "injective", "terra2", "migaloo", "kujira", "sei", "comdex", "persistence", "elys"]);

/** Affichage de la page Collection. Clés : NFT = « chaîne|contrat|numéro », collection = « chaîne|contrat ». */
export interface NftPrefs {
  sort: "collection" | "recent" | "price" | "name" | "chain";
  group: "collection" | "chain" | "none";
  size: "small" | "normal" | "large";
  /** chaînes affichées (vide = toutes) */
  chains: string[];
  hidden: string[]; hiddenCollections: string[];
  favorites: string[];
  /** collections épinglées en tête, dans l'ordre choisi */
  pinned: string[];
  /** NFT repérés comme publicité/arnaque que l'utilisateur a choisi de réafficher */
  shownSpam?: string[];
}

/** à augmenter quand la façon de trouver les NFT change : la lecture mémorisée est refaite */
export const NFT_READER_VERSION = 7;
export interface NftCollection { v?: number; at: number; items: NftItem[]; errors: string[]; sources: string[]; details?: string[]; /** pendant la lecture : où on en est */ progress?: string;
  /** état de la lecture, chaîne par chaîne (affiché pendant et après la lecture) */
  status?: Record<string, string> }


/** Serveurs d'une chaîne, archives publiques en dernier : pour tout ce qui ne demande pas l'ancien historique. */
function ordinaryFirst(bases: readonly string[], network: string): string[] {
  const arch = new Set(ARCHIVE_REST[network] ?? []);
  return [...new Set(bases)].sort((a, b) => Number(arch.has(a)) - Number(arch.has(b)));
}

/**
 * Serveurs ordinaires sûrs pour une synchro courante : ils répondent et gardent, preuve à l'appui, les blocs
 * d'au moins 9 jours avant la dernière synchro (classement mémorisé 7 jours + 2 de marge). Au-delà de 14 jours sans synchro : aucun (l'archive lit).
 */
export function everydayNodes(probes: readonly { base: string; ok: boolean; oldest?: string | null }[], lastSync: string, archives: ReadonlySet<string>, now: number): string[] {
  const last = Date.parse(lastSync);
  if (!Number.isFinite(last) || now - last > 14 * 86400000) return [];
  return probes.filter((p) => p.ok && !archives.has(p.base) && p.oldest && Date.parse(p.oldest) < last - 9 * 86400000).slice(0, 2).map((p) => p.base);
}

/** Première lecture d'une adresse Cosmos : temps laissé à l'archive pour l'ancien historique (par étapes enregistrées ; ensuite, reprise à la synchro suivante). */
const FIRST_READ_BUDGET_MS = 30 * 60_000;

/** Réception sur un wallet de tips : revenu au cours du jour, aucun capital versé. */
const TIP_TAG = "[tip]";
const BORROW_TAG = "[emprunt Aave]";
/** Token reçu en empruntant sur Aave : coût = sa valeur du jour (aucun gain ni perte), hors « versé ». */
export function aaveBorrowed(t: Transaction): Transaction {
  const base = (t.notes ?? "").replace(/\[coût manquant\]\s*/g, "").trim();
  const notes = base.includes(BORROW_TAG) ? base : [BORROW_TAG + " Emprunté sur Aave (à rembourser : la dette est déduite de ta valeur)", base].filter(Boolean).join(" — ");
  return { ...t, investedOverride: "0", costBasisOverride: null, notes };
}
export function tipReceived(t: Transaction): Transaction {
  // un tip a un coût connu (sa valeur du jour) : jamais « coût manquant »
  const base = (t.notes ?? "").replace(/\[coût manquant\]\s*/g, "").trim();
  const notes = base.includes(TIP_TAG) ? base : [TIP_TAG + " Tip reçu (don)", base].filter(Boolean).join(" — ");
  return { ...t, investedOverride: "0", costBasisOverride: null, notes };
}
export const isTip = (t: Transaction) => t.type === "TRANSFER_IN" && (t.notes ?? "").includes(TIP_TAG);
