import { bondedUnits, factoryAssetId, lstOfAsset, lstOfDenom, MOONKITT_FACTORIES, moonkittDenom, moonkittTokens, type MoonkittToken } from "./lst";
import { CosmwasmVaultClient } from "./vaults";
import { latestHeight, WINDOW_START, WINDOW_MAX, WINDOW_MIN } from "./node-scout";
import { orRecord } from "../../services/errors";
import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import {
  ConnectorError,
  fetchJson,
  UNDECODABLE,
  SPAN_LIMITED,
  SEARCH_CLOSED,
  sleep,
  type BlockchainConnector,
  type FetchFn,
  type OnChainBalance,
  type SyncContext,
  type SyncResult,
} from "../common/connector";
import { isValidCosmosAddress } from "./bech32";
import { readNolusLeases, leaseAssetId, debtAssetId, type NolusLease } from "./nolus";
import { ARCHIVE_REST, ARCHIVE_SPAN, ARCHIVE_START, BASE_DENOMS, SOLANA_MINTS, COSMOS_CHAINS, HOME_CHAIN, parseCoins, type CosmosChain, type Coin } from "./chains";
import { parseCosmosTx, decodeEvents, type DenomInfo, type TxResponse } from "./tx-parser";
import { readInjectiveHistory } from "./injective-explorer";
import { readDydx, DYDX_INTERNAL_MSGS } from "./dydx-indexer";

/** Persistance des correspondances denom → actif (table asset_denoms). */
export interface DenomStore {
  load(network: string): Promise<Map<string, DenomInfo>>;
  save(network: string, denom: string, info: DenomInfo, symbol: string): Promise<void>;
}

/** Chaînes dont les nœuds ne prennent pas en charge la recherche par hauteur (Cosmos SDK < 0.50). */

/** Tranche de blocs la plus fine essayée avant de déclarer un serveur en panne. */
const WINDOW_TINY = 2_000;
/** Blocs « récents » (≈ 4 semaines) : tous les serveurs les ont, n'importe lequel peut les lire. */
/**
 * Lignes d'une réponse de recherche. Une réponse sans aucun champ de résultat n'est pas « rien trouvé » : la prendre
 * pour vide ferait avancer le curseur sur des blocs jamais lus. (`null` avec un total ou une liste = vide, selon les serveurs.)
 */
function rowsOf(res: { tx_responses?: TxResponse[] | null; txs?: unknown; total?: unknown; pagination?: unknown }): TxResponse[] {
  if (Array.isArray(res?.tx_responses)) return res.tx_responses;
  if (res && res.tx_responses == null && (Array.isArray(res.txs) || res.total != null || "pagination" in res)) return [];
  throw new ConnectorError("index de transactions : réponse incomplète", false);
}

/** Écart de tête toléré entre deux serveurs (≈ 10 minutes à 6 s par bloc). */
const HEAD_LAG = 100;
const RECENT_BLOCKS = 400_000; // ≈ 4 semaines à 6 s par bloc (ajusté par chaîne : `recentBlocks`)
/** Temps consacré à l'historique ancien par synchro : le reste est lu aux synchros suivantes. */
const DEEP_BUDGET_MS = 180_000;
/** Lecture de secours sur les serveurs ordinaires (archives en panne) : 5 min au plus par wallet. */
const KEPT_BUDGET_MS = 300_000;
/**
 * Synchro ordinaire (pas la première lecture) : temps de lecture des nouveautés par wallet. Au-delà,
 * les tranches non lues sont notées (« trous ») et lues à la synchro suivante — rien n'est perdu.
 * Sur une chaîne à blocs rapides et nœuds lents (dYdX), une synchro sans rien de nouveau prenait 5 min.
 */
const RECENT_BUDGET_MS = 75_000;
/** Tranches illisibles sautées au plus par lecture (au-delà : arrêt, reprise plus tard). */
const MAX_GAPS = 30;
/** Lecture par tranches interrompue : jusqu'où elle est allée (tout ce qui est au-dessus a été lu). */
class WindowError extends ConnectorError {
  constructor(message: string, readonly reached: number, readonly latest: number) { super(message, true); }
}
/** Serveur ordinaire dont l'index ne descend pas jusqu'à la plage demandée : lu jusqu'à `reached`, le reste est à lire ailleurs. */
class ShortIndex extends WindowError {}
/** Blocs au plus par recherche, par serveur : appris de son refus (« B-A <= 10000 »). */
const SPAN_LIMIT = new Map<string, number>();
/** Serveurs dont la recherche d'historique est fermée (vu il y a moins de 6 h) : plus sollicités pour elle. */
const CLOSED_AT = new Map<string, number>(), CLOSED_MS = 6 * 3600_000;
const isClosed = (base: string) => Date.now() - (CLOSED_AT.get(base) ?? 0) < CLOSED_MS;
/** Serveur à tranches limitées : une demande à la fois, espacées de `gap` ms (les deux recherches d'un wallet partagent ce rythme). */
const TURNS = new Map<string, { next: number; gap: number }>();
const TURN_GAP_MS = 1050, TURN_GAP_MAX_MS = 6000; // archive du Cosmos Hub : une demande par seconde (mesuré fin 2026)
const inTests = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.NODE_TEST_CONTEXT;
async function myTurn(base: string): Promise<void> {
  if (!SPAN_LIMIT.has(base)) return;
  const t = TURNS.get(base) ?? { next: 0, gap: inTests ? 0 : TURN_GAP_MS }, now = Date.now(), at = Math.max(now, t.next);
  t.next = at + t.gap; TURNS.set(base, t);
  if (at > now) await sleep(at - now);
}
/** Pour les tests : oublie ce qui a été appris des serveurs. */
export function resetServerLimits() { SPAN_LIMIT.clear(); CLOSED_AT.clear(); TURNS.clear(); }
/** Limites déjà connues, posées à l'ouverture d'Orbit : évite une demande refusée à chaque lancement. */
export function knownServerLimits() { for (const [base, span] of Object.entries(ARCHIVE_SPAN)) if (!SPAN_LIMIT.has(base)) SPAN_LIMIT.set(base, span); }

/** Chaînes encore en ibc-go < 8 (« denom_traces ») : essayé en premier ensuite. */
const OLD_IBC_TRACES = new Set<string>();

export class CosmosConnector implements BlockchainConnector {
  readonly network: string;
  private heightQueryUnsupported = false;
  private denomCache: Map<string, DenomInfo | null> | null = null;

  constructor(
    readonly chain: CosmosChain,
    private fetchFn: FetchFn,
    private store?: DenomStore,
    private endpoints: string[] = chain.restEndpoints,
    private pageSize = 100,
    private maxPages = 200,
  ) {
    this.network = chain.network;
  }

  /** Sources historiques séparées des appels d'état courant. */
  archiveEndpoints?: ReadonlySet<string>;
  ordinaryEndpoints?: string[];

  validateAddress(address: string): boolean {
    return isValidCosmosAddress(address, this.chain.prefix);
  }

  private get<T>(path: string, signal?: AbortSignal, retries?: number) {
    return fetchJson<T>(this.fetchFn, this.ordinaryEndpoints ?? this.endpoints, path, { signal, retries });
  }

  // ─────────────────────────── Dénominations ─────────────────────────────

  private async cache(): Promise<Map<string, DenomInfo | null>> {
    if (!this.denomCache) {
      this.denomCache = new Map();
      if (this.store) for (const [k, v] of await this.store.load(this.network)) this.denomCache.set(k, v);
    }
    return this.denomCache;
  }

  /** Résout une dénomination (y compris ibc/HASH via la trace IBC). */
  /**
   * Métadonnées officielles d'un denom (module bank) : symbole et décimales.
   * Indispensable pour les tokens « factory/… » créés par n'importe qui.
   */
  private async denomMetadata(denom: string): Promise<{ symbol: string; exponent: number } | null> {
    type Meta = { metadata?: { symbol?: string; display?: string; name?: string; denom_units?: { denom: string; exponent: number }[] } };
    let r: Meta | null = null;
    try {
      r = await this.get<Meta>(`/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(denom)}`, undefined, 0);
    } catch {
      try {
        r = await this.get<Meta>(`/cosmos/bank/v1beta1/denoms_metadata/${encodeURIComponent(denom)}`, undefined, 0);
      } catch {
        return null;
      }
    }
    const m = r?.metadata;
    if (!m?.denom_units?.length) return null;
    const display = m.denom_units.find((u) => u.denom === m.display) ?? [...m.denom_units].sort((a, b) => b.exponent - a.exponent)[0]!;
    // Description incomplète (fréquente pour les tokens IBC) : une seule unité, à
    // 0 décimale. La croire ferait compter 1 000 000 CMDX pour 1. On l'ignore.
    const maxExp = Math.max(...m.denom_units.map((u) => u.exponent ?? 0));
    if (maxExp === 0) return null;
    return { symbol: (m.symbol || m.display || m.name || display.denom).split("/").pop()!, exponent: display.exponent ?? maxExp };
  }

  /**
   * Token CW20 (contrat CosmWasm, ex. sur Neutron ou Juno) arrivé par IBC.
   * Requête standard { token_info: {} } → nom, symbole, décimales.
   */
  private async cw20Info(contract: string): Promise<DenomInfo> {
    const prefix = contract.slice(0, contract.lastIndexOf("1"));
    const chain = Object.values(COSMOS_CHAINS).find((c) => c.prefix === prefix);
    const short = contract.slice(-6);
    if (chain) {
      try {
        const b64 = btoa(JSON.stringify({ token_info: {} }));
        const r = await fetchJson<{ data?: { symbol?: string; decimals?: number; name?: string } }>(
          this.fetchFn,
          chain.restEndpoints,
          `/cosmwasm/wasm/v1/contract/${contract}/smart/${encodeURIComponent(b64)}`,
          { retries: 0 },
        );
        if (r.data?.symbol && typeof r.data.decimals === "number") {
          return { assetId: `cw20:${r.data.symbol.toLowerCase()}:${short}`, exponent: r.data.decimals, symbol: r.data.symbol.toUpperCase().slice(0, 16), uncertain: false };
        }
      } catch {
        /* nœud injoignable : repli ci-dessous */
      }
    }
    return { assetId: `cw20:token:${short}`, exponent: 6, symbol: "CW20", uncertain: true };
  }

  private channelChains = new Map<string, string | null>();
  /** Chaîne (chain_id) à l'autre bout d'un canal IBC, vu depuis une chaîne donnée. */
  private async counterpartyOn(endpoints: readonly string[], channel: string): Promise<string | null> {
    const key = `${endpoints[0]}|${channel}`;
    if (this.channelChains.has(key)) return this.channelChains.get(key)!;
    let id: string | null = null;
    try {
      const r = await fetchJson<{ identified_client_state?: { client_state?: { chain_id?: string } } }>(
        this.fetchFn,
        endpoints,
        `/ibc/core/channel/v1/channels/${channel}/ports/transfer/client_state`,
        { retries: 0 },
      );
      id = r.identified_client_state?.client_state?.chain_id ?? null;
    } catch {
      id = null;
    }
    // un échec (nœud muet) n'est pas mémorisé : la vérification sera retentée
    if (id) this.channelChains.set(key, id);
    return id;
  }

  /**
   * Faux token : nom d'un token connu (ex. « uatom ») dont l'origine réelle
   * n'est pas sa chaîne officielle. La route IBC est suivie saut par saut
   * (Hub ← Osmosis ← Akash…) en interrogeant chaque chaîne traversée.
   * Origine invérifiable (chaîne inconnue, nœud injoignable) : on ne conclut
   * pas au faux — mieux vaut afficher un vrai token que le cacher.
   */
  private async notCanonical(base: string, channels: string[], home = HOME_CHAIN[base], known: DenomInfo | undefined = BASE_DENOMS[base]): Promise<DenomInfo | null> {
    if (!home || !known) return null;
    const fake = (why: string): DenomInfo => ({
      assetId: `fake:${known.assetId}:${(channels.join("-") || "x").replace(/channel-/g, "c")}`,
      exponent: known.exponent,
      symbol: `${known.assetId.toUpperCase()}?`,
      uncertain: false,
      fakeReason: why,
    });
    // Le token natif d'une chaîne n'y revient jamais sous forme IBC
    if (this.chain.chainId === home) return fake(`se présente comme ${known.assetId.toUpperCase()} mais arrive par IBC sur sa propre chaîne`);
    // Origine invérifiable (chemin non fourni, nœud injoignable, chaîne inconnue) : on ne
    // croit PAS le nom sur parole — un faux « USDC » envoyé en masse se faisait compter
    // comme 36 000 vrais USDC. Rangé à part, sans prix, et revérifié à la synchro suivante
    // (ce résultat n'est pas mémorisé). Les vrais tokens les plus courants sont reconnus
    // par leur adresse officielle (CANONICAL_IBC) même quand la vérification échoue.
    const unverified = (why: string): DenomInfo => ({ ...fake(why), assetId: `unverified:${known.assetId}:${(channels.join("-") || "x").replace(/channel-/g, "c")}`, unverified: true });
    if (channels.length === 0) return unverified("origine non vérifiable pour l'instant (chemin IBC non fourni)");
    let endpoints: readonly string[] = this.ordinaryEndpoints ?? this.endpoints;
    let origin: string | null = null;
    for (let i = 0; i < channels.length; i++) {
      origin = await this.counterpartyOn(endpoints, channels[i]!);
      if (!origin) return unverified("origine non vérifiable pour l'instant (nœud injoignable)");
      if (i < channels.length - 1) {
        const next = Object.values(COSMOS_CHAINS).find((c) => c.chainId === origin);
        if (!next) return unverified(`origine non vérifiable (passe par la chaîne inconnue « ${origin} »)`);
        endpoints = next.restEndpoints;
      }
    }
    return origin === home ? null : fake(`vient de la chaîne « ${origin} », pas de ${home}`);
  }

  /** Token factory : factory/{créateur}/{sous-denom}. Identifiant unique par créateur. */
  private async factoryInfo(denom: string): Promise<DenomInfo> {
    const [, creator = "", ...rest] = denom.split("/");
    const sub = rest.join("/") || "token";
    const meta = await this.denomMetadata(denom).catch(orRecord("connector.ts:196", null));
    // Sans métadonnées : 6 décimales, la convention quasi universelle sur Cosmos.
    // Le nom brut est gardé tel quel (« USTARS ») pour ne pas le confondre
    // avec un vrai token qu'il imite (STARS).
    const guessedExp = knownFactoryExponent(denom) ?? 6;
    const lst = lstOfDenom(denom); // nom officiel gardé tel quel (« ggATOM »)
    const symbol = lst ? (meta?.symbol || lst.symbol).slice(0, 24) : (meta?.symbol || sub).toUpperCase().slice(0, 24);
    // identifiant court : nom + fin du créateur. Déjà pris par un autre créateur, ou celui d'un LST reconnu sans en être un
    // (ces 6 caractères peuvent être imités) : identifiant long, jamais le nom, le taux ou la valeur de l'autre.
    let assetId = factoryAssetId(denom);
    if ((lstOfAsset(assetId) && !lst) || [...(await this.cache())].some(([d, i]) => d !== denom && d.startsWith("factory/") && i?.assetId === assetId)) assetId = `tf:${sub.toLowerCase()}:${creator.slice(-24)}`;
    return {
      assetId,
      exponent: knownFactoryExponent(denom) ?? (meta ? meta.exponent : guessedExp),
      symbol,
      uncertain: !meta,
    };
  }

  /** Résout une dénomination (y compris ibc/HASH et factory/…). */
  async resolveDenom(denom: string): Promise<DenomInfo | null> {
    const cache = await this.cache();
    if (cache.has(denom)) {
      const c = cache.get(denom)!;
      // Un token natif connu garde toujours ses vraies décimales, même si une
      // ancienne identification erronée est en cache.
      const known = BASE_DENOMS[denom];
      if (!c || !known || (c.assetId === known.assetId && c.exponent === known.exponent)) return c;
    }
    let info: DenomInfo | null = BASE_DENOMS[denom] ?? lsmInfo(denom) ?? CANONICAL_IBC[this.network]?.[denom] ?? null;
    if (!info && denom.startsWith("ibc/")) {
      const hash = denom.slice(4);
      let base = null as string | null; // rempli par v1 / v2 ci-dessous
      let channels: string[] = [];
      // ibc-go v8+ (Cosmos Hub, Osmosis… aujourd'hui) : « denoms/<hash> » ; l'ancien
      // « denom_traces » y répond 501 (non implémenté). On essaie d'abord le format qui a
      // marché sur cette chaîne ; 501 n'est jamais réessayé.
      const v2 = async () => {
        const r = await this.get<{ denom?: { base: string; trace?: { port_id: string; channel_id: string }[] } }>(`/ibc/apps/transfer/v1/denoms/${hash}`, undefined, 1);
        if (!r.denom?.base) throw new ConnectorError("denom inconnu", false);
        base = r.denom.base;
        channels = (r.denom.trace ?? []).map((t) => t.channel_id);
      };
      const v1 = async () => {
        const r = await this.get<{ denom_trace?: { base_denom: string; path?: string } }>(`/ibc/apps/transfer/v1/denom_traces/${hash}`, undefined, 1);
        if (!r.denom_trace?.base_denom) throw new ConnectorError("denom inconnu", false);
        base = r.denom_trace.base_denom;
        channels = [...(r.denom_trace.path ?? "").matchAll(/transfer\/(channel-\d+)/g)].map((m) => m[1]!);
      };
      const order = OLD_IBC_TRACES.has(this.network) ? [v1, v2] : [v2, v1];
      try { await order[0]!(); }
      catch {
        try { await order[1]!(); if (order[1] === v1) OLD_IBC_TRACES.add(this.network); }
        catch { base = null; }
      }
      if (base && lsmInfo(base)) info = lsmInfo(base);
      else if (base && SOLANA_MINTS[base]) info = SOLANA_MINTS[base]!;
      else if (base) {
        // Un token connu n'est authentique que s'il arrive en un saut depuis sa chaîne d'origine
        const fake = BASE_DENOMS[base] ? await this.notCanonical(base, channels) : null;
        if (fake) info = fake;
        else if (BASE_DENOMS[base]) info = BASE_DENOMS[base]!;
        else if (base.startsWith("factory/")) {
          info = await this.factoryInfo(base);
          // un vrai LST du Hub n'arrive ailleurs que du Hub : sinon, faux token qui reprend son nom
          if (lstOfDenom(base)) info = (await this.notCanonical(base, channels, COSMOS_CHAINS.cosmoshub!.chainId, info)) ?? info;
        }
        else if (base.startsWith("cw20:")) info = await this.cw20Info(base.slice(5));
        else {
          const meta = await this.denomMetadata(denom).catch(orRecord("connector.ts:248", null));
          info = impostor(baseInfo(base, meta), base, channels);
        }
      }
    } else if (!info && denom.startsWith("factory/")) {
      info = await this.factoryInfo(denom);
    } else if (!info && denom.startsWith("cw20:")) {
      info = await this.cw20Info(denom.slice(5));
    } else if (!info && /^[a-z]/.test(denom) && !denom.includes("/")) {
      // Denom natif non référencé (ex. "uakt", "stuluna" sur Stride)
      const meta = await this.denomMetadata(denom).catch(orRecord("connector.ts:258", null));
      info = impostor(baseInfo(denom, meta), denom, []);
    }
    // résultat provisoire (origine pas encore vérifiable) : jamais mémorisé
    if (info?.unverified) return info;
    cache.set(denom, info);
    if (info && this.store) await this.store.save(this.network, denom, info, info.symbol ?? info.assetId.toUpperCase());
    return info;
  }

  private async displayAmount(c: Coin): Promise<{ assetId: string | null; qty: string }> {
    const info = await this.resolveDenom(c.denom);
    const amount = c.amount.includes(".") ? Dec.from(c.amount) : Dec.from(BigInt(c.amount));
    if (!info) return { assetId: null, qty: amount.toString() };
    return { assetId: info.assetId, qty: amount.div(Dec.from(10n ** BigInt(info.exponent))).toString() };
  }

  // ─────────────────────────── Soldes ────────────────────────────────────

  /** Dénominations de spam écartées lors de la dernière synchro (pour information). */
  ignoredDenoms = new Set<string>();

  async getBalances(address: string, opts: { trackUnsolicited?: boolean; acted?: Set<string>; moonkitt?: SyncContext["moonkitt"] } = {}): Promise<OnChainBalance[]> {
    const [bank, dels, unb, rew] = await Promise.all([
      this.get<{ balances: Coin[] }>(`/cosmos/bank/v1beta1/balances/${address}?pagination.limit=500`),
      this.get<{ delegation_responses: Array<{ balance: Coin }> }>(`/cosmos/staking/v1beta1/delegations/${address}`).catch(
        () => ({ delegation_responses: [] }),
      ),
      this.get<{ unbonding_responses: Array<{ entries: Array<{ balance: string; completion_time?: string }> }> }>(
        `/cosmos/staking/v1beta1/delegators/${address}/unbonding_delegations`,
      ).catch(() => ({ unbonding_responses: [] })),
      this.get<{ total?: Coin[] }>(`/cosmos/distribution/v1beta1/delegators/${address}/rewards`).catch(() => ({
        total: [] as Coin[],
      })),
    ]);

    // Tokens de tiers jamais utilisés par toi (ni dépensés, ni reçus lors d'une de
    // tes opérations, ni déjà connus) : spam probable, ni identifié ni suivi.
    const cache = await this.cache();
    const keep = (d: string) => opts.trackUnsolicited || !(d.startsWith("factory/") || d.startsWith("cw20:")) || opts.acted?.has(d) || cache.has(d) || LEGIT_FACTORY.test(d);
    if (bank.balances) bank.balances = bank.balances.filter((c) => keep(c.denom));
    // Pré-identification en parallèle de toutes les dénominations rencontrées
    const all = new Set<string>([
      ...(bank.balances ?? []).map((c) => c.denom),
      ...(dels.delegation_responses ?? []).map((d) => d.balance.denom),
      ...(rew.total ?? []).map((c) => c.denom),
    ]);
    await mapLimit([...all], 6, (d) => this.resolveDenom(d).catch(orRecord("connector.ts:303", null)));
    const locked = await this.moonkittBonds(address, [...(bank.balances ?? []).map((c) => c.denom), ...(opts.acted ?? []), ...(opts.moonkitt?.seen ?? []), ...Object.keys(opts.moonkitt?.locked ?? {})], opts.moonkitt?.locked, opts.acted);
    const rows = new Map<string, { liquid: Dec; staked: Dec; unbonding: Dec; pending: Dec; assetId: string | null; locked?: Dec; entries?: { quantity: string; until: string | null }[] }>();
    const row = async (c: Coin) => {
      const d = await this.displayAmount(c);
      let r = rows.get(c.denom);
      if (!r) rows.set(c.denom, (r = { liquid: Dec.ZERO, staked: Dec.ZERO, unbonding: Dec.ZERO, pending: Dec.ZERO, assetId: d.assetId }));
      return { r, q: Dec.from(d.qty) };
    };
    for (const c of bank.balances ?? []) {
      const { r, q } = await row(c);
      r.liquid = r.liquid.add(q);
    }
    // engagement du créateur d'un token Moonkitt : bloqué ailleurs, toujours à lui
    for (const c of locked) {
      const { r, q } = await row(c);
      r.liquid = r.liquid.add(q);
      r.locked = (r.locked ?? Dec.ZERO).add(q);
    }
    for (const d of dels.delegation_responses ?? []) {
      const { r, q } = await row(d.balance);
      r.staked = r.staked.add(q);
    }
    for (const u of unb.unbonding_responses ?? []) {
      for (const e of u.entries) {
        const { r, q } = await row({ denom: this.chain.nativeDenom, amount: e.balance });
        r.unbonding = r.unbonding.add(q);
        (r.entries ??= []).push({ quantity: q.toString(), until: e.completion_time ?? null });
      }
    }
    for (const c of rew.total ?? []) {
      // Les rewards non réclamés sont des décimaux ("123.45…") : on tronque.
      const { r, q } = await row({ denom: c.denom, amount: c.amount.split(".")[0] ?? "0" });
      r.pending = r.pending.add(q);
    }
    return [...rows.entries()].map(([denom, r]) => ({
      denom,
      assetId: r.assetId,
      liquid: r.liquid.toString(),
      staked: r.staked.toString(),
      unbonding: r.unbonding.toString(),
      pendingRewards: r.pending.toString(),
      ...(r.entries?.length ? { unbondingEntries: r.entries } : {}),
      ...(r.locked?.isPos() ? { locked: r.locked.toString() } : {}),
    }));
  }

  private smart = (contract: string, msg: unknown) => new CosmwasmVaultClient(this.fetchFn, [...(this.ordinaryEndpoints ?? this.endpoints)].slice(0, 5)).smart(contract, msg);

  /** Note de la dernière lecture : engagement non relu, dernier montant connu gardé. */
  private bondNote: string | undefined;
  /** Montants bloqués lus (denom → unités), zéros compris : gardés pour la synchro suivante. */
  bonds: Record<string, string> | undefined;

  /** Contrats des tokens Moonkitt cités par ces transactions (denom → contrats). Rien n'est demandé sinon. Illisible : erreur. */
  private async moonkittContracts(denoms: Iterable<string>, raw: readonly TxResponse[]): Promise<Map<string, MoonkittToken>> {
    const factories = new Set([...denoms].map((d) => moonkittDenom(d)?.factory).filter((x): x is string => !!x));
    // abonnement ou prime : des ATOM seulement, aucun token cité — c'est le contrat appelé qui le dit
    const cites = this.network === "cosmoshub" && raw.some((t) => (t.tx?.body?.messages ?? []).some((m) => /MsgExec(uteContract)?$/.test(m["@type"]) && /"(fund_subscription|set_subscription|compound)":/.test(JSON.stringify(m))));
    if (cites) factories.add(MOONKITT_FACTORIES[0]!);
    const out = new Map<string, MoonkittToken>(), need = [...denoms].filter((d) => moonkittDenom(d));
    for (const f of factories) for (const t of await moonkittTokens(this.smart, f, need.filter((d) => moonkittDenom(d)!.factory === f)).catch((e: Error) => { throw new ConnectorError(e.message, true); })) out.set(t.denom, t);
    return out;
  }

  /**
   * Tokens Moonkitt bloqués dans l'engagement de leur créateur, déblocage en cours compris. Demandé seulement pour les tokens
   * vus sur CE wallet. Illisible : le dernier montant connu est gardé et c'est dit ; s'il vient de changer, ou s'il n'a jamais
   * été lu, la synchro échoue — un solde incomplet passerait pour une sortie.
   */
  private async moonkittBonds(address: string, seen: Iterable<string>, last: Readonly<Record<string, string>> = {}, moved: ReadonlySet<string> = new Set()): Promise<Coin[]> {
    this.bonds = undefined; this.bondNote = undefined;
    const mine = [...new Set(seen)].filter((d) => moonkittDenom(d));
    if (this.network !== "cosmoshub" || !mine.length) return [];
    const out = await mapLimit(mine, 5, async (denom): Promise<Coin> => {
      try {
        const t = (await moonkittTokens(this.smart, moonkittDenom(denom)!.factory, [denom])).find((x) => x.denom === denom);
        // retiré du registre (token fermé : l'engagement revient à son créateur)
        if (!t && (moved.has(denom) || !Number(last[denom] ?? 0))) return { denom, amount: "0" };
        if (!t) throw new Error("token absent du registre");
        if (!t.econ) return { denom, amount: "0" };
        const r = await this.smart(t.econ, { bond: { address } });
        if (!r.ok) throw new Error(r.error.slice(0, 80));
        const units = await bondedUnits(r.data, async () => {
          const [e, b] = await Promise.all([this.smart(t.econ!, { economics: {} }), this.get<{ balances?: Coin[] }>(`/cosmos/bank/v1beta1/balances/${t.econ}?pagination.limit=500`)]);
          const total = e.ok ? (e.data as { commitment?: { bond_units?: unknown } } | null)?.commitment?.bond_units : null;
          return typeof total === "string" && /^\d+$/.test(total) && b.balances ? { stock: BigInt(b.balances.find((c) => c.denom === denom)?.amount ?? "0"), total: BigInt(total) } : null;
        });
        if (units === null) throw new Error("réponse inattendue");
        return { denom, amount: units.toString() };
      } catch (e) {
        if (last[denom] === undefined || moved.has(denom)) throw new ConnectorError(`Engagement Moonkitt illisible (${(e as Error).message})`, true);
        this.bondNote = "engagement Moonkitt non relu : dernier montant connu gardé";
        return { denom, amount: last[denom]! };
      }
    });
    this.bonds = Object.fromEntries(out.map((c) => [c.denom, c.amount]));
    return out.filter((c) => c.amount !== "0");
  }

  /** Transactions précises, relues avec les règles actuelles. Introuvable sur ces serveurs : absente du résultat. */
  async readHashes(hashes: readonly string[], ctx: SyncContext): Promise<Transaction[]> {
    const raw = (await mapLimit([...hashes], 3, async (h) => (await this.get<{ tx_response?: TxResponse & { tx?: unknown }; tx?: unknown }>(`/cosmos/tx/v1beta1/txs/${h}`, ctx.signal, 1).catch(() => null))?.tx_response ?? null)).filter((t): t is TxResponse => !!t?.txhash && !!t.events);
    const saved = this.ignoredDenoms;
    try { return (await this.parseRaw(raw, ctx)).transactions; } finally { this.ignoredDenoms = saved; }
  }

  // ─────────────────────────── Transactions ──────────────────────────────

  /**
   * Récupère les transactions plus récentes que `sinceHeight`, par pages
   * décroissantes : on s'arrête dès qu'on atteint la hauteur déjà connue
   * (synchronisation incrémentale).
   */
  async fetchTxs(address: string, sinceHeight: number, ctx?: Pick<SyncContext, "signal" | "onProgress" | "deepBudgetMs">, deepFrom?: number, gaps: [number, number][] = []): Promise<TxResponse[]> {
    const queries = [`message.sender='${address}'`, `transfer.recipient='${address}'`];
    const byHash = new Map<string, TxResponse>();
    this.deepStop = null;
    this.readTop = new Map();
    this.lastLatest = new Map();
    this.readAll = new Set();
    this.gaps = [];
    this.undecodable = [];
    this.deadline = Date.now() + (ctx?.deepBudgetMs ?? DEEP_BUDGET_MS);
    // première lecture (curseur à 0) ou lecture « patiente » : pas de limite sur les nouveautés
    this.recentDeadline = this.patient || !sinceHeight ? Number.POSITIVE_INFINITY : Date.now() + this.recentBudgetMs;
    this.budgetCut = false;
    // Un serveur en retard ne peut pas faire passer une réponse vide pour la tête de chaîne.
    // Les deux recherches visent au moins la même hauteur observée sur les nœuds ordinaires.
    this.targetHead = Math.max(sinceHeight, ...await Promise.all((this.ordinaryEndpoints ?? []).filter(b => !this.archiveEndpoints?.has(b)).slice(0, 2).map(async b => (await latestHeight(this.fetchFn, b)) ?? 0)));
    // les deux recherches (envoyées, reçues) sont indépendantes : menées en parallèle
    const reads = await Promise.allSettled(queries.map((q) => this.readQuery(q, address, sinceHeight, byHash, ctx, deepFrom)));
    const failed = reads.find(r => r.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
    if (ctx?.signal?.aborted) throw new ConnectorError("lecture annulée", true);
    // tranches sautées lors des lectures précédentes : nouvel essai sur l'archive
    for (const [lo, hi] of gaps) {
      for (const q of queries) {
        let recovered = false, left = hi;
        for (const [i, base] of this.endpoints.entries()) {
          if ((i > 0 && !this.archiveEndpoints?.has(base)) || isClosed(base)) continue;
          try {
            const stop = await this.readWindows(q, "anciennes", lo, byHash, ctx, i, left);
            if (stop === null) { recovered = true; break; }
            left = stop;
          } catch (e) { if (ctx?.signal?.aborted) throw e; if (e instanceof WindowError) left = Math.min(left, e.reached); }
        }
        if (!recovered) this.addGap(lo, left);
      }
    }
    return [...byHash.values()].sort((a, b) => Number(a.height) - Number(b.height));
  }

  /** « Blocs récents » (que tout serveur a encore) : même durée sur chaque chaîne, quel que soit le rythme des blocs. */
  private get recentBlocks() { return Math.round(RECENT_BLOCKS * 6 / (this.chain.blockSeconds ?? 6)); }

  /** Bloc où la lecture de l'historique ancien s'est arrêtée (à reprendre), ou null. */
  deepStop: number | null = null;
  /** Première lecture du wallet : insister sur l'archive (voir SyncContext.patientDeep). */
  patient = false;
  /** Pause entre deux essais sur l'archive (×1, ×2, ×3, ×4) ; quasi nulle sous le lanceur de tests de Node. */
  patienceMs = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.NODE_TEST_CONTEXT ? 5 : 15000;
  /**
   * Dernier bloc jusqu'où les blocs RÉCENTS (au-dessus du curseur) ont été lus en entier, pour
   * chacune des deux recherches (envoyées, reçues). Le curseur avance jusque-là même sans aucune
   * transaction trouvée : avant, une adresse sans transaction ordinaire sur la chaîne (ex. dYdX, où
   * tout passe par le compte de trading) gardait le curseur à 0 et relisait TOUTE la chaîne à
   * chaque synchro (5 à 6 minutes).
   */
  /** Recherches lues en entier sur un serveur dont la tête est illisible. */
  private readAll = new Set<string>();
  private targetHead = 0;
  private readTop = new Map<string, number>();
  private lastLatest = new Map<string, number>();
  /** Blocs contenant une transaction que l'archive ne sait plus décoder (sautés). */
  undecodable: number[] = [];
  /** Tranches sautées (illisibles sur l'archive), à réessayer plus tard. */
  gaps: [number, number][] = [];
  private deadline = Number.POSITIVE_INFINITY;
  private recentDeadline = Number.POSITIVE_INFINITY;
  /** Temps de lecture des nouveautés par synchro ordinaire (modifiable dans les tests). */
  recentBudgetMs = RECENT_BUDGET_MS;
  /** Lecture des nouveautés arrêtée par la limite de temps (la suite est notée en « trou »). */
  budgetCut = false;

  private addGap(lo: number, hi: number) {
    if (!this.gaps.some(([a, b]) => a <= lo && b >= hi)) this.gaps.push([lo, hi]);
  }

  private async readQuery(q: string, address: string, sinceHeight: number, byHash: Map<string, TxResponse>, ctx?: Pick<SyncContext, "signal" | "onProgress">, deepFrom?: number): Promise<void> {
    void address;
    {
      const kind = q.startsWith("message") ? "envoyées" : "reçues";
      // 1) PAR TRANCHES DE BLOCS (« les transactions entre les blocs A et B ») : chaque requête ne
      // charge que sa tranche. Sans borne basse, le nœud charge TOUT l'historique de l'adresse avant
      // de trier : sur un nœud d'archive, ça dépasse son délai (erreur 500).
      if (!this.heightQueryUnsupported) {
        try {
          // les nouveautés (au-dessus du curseur), puis l'historique ancien resté à lire
          await this.readSegment(q, kind, null, sinceHeight + 1, byHash, ctx);
          if (deepFrom && deepFrom > 1) {
            ctx?.onProgress?.(`${this.chain.displayName} : reprise de l'historique ancien (avant le bloc ${deepFrom.toLocaleString("fr-FR")})`);
            await this.readSegment(q, kind, deepFrom, 1, byHash, ctx);
          }
          return;
        } catch (e) {
          if (ctx?.signal?.aborted || (e instanceof ConnectorError && e.message.includes("annulée"))) throw e;
          // requête refusée comme mal formée (HTTP 400/501) : nœud trop ancien pour la recherche par
          // hauteur. Un 403 / 404 / 429 ne dit rien de tel (serveur fermé, limite de débit…).
          if (e instanceof ConnectorError && !e.retryable && /HTTP (400|501)/.test(e.message)) this.heightQueryUnsupported = true;
          // le nœud sait chercher par hauteur, mais aucun serveur n'a répondu : la lecture « par pages »
          // n'y arriverait pas mieux (sur le Cosmos Hub elle finit toujours en erreur 500) — échec
          // franc, rien n'est remplacé, nouvel essai à la prochaine synchro
          // (panne ou délai dépassé ; un refus 4xx ou une réponse inattendue laisse essayer l'ancien format)
          else if (!(e instanceof ConnectorError) || e.retryable) throw e;
        }
      }
      // Hauteur du dernier bloc illisible, ou SDK ancien : du plus récent au plus ancien, sans bornes. Chaque lecture
      // reste sur UN serveur (pages cohérentes) ; s'il échoue, le suivant recommence. Sans tête vérifiable ni fin
      // atteinte, le curseur reste inchangé.
      let last: unknown = null;
      for (const base of [...this.endpoints.filter((b) => !isClosed(b)), ...this.endpoints.filter(isClosed)].slice(0, 4)) {
        try {
          const legacyHead = await latestHeight(this.fetchFn, base);
          let complete = false, lossy = false, below = Number.POSITIVE_INFINITY;
          const seen = new Set<string>();
          for (let page = 1; page <= this.maxPages; page++) {
            ctx?.onProgress?.(`${this.chain.displayName} : transactions ${kind}, page ${page}`);
            const byHeight = !this.heightQueryUnsupported;
            const query = byHeight && Number.isFinite(below) ? `${q} AND tx.height<=${below}` : q;
            const txs = rowsOf(await this.searchTxs(base, query, byHeight ? 1 : page, ctx?.signal));
            let reachedKnown = false, added = 0, minH = Number.POSITIVE_INFINITY;
            for (const t of txs) {
              const h = Number(t.height);
              if (!t.txhash || !Number.isSafeInteger(h)) throw new ConnectorError("index de transactions : réponse incohérente", false);
              minH = Math.min(minH, h);
              if (seen.has(t.txhash)) continue;
              seen.add(t.txhash); added++;
              if (!deepFrom && !this.gaps.length && h <= sinceHeight) { reachedKnown = true; continue; }
              byHash.set(t.txhash, t);
            }
            if (reachedKnown || txs.length < this.pageSize) { complete = !lossy; break; }
            // page pleine sans rien de neuf : bloc de plus de 100 transactions, ou serveur qui ignore le filtre
            if (!added) { lossy = true; if (!byHeight || minH > below) break; }
            const next = added ? minH : minH - 1;
            if (byHeight && next >= below) break;
            below = next;
            await sleep(byHeight ? 250 : 60);
          }
          if (complete && legacyHead && legacyHead >= this.targetHead - HEAD_LAG) this.readTop.set(q, legacyHead);
          else if (complete && !legacyHead) this.readAll.add(q); // tout est lu, mais jusqu'où ? le curseur ne bouge pas
          else if (deepFrom) this.deepStop = Math.max(this.deepStop ?? 0, deepFrom);
          return;
        } catch (e) { if (ctx?.signal?.aborted) throw e; last = e; }
      }
      throw last ?? new ConnectorError("aucun serveur n'a répondu", true);
    }
  }

  /**
   * Lit une plage de blocs (de `top`, ou du dernier bloc, jusqu'à `floor`) en restant sur le
   * serveur retenu (le plus profond). S'il cesse de répondre en route :
   *  - dans les blocs récents, un autre serveur REPREND là où il s'est arrêté (tous les ont) ;
   *  - dans l'historique ancien, on s'arrête et on retient le bloc atteint (`deepStop`) : la
   *    prochaine synchro reprendra de là sur l'archive. Avant, un serveur ordinaire prenait le
   *    relais, répondait « rien » (il n'a plus ces blocs)… et la lecture passait pour complète :
   *    l'historique s'arrêtait en 2025 au lieu de 2022.
   */
  private async readSegment(q: string, kind: string, top: number | null, floor: number, byHash: Map<string, TxResponse>, ctx?: Pick<SyncContext, "signal" | "onProgress">): Promise<void> {
    // le serveur le plus profond (classement) d'abord ; les suivants ne lisent que les blocs récents
    // un serveur dont la recherche est fermée ne prend pas une des 4 places : avant, quatre refus suffisaient à faire
    // échouer l'historique alors que les serveurs suivants répondaient
    const open = this.endpoints.map((_, i) => i).filter(i => !isClosed(this.endpoints[i]!));
    let order = open.length ? open : this.endpoints.map((_, i) => i);
    // nouveautés : les serveurs ordinaires d'abord (l'archive ne prend qu'une demande par seconde) ; chacun doit PROUVER
    // qu'il garde les blocs depuis le curseur, sinon la suite est lue sur le suivant, puis sur l'archive
    if (top === null && floor > 1 && order.some((i) => SPAN_LIMIT.has(this.endpoints[i]!))) order = [...order.filter((i) => !SPAN_LIMIT.has(this.endpoints[i]!)).slice(0, 3), ...order.filter((i) => SPAN_LIMIT.has(this.endpoints[i]!)), ...order.filter((i) => !SPAN_LIMIT.has(this.endpoints[i]!)).slice(3)];
    let places = 0, tried = 0;
    // étape terminée (temps imparti) : ce n'est pas une panne de l'archive — ni attente ni autre serveur, on enregistre
    const timeUp = () => Date.now() > this.deadline;
    const stopAt = (h: number) => {
      // nouveautés (au-dessus du curseur) : seule la plage non lue est à reprendre, jamais tout l'ancien historique
      if (top === null && floor > 1) { this.addGap(floor, h); return; }
      this.deepStop = Math.max(this.deepStop ?? 0, h);
      ctx?.onProgress?.(timeUp() ? `${this.chain.displayName} : historique lu jusqu'au bloc ${h.toLocaleString("fr-FR")}, enregistrement…` : `${this.chain.displayName} : le serveur d'archive ne répond plus vers le bloc ${h.toLocaleString("fr-FR")} — la suite de l'historique sera lue à la prochaine synchro`);
    };
    let hi = top, last: unknown, refused = 0, useless = 0, short: number | null = null;
    for (const [k, i] of order.entries()) {
      const archive = !!this.archiveEndpoints?.has(this.endpoints[i]!);
      if (places >= 4 && !archive) continue;
      places++; tried++;
      try {
        // un serveur précédent qui a refusé ou échoué d'emblée (rien lu) ne compte pas : le suivant devient
        // le principal et lit tout l'historique (avant : il ne lisait que les blocs récents)
        // archives connues : aucun serveur ordinaire ne lit l'ancien historique, même en tête (archive écartée après une
        // panne) — il répondrait « rien » et l'historique passerait pour complet
        const recentOnly = this.archiveEndpoints?.size ? !this.archiveEndpoints.has(this.endpoints[i]!) : k > useless;
        let stop = await this.readWindows(q, kind, floor, byHash, ctx, i, hi, recentOnly);
        // première lecture : l'archive a calé dans l'ancien historique → on insiste (4 essais, pauses de 15 s à 1 min).
        // Jamais sur un serveur de secours (qui ne lit que les blocs récents) : relancé sur l'ancien historique,
        // il répondait « rien » faute d'avoir ces blocs, et l'historique passait pour complet (archives en panne).
        for (let n = 1; stop !== null && !timeUp() && this.patient && !recentOnly && n <= 4 && !ctx?.signal?.aborted; n++) {
          ctx?.onProgress?.(`${this.chain.displayName} : le serveur d'archive peine vers le bloc ${stop.toLocaleString("fr-FR")}, nouvel essai dans ${Math.round(this.patienceMs * n / 1000)} s (${n}/4)…`);
          await sleep(this.patienceMs * n);
          try { stop = await this.readWindows(q, kind, floor, byHash, ctx, i, stop, false); } catch (e2) { if (ctx?.signal?.aborted) throw e2; if (!(e2 instanceof WindowError)) break; stop = e2.reached; }
        }
        if (stop !== null && !timeUp() && order.slice(k + 1).some(j => this.archiveEndpoints?.has(this.endpoints[j]!))) { hi = stop; continue; }
        if (stop !== null) stopAt(stop);
        // nouveautés lues jusqu'au dernier bloc (l'ancien historique éventuellement resté à lire est
        // repris plus tard depuis `deepStop`)
        if (top === null && this.lastLatest.has(q)) this.readTop.set(q, Math.max(this.readTop.get(q) ?? 0, this.lastLatest.get(q)!));
        return;
      } catch (e) {
        if (ctx?.signal?.aborted || (e instanceof ConnectorError && e.message.includes("annulée"))) throw e;
        last = e;
        if (e instanceof ShortIndex) { hi = e.reached; short = e.reached; continue; }
        if (e instanceof WindowError) {
          // recherche fermée d'emblée : ce serveur n'a rien lu, il ne compte pas et ne déplace pas la plage
          if (e.message.includes(SEARCH_CLOSED) && e.reached >= Math.min(hi ?? e.latest, e.latest)) { useless++; places--; continue; }
          // refus net (403/404 : recherche désactivée) sans rien lire : ce serveur ne compte pas. Une
          // panne passagère (503, délai) garde le suivant en lecture récente : un serveur élagué
          // répondrait « rien » sur l'ancien historique, qui serait cru complet
          if (e.reached >= (hi ?? e.latest) && /HTTP 4\d\d/.test(e.message)) useless++;
          hi = e.reached;
          // historique ancien : seule l'archive l'a — première lecture : on insiste ; sinon on s'arrête là,
          // reprise à la prochaine synchro
          if (e.latest - e.reached > this.recentBlocks) {
            if (order.slice(k + 1).some(j => this.archiveEndpoints?.has(this.endpoints[j]!))) continue;
            let reached = e.reached;
            for (let n = 1; !timeUp() && this.patient && k === 0 && n <= 4 && !ctx?.signal?.aborted; n++) {
              ctx?.onProgress?.(`${this.chain.displayName} : le serveur d'archive ne répond plus vers le bloc ${reached.toLocaleString("fr-FR")}, nouvel essai dans ${Math.round(this.patienceMs * n / 1000)} s (${n}/4)…`);
              await sleep(this.patienceMs * n);
              try {
                const s2 = await this.readWindows(q, kind, floor, byHash, ctx, i, reached, false);
                if (s2 === null) { if (top === null && this.lastLatest.has(q)) this.readTop.set(q, Math.max(this.readTop.get(q) ?? 0, this.lastLatest.get(q)!)); return; }
                reached = s2;
              } catch (e2) { if (ctx?.signal?.aborted) throw e2; if (e2 instanceof WindowError) reached = e2.reached; }
            }
            stopAt(reached);
            if (top === null && this.lastLatest.has(q)) this.readTop.set(q, this.lastLatest.get(q)!);
            return;
          }
        } else if (e instanceof ConnectorError && !e.retryable && /HTTP (400|501)/.test(e.message)) { refused++; useless++; }
        // (requête refusée comme mal formée par CE serveur : le suivant est essayé ; avant, un seul
        // serveur trop ancien faisait passer toute la chaîne en lecture « par pages », qui échoue)
      }
    }
    // tous refusent la recherche par hauteur : la chaîne ne la connaît pas (ancien format, par pages)
    if (refused && refused === tried) throw last;
    // blocs récents lus, mais aucun serveur ne prouve garder la suite : le reste est noté, jamais cru vide
    if (short !== null && hi !== null) {
      stopAt(hi);
      if (top === null && this.lastLatest.has(q)) this.readTop.set(q, Math.max(this.readTop.get(q) ?? 0, this.lastLatest.get(q)!));
      return;
    }
    throw last ?? new ConnectorError("aucun serveur n'a répondu", true);
  }

  /**
   * Lecture par tranches de blocs, du plus récent au plus ancien. Tranche vide : la suivante est
   * deux fois plus grande (8 M blocs au plus) ; tranche trop lourde (délai dépassé, erreur 500) :
   * quatre fois plus petite, puis nouvel essai après une pause ; tranche pleine (100 transactions) :
   * on continue dans la même tranche sous le bloc le plus bas vu. En cas d'échec définitif :
   * `WindowError` avec le bloc atteint.
   */
  private async readWindows(q: string, kind: string, floor0: number, byHash: Map<string, TxResponse>, ctx?: Pick<SyncContext, "signal" | "onProgress">, at = 0, top: number | null = null, recentOnly = false): Promise<number | null> {
    const base = this.endpoints[at]!;
    // Limite de débit (HTTP 429) : on ATTEND puis on redemande la même tranche, en ralentissant
    // (archive publique : 2 requêtes/s par recherche au plus — serveurs offerts par des bénévoles, vite saturés)
    let pace = (this.archiveEndpoints?.has(base) || (ARCHIVE_REST[this.chain.network] ?? []).includes(base)) ? 500 : 250;
    const one = async <T>(path: string, retries = 1): Promise<T> => {
      for (let wait = 0; ; wait++) {
        await myTurn(base);
        try { return await fetchJson<T>(this.fetchFn, [base], path, { signal: ctx?.signal, retries: SPAN_LIMIT.has(base) ? 0 : retries, timeoutMs: 25000, noBreaker: true }); }
        catch (e) {
          if (e instanceof ConnectorError && e.message.includes(SEARCH_CLOSED)) CLOSED_AT.set(base, Date.now());
          const turn = /HTTP 429/.test((e as Error).message) ? TURNS.get(base) : undefined;
          if (turn) turn.gap = Math.min(TURN_GAP_MAX_MS, Math.max(turn.gap, 100) * 1.5);
          if (!(e instanceof ConnectorError && /HTTP 429/.test(e.message)) || wait >= 8 || ctx?.signal?.aborted) throw e;
          pace = Math.min(4000, pace * 2);
          ctx?.onProgress?.(`${this.chain.displayName} : le serveur demande de ralentir, pause…`);
          await sleep(Math.min(30000, 2000 * 2 ** wait));
        }
      }
    };
    const latest = Number((await one<{ block?: { header?: { height?: string } } }>("/cosmos/base/tendermint/v1beta1/blocks/latest", 2)).block?.header?.height);
    if (!(latest > 0)) throw new ConnectorError("hauteur du dernier bloc illisible", false);
    // quelques blocs d'écart entre serveurs sont normaux (le curseur ne dépasse jamais la tête de CE serveur) ;
    // un serveur arrêté depuis longtemps, lui, ferait passer « rien de neuf » pour vrai
    if (top === null && latest < this.targetHead - HEAD_LAG) throw new ConnectorError("serveur en retard sur la tête observée", true);
    if (top !== null && latest < top) {
      if (top - latest > HEAD_LAG) throw new ConnectorError("serveur en retard sur la plage demandée", true);
      this.addGap(latest + 1, top);
    }
    if (top === null) {
      this.lastLatest.set(q, latest);
    }
    // serveur de secours (pas le plus profond) : seulement les blocs récents, qu'il a forcément ;
    // plus bas, il répondrait « rien » faute de les avoir — la suite reste à lire sur l'archive
    let floor = recentOnly ? Math.max(1, floor0, latest - this.recentBlocks) : Math.max(1, floor0);
    let hi = Math.min(top ?? latest, latest);
    const hiStart = hi;
    // archive à petites tranches : l'ancien historique s'arrête à la création du compte (des années vides en moins)
    if (floor === 1 && SPAN_LIMIT.has(base) && hi > SPAN_LIMIT.get(base)! * 4) {
      const address = /'([^']+)'/.exec(q)?.[1];
      if (address) ctx?.onProgress?.(`${this.chain.displayName} : recherche de la création du compte…`);
      floor = Math.min(hi, Math.max(ARCHIVE_START[base] ?? 1, address ? await this.bornAfter(base, address, latest, ctx?.signal) : 1));
    }
    // serveur ordinaire : son index descend-il vraiment jusque-là ? Sinon il est lu jusqu'où il va, et le reste ailleurs.
    let short = false;
    const want = floor0 > 1 ? floor0 : floor;
    if (want > 1 && !this.archiveEndpoints?.has(base) && !(ARCHIVE_REST[this.chain.network] ?? []).includes(base)) {
      const from = await this.indexStart(base, want, latest, one);
      if (from !== null) { floor = Math.max(want, from); short = from > want; }
      // pas de preuve possible : l'archive qui suit lira
      else if (top === null && this.endpoints.some((b) => b !== base && SPAN_LIMIT.has(b) && this.archiveEndpoints?.has(b))) throw new ShortIndex("index non vérifiable", hiStart, latest);
    }
    let w = floor > 1 ? Math.max(WINDOW_MIN, Math.min(WINDOW_START, hi - floor + 1)) : WINDOW_START;
    let failures = 0;
    let skipped = 0, inARow = 0;
    const mine: [number, number][] = [];
    for (let n = 0; n < 6000 && hi >= floor; n++) {
      // historique ancien : temps limité par synchro, la suite à la prochaine (rien n'est perdu)
      if (latest - hi > this.recentBlocks && Date.now() > this.deadline) return hi;
      // synchro ordinaire trop longue : ce qui reste entre `floor` et `hi` est noté et lu la prochaine fois
      if (!recentOnly && latest - hi <= this.recentBlocks && Date.now() > this.recentDeadline) {
        this.addGap(floor, hi);
        if (!this.budgetCut) ctx?.onProgress?.(`${this.chain.displayName} : serveurs lents — la suite des nouveautés sera lue à la prochaine synchro`);
        this.budgetCut = true;
        return null;
      }
      w = Math.min(w, SPAN_LIMIT.get(base) ?? w);
      const lo = Math.max(floor, hi - w + 1);
      ctx?.onProgress?.(`${this.chain.displayName} : transactions ${kind}, blocs ${lo.toLocaleString("fr-FR")} → ${hi.toLocaleString("fr-FR")}`);
      const query = `${q} AND tx.height>=${lo} AND tx.height<=${hi}`;
      let txs: TxResponse[];
      try {
        const response = await one<{ tx_responses?: TxResponse[] }>(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(query)}&order_by=ORDER_BY_DESC&page=1&limit=${this.pageSize}`);
        txs = rowsOf(response);
        if (txs.some(t => !t.txhash || !Number.isSafeInteger(Number(t.height)) || Number(t.height) < lo || Number(t.height) > hi)) throw new ConnectorError("index de transactions : plage incohérente", false);
        failures = 0; inARow = 0;
        if (w < WINDOW_MIN) w = Math.min(WINDOW_MIN, w * 4); // après une tranche fine réussie : on réélargit
      } catch (e) {
        if (ctx?.signal?.aborted) throw e;
        // « 10 000 blocs au plus par recherche » : retenu pour ce serveur, même plage redemandée en plus petit
        const span = e instanceof ConnectorError && e.message.includes(SPAN_LIMITED) ? Number(/(\d+)$/.exec(e.message)?.[1]) : 0;
        if (span > 0 && span < w) { SPAN_LIMIT.set(base, span); continue; }
        if (e instanceof ConnectorError && !e.retryable && /HTTP (400|501)/.test(e.message)) throw e;
        // une transaction de la tranche est indéchiffrable pour ce nœud (type de message retiré) : on
        // resserre la tranche jusqu'au bloc fautif, on saute ce seul bloc et on continue en dessous
        if (e instanceof ConnectorError && e.message.includes(UNDECODABLE) && this.undecodable.length < 300) {
          if (w > 1) { w = Math.max(1, Math.floor(w / 4)); continue; }
          this.undecodable.push(hi);
          ctx?.onProgress?.(`${this.chain.displayName} : bloc ${hi.toLocaleString("fr-FR")} illisible sur ce serveur (ancien type de transaction), sauté`);
          hi -= 1; w = 64; failures = 0;
          continue;
        }
        // refus du serveur (403, 404…) : inutile d'insister, un autre serveur reprend d'ici
        if (e instanceof ConnectorError && !e.retryable && !/HTTP 5\d\d/.test(e.message)) throw new WindowError(e.message, hi, latest);
        if (w > WINDOW_MIN) { w = Math.max(WINDOW_MIN, Math.floor(w / 4)); continue; }
        // même une petite tranche échoue : le serveur peine (archive chargée) — pause, tranche plus fine
        if (++failures > 4) {
          // historique ancien : cette tranche-là est illisible (l'archive bute toujours au même endroit) —
          // on la saute, on la retient pour un nouvel essai plus tard, et on continue plus bas
          // trois tranches illisibles d'affilée : ce n'est plus un endroit abîmé, l'archive est en panne —
          // arrêt (la reprise se fera depuis la première d'entre elles)
          if (inARow >= 2) {
            // on reprendra depuis la première de ces tranches : elles ne comptent plus comme trous (seulement les
            // nôtres : la liste est partagée avec l'autre recherche, menée en parallèle)
            const row = mine.slice(-inARow);
            this.gaps = this.gaps.filter((g) => !row.includes(g));
            throw new WindowError((e as Error).message, row[0]?.[1] ?? hi, latest);
          }
          if (latest - hi > this.recentBlocks && w <= WINDOW_TINY && skipped < MAX_GAPS) {
            const gap: [number, number] = [lo, hi];
            if (!this.gaps.some(([a, b]) => a <= lo && b >= hi)) this.gaps.push(gap);
            mine.push(gap);
            inARow++;
            skipped++;
            ctx?.onProgress?.(`${this.chain.displayName} : blocs ${lo.toLocaleString("fr-FR")} → ${hi.toLocaleString("fr-FR")} illisibles pour l'instant, réessayés plus tard`);
            hi = lo - 1; failures = 0; w = WINDOW_TINY;
            continue;
          }
          throw new WindowError((e as Error).message, hi, latest);
        }
        w = Math.max(WINDOW_TINY, Math.floor(w / 2));
        await sleep((this.patienceMs < 1000 ? 2 : 2500) * failures);
        continue;
      }
      let minH = Number.POSITIVE_INFINITY;
      for (const t of txs) {
        const h = Number(t.height);
        minH = Math.min(minH, h);
        if (h < floor) continue;
        if (!byHash.has(t.txhash)) byHash.set(t.txhash, t);
      }
      if (txs.length >= this.pageSize) {
        // tranche pleine : la suite est sous le bloc le plus bas vu, dans la même tranche
        // Un bloc peut contenir plus d'une page ; le hash déjà vu par l'autre recherche
        // ne prouve pas que cette recherche a fini le bloc.
        if (minH === hi) {
          const seen = new Set(txs.map(t => t.txhash));
          let finished = false;
          try {
            for (let page = 2; page <= this.maxPages; page++) {
              await sleep(pace);
              const single = `${q} AND tx.height>=${hi} AND tx.height<=${hi}`;
              const r = await one<{ tx_responses?: TxResponse[] }>(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(single)}&order_by=ORDER_BY_DESC&page=${page}&limit=${this.pageSize}`);
              if (!Array.isArray(r.tx_responses) || r.tx_responses.some(t => !t.txhash || Number(t.height) !== hi || seen.has(t.txhash))) break;
              for (const t of r.tx_responses) { seen.add(t.txhash); byHash.set(t.txhash, t); }
              if (r.tx_responses.length < this.pageSize) { finished = true; break; }
            }
          } catch (e) { if (ctx?.signal?.aborted) throw e; }
          if (!finished) this.addGap(hi, hi);
          hi--;
        } else hi = minH;
      } else {
        hi = lo - 1;
        if (!txs.length) w = Math.min(WINDOW_MAX, w * 2);
      }
      if (!SPAN_LIMIT.has(base)) await sleep(pace); // 4 requêtes/s au plus (moins si le serveur a demandé de ralentir)
    }
    if (hi >= floor) return hi; // limite de fenêtres atteinte, jamais « complet »
    if (short) throw new ShortIndex("index trop court", Math.min(hiStart, floor - 1), latest);
    return recentOnly && floor > Math.max(1, floor0) ? Math.min(hiStart, floor - 1) : null;
  }

  private births = new Map<string, Promise<number>>();
  /**
   * Bloc avant lequel le compte n'existait pas encore : aucune opération possible en dessous (un compte naît à sa première
   * réception). L'archive garde l'état ancien : « ce compte existe-t-il au bloc N ? », par moitiés. Réponse douteuse : 1.
   */
  private bornAfter(base: string, address: string, latest: number, signal?: AbortSignal): Promise<number> {
    const key = `${base}|${address}`, hit = this.births.get(key);
    if (hit) return hit;
    const exists = async (height: number): Promise<boolean> => {
      for (let n = 0; ; n++) {
        if (signal?.aborted) throw new ConnectorError("lecture annulée", true);
        await myTurn(base);
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
        try {
          const r = await this.fetchFn(`${base}/cosmos/auth/v1beta1/accounts/${address}`, { signal: ctrl.signal, headers: { "x-cosmos-block-height": String(height) } });
          if (r.ok && ((await r.json()) as { account?: unknown }).account) return true;
          if (r.status === 404 && /account .* not found/i.test(await r.text())) return false;
          if (r.status !== 429 || n >= 5) throw new ConnectorError(`HTTP ${r.status}`, false);
        } finally { clearTimeout(timer); }
        await sleep(inTests ? 1 : 3000 * (n + 1));
      }
    };
    const job = (async () => {
      let lo = ARCHIVE_START[base] ?? 1, hi = latest - 20;
      if (!await exists(hi)) return 1; // jamais vu : on ne conclut pas
      if (await exists(lo + 10)) return lo;
      while (hi - lo > 20_000) { const mid = Math.floor((lo + hi) / 2); if (await exists(mid)) hi = mid; else lo = mid; }
      return lo;
    })().catch(() => { this.births.delete(key); return 1; });
    this.births.set(key, job);
    return job;
  }

  private starts = new Map<string, Promise<number | null>>();
  /**
   * Premier bloc que l'index d'un serveur ordinaire couvre vraiment, à partir de `floor`. Un serveur élagué répond « rien »
   * sous son plus ancien bloc, sans le dire (fin 2026, certains ne gardent que 8 jours). Preuve : on cherche n'importe
   * quelle transaction juste après `floor` ; aucune, alors qu'il en montre près de la tête → il ne l'a pas. Chaîne trop
   * calme ou serveur en erreur : rien n'est conclu (null).
   */
  private indexStart(base: string, floor: number, latest: number, one: <T>(path: string, retries?: number) => Promise<T>): Promise<number | null> {
    const key = `${base}|${floor}`, hit = this.starts.get(key);
    if (hit) return hit;
    const some = async (at: number, span: number) => rowsOf(await one<{ tx_responses?: TxResponse[] }>(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`tx.height>=${at} AND tx.height<=${Math.min(latest, at + span - 1)}`)}&order_by=ORDER_BY_DESC&page=1&limit=1`, 0)).length > 0;
    const job = (async () => {
      if (await some(floor, 20)) return floor;
      if (!await some(Math.max(floor, latest - 40), 20)) return null; // chaîne calme : pas de preuve possible
      const covered = async (at: number) => await some(at, 20) || await some(at, 200);
      if (await covered(floor)) return floor;
      for (const days of [120, 90, 60, 42, 28, 21, 14, 7, 3, 1]) {
        const at = latest - Math.round(days * 86400 / (this.chain.blockSeconds ?? 6));
        if (at > floor && await covered(at)) return at;
      }
      return latest + 1;
    })().catch(() => null);
    this.starts.set(key, job);
    return job;
  }

  private async searchTxs(base: string, query: string, page: number, signal?: AbortSignal): Promise<{ tx_responses?: TxResponse[] }> {
    const q = encodeURIComponent(query);
    const common = `order_by=ORDER_BY_DESC&page=${page}&limit=${this.pageSize}`;
    try {
      // Cosmos SDK ≥ 0.50
      return await fetchJson(this.fetchFn, [base], `/cosmos/tx/v1beta1/txs?query=${q}&${common}`, { signal, retries: 4 });
    } catch (e) {
      if (e instanceof ConnectorError && e.message.includes("annulée")) throw e;
      // Cosmos SDK < 0.50
      return await fetchJson(this.fetchFn, [base], `/cosmos/tx/v1beta1/txs?events=${q}&${common}`, { signal });
    }
  }

  /** dYdX : USDC du sous-compte de trading principal (0), lus sur la chaîne (module subaccounts). */
  private async dydxChainUsdc(address: string, signal?: AbortSignal): Promise<Dec | null> {
    const r = await this.get<{ subaccount?: { asset_positions?: { asset_id?: number; quantums?: string }[] } }>(`/dydxprotocol/subaccounts/subaccount/${address}/0`, signal, 1);
    const q = r.subaccount?.asset_positions?.find((p) => (p.asset_id ?? 0) === 0)?.quantums;
    return q ? Dec.from(q).div("1000000") : null; // USDC : 6 décimales (« quantums »)
  }

  /**
   * Archives en panne : ce que les serveurs ordinaires gardent ENCORE, lu en plus. Un serveur élagué répond
   * « rien » sous ses blocs les plus anciens, sans le dire : le résultat n'est donc jamais une preuve d'historique
   * complet. L'appelant s'en sert seulement pour AJOUTER ce qui manque : ni suppression, ni curseur, ni reprise.
   */
  async readKept(ctx: SyncContext, bases: readonly string[], budgetMs = KEPT_BUDGET_MS): Promise<{ transactions: Transaction[]; oldest?: string }> {
    const saved = this.endpoints, byHash = new Map<string, TxResponse>();
    this.recentDeadline = Number.POSITIVE_INFINITY;
    this.deadline = Date.now() + budgetMs;
    this.gaps = []; this.undecodable = [];
    try {
      this.endpoints = [...bases];
      for (const i of bases.keys()) {
        if (Date.now() > this.deadline) break;
        // les deux recherches (envoyées, reçues) ; un refus n'empêche ni l'autre recherche ni le serveur suivant
        await Promise.allSettled([[`message.sender='${ctx.address}'`, "envoyées"], [`transfer.recipient='${ctx.address}'`, "reçues"]].map(([q, kind]) => this.readWindows(q!, kind!, 1, byHash, ctx, i)));
        if (ctx.signal?.aborted) throw new ConnectorError("lecture annulée", true);
      }
    } finally { this.endpoints = saved; this.gaps = []; }
    const raw = [...byHash.values()].sort((a, b) => Number(a.height) - Number(b.height));
    return { transactions: (await this.parseRaw(raw, ctx)).transactions, oldest: raw[0]?.timestamp };
  }

  /** Transactions brutes → opérations d'Orbit (tokens identifiés, spam écarté). */
  private async parseRaw(raw: readonly TxResponse[], ctx: SyncContext): Promise<{ transactions: Transaction[]; unknown: Set<string>; acted: Set<string> }> {
    // Dénominations qui TE concernent : seulement les montants reçus ou dépensés
    // par ton adresse (un airdrop groupé cite des milliers d'autres tokens/adresses).
    const me = ctx.address;
    const mine = new Set<string>();     // tous les tokens entrés/sortis de ton adresse
    const acted = new Set<string>();    // tokens que tu as toi-même utilisés (dépensés, ou reçus lors d'une opération que tu as faite)
    for (const t of raw) {
      const recv: string[] = [];
      let spentSomething = false;
      for (const e of decodeEvents(t.events)) {
        for (const a of e.attrs) {
          if (e.type === "coin_received" && a.receiver === me) for (const c of parseCoins(a.amount ?? "")) (mine.add(c.denom), recv.push(c.denom));
          if (e.type === "coin_spent" && a.spender === me) for (const c of parseCoins(a.amount ?? "")) (mine.add(c.denom), acted.add(c.denom), (spentSomething = true));
        }
      }
      if (spentSomething) recv.forEach((d) => acted.add(d)); // ex. parts de vault reçues contre ton dépôt
    }
    // Tokens de tiers reçus sans aucune action de ta part : ignorés (sauf si demandé)
    const isThirdParty = (d: string) => d.startsWith("factory/") || d.startsWith("cw20:");
    // … sauf un token DÉJÀ connu (déjà identifié pour toi : tu le détiens ou l'as utilisé, ex. hATOM
    // revenu d'un échange Skip dans une transaction signée par le relayeur) — avant, ces arrivées
    // disparaissaient lors des synchros suivantes
    const known = await this.cache();
    const ignored = new Set([...mine].filter((d) => isThirdParty(d) && !acted.has(d) && !known.has(d) && !LEGIT_FACTORY.test(d) && !ctx.trackUnsolicited));
    this.ignoredDenoms = ignored;
    const denoms = new Set([...mine].filter((d) => !ignored.has(d)));
    const resolved = new Map<string, DenomInfo | null>();
    // Identification en parallèle (6 à la fois) : les spams multiplient les dénominations
    let done = 0;
    await mapLimit([...denoms], 6, async (d) => {
      resolved.set(d, await this.resolveDenom(d).catch(orRecord("connector.ts:464", null)));
      ctx.onProgress?.(`Identification des tokens ${++done}/${denoms.size}`);
    });

    const moonkitt = await this.moonkittContracts(denoms, raw);
    const transactions: Transaction[] = [];
    const unknown = new Set<string>();
    for (const t of raw) {
      const p = parseCosmosTx(t, {
        network: this.network,
        walletId: ctx.walletId,
        address: ctx.address,
        currency: ctx.currency,
        ownedAccounts: ctx.ownedAddresses,
        moonkitt,
        resolveDenom: (d) => resolved.get(d) ?? BASE_DENOMS[d] ?? null,
      });
      // les transactions qui ne portent QUE sur des tokens ignorés (spam) ne sont pas gardées
      transactions.push(...p.transactions.filter((x) => !(x.asset.startsWith("unknown:") && ignored.has(x.asset.slice(8)))));
      p.unknownDenoms.filter((d) => !ignored.has(d)).forEach((d) => unknown.add(d));
    }
    return { transactions, unknown, acted };
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    const since = ctx.cursor ? Number(ctx.cursor) : 0;
    // Certains nœuds publics (souvent Injective) refusent la recherche de
    // transactions : on garde quand même les soldes, qui eux répondent.
    let raw: TxResponse[] = [];
    let historyError: string | undefined;
    let partialError: string | undefined;
    let fullHistory = false;
    this.patient = !!ctx.patientDeep;
    try {
      // Injective : historique complet sur l'indexeur officiel (les nœuds publics n'en gardent que quelques
      // semaines) ; indexeur injoignable → lecture habituelle sur les nœuds, en secours
      const viaExplorer = this.chain.network === "injective"
        ? await readInjectiveHistory(this.fetchFn, ctx.address, since, { signal: ctx.signal, onProgress: ctx.onProgress }).catch((e) => {
          if (ctx.signal?.aborted) throw e;
          ctx.onProgress?.(`Injective : indexeur officiel injoignable (${(e as Error).message}), lecture sur les nœuds…`);
          return null;
        })
        : null;
      if (viaExplorer) {
        this.deepStop = null;
        this.readTop = new Map();
        this.gaps = [];
        this.undecodable = [];
        raw = viaExplorer;
        fullHistory = true;
      } else raw = await this.fetchTxs(ctx.address, since, ctx, since ? ctx.deepFrom : undefined, since ? ctx.gaps : []);
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      historyError = (e as Error).message;
      ctx.onProgress?.(`${this.chain.displayName} : historique indisponible, lecture des soldes…`);
    }

    const { transactions, unknown, acted } = await this.parseRaw(raw, ctx);
    ctx.onProgress?.(`${this.chain.displayName} : lecture des soldes…`);
    const balances = await this.getBalances(ctx.address, { trackUnsolicited: ctx.trackUnsolicited, acted, moonkitt: ctx.moonkitt });
    if (this.bondNote) partialError = this.bondNote;
    const maxHeight = raw.reduce((m, t) => Math.max(m, Number(t.height)), since);
    // Historique en échec : on ne fait pas avancer le curseur (nouvel essai la prochaine fois)
    // dYdX : comptes de trading (sous-comptes) lus via l'indexer public
    if (this.chain.network === "dydx") {
      // dépôts / retraits entre l'adresse et ses propres sous-comptes : internes, pas des envois
      const internal = new Set(raw.filter((t) => (t.tx?.body?.messages ?? []).some((m: { "@type"?: string }) => DYDX_INTERNAL_MSGS.test(m["@type"] ?? ""))).map((t) => t.txhash));
      for (let i = transactions.length - 1; i >= 0; i--) {
        const t = transactions[i]!;
        if ((t.type === "TRANSFER_OUT" || t.type === "TRANSFER_IN") && t.externalId && [...internal].some((h) => t.externalId!.startsWith(h))) transactions.splice(i, 1);
      }
      try {
        ctx.onProgress?.("dYdX : lecture des comptes de trading…");
        const dx = await readDydx(this.fetchFn, ctx.address, ctx.walletId, ctx.currency, { history: ctx.perpHistory !== false, since: ctx.perpSince ?? null, signal: ctx.signal });
        transactions.push(...dx.transactions);
        for (const b of dx.balances) {
          const same = balances.find((x) => x.assetId === b.assetId);
          if (same) same.liquid = Dec.from(same.liquid).add(b.liquid).toString();
          else balances.push(b);
        }
      } catch (e) {
        if (ctx.signal?.aborted) throw e;
        // indexer injoignable ou géobloqué : l'historique de la chaîne reste valable (progression
        // enregistrée, pas de relecture complète à chaque synchro). Valeur du compte de trading lue
        // sur la chaîne elle-même (USDC du sous-compte principal), qui n'est pas géobloquée.
        const geo = /HTTP 403/.test((e as Error).message);
        const usdc = await this.dydxChainUsdc(ctx.address, ctx.signal).catch(() => null);
        if (usdc && usdc.gt("0.005")) {
          const same = balances.find((x) => x.assetId === "usdc");
          if (same) same.liquid = Dec.from(same.liquid).add(usdc).toString();
          else balances.push({ denom: "dydx-subaccounts-usdc", assetId: "usdc", liquid: usdc.toString(), staked: "0", unbonding: "0", pendingRewards: "0" });
        }
        partialError = geo
          ? `dYdX bloque l'accès à son service de comptes de trading depuis ce pays (géoblocage) : USDC du compte de trading lus sur la chaîne${usdc ? "" : " (illisibles)"}, résultat de trading non suivi`
          : `comptes de trading dYdX indisponibles pour le moment (${(e as Error).message})${usdc ? " : USDC du compte lus sur la chaîne" : ""}`;
      }
    }
    // Nolus : leases (positions à effet de levier) — le token acheté et la dette, lease par lease
    let nolusLeases: NolusLease[] | undefined;
    if (this.chain.network === "nolus") {
      try {
        nolusLeases = await readNolusLeases(this.fetchFn, ctx.address, this.ordinaryEndpoints ?? this.endpoints, ctx.signal);
        const sum = new Map<string, Dec>();
        for (const l of nolusLeases) {
          if (l.status !== "open" || !l.live) continue;
          const held = l.short ? l.downPayment.asset : l.asset; // position courte : le dépôt est en stablecoin
          const k1 = leaseAssetId(held), k2 = debtAssetId(l.live.debtAsset);
          sum.set(k1, (sum.get(k1) ?? Dec.ZERO).add(l.live.quantity));
          sum.set(k2, (sum.get(k2) ?? Dec.ZERO).add(l.live.debt));
        }
        for (const [assetId, q] of sum) if (q.isPos()) balances.push({ denom: assetId, assetId, liquid: q.toString(), staked: "0", unbonding: "0", pendingRewards: "0" });
      } catch (e) {
        if (ctx.signal?.aborted) throw e;
        partialError = `positions « lease » de Nolus indisponibles pour le moment (${(e as Error).message}) : solde et historique lus normalement`;
      }
    }
    const oldestSeen = raw.reduce<string | undefined>((m, t) => { const d = t.timestamp ? new Date(t.timestamp).toISOString() : undefined; return d && (!m || d < m) ? d : m; }, undefined);
    // historique ancien : bloc où reprendre (null = complet) ; inchangé si l'historique a échoué
    const deepFrom = historyError ? (ctx.deepFrom ?? undefined) : this.deepStop;
    const gaps = historyError ? ctx.gaps : this.gaps;
    // curseur : la plus haute des deux — dernière transaction trouvée, ou dernier bloc lu en entier
    // par LES DEUX recherches (envoyées et reçues)
    const tops = [...this.readTop.values()];
    const readUpTo = this.readTop.size === 2 ? Math.min(...tops) : 0;
    // Une transaction trouvée dans une seule recherche ne prouve rien sur l'autre.
    const cursorHeight = fullHistory ? Math.max(since, maxHeight) : Math.max(since, readUpTo);
    if (!historyError && !fullHistory && !readUpTo && !this.readAll.size) historyError = "Couverture de l'index non vérifiée : curseur conservé.";
    return { transactions, balances, cursor: historyError ? ctx.cursor : String(cursorHeight), unknownDenoms: [...unknown], historyError, partialError, oldestSeen, deepFrom, gaps, nolusLeases, ...(fullHistory ? { fullHistory } : {}) };
  }
}

/**
 * Dénomination de base → actif, symbole, décimales.
 * Les métadonnées on-chain priment ; sinon conventions Cosmos :
 *  - préfixe « u » = 6 décimales (uatom), « a » = 18 (aevmos, adydx), « inj » = 18 ;
 *  - tokens de staking liquide Stride : « st » + denom sous-jacent
 *    (stuluna → stLUNA, 6 déc. ; stinj → stINJ, 18 déc. ; staevmos → stEVMOS, 18 déc.).
 */
/**
 * Adresses IBC officielles des tokens les plus courants, par chaîne : reconnus sans avoir à
 * remonter leur route (qui peut échouer quand un nœud ne répond pas).
 */
export const CANONICAL_IBC: Record<string, Record<string, DenomInfo>> = {
  cosmoshub: {
    // USDC natif de Noble (canal Hub channel-536)
    "ibc/F663521BF1836B00F5F177680F74BFB9A8B5654A694D0D2BC249E03CF2509013": { assetId: "usdc", exponent: 6, symbol: "USDC", uncertain: false },
    // OSMO d'Osmosis (canal Hub channel-141)
    "ibc/14F9BC3E44B8A9C1BE1FB08980FAB87034C9905EF17CF2F5008FC085218811CC": { assetId: "osmo", exponent: 6, symbol: "OSMO", uncertain: false },
  },
  neutron: {
    // USDC natif de Noble (canal Neutron channel-30)
    "ibc/B559A80D62249C8AA07A380E2A2BEA6E5CA9A6F079C912C3A9E9B494105E4F81": { assetId: "usdc", exponent: 6, symbol: "USDC", uncertain: false },
  },
  osmosis: {
    // USDC natif de Noble (canal Osmosis channel-750)
    "ibc/498A0751C798A0D9A389AA3691123DADA57DAA4FE165D5C75894505B876BA6E4": { assetId: "usdc", exponent: 6, symbol: "USDC", uncertain: false },
    // ATOM du Cosmos Hub (canal Osmosis channel-0)
    "ibc/27394FB092D2ECCD56123C74F36E4C1F926001CEADA9CA97EA622B25F41E5EB2": { assetId: "atom", exponent: 6, symbol: "ATOM", uncertain: false },
  },
};

/** Identifiants des vrais tokens connus (natifs des chaînes du registre, et grands tokens). */
const KNOWN_IDS = new Set([...Object.values(BASE_DENOMS).map((b) => b.assetId), "usdc", "usdt", "eth", "weth", "btc", "wbtc", "dai", "steth"]);

/**
 * Token inconnu qui porte le nom d'un vrai (« usdc », « uatom »…) sans en être un : rangé à
 * part (jamais fusionné avec le vrai, jamais valorisé à son cours).
 */
function impostor(info: DenomInfo, base: string, channels: string[]): DenomInfo {
  if (!KNOWN_IDS.has(info.assetId)) return info;
  return { ...info, assetId: `fake:${info.assetId}:${(channels.join("-") || base).replace(/channel-/g, "c").slice(0, 40)}`, symbol: `${info.assetId.toUpperCase()}?`, fakeReason: `porte le nom de ${info.assetId.toUpperCase()} mais n'est pas le vrai token` };
}

export function baseInfo(base: string, meta: { symbol: string; exponent: number } | null): DenomInfo {
  const st = /^st((?:u|a)[a-z]{2,}|inj)$/.exec(base);
  if (st) {
    const under = st[1]!;
    const id = "st" + guessAssetId(under);
    return { assetId: id, exponent: meta?.exponent ?? guessExponent(under), symbol: "st" + guessAssetId(under).toUpperCase(), uncertain: !meta };
  }
  const id = guessAssetId(base);
  return { assetId: id, exponent: meta?.exponent ?? guessExponent(base), symbol: meta?.symbol?.toUpperCase() ?? id.toUpperCase(), uncertain: !meta };
}

/**
 * Actions de délégation tokenisées du Cosmos Hub (module LSM) :
 * « cosmosvaloper1…/123 » = des ATOM stakés chez ce validateur, transformés en
 * token (staking liquide). 1 action ≈ 1 ATOM, 6 décimales.
 */
export function lsmInfo(denom: string): DenomInfo | null {
  return /^cosmosvaloper1[02-9ac-hj-np-z]{38,}\/\d+$/.test(denom) ? { assetId: "atom", exponent: 6, symbol: "ATOM", uncertain: false } : null;
}

/** Exécute `fn` sur chaque élément avec au plus `limit` appels simultanés. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]!);
    }
  });
  await Promise.all(workers);
  return out;
}

function guessAssetId(base: string): string {
  // uatom → atom, aevmos → evmos, factory/…/xyz → xyz
  const last = base.split("/").pop()!;
  return last.replace(/^u(?=[a-z]{3,})/, "").replace(/^a(?=[a-z]{4,})/, "").toLowerCase();
}
function guessExponent(base: string): number {
  if (base === "inj" || base === "wei") return 18; // Injective, EVM
  if (/^a[a-z]/.test(base)) return 18; // atto (Evmos, dYdX, Dymension…)
  return 6;
}

/**
 * Décimales connues de tokens factory dont les métadonnées manquent souvent : les « alloyed »
 * d'Osmosis (allETH 18, allBTC 8, allSOL 9…). Sans elles, 0,027 allETH s'affichait 27 milliards.
 */
export function knownFactoryExponent(denom: string): number | null {
  const m = /\/alloyed\/all([a-z]+)$/i.exec(denom);
  if (!m) return null;
  return ({ eth: 18, btc: 8, sol: 9, usdc: 6, usdt: 6, trx: 6, ton: 9, op: 18, arb: 18, link: 18, pepe: 18, dot: 10, shib: 18, dog: 5, bnb: 18, avax: 18, near: 24, sui: 9 } as Record<string, number>)[m[1]!.toLowerCase()] ?? null;
}

/**
 * Tokens factory reconnus (jamais du spam) : hATOM, le staking liquide d'ATOM de Hydro, souvent reçu
 * en retour d'un échange Skip dans une transaction signée par le relayeur (donc « sans action » de toi).
 */
export const LEGIT_FACTORY = { test: (denom: string) => !!lstOfDenom(denom) };
