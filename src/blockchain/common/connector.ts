import type { Transaction } from "../../domain/types";

/**
 * Abstraction commune à tous les réseaux. Un connecteur :
 *  - ne manipule QUE des adresses publiques (jamais de seed / clé privée) ;
 *  - reçoit `fetch` en injection (plugin HTTP Tauri dans l'app, mock en test) ;
 *  - produit des transactions NORMALISÉES ; il ne calcule jamais de P&L.
 */
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface OnChainBalance {
  /** Dénomination native (uatom, ibc/…, sats…) */
  denom: string;
  assetId: string | null;
  /** Quantités en unités d'affichage (ATOM, pas uatom). */
  liquid: string;
  staked: string;
  unbonding: string;
  pendingRewards: string;
  /** Déstakings en cours : quantité et date de retour (fin de la période de déblocage) */
  unbondingEntries?: { quantity: string; until: string | null }[];
  /** Part de `liquid` bloquée ailleurs mais toujours détenue (engagement du créateur d'un token Moonkitt). */
  locked?: string;
  /** Informations sur le token (ERC-20 : nom, décimales, logo, prix USD, spam) */
  meta?: {
    symbol: string;
    name: string;
    decimals: number;
    contract: string | null;
    coingeckoId: string | null;
    logo: string | null;
    usdRate: string | null;
    /** Cours fixé en un autre token (alpha d'un sous-réseau Bittensor, en TAO) : suit le cours de celui-ci. */
    peg?: { asset: string; rate: string } | null;
    spam: boolean;
  };
}

export interface SyncContext {
  walletId: string;
  address: string;
  /** Curseur renvoyé par la sync précédente (hauteur de bloc, txid…). */
  cursor: string | null;
  /** Adresses détenues par l'utilisateur (tous réseaux) → transferts internes. */
  ownedAddresses: ReadonlyMap<string, string>; // adresse exacte → walletId
  currency: Transaction["currency"];
  onProgress?: (msg: string) => void;
  signal?: AbortSignal;
  /** Relire tout l'historique de trading (dYdX…) ; sinon seulement la valeur du compte. Défaut : oui. */
  perpHistory?: boolean;
  /** dYdX : date du dernier résultat de trading déjà enregistré (lecture incrémentale) */
  perpSince?: string | null;
  /**
   * Suivre aussi les tokens de tiers (factory, CW20) reçus sans aucune action
   * de ta part — airdrops non sollicités, presque toujours du spam. Défaut : non.
   */
  trackUnsolicited?: boolean;
  /**
   * Historique ancien encore à lire : la lecture précédente s'est arrêtée à ce bloc (serveur
   * d'archive qui ne répondait plus). On reprend de là vers le passé, en plus des nouveautés.
   */
  deepFrom?: number;
  /** temps accordé à l'historique ancien pour cette synchro (ms) ; 3 min par défaut */
  deepBudgetMs?: number;
  /**
   * Première lecture d'un wallet (ou relecture complète) : l'ancien historique n'existe que sur l'archive —
   * on insiste (nouveaux essais espacés) avant de reporter la suite à la synchro suivante.
   */
  patientDeep?: boolean;
  /** Étape suivante de la même synchro (Solana) : les listes de comptes déjà obtenues ne sont pas redemandées. */
  nextStep?: boolean;
  /** Transactions déjà enregistrées pour ce wallet (Solana, reprise de comptes pas listés). */
  known?: ReadonlySet<string>;
  /** Tranches de blocs que l'archive a refusées lors des lectures précédentes : réessayées. */
  gaps?: [number, number][];
  /** EVM : tokens déjà connus sur ce wallet, relus un par un sur la blockchain quand leur liste est illisible. */
  heldTokens?: readonly { assetId: string; contract: string; decimals: number; symbol: string }[];
  /** Tokens Moonkitt de CE wallet : vus dans son historique, et derniers montants bloqués connus (denom → quantité brute). */
  moonkitt?: { seen: readonly string[]; locked: Readonly<Record<string, string>> };
}

export interface SyncResult {
  /** Historique complet lu sur un indexeur (Injective : explorer officiel), pas sur des nœuds élagués */
  fullHistory?: boolean;
  /** Adresses d'un compte par clé (xpub…) : retenues comme adresses à toi pour reconnaître les transferts internes */
  ownedAddresses?: string[];
  transactions: Transaction[];
  balances: OnChainBalance[];
  cursor: string | null;
  /** Dénominations non reconnues : prix impossible tant qu'elles ne sont pas mappées. */
  unknownDenoms: string[];
  /** Historique indisponible (les soldes, eux, ont été lus) */
  historyError?: string;
  /** Ne pas remplacer un solde déjà connu par une lecture partielle. */
  balancesIncomplete?: boolean;
  /** Lecture partielle : seuls ces tokens gardent leur solde précédent, les autres soldes lus sont bons. */
  keepAssets?: string[];
  /** Lecture partielle : tokens dont le solde a bien été lu (même à zéro) ; tous les autres gardent leur solde précédent. */
  readAssets?: string[];
  /** Staking illisible cette fois : l'interface dit « pas encore lu », jamais « 0 staké ». */
  stakeUnread?: boolean;
  /** Staking trouvé en partie : affiché s'il dépasse ce qui était connu, avec l'avertissement. */
  stakePart?: boolean;
  /** Source annexe indisponible (ex. comptes de trading dYdX) : l'historique de la chaîne, lui, est
   *  complet — la progression est enregistrée, seule cette partie manque (signalée). */
  partialError?: string;
  /** Date de la plus ancienne transaction renvoyée par le serveur (même écartée comme spam) : début de la période encore couverte */
  oldestSeen?: string;
  /**
   * Historique ancien incomplet : la lecture s'est arrêtée à ce bloc (à reprendre à la prochaine
   * synchro, `SyncContext.deepFrom`) ; null = tout l'historique demandé a été lu.
   */
  deepFrom?: number | null;
  /** Tranches de blocs [début, fin] encore illisibles (sautées, à réessayer) ; [] = aucune. */
  gaps?: [number, number][];
  /** Tokens rencontrés dans l'historique (même ceux qui ne sont plus détenus) : fiche et prix */
  tokens?: { assetId: string; symbol: string; name: string; decimals: number; contract: string }[];
  /** Cours lus sur la blockchain à la date d'une opération (alpha Bittensor, en TAO) : convertis ensuite en euros. */
  rates?: { assetId: string; timestamp: string; of: string; rate: string }[];
  /** Récompenses déjà gagnées, pas encore inscrites (le mois en cours) : quantité par token. */
  accrued?: Record<string, string>;
  /** Nolus : toutes les positions « lease » de l'adresse (ouvertes et fermées) */
  nolusLeases?: import("../cosmos/nolus").NolusLease[];
}

export interface BlockchainConnector {
  readonly network: string;
  validateAddress(address: string): boolean;
  getBalances(address: string): Promise<OnChainBalance[]>;
  sync(ctx: SyncContext): Promise<SyncResult>;
}

/** Marqueur d'erreur : une transaction de la plage demandée est indéchiffrable pour ce nœud. */
export const UNDECODABLE = "transaction indéchiffrable par ce nœud";

export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** Recherche d'historique limitée à N blocs par demande (ex. « B-A <= 10000 ») : N, sinon null. */
export const spanLimitOf = (body: string): number | null => { const n = Number(/B\s*-\s*A\s*<=?\s*(\d{2,8})\b/.exec(body)?.[1]); return n > 0 ? n : null; };
/** Serveur qui répond aux soldes mais plus à la recherche d'historique (PublicNode, CryptoCrew… fin 2026). */
export const searchClosed = (body: string) => /specify tx\.height with strict equality|tx search is disabled|transaction indexing is disabled/i.test(body);
/** Étiquettes d'erreur de `fetchJson` pour ces deux cas. */
export const SPAN_LIMITED = "tranche limitée à", SEARCH_CLOSED = "recherche d'historique fermée";

/** fetch JSON avec timeout, retry exponentiel et bascule d'endpoint. */
/**
 * Disjoncteur : un serveur qui ne répond pas 3 fois de suite (injoignable, délai dépassé) est mis
 * de côté 5 minutes ; les requêtes vont directement vers les autres. Avant, chaque
 * requête le retentait plusieurs fois avec des attentes — une chaîne en panne pouvait
 * coûter une minute de synchro. S'il ne reste que des serveurs mis de côté, on essaie quand même.
 */
const tripped = new Map<string, { fails: number; until: number }>();
const BREAK_AFTER = 3, BREAK_MS = 5 * 60_000;
function healthyFirst(endpoints: readonly string[]): string[] {
  const now = Date.now();
  const ok = endpoints.filter((b) => (tripped.get(b)?.until ?? 0) <= now);
  return ok.length ? ok : [...endpoints];
}
function noteFailure(base: string) {
  const t = tripped.get(base) ?? { fails: 0, until: 0 };
  t.fails++;
  if (t.fails >= BREAK_AFTER) { t.until = Date.now() + BREAK_MS; t.fails = 0; }
  tripped.set(base, t);
}
/** Pour les tests : remet tous les serveurs en service. */
export function resetCircuitBreaker() {
  tripped.clear();
}

export async function fetchJson<T>(
  fetchFn: FetchFn,
  endpoints: readonly string[],
  path: string,
  opts: { retries?: number; timeoutMs?: number; signal?: AbortSignal; noBreaker?: boolean } = {},
): Promise<T> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  const tried = healthyFirst(endpoints);
  // tous mis de côté : on les essaie quand même (avant, la boucle sortait aussitôt sans
  // aucune requête et l'erreur affichée était « undefined »)
  const allTripped = tried.every((b) => (tripped.get(b)?.until ?? 0) > Date.now());
  for (const base of tried) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      // mis de côté pendant la boucle : on passe au suivant, s'il en reste un en service
      if (!allTripped && (tripped.get(base)?.until ?? 0) > Date.now() && endpoints.length > 1) break;
      if (opts.signal?.aborted) throw new ConnectorError("Synchronisation annulée", false);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20000);
      try {
        const res = await fetchFn(base.replace(/\/$/, "") + path, { signal: ctrl.signal });
        // 501 « non implémenté » : ce serveur ne connaît pas cette route, réessayer ne sert à rien
        if (res.status === 501) throw new ConnectorError(`HTTP 501 sur ${path}`, false);
        if (res.status >= 500 && res.status !== 503) {
          // transaction que ce nœud ne sait plus décoder (type de message retiré du Cosmos SDK, ex.
          // MsgWithdrawAllTokenizeShareRecordReward) : erreur permanente, inutile de réessayer
          const body = await res.text().catch(() => "");
          if (/unable to resolve type URL/i.test(body)) throw new ConnectorError(`HTTP ${res.status} · ${UNDECODABLE}`, false);
          if (searchClosed(body)) throw new ConnectorError(`HTTP 403 · ${SEARCH_CLOSED}`, false);
        }
        if (res.status === 429 || res.status >= 500) throw new ConnectorError(`HTTP ${res.status}`, true);
        if (!res.ok) {
          const body = path.includes("/txs?") ? await res.text().catch(() => "") : "", span = spanLimitOf(body);
          if (span) throw new ConnectorError(`HTTP ${res.status} · ${SPAN_LIMITED} ${span}`, false);
          if (searchClosed(body)) throw new ConnectorError(`HTTP 403 · ${SEARCH_CLOSED}`, false);
          throw new ConnectorError(`HTTP ${res.status} sur ${path}`, false);
        }
        tripped.delete(base); // il répond : compteur remis à zéro
        return (await res.json()) as T;
      } catch (e) {
        lastErr = e;
        if (e instanceof ConnectorError && !e.retryable) break; // endpoint suivant
        // seul un serveur qui NE RÉPOND PAS (injoignable, délai dépassé) est mis de côté : un
        // serveur qui répond par une erreur peut très bien servir d'autres requêtes (soldes…)
        if (!(e instanceof ConnectorError) && !opts.noBreaker) noteFailure(base);
        // « trop de requêtes » : le serveur limite le débit, on attend nettement plus longtemps
        const throttled = e instanceof ConnectorError && e.message === "HTTP 429";
        await sleep((throttled ? 1500 : 400) * 2 ** attempt * retryDelayScale);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new ConnectorError(lastErr === undefined ? "aucun serveur n'a répondu" : String(lastErr), true);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Attente entre deux essais (1 = normal). Réduite à 0 uniquement par les tests. */
let retryDelayScale = 1;
/** Attente entre deux demandes ; supprimée dans les tests par `setRetryDelayScale(0)`. */
export const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms * retryDelayScale));
export function setRetryDelayScale(scale: number): void {
  retryDelayScale = scale;
}
