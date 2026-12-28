import { searchClosed, spanLimitOf, type FetchFn } from "../common/connector";

/**
 * NŒUDS COSMOS — trouver ceux qui gardent le plus d'historique, et vérifier
 * les données auprès d'une seconde source indépendante. Aucune clé, aucun
 * service tiers : uniquement des nœuds publics (registre Cosmos officiel).
 *
 * Conçu pour ne jamais ralentir la synchro :
 *   - le classement est calculé une fois puis mémorisé (7 jours) ;
 *   - toutes les sondes partent en parallèle, avec un délai court ;
 *   - la vérification ne porte que sur les soldes et les transactions récentes.
 */

export interface NodeProbe {
  base: string;
  ok: boolean;
  /** date de la plus ancienne transaction de l'adresse que ce nœud connaît */
  oldest: string | null;
  ms: number;
  /** Pourquoi ce serveur n'a pas servi (affiché dans les Réglages) */
  error?: string;
}

export interface NodeRanking {
  at: number;
  /** méthode de sondage utilisée (RANK_VERSION) */
  v?: number;
  /** du meilleur au moins bon */
  endpoints: string[];
  probes: NodeProbe[];
}

export const RANK_TTL_MS = 7 * 86400000;
/** Version de la méthode de sondage : un classement plus ancien est refait (2 : sondage par tranches de blocs). */
export const RANK_VERSION = 5; // 5 : refus de recherche et tranches limitées reconnus (fin 2026)
const PROBE_TIMEOUT_MS = 6000;
const host = (u: string) => {
  try { return new URL(u).host; } catch { return u; }
};

function withTimeout(fetchFn: FetchFn, url: string, ms: number): Promise<Response> {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const t = setTimeout(() => ctl?.abort(), ms);
  return fetchFn(url, ctl ? { signal: ctl.signal } : undefined).finally(() => clearTimeout(t));
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]!); }
  }));
  return out;
}

/** Nœuds REST publics déclarés dans le registre officiel des chaînes Cosmos. */
export async function registryRestEndpoints(fetchFn: FetchFn, registry: string): Promise<string[]> {
  try {
    const r = await withTimeout(fetchFn, `https://raw.githubusercontent.com/cosmos/chain-registry/master/${registry}/chain.json`, PROBE_TIMEOUT_MS);
    if (!r.ok) return [];
    const j = (await r.json()) as { apis?: { rest?: { address?: string }[] } };
    return [...new Set((j.apis?.rest ?? []).map((x) => (x.address ?? "").trim().replace(/\/+$/, "")).filter((u) => u.startsWith("https://")))];
  } catch {
    return [];
  }
}

/** Plus ancienne transaction envoyée par l'adresse, telle que la connaît ce nœud. */
export async function probeDepth(fetchFn: FetchFn, base: string, address: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<NodeProbe> {
  // Profondeur = la plus ancienne transaction connue de l'adresse, ENVOYÉE OU REÇUE :
  // une adresse qui stake avec REStake envoie très peu, mais reçoit tous les jours
  const [sent, received] = await Promise.all([
    probeOne(fetchFn, base, `message.sender='${address}'`, timeoutMs),
    probeOne(fetchFn, base, `transfer.recipient='${address}'`, timeoutMs),
  ]);
  const ok = sent.ok || received.ok;
  // il répond sans bornes, mais refuse la recherche par blocs (PublicNode, fin 2026) : inutilisable pour l'historique
  if (ok && !spanned.has(base)) {
    const top = await latestHeight(fetchFn, base, timeoutMs);
    const t = top ? await withTimeout(fetchFn, `${base}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`message.sender='${address}' AND tx.height>=${Math.max(1, top - 1000)} AND tx.height<=${top}`)}&order_by=1&limit=1&page=1`, timeoutMs).catch(() => null) : null;
    if (t && !t.ok && searchClosed(await t.text().catch(() => ""))) return { base, ok: false, oldest: null, ms: Math.max(sent.ms, received.ms), error: "recherche d'historique fermée sur ce serveur" };
  }
  const oldest = [sent.oldest, received.oldest].filter((x): x is string => !!x).sort()[0] ?? null;
  return { base, ok, oldest, ms: Math.max(sent.ms, received.ms), ...(ok ? {} : { error: sent.error ?? received.error }) };
}

/** Serveurs à tranches limitées, vus pendant le sondage. */
const spanned = new Set<string>();

async function probeOne(fetchFn: FetchFn, base: string, query: string, timeoutMs: number): Promise<NodeProbe> {
  const t0 = Date.now();
  const q = encodeURIComponent(query);
  // SDK ≥ 0.50 : « query= » ; versions antérieures : « events= »
  let error = "ne répond pas";
  for (const path of [`/cosmos/tx/v1beta1/txs?query=${q}&order_by=1&pagination.limit=1&limit=1&page=1`, `/cosmos/tx/v1beta1/txs?events=${q}&order_by=1&pagination.limit=1`]) {
    try {
      const r = await withTimeout(fetchFn, base + path, timeoutMs);
      if (!r.ok) {
        const body = r.status === 400 || r.status === 403 || r.status === 500 ? await r.text().catch(() => "") : "";
        // il ne répond qu'aux soldes : jamais retenu pour l'historique, et inutile de le sonder tranche par tranche
        if (searchClosed(body)) return { base, ok: false, oldest: null, ms: Date.now() - t0, error: "recherche d'historique fermée sur ce serveur" };
        // « 10 000 blocs au plus par recherche » : il sert, par petites tranches ; sa profondeur ne se mesure pas en une question
        const span = spanLimitOf(body);
        if (span) {
          spanned.add(base);
          const top = await latestHeight(fetchFn, base, timeoutMs);
          const t = top ? await withTimeout(fetchFn, `${base}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`${query} AND tx.height>=${Math.max(1, top - span + 1)} AND tx.height<=${top}`)}&order_by=1&limit=1&page=1`, timeoutMs) : null;
          return t?.ok || t?.status === 429 ? { base, ok: true, oldest: null, ms: Date.now() - t0 } : { base, ok: false, oldest: null, ms: Date.now() - t0, error: "ne répond pas" };
        }
        error = r.status === 429 ? "trop de requêtes (limite du serveur)" : r.status >= 500 ? `erreur du serveur (HTTP ${r.status})` : `requête refusée (HTTP ${r.status})`;
        continue;
      }
      const j = (await r.json()) as { tx_responses?: { timestamp?: string }[] };
      return { base, ok: true, oldest: j.tx_responses?.[0]?.timestamp ?? null, ms: Date.now() - t0 };
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      // dans un navigateur, une réponse non autorisée (CORS) et un serveur injoignable donnent la même erreur
      error = /abort|timeout/i.test(m) ? `pas de réponse en ${Math.round(timeoutMs / 1000)} s` : "pas de réponse exploitable (serveur trop lent ou en erreur, ou bloqué par le navigateur)";
    }
  }
  // Nœud d'archive : chercher dans TOUT l'historique dépasse souvent son délai (10 s par défaut :
  // il charge chaque transaction de l'adresse avant de trier). On cherche alors par TRANCHES
  // de blocs, du plus ancien au plus récent : chaque requête ne charge que sa tranche.
  const w = await probeWindowed(fetchFn, base, query, timeoutMs, t0);
  return w ?? { base, ok: false, oldest: null, ms: Date.now() - t0, error };
}

/** Hauteur du dernier bloc (null si illisible). */
export async function latestHeight(fetchFn: FetchFn, base: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<number | null> {
  try {
    const r = await withTimeout(fetchFn, `${base}/cosmos/base/tendermint/v1beta1/blocks/latest`, timeoutMs);
    if (!r.ok) return null;
    const h = Number(((await r.json()) as { block?: { header?: { height?: string } } }).block?.header?.height);
    return h > 0 ? h : null;
  } catch { return null; }
}

/** Taille des tranches de blocs : 2 M au départ, doublée quand une tranche est vide (8 M au plus). */
export const WINDOW_START = 2_000_000, WINDOW_MAX = 8_000_000, WINDOW_MIN = 20_000;

async function probeWindowed(fetchFn: FetchFn, base: string, query: string, timeoutMs: number, t0: number): Promise<NodeProbe | null> {
  const top = await latestHeight(fetchFn, base, timeoutMs);
  if (!top) return null;
  let lo = 1, w = WINDOW_START, answered = false;
  for (let n = 0; n < 40 && lo <= top; n++) {
    const hi = Math.min(top, lo + w - 1);
    const q = encodeURIComponent(`${query} AND tx.height>=${lo} AND tx.height<=${hi}`);
    try {
      const r = await withTimeout(fetchFn, `${base}/cosmos/tx/v1beta1/txs?query=${q}&order_by=1&limit=1&page=1`, timeoutMs * 2);
      if (!r.ok) throw new Error(String(r.status));
      answered = true;
      const first = ((await r.json()) as { tx_responses?: { timestamp?: string }[] }).tx_responses?.[0]?.timestamp;
      if (first) return { base, ok: true, oldest: first, ms: Date.now() - t0 };
      lo = hi + 1;
      w = Math.min(WINDOW_MAX, w * 2);
    } catch {
      if (w <= WINDOW_MIN * 4) return answered ? { base, ok: true, oldest: null, ms: Date.now() - t0 } : null;
      w = Math.floor(w / 4); // tranche trop lourde : plus petite
    }
  }
  return answered ? { base, ok: true, oldest: null, ms: Date.now() - t0 } : null;
}

/**
 * Classe les nœuds : d'abord ceux qui répondent, puis ceux qui remontent le
 * plus loin dans l'historique de l'adresse, puis les plus rapides.
 */
/** Délai de sondage d'un nœud d'archive : il fouille tout l'historique, il répond lentement. */
export const ARCHIVE_PROBE_TIMEOUT_MS = 20000;

export async function rankEndpoints(fetchFn: FetchFn, candidates: string[], address: string, now = Date.now(), archives: ReadonlySet<string> = new Set()): Promise<NodeRanking> {
  const uniq = [...new Map(candidates.map((u) => [host(u), u.replace(/\/+$/, "")])).values()];
  const probes = await mapLimit(uniq, 6, (b) => probeDepth(fetchFn, b, address, archives.has(b) ? ARCHIVE_PROBE_TIMEOUT_MS : PROBE_TIMEOUT_MS));
  const score = (p: NodeProbe) => (p.oldest ? Date.parse(p.oldest) : Number.MAX_SAFE_INTEGER);
  const sorted = [...probes].sort((a, b) => Number(b.ok) - Number(a.ok) || score(a) - score(b) || a.ms - b.ms);
  return { at: now, v: RANK_VERSION, endpoints: sorted.filter((p) => p.ok).map((p) => p.base).concat(sorted.filter((p) => !p.ok).map((p) => p.base)), probes: sorted };
}

export interface Verification {
  at: number;
  source: string | null;
  checked: number;
  mismatches: string[];
}

/**
 * Seconde source : les soldes et les transactions récentes lus sur le nœud
 * principal sont-ils confirmés par un nœud indépendant ? Un désaccord est
 * signalé, jamais tranché à la place de l'utilisateur.
 */
export async function crossVerify(fetchFn: FetchFn, primary: string, second: string | null, address: string, recentTxHashes: string[], now = Date.now()): Promise<Verification> {
  if (!second) return { at: now, source: null, checked: 0, mismatches: [] };
  const mismatches: string[] = [];
  let checked = 0;
  type Bal = { balances?: { denom: string; amount: string }[] };
  const balances = async (base: string) => {
    const r = await withTimeout(fetchFn, `${base}/cosmos/bank/v1beta1/balances/${address}?pagination.limit=500`, PROBE_TIMEOUT_MS);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return new Map(((await r.json()) as Bal).balances?.map((b) => [b.denom, b.amount]) ?? []);
  };
  try {
    let [a, b] = await Promise.all([balances(primary), balances(second)]);
    const differs = () => [...new Set([...a.keys(), ...b.keys()])].filter((d) => (a.get(d) ?? "0") !== (b.get(d) ?? "0"));
    // un bloc a pu passer entre les deux lectures : une seconde lecture avant de conclure
    if (differs().length) [a, b] = await Promise.all([balances(primary), balances(second)]);
    for (const d of differs()) mismatches.push(`solde ${d} : ${a.get(d) ?? "0"} ≠ ${b.get(d) ?? "0"}`);
    checked++;
  } catch {
    /* seconde source indisponible : pas de conclusion */
  }
  const verifyTx = async (hash: string) => {
    try {
      const [ra, rb] = await Promise.all([primary, second].map((base) => withTimeout(fetchFn, `${base}/cosmos/tx/v1beta1/txs/${hash}`, PROBE_TIMEOUT_MS)));
      if (!ra!.ok || !rb!.ok) return; // absente d'un nœud élagué : pas un désaccord
      const [ja, jb] = (await Promise.all([ra!.json(), rb!.json()])) as { tx_response?: { height?: string; code?: number } }[];
      checked++;
      if (ja?.tx_response?.height !== jb?.tx_response?.height || (ja?.tx_response?.code ?? 0) !== (jb?.tx_response?.code ?? 0)) mismatches.push(`transaction ${hash.slice(0, 10)}… : bloc ou résultat différent`);
    } catch {
      /* indisponible : pas de conclusion */
    }
  };
  await mapLimit(recentTxHashes.slice(0, 10), 4, verifyTx);
  return { at: now, source: host(second), checked, mismatches };
}

/** Le meilleur nœud d'un autre hébergeur que le principal (vraie seconde source). */
export function secondSource(endpoints: string[]): string | null {
  const first = endpoints[0];
  return endpoints.find((u) => first && host(u) !== host(first)) ?? null;
}

/**
 * Pourquoi un serveur ne sert pas, étape par étape (bouton « Tester » des Réglages) :
 * 1) dernier bloc (question simple) ; 2) recherche des transactions de l'adresse sur une petite
 * tranche récente. Dans un navigateur, une réponse refusée (CORS) ne donne aucun code : on le dit.
 */
export async function diagnoseNode(fetchFn: FetchFn, base: string, address: string): Promise<string> {
  const step = async (url: string): Promise<{ ok: boolean; status: number | null; ms: number }> => {
    const t0 = Date.now();
    try {
      const r = await withTimeout(fetchFn, url, 15000);
      if (r.ok) await r.json();
      return { ok: r.ok, status: r.status, ms: Date.now() - t0 };
    } catch { return { ok: false, status: null, ms: Date.now() - t0 }; }
  };
  const a = await step(`${base}/cosmos/base/tendermint/v1beta1/blocks/latest`);
  if (!a.ok) {
    if (a.status) return `Le serveur répond « HTTP ${a.status} » même à une question simple (dernier bloc) : adresse REST incorrecte, clé d'accès manquante ou serveur en panne.`;
    if (a.ms >= 14500) return "Pas de réponse en 15 s, même à une question simple : serveur injoignable ou saturé.";
    return "Le navigateur ne peut pas lire ce serveur, même pour une question simple : il n'autorise pas les pages web (CORS) ou il est injoignable. L'application Windows n'a pas ce blocage.";
  }
  const top = await latestHeight(fetchFn, base);
  const lo = Math.max(1, (top ?? 1) - 200000);
  const b = await step(`${base}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`transfer.recipient='${address}' AND tx.height>=${lo}`)}&order_by=2&limit=1&page=1`);
  if (!b.ok) {
    if (b.status) return `Le serveur répond aux questions simples, mais la recherche de transactions échoue (HTTP ${b.status}${b.status >= 500 ? " : erreur ou délai dépassé côté serveur, recherche des transactions peut-être désactivée" : ""}).`;
    return `Le serveur répond aux questions simples, mais la recherche de transactions échoue sans code${b.ms >= 14500 ? " (plus de 15 s)" : ""} : le plus souvent une erreur 500 du serveur (délai dépassé ou recherche des transactions désactivée), que le navigateur ne laisse pas lire.`;
  }
  return `Le serveur répond (dernier bloc en ${a.ms} ms, recherche récente en ${b.ms} ms) mais n'a pas su remonter l'historique : recherche ancienne trop lente sur ce serveur.`;
}
