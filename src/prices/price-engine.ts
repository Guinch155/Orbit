import { Dec } from "../core/decimal/decimal";
import type { FetchFn } from "../blockchain/common/connector";
import type { FiatCurrency, Transaction } from "../domain/types";

/**
 * PRICE ENGINE
 *  - prix actuels et historiques via des fournisseurs interchangeables ;
 *  - cache persistant (table price_snapshots) : un prix déjà connu n'est
 *    jamais redemandé, et l'app fonctionne hors ligne avec les derniers prix ;
 *  - limitation de débit (token bucket) + retry sur HTTP 429 ;
 *  - chaîne de fallback entre fournisseurs ;
 *  - un prix manquant renvoie null : jamais d'exception, jamais de prix inventé.
 */

export interface PricePoint {
  ms: number;
  price: Dec;
}

export interface PriceProvider {
  readonly id: string;
  /** ancienneté maximale de l'historique (jours) ; absent = limite du moteur (CoinGecko gratuit : 365) */
  readonly maxHistoryDays?: number;
  current(ids: string[], currency: FiatCurrency): Promise<Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>>;
  range(id: string, currency: FiatCurrency, fromMs: number, toMs: number): Promise<PricePoint[]>;
}

export interface PriceStore {
  save(rows: { asset_id: string; timestamp: string; price: string; currency: string; source: string }[]): Promise<void>;
  latest(assetId: string, currency: string): Promise<{ timestamp: string; price: string; source: string } | null>;
  nearest(assetId: string, currency: string, ts: string, windowMs: number): Promise<{ timestamp: string; price: string } | null>;
  /** Tous les prix depuis une date (un seul passage, au lieu d'une lecture par date). */
  series?(currency: string, from: string, asset?: string): Promise<{ asset_id: string; timestamp: string; price: string }[]>;
}

// ─────────────────────────── Diagnostic ────────────────────────────────────

/** Traduit une erreur réseau en explication compréhensible. */
export function explainNetworkError(e: unknown): string {
  // le chemin de la requête contient souvent une adresse, et ne dit rien à personne : seul le code est gardé
  const m = (e instanceof Error ? e.message : String(e)).replace(/(HTTP \d{3}) sur \/\S*/g, "$1");
  // application (Tauri) : « error sending request for url (…) » = pas de réseau, ou serveur injoignable
  if (/error sending request|dns error|connection (refused|reset|closed)|tcp connect|no route to host|network is unreachable/i.test(m)) {
    return "Connexion impossible (réseau coupé, appli mise en arrière-plan, ou serveur injoignable).";
  }
  if (e instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
    return "Connexion impossible : pas d'internet, ou le navigateur bloque l'accès à ce service depuis un fichier ouvert sur le PC.";
  }
  if (/429/.test(m)) return "Trop de requêtes : le service limite l'accès gratuit, réessaie dans une minute.";
  if (/HTTP 4\d\d/.test(m)) return `Le service a refusé la requête (${m}).`;
  if (/HTTP 5\d\d|abort/i.test(m)) return `Le service ne répond pas pour le moment (${m}).`;
  return m;
}

/** État de la dernière mise à jour des prix (affiché dans l'interface). */
export const priceStatus: { lastAttempt: string | null; lastSuccess: string | null; lastError: string | null } = {
  lastAttempt: null,
  lastSuccess: null,
  lastError: null,
};

// ─────────────────────────── Rate limiter ──────────────────────────────────

export class RateLimiter {
  private tokens: number;
  private last: number;
  constructor(
    private perMinute: number,
    private now: () => number = Date.now,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    this.tokens = perMinute;
    this.last = now();
  }
  async take(): Promise<void> {
    for (;;) {
      const t = this.now();
      this.tokens = Math.min(this.perMinute, this.tokens + ((t - this.last) / 60000) * this.perMinute);
      this.last = t;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      await this.sleep(Math.ceil(((1 - this.tokens) / this.perMinute) * 60000));
    }
  }
}

// ─────────────────────────── CoinGecko ─────────────────────────────────────

/** Requête de prix avec délai maximal (20 s) : un serveur muet ne bloque jamais la valorisation. */
export async function withTimeout(fetchFn: FetchFn, url: string, init: RequestInit = {}, ms = 20000): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetchFn(url, { ...init, signal: ctrl.signal }); }
  catch (e) { if (ctrl.signal.aborted) throw new Error(`pas de réponse en ${ms / 1000} s`); throw e; }
  finally { clearTimeout(t); }
}

export class CoinGeckoProvider implements PriceProvider {
  readonly id = "coingecko";
  private base: string;
  private headers: Record<string, string> = { accept: "application/json" };
  constructor(
    private fetchFn: FetchFn,
    opts: { apiKey?: string; pro?: boolean; perMinute?: number } = {},
    private limiter = new RateLimiter(opts.perMinute ?? (opts.apiKey ? 24 : 6)),
    /**
     * File réservée aux prix ACTUELS : ils ne font plus la queue derrière la récupération des
     * prix historiques (des dizaines de requêtes en arrière-plan) — actualisation immédiate.
     */
    private fast = new RateLimiter(opts.apiKey ? 4 : 2),
  ) {
    this.base = opts.pro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
    // La clé vient des réglages (stockage local) ou d'une variable d'env ; jamais en dur, jamais loggée.
    if (opts.apiKey) this.headers[opts.pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = opts.apiKey;
  }

  private async get<T>(path: string, urgent = false): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      await (urgent ? this.fast : this.limiter).take();
      const res = await withTimeout(this.fetchFn, this.base + path, { headers: this.headers });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
        continue;
      }
      if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
      return (await res.json()) as T;
    }
    throw new Error("CoinGecko : limite de requêtes atteinte");
  }

  async current(ids: string[], currency: FiatCurrency) {
    const out = new Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>();
    const cur = currency.toLowerCase();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const data = await this.get<Record<string, Record<string, number | null>>>(
        `/simple/price?ids=${chunk.map(encodeURIComponent).join(",")}&vs_currencies=${cur}&include_24hr_change=true&include_market_cap=true`,
        true,
      );
      for (const [id, v] of Object.entries(data)) {
        const p = v[cur];
        if (typeof p !== "number") continue;
        out.set(id, {
          price: Dec.from(p),
          change24h: typeof v[`${cur}_24h_change`] === "number" ? Dec.from(v[`${cur}_24h_change`]!) : null,
          marketCap: typeof v[`${cur}_market_cap`] === "number" ? Dec.from(v[`${cur}_market_cap`]!) : null,
        });
      }
    }
    return out;
  }

  async range(id: string, currency: FiatCurrency, fromMs: number, toMs: number): Promise<PricePoint[]> {
    const data = await this.get<{ prices: [number, number][] }>(
      `/coins/${encodeURIComponent(id)}/market_chart/range?vs_currency=${currency.toLowerCase()}&from=${Math.floor(fromMs / 1000)}&to=${Math.ceil(toMs / 1000)}`,
    );
    return (data.prices ?? []).map(([ms, p]) => ({ ms, price: Dec.from(p) }));
  }
}

// ─────────────────────────── Engine ────────────────────────────────────────

export interface QuotedPrice {
  price: Dec;
  timestamp: string;
  source: string;
  stale: boolean;
  change24h: Dec | null;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/**
 * Tokens que le fournisseur n'a pas su coter récemment : on ne les redemande
 * pas pendant 10 min. Sans cela, chaque calcul de page relançait la requête
 * et faisait la queue derrière la limite de CoinGecko (pages bloquées 20 à 60 s).
 * Partagé entre toutes les instances du moteur de prix.
 */
const MISS_TTL = 10 * 60_000;

/**
 * Fournisseur injoignable (délai dépassé, réseau coupé) : on ne l'interroge plus pendant 2 min.
 * Sans cela, téléphone hors connexion = chaque page attendait 20 s par fournisseur et par
 * token (plusieurs minutes sur « Calcul du portefeuille… »). Partagé par tous les moteurs.
 */
const DOWN_MS = 2 * 60_000;
const providerDown = new Map<string, number>();
const NET_ERR = /délai|timed? ?out|abort|failed to fetch|network|error sending request|connexion|dns|unreachable|injoignable|pas de réponse/i;
function noteFailure(id: string, e: unknown) { if (NET_ERR.test(String((e as Error)?.message ?? e))) providerDown.set(id, Date.now() + DOWN_MS); }
function isDown(id: string) { return (providerDown.get(id) ?? 0) > Date.now(); }
/** pour les tests */
export function resetProviderDown() { providerDown.clear(); }
/**
 * Demande de prix actuels en cours, par devise, PARTAGÉE par tous les moteurs (l'application en
 * crée un par calcul) : les appels simultanés — plusieurs blocs d'une même page — l'attendent au
 * lieu d'en lancer chacun une ; la file des prix actuels n'admet que quelques requêtes par minute
 * et la 3e attendait sinon la minute suivante (accueil bloqué 5 s par bloc).
 */
type Inflight = { ids: Set<string>; p: Promise<Map<string, QuotedPrice | null>> };
const inflightByStore = new WeakMap<object, Map<string, Inflight>>();
/** Dernière demande (réussie ou non) de prix actuel par token, partagée comme ci-dessus : un token
 *  déjà connu et demandé il y a moins d'une minute n'est pas redemandé par un calcul qui préfère le
 *  cache (il attendrait sinon la file des prix actuels, quelques requêtes par minute). */
const askedByStore = new WeakMap<object, Map<string, number>>();
const ASKED_MS = 60_000;
/** Historique : dates déjà demandées sans résultat (token sans cours à cette époque), par token —
 *  pas redemandées pendant 6 h. Sans cela, chaque ouverture de l'accueil refaisait les mêmes
 *  requêtes vaines, à 10 s l'une derrière la limite de CoinGecko. */
const triedByStore = new WeakMap<object, Map<string, number>>();
const TRIED_MS = 6 * HOUR;

export class PriceEngine {
  /** Variation 24 h en mémoire (non persistée). */
  private changes = new Map<string, Dec | null>();

  constructor(
    private store: PriceStore,
    private providers: PriceProvider[],
    /** id d'actif → identifiant chez le fournisseur (coingecko_id) */
    private providerIds: (assetId: string) => string | null,
    private currency: FiatCurrency,
    private opts: { ttlMs?: number; now?: () => number; log?: (m: string) => void; /** profondeur d'historique du fournisseur */ maxHistoryDays?: number; /** échecs récents, partagés par l'app entre ses moteurs de prix */ misses?: Map<string, number> } = {},
  ) {
    this.misses = opts.misses ?? new Map();
  }
  private misses: Map<string, number>;

  private now() {
    return this.opts.now?.() ?? Date.now();
  }

  /** Prix actuels. Ne lève jamais : en cas d'échec réseau, dernier prix connu (stale). */
  /**
   * @param preferCache prix déjà connus utilisés tels quels, même un peu anciens :
   *   seul un token SANS aucun prix déclenche une requête. Les pages s'affichent
   *   ainsi sans attendre le réseau ; l'actualisation se fait en arrière-plan.
   */
  async current(assetIds: string[], force = false, preferCache = false): Promise<Map<string, QuotedPrice | null>> {
    const ttl = this.opts.ttlMs ?? 5 * 60_000;
    const out = new Map<string, QuotedPrice | null>();
    const toFetch: string[] = [];
    const asked = askedByStore.get(this.store) ?? new Map<string, number>();
    askedByStore.set(this.store, asked);
    const inflight = inflightByStore.get(this.store) ?? new Map<string, Inflight>();
    inflightByStore.set(this.store, inflight);
    const running = inflight.get(this.currency);
    for (const a of assetIds) {
      const last = await this.store.latest(a, this.currency);
      if (last) {
        const age = this.now() - Date.parse(last.timestamp);
        out.set(a, { price: Dec.from(last.price), timestamp: last.timestamp, source: last.source, stale: age > ttl, change24h: this.changes.get(a) ?? (await this.change24From(a, Dec.from(last.price), last.timestamp, true)) });
        // cache « assez récent » pour un affichage immédiat (jamais un vieux prix historique)
        // (plus ancien : requête quand même — ce peut être un cours historique — mais attente bornée à 5 s
        // plus bas : le prix connu est alors affiché, marqué « ancien »)
        if ((preferCache && age <= 30 * 60_000) || (!force && age <= ttl)) continue;
      } else out.set(a, null);
      if (!this.providerIds(a)) continue;
      // demandé il y a moins d'une minute et plus en cours : le prix connu sert
      if (last && preferCache && !running?.ids.has(a) && this.now() - (asked.get(`${this.currency}|${a}`) ?? -Infinity) < ASKED_MS) continue;
      // Échec récent pour ce token : pas de nouvelle requête (sauf actualisation forcée)
      if (!force && this.now() - (this.misses.get(`${this.currency}|${a}`) ?? -Infinity) < MISS_TTL) continue;
      toFetch.push(a);
    }
    if (toFetch.length === 0) return out;
    for (const a of toFetch) asked.set(`${this.currency}|${a}`, this.now());
    let work: Promise<Map<string, QuotedPrice | null>>;
    if (!force && running) {
      // une demande est déjà en cours : on l'attend et on reprend ses résultats ; seuls les
      // tokens qu'elle ne couvrait pas sont demandés ensuite
      const cur = running;
      work = cur.p.catch(() => new Map<string, QuotedPrice | null>()).then((got) => {
        const m = new Map(out);
        for (const a of toFetch) { const q = got.get(a); if (q) m.set(a, q); }
        // tokens hors de la demande en cours : seul un token SANS AUCUN prix est redemandé tout de
        // suite ; un prix connu (même ancien) sert, l'actualisation régulière suivra
        const rest = toFetch.filter((a) => !cur.ids.has(a) && !m.get(a));
        return rest.length ? this.fetchCurrent(rest, m) : m;
      });
    } else {
      // demande forcée comprise (actualisation des prix) : les calculs simultanés l'attendent
      const p = this.fetchCurrent(toFetch, new Map(out));
      const cur = { ids: new Set(toFetch), p };
      inflight.set(this.currency, cur);
      void p.catch(() => undefined).finally(() => { if (inflight.get(this.currency) === cur) inflight.delete(this.currency); });
      work = p;
    }
    if (preferCache) {
      // 5 s au plus : la suite arrive en arrière-plan (jamais une page bloquée par le réseau)
      const r = await Promise.race([work, new Promise<null>((res) => setTimeout(() => res(null), 5000))]);
      return r ?? out;
    }
    return work;
  }

  /** Variation en % sur 24 h d'après le cours enregistré environ 24 h avant `at` (à 12 h près) ; null sinon. */
  private changeTried = new Map<string, number>();
  private async change24From(asset: string, price: Dec, at: string, throttle = false): Promise<Dec | null> {
    // affichage depuis le cache : déjà cherché il y a moins de 10 min sans résultat → pas de nouvelle
    // lecture (affichages fréquents) ; un cours qui vient d'arriver est toujours comparé
    const k = `${this.currency}|${asset}`;
    if (throttle && this.now() - (this.changeTried.get(k) ?? -Infinity) < 10 * 60_000) return null;
    if (throttle) this.changeTried.set(k, this.now());
    try {
      const old = await this.store.nearest(asset, this.currency, new Date(Date.parse(at) - 86400000).toISOString(), 12 * 3600_000);
      if (!old) return null;
      const p0 = Dec.from(old.price);
      if (!p0.isPos() || Math.abs(Date.parse(at) - Date.parse(old.timestamp)) < 12 * 3600_000) return null; // trop récent : pas une variation sur 24 h
      const ch = price.div(p0).sub(Dec.ONE).mul(Dec.from(100));
      this.changes.set(asset, ch);
      this.changeTried.delete(k);
      return ch;
    } catch { return null; }
  }

  private async fetchCurrent(toFetch: string[], out: Map<string, QuotedPrice | null>): Promise<Map<string, QuotedPrice | null>> {
    const ts = new Date(this.now()).toISOString();
    priceStatus.lastAttempt = ts;
    let remaining = toFetch;
    let failure: string | null = null;
    for (const p of this.providers) {
      if (remaining.length === 0) break;
      if (isDown(p.id)) { failure ??= `${p.id} injoignable (réessai dans 2 min)`; continue; }
      try {
        // identifiants « llama:<chaîne>:<contrat> » (tokens sans fiche CoinGecko) : DefiLlama seul
        const idMap = new Map(remaining.filter((a) => p.id === "defillama" || !/^(llama|sqs):/.test(this.providerIds(a)!)).map((a) => [this.providerIds(a)!, a]));
        if (idMap.size === 0) continue;
        const got = await p.current([...idMap.keys()], this.currency);
        const rows = [];
        for (const [pid, q] of got) {
          const a = idMap.get(pid);
          if (!a) continue;
          rows.push({ asset_id: a, timestamp: ts, price: q.price.toString(), currency: this.currency, source: p.id });
          // variation sur 24 h : celle du service ; à défaut (DefiLlama, Binance n'en donnent pas), calculée
          // d'après le cours enregistré il y a 24 h ; jamais effacée par un service qui ne la donne pas
          // (avant : la variation s'affichait au démarrage puis disparaissait à l'actualisation suivante)
          const ch = q.change24h ?? (await this.change24From(a, q.price, ts)) ?? this.changes.get(a) ?? null;
          if (ch !== null) this.changes.set(a, ch);
          out.set(a, { price: q.price, timestamp: ts, source: p.id, stale: false, change24h: ch });
        }
        await this.store.save(rows);
        remaining = remaining.filter((a) => !got.has(this.providerIds(a)!));
        if (got.size > 0) priceStatus.lastSuccess = ts;
      } catch (e) {
        failure = explainNetworkError(e);
        noteFailure(p.id, e);
        this.opts.log?.(`Prix : ${p.id} indisponible (${(e as Error).message}), fallback`);
      }
    }
    priceStatus.lastError = remaining.length === toFetch.length && failure ? failure : null;
    // Non cotés cette fois : mémorisés pour ne pas les redemander à chaque calcul
    const nowMs = this.now();
    for (const a of toFetch) {
      if (remaining.includes(a)) this.misses.set(`${this.currency}|${a}`, nowMs);
      else this.misses.delete(`${this.currency}|${a}`);
    }
    return out;
  }

  /** Prix historique depuis le cache uniquement (rapide, synchrone côté appelant). */
  async cachedAt(assetId: string, iso: string): Promise<Dec | null> {
    const age = this.now() - Date.parse(iso);
    const window = age < 90 * DAY ? 2 * HOUR : DAY;
    const r = await this.store.nearest(assetId, this.currency, iso, window);
    return r ? Dec.from(r.price) : null;
  }

  /**
   * Garantit la présence en cache des prix nécessaires, en regroupant les
   * requêtes : une plage par actif et par tranche de 90 jours (granularité
   * horaire chez CoinGecko), au lieu d'une requête par transaction.
   */
  async prefetch(
    requests: { assetId: string; iso: string }[],
    onProgress?: (done: number, total: number) => void,
    /** `chart` : courbes (un cours par jour suffit) — cache lu d'un bloc, fournisseurs sans limite
     *  stricte d'abord (Binance, DefiLlama), plusieurs tokens à la fois, dates sans cours retenues. */
    mode: "exact" | "chart" = "exact",
  ): Promise<void> {
    const chart = mode === "chart";
    // Historique disponible chez les fournisseurs : CoinGecko gratuit ~365 jours,
    // Binance (cours publics) sans limite. On ne demande que ce qu'un fournisseur peut donner.
    const limitOf = (p: PriceProvider) => (p.maxHistoryDays ?? this.opts.maxHistoryDays ?? 365) * DAY;
    const maxAge = Math.max(...this.providers.map(limitOf));
    const tried = triedByStore.get(this.store) ?? triedByStore.set(this.store, new Map()).get(this.store)!;
    const triedKey = (a: string, t: number) => `${this.currency}|${a}|${Math.floor(t / DAY)}`;
    // courbes : prix connus lus en un seul passage (au lieu d'une lecture par date et par token)
    const known = new Map<string, number[]>();
    if (chart && this.store.series && requests.length) {
      const first = requests.reduce((m, r) => (r.iso < m ? r.iso : m), requests[0]!.iso);
      for (const r of await this.store.series(this.currency, new Date(Date.parse(first) - 3 * DAY).toISOString()))
        (known.get(r.asset_id) ?? known.set(r.asset_id, []).get(r.asset_id)!).push(Date.parse(r.timestamp));
      for (const l of known.values()) l.sort((x, y) => x - y);
    }
    const near = (l: number[] | undefined, t: number, w: number) => {
      if (!l?.length) return false;
      let lo = 0, hi = l.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid]! < t) lo = mid + 1; else hi = mid; }
      return Math.abs(l[lo]! - t) <= w || (lo > 0 && Math.abs(l[lo - 1]! - t) <= w);
    };
    const byAsset = new Map<string, number[]>();
    const nowMs = this.now();
    for (const r of requests) {
      const t = Date.parse(r.iso);
      if (nowMs - t > maxAge) continue; // inutile : le fournisseur refusera
      if (!this.providerIds(r.assetId)) continue;
      if (chart) {
        // la courbe prend le cours le plus proche à 2 jours près : un cours par jour suffit
        if (near(known.get(r.assetId), t, 2 * DAY)) continue;
        if ((tried.get(triedKey(r.assetId, t)) ?? 0) > nowMs) continue;
      } else if (await this.cachedAt(r.assetId, r.iso)) continue;
      (byAsset.get(r.assetId) ?? byAsset.set(r.assetId, []).get(r.assetId)!).push(t);
    }
    // Fenêtres : ≤ 89 jours pour les 90 derniers jours (granularité horaire),
    // ≤ 1 an au-delà (granularité journalière suffisante) → peu de requêtes.
    // Courbes : granularité journalière partout → fenêtres d'un an.
    const plan: [string, number, number, number[]][] = [];
    for (const [assetId, times] of byAsset) {
      times.sort((a, b) => a - b);
      let start = times[0]!;
      let end = start;
      let group: number[] = [];
      const span = (t: number) => (!chart && nowMs - t < 90 * DAY ? 89 * DAY : 360 * DAY);
      for (const t of times) {
        if (t - start > span(start)) {
          plan.push([assetId, start, end, group]);
          start = t;
          group = [];
        }
        end = t;
        group.push(t);
      }
      plan.push([assetId, start, end, group]);
    }
    // courbes : d'abord les fournisseurs sans limite stricte (CoinGecko gratuit : 6 requêtes/min)
    const providers = chart ? [...this.providers].sort((a, b) => Number(a.id === "coingecko") - Number(b.id === "coingecko")) : this.providers;
    let done = 0;
    const one = async ([assetId, from, to, times]: [string, number, number, number[]]) => {
      let got = false;
      for (const p of providers) {
        if (nowMs - from > limitOf(p)) continue; // trop ancien pour ce fournisseur
        if (p.id !== "defillama" && /^(llama|sqs):/.test(this.providerIds(assetId)!)) continue;
        if (isDown(p.id)) continue;
        try {
          const pts = await p.range(this.providerIds(assetId)!, this.currency, from - 3 * HOUR, to + 3 * HOUR);
          if (pts.length === 0) continue;
          await this.store.save(
            pts.map((x) => ({ asset_id: assetId, timestamp: new Date(x.ms).toISOString(), price: x.price.toString(), currency: this.currency, source: p.id })),
          );
          if (chart) {
            // une partie seulement couverte (token apparu en cours de fenêtre) : on essaie le suivant pour le reste
            const ms = pts.map((x) => x.ms).sort((x, y) => x - y);
            times = times.filter((t) => !near(ms, t, 2 * DAY));
            if (times.length) continue;
          }
          got = true;
          break;
        } catch (e) {
          noteFailure(p.id, e);
          this.opts.log?.(`Historique ${assetId} : ${p.id} indisponible (${(e as Error).message})`);
        }
      }
      // dates restées sans cours chez tous les fournisseurs joignables : pas redemandées avant 6 h
      if (chart && !got && !this.providers.some((p) => isDown(p.id))) for (const t of times) tried.set(triedKey(assetId, t), this.now() + TRIED_MS);
      onProgress?.(++done, plan.length);
    };
    if (!chart) {
      for (const w of plan) await one(w);
      return;
    }
    // courbes : 4 tokens à la fois (Binance et DefiLlama répondent vite ; CoinGecko garde sa file)
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, plan.length) }, async () => { while (next < plan.length) await one(plan[next++]!); }));
  }

  /**
   * Complète la valeur fiat des transactions qui en ont besoin (rewards,
   * airdrops, swaps, transferts) avec le prix au moment de la transaction.
   * Ne modifie jamais une valeur déjà renseignée (saisie ou import).
   */
  async valueTransactions(txs: Transaction[], onProgress?: (done: number, total: number) => void): Promise<{ updated: Transaction[]; missing: number }> {
    const needs = txs.filter(
      (t) =>
        !t.fiatValue &&
        !t.priceAtTransaction &&
        ["STAKING_REWARD", "AIRDROP", "SWAP", "TRANSFER_IN", "TRANSFER_OUT", "WITHDRAWAL", "DEPOSIT"].includes(t.type),
    );
    await this.prefetch(
      needs.flatMap((t) => [
        { assetId: t.asset, iso: t.timestamp },
        ...(t.type === "SWAP" && t.counterAsset ? [{ assetId: t.counterAsset, iso: t.timestamp }] : []),
      ]),
      onProgress,
    );
    const updated: Transaction[] = [];
    let missing = 0;
    for (const t of needs) {
      const p = await this.cachedAt(t.asset, t.timestamp);
      if (p) {
        updated.push({ ...t, priceAtTransaction: p.toString(), fiatValue: Dec.from(t.quantity).mul(p).toString() });
        continue;
      }
      if (t.type === "SWAP" && t.counterAsset && t.counterQuantity) {
        const q = await this.cachedAt(t.counterAsset, t.timestamp);
        if (q) {
          updated.push({ ...t, fiatValue: Dec.from(t.counterQuantity).mul(q).toString() });
          continue;
        }
      }
      missing++;
    }
    return { updated, missing };
  }
}
