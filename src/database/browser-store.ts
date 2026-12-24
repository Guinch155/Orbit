import type { Asset } from "../domain/types";
import { createMemoryRepositories, type MemoryState, type PersistableRepos } from "./memory";

/**
 * Stockage de la version « fichier unique » (sans installation) : les données
 * vivent dans le navigateur (IndexedDB, repli localStorage) de cet ordinateur.
 * Toute écriture est enregistrée automatiquement quelques instants après.
 */
const DB = "portfoliox";
const KEY = "state-v1";

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
/**
 * Rangement par table (« v2 ») : chaque partie des données (opérations, réglages, prix…) a sa
 * propre entrée, et un enregistrement ne recopie QUE les parties modifiées. Avant, tout était
 * recopié d'un bloc à chaque réglage changé : des dizaines de millisecondes d'écran figé,
 * davantage avec un long historique. L'ancien bloc unique (« state-v1 ») reste lisible.
 */
const PARTS = ["txs", "wallets", "assets", "denoms", "prices", "snapshots", "settings", "batches", "balances"] as const;
type Part = (typeof PARTS)[number];
const partKey = (p: Part) => `v2:${p}`;
const V2_MARK = "v2:version";
/**
 * Cours ajoutés depuis la dernière écriture complète des prix. Un cours arrive chaque minute : réécrire à chaque fois
 * toute la base (des centaines de milliers de lignes) figeait l'écran. Elle n'est réécrite en entier qu'après un
 * allègement ou quelques milliers d'ajouts. Une ancienne version d'Orbit ignore cette entrée (cours récents relus).
 */
const PRICE_LOG = "v2:pricesNew";
type PriceRows = MemoryState["prices"];
/** Table du dépôt → parties de l'état qu'elle modifie. Inconnue : tout. */
const REPO_PARTS: Record<string, Part[]> = {
  transactions: ["txs"], wallets: ["wallets"], assets: ["assets", "denoms"], prices: ["prices"],
  snapshots: ["snapshots"], settings: ["settings"], imports: ["batches"], balances: ["balances"],
};

const fallbackKey = DB + ":" + KEY;
type Saved = { state: MemoryState; v2: boolean; revision: number; priceLog?: PriceRows };
let revision = 1;
let promoteFallback = false;

async function readIndexed(): Promise<Saved | null> {
  const db = await idb();
  return await new Promise((res, rej) => {
    const t = db.transaction("kv");
    const st = t.objectStore("kv");
    const mark = st.get(V2_MARK);
    const parts = PARTS.map((p) => st.get(partKey(p)));
    const old = st.get(KEY), log = st.get(PRICE_LOG);
    t.oncomplete = () => {
      if (mark.result) {
        const o: Record<string, unknown> = { version: 1 };
        PARTS.forEach((p, i) => { o[p] = parts[i]!.result ?? (p === "settings" ? {} : []); });
        const priceLog = (Array.isArray(log.result) ? log.result : []) as PriceRows;
        if (priceLog.length) o.prices = (o.prices as PriceRows).concat(priceLog);
        res({ state: o as unknown as MemoryState, v2: true, revision: Number(mark.result), priceLog });
      } else res(old.result ? { state: old.result as MemoryState, v2: false, revision: 0 } : null);
    };
    t.onerror = t.onabort = () => rej(t.error);
  });
}

// Une écriture de secours doit rester prioritaire tant que le stockage principal
// n'a pas repris la totalité de ses tables. Les copies historiques sans révision
// restent lisibles si la base principale est absente.
async function readState(): Promise<Saved | null> {
  let raw: string | null = null;
  try { raw = localStorage.getItem(fallbackKey); } catch { /* IndexedDB seul */ }
  let primary: Saved | null;
  try { primary = await readIndexed(); }
  catch (error) {
    if (!raw) throw error; // ne jamais traiter une panne de lecture comme un portefeuille vide
    primary = null;
  }
  let fallback: (MemoryState & { fallbackRevision?: number }) | null = null;
  try { if (raw) fallback = JSON.parse(raw); }
  catch (error) { if (!primary) throw error; }
  const rev = fallback?.fallbackRevision ?? 0;
  revision = Math.max(revision, primary?.revision ?? 0, rev);
  promoteFallback = !!fallback && (!primary || rev > primary.revision);
  return fallback && promoteFallback ? { state: fallback, v2: false, revision: rev } : primary;
}
/** Enregistre les parties données (toutes par défaut) en une seule transaction (tout ou rien). */
async function writeParts(s: MemoryState, parts: readonly Part[] = PARTS, light?: { log: PriceRows | null; full: () => MemoryState }): Promise<void> {
  // `light` : les cours ne sont pas dans `s` (seuls leurs ajouts sont écrits). Dès que TOUT doit être écrit, on relit tout.
  if (promoteFallback) { parts = PARTS; if (light) { s = light.full(); light = undefined; } }
  const next = revision = Math.max(Date.now(), revision + 1);
  const put = async (clone: boolean) => {
    const db = await idb();
    await new Promise<void>((res, rej) => {
      const t = db.transaction("kv", "readwrite");
      const st = t.objectStore("kv");
      try {
        for (const p of parts) {
          const value = s[p];
          st.put(clone ? JSON.parse(JSON.stringify(value)) : value, partKey(p));
          if (p === "prices") st.put([], PRICE_LOG); // fondus dans la base
        }
        if (light?.log) st.put(clone ? JSON.parse(JSON.stringify(light.log)) : light.log, PRICE_LOG);
        st.put(next, V2_MARK);
        if (parts.length === PARTS.length) st.delete(KEY);
      } catch (error) {
        t.abort();
        rej(error);
        return;
      }
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  };
  try {
    // enregistrement direct (le navigateur copie lui-même) ; copie texte seulement si refusé
    try { await put(false); }
    catch (e) { if ((e as Error)?.name === "DataCloneError") await put(true); else throw e; }
  } catch (e) {
    try {
      localStorage.setItem(fallbackKey, JSON.stringify({ ...(light ? light.full() : s), fallbackRevision: next }));
      promoteFallback = true;
      return;
    }
    catch {
      // ni IndexedDB ni le repli n'ont pu écrire : presque toujours un disque plein
      const why = String((e as Error)?.name ?? "") + " " + String((e as Error)?.message ?? e);
      throw new Error(/Quota|space|disk|112|ENOSPC/i.test(why)
        ? "Disque plein : Orbit n'a pas pu enregistrer tes données. Libère de la place sur ton PC (Corbeille, Téléchargements…) puis recommence."
        : `Enregistrement des données impossible : ${why.trim()}`);
    }
  }
  promoteFallback = false;
  try { localStorage.removeItem(fallbackKey); } catch { /* la révision départage les copies */ }
}

// Une opération de remplacement attend les écritures antérieures et ne doit
// jamais être suivie d'un ancien flush lors de pagehide.
const exclusive = new WeakMap<PersistableRepos, (fn: () => Promise<void>, reset?: boolean) => Promise<void>>();

/**
 * Lectures pures : tout le reste est considéré comme une écriture et déclenche
 * la sauvegarde. (L'inverse — lister les écritures — faisait oublier chaque
 * nouvelle opération : annulation d'import, restauration, resynchronisation…)
 */
const READS = new Set(["all", "get", "page", "latest", "nearest", "range", "series", "denoms", "timeline", "pastRevision", "findByAddress", "existingExternalIds", "needsReviewCount", "count", "list"]);

export async function openBrowserRepositories(seed: Asset[]): Promise<{ repos: PersistableRepos; flush: () => Promise<void> }> {
  const repos = createMemoryRepositories({ assets: seed });
  const saved = await readState();
  if (saved) repos.load(saved.state);
  if (saved?.v2) repos.pricesLoaded(saved.priceLog ?? []);
  let dirty = false;
  // parties modifiées depuis le dernier enregistrement (ancien format lu : tout, une fois)
  const dirtyParts = new Set<Part>(saved && !saved.v2 ? PARTS : []);
  let timer: ReturnType<typeof setTimeout> | null = null;
  // les enregistrements s'enchaînent dans l'ordre : un ancien état, plus long à écrire,
  // ne peut pas recouvrir un plus récent ; flush() attend aussi celui déjà en cours
  let writing: Promise<void> = Promise.resolve();
  let replacing = false;
  const flush = async () => {
    if (replacing) return;
    if (dirty) {
      dirty = false;
      let parts: Part[] = PARTS.filter((p) => dirtyParts.has(p));
      if (!parts.length) parts = [...PARTS];
      dirtyParts.clear();
      // cours : seulement les ajouts, quand la base déjà enregistrée suffit
      const log = parts.includes("prices") && parts.length < PARTS.length ? repos.pricesSince() : null;
      const full = parts.includes("prices") && !log;
      const state = repos.dump({ prices: full });
      if (full) repos.pricesSaved(true);
      const write = log ? parts.filter((p) => p !== "prices") : parts;
      writing = writing.catch(() => undefined).then(() => writeParts(state, write, full ? undefined : { log, full: () => repos.dump() })).catch((e) => {
        if (full) repos.pricesSaved(false);
        // échec (disque plein…) : ces parties restent à enregistrer au prochain essai
        for (const p of parts) dirtyParts.add(p);
        dirty = true;
        throw e;
      });
    }
    await writing;
  };
  // Enregistrement regroupé : 1 s après la dernière écriture, et au moins toutes les 8 s
  // pendant une activité continue (synchro) — avant, toutes les 0,4 s, ce qui figeait la page.
  // (Délai court : fermer Orbit juste après une modification ne doit rien faire perdre.)
  // Une action de l'utilisateur (saisie, réglage : quelques écritures) est enregistrée
  // 150 ms après sa dernière écriture : fermer Orbit juste après ne fait rien perdre.
  // Seules les longues RAFALES (synchro : des centaines d'écritures enchaînées) sont
  // regroupées, 1 s après la dernière et au moins toutes les 8 s.
  let firstDirty = 0, lastWrite = 0, burst = 0;
  // Pendant que le doigt fait défiler (et l'élan qui suit), on n'enregistre pas : la copie des
  // données bloque l'écran un instant (petit à-coup du défilement pendant une synchro). L'écriture
  // attend la fin du geste — au plus 15 s ; et toujours tout de suite si l'app passe en arrière-plan.
  let touching = false, lastScroll = 0;
  window.addEventListener("touchstart", () => { touching = true; }, { passive: true, capture: true });
  const up = (e: TouchEvent) => { if (!e.touches.length) touching = false; };
  window.addEventListener("touchend", up, { passive: true, capture: true });
  window.addEventListener("touchcancel", up, { passive: true, capture: true });
  window.addEventListener("scroll", () => { lastScroll = Date.now(); }, { passive: true, capture: true });
  const interacting = () => touching || Date.now() - lastScroll < 500;
  const later = () => {
    timer = null;
    // seulement pendant une rafale (synchro) : une action de l'utilisateur est enregistrée tout de suite
    if (dirty && burst > 20 && interacting() && Date.now() - firstDirty < 45_000) { timer = setTimeout(later, 300); return; }
    void flush();
  };
  const schedule = (repoName: string) => {
    for (const p of REPO_PARTS[repoName] ?? PARTS) dirtyParts.add(p);
    const now = Date.now();
    burst = now - lastWrite < 2000 ? burst + 1 : 1;
    lastWrite = now;
    if (!dirty) firstDirty = now;
    dirty = true;
    if (timer) clearTimeout(timer);
    // chaque enregistrement recopie TOUTES les données (des dizaines de Mo) : pendant une rafale
    // (synchro, recalcul), on regroupe davantage — 3 s après la dernière écriture, au moins
    // toutes les 30 s ; l'enregistrement se fait aussi dès que l'application passe en arrière-plan
    const wait = now - firstDirty > 30_000 ? 0 : burst > 20 ? 3000 : 150;
    timer = setTimeout(later, wait);
  };
  // Chaque méthode d'écriture déclenche une sauvegarde différée
  for (const [repoName, repo] of Object.entries(repos)) {
    if (typeof repo !== "object" || repo === null) continue;
    for (const [name, fn] of Object.entries(repo)) {
      if (READS.has(name) || typeof fn !== "function") continue;
      (repo as Record<string, unknown>)[name] = async (...args: unknown[]) => {
        const r = await (fn as (...a: unknown[]) => unknown).apply(repo, args);
        schedule(repoName);
        // Le tableau de bord ne doit confirmer un versement qu’après son écriture durable.
        if (repoName === "settings" && (args[0] === "contributions" || args[0] === "contribution_base")) await flush();
        return r;
      };
    }
  }
  exclusive.set(repos, async (fn, reset = false) => {
    if (replacing) throw new Error("Une restauration est déjà en cours.");
    replacing = true;
    if (timer) clearTimeout(timer);
    try {
      await writing.catch(() => undefined);
      await fn();
      dirty = false;
      dirtyParts.clear();
      replacing = reset; // après remise à zéro, attendre le rechargement sans écrire
    } catch (error) {
      replacing = false;
      if (dirty) timer = setTimeout(later, 150);
      throw error;
    }
  });
  window.addEventListener("pagehide", () => void flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void flush());
  return { repos, flush };
}

/** Sauvegarde / restauration manuelle (fichier .json) — copie de sécurité. */
/** Sauvegarde complète : wallets, transactions, soldes, réglages, imports et leurs fichiers d'origine. */
export async function exportBackup(repos: PersistableRepos, orbitVersion = ""): Promise<string> {
  return JSON.stringify({ format: "orbit-backup", savedAt: new Date().toISOString(), ...(orbitVersion ? { orbitVersion } : {}), ...repos.dump() });
}
/**
 * Restaure une sauvegarde : fichier .json (données seules) OU fichier .html
 * « Orbit avec mes données » (les données y sont embarquées, en base64).
 */
/** Données embarquées dans un fichier « Orbit avec mes données » (base64), ou null. Le code
 *  d'Orbit contient lui aussi ce nom de balise : seul un contenu en base64 compte. */
export function embeddedData(text: string): string | null {
  const m = /<script type="application\/json" id="orbit-data">\s*([A-Za-z0-9+/=]+)\s*<\/script>/.exec(text);
  return m ? m[1]! : null;
}

/**
 * Lecture tolérante d'une sauvegarde .json : marque BOM, octets parasites avant ou APRÈS
 * l'objet (fichier réécrit sans être vidé : la fin d'une ancienne sauvegarde plus longue reste
 * derrière), contenu enregistré comme une liste d'octets. Un fichier coupé reste illisible :
 * le message dit alors sa taille et pourquoi.
 */
export function parseBackupJson(text: string): unknown {
  const t = text.replace(/^\uFEFF/, "");
  const fail = (why: string) => new Error(`Ce fichier n'est pas une sauvegarde Orbit lisible (${why} ; ${t.length.toLocaleString("fr-FR")} caractères, début « ${t.slice(0, 24).replace(/\s+/g, " ")} »).`);
  try { return fromBytesObject(JSON.parse(t)); } catch { /* suite */ }
  const start = t.indexOf("{");
  if (start < 0) throw fail("aucune donnée JSON");
  // fin de l'objet qui commence là (en tenant compte des chaînes)
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (inStr) { if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) inStr = false; continue; }
    if (c === 34) inStr = true;
    else if (c === 123 || c === 91) depth++;
    else if (c === 125 || c === 93) { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) throw fail("fichier incomplet : il a été coupé pendant l'enregistrement ou la copie");
  try { return fromBytesObject(JSON.parse(t.slice(start, end + 1))); }
  catch { throw fail("contenu abîmé"); }
}
/** Contenu enregistré par erreur comme { "0": 123, "1": 34, … } (octets) : on le décode. */
function fromBytesObject(v: unknown): unknown {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const o = v as Record<string, unknown>;
  if (!("0" in o) || typeof o["0"] !== "number" || "format" in o) return v;
  const n = Object.keys(o).length;
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = Number(o[String(i)]) & 255;
  return JSON.parse(new TextDecoder().decode(bytes));
}

export interface RestoreSummary { savedAt?: string; /** version d'Orbit qui a fait la sauvegarde */ orbitVersion?: string; wallets: number; transactions: number; imports: number }
export async function importBackup(repos: PersistableRepos, text: string, extraSettings: Record<string, string> = {}): Promise<RestoreSummary> {
  let json = text;
  if (/^\s*<(!doctype|html)/i.test(text)) {
    const b64 = embeddedData(text);
    if (!b64) throw new Error("Ce fichier HTML ne contient pas de données Orbit : choisis un fichier « Orbit avec mes données » ou une sauvegarde .json.");
    const bin = atob(b64);
    json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  const s = parseBackupJson(json) as MemoryState & { format?: string };
  // anciennes sauvegardes (format « portfoliox ») acceptées
  if ((s.format !== "orbit-backup" && s.format !== "portfoliox-backup") || s.version !== 1) throw new Error("Ce fichier n'est pas une sauvegarde Orbit.");
  if (!s.settings || typeof s.settings !== "object" || Array.isArray(s.settings)
      || Object.values(s.settings).some(v => typeof v !== "string")) {
    throw new Error("Réglages de sauvegarde illisibles.");
  }
  // réglages imposés par la restauration (guide terminé, date de restauration…) : écrits
  // AVEC les données, avant le rechargement de la page
  s.settings = { ...(s.settings ?? {}), ...extraSettings };
  // une sauvegarde EST une sauvegarde : sa date compte comme « dernière sauvegarde »
  const savedAt = (s as { savedAt?: string }).savedAt;
  if (savedAt && !(s.settings.last_backup_at && s.settings.last_backup_at >= savedAt)) s.settings.last_backup_at = savedAt;
  const restore = async () => {
    for (const part of PARTS) {
      if (part !== "settings" && (!Array.isArray(s[part]) || s[part].some(v => !v || typeof v !== "object"))) {
        throw new Error("Sauvegarde incomplète ou illisible.");
      }
    }
    const keys = (rows: unknown[], ...fields: string[]) => rows.every(row =>
      fields.every(field => typeof (row as Record<string, unknown>)[field] === "string" && (row as Record<string, unknown>)[field] !== ""));
    if (!keys(s.wallets, "id", "network") || !keys(s.txs, "id", "type", "timestamp", "asset", "quantity") ||
        !keys(s.assets, "id") || !keys(s.prices, "asset_id", "currency", "timestamp", "price") ||
        !keys(s.batches, "id") || !keys(s.snapshots, "timestamp") || !keys(s.balances, "wallet_id", "asset_id") ||
        !s.denoms.every(d => Array.isArray(d) && typeof d[0] === "string" && d[1] && typeof d[1] === "object")) {
      throw new Error("Enregistrement incomplet dans la sauvegarde.");
    }
    const staged = createMemoryRepositories();
    staged.load(s);
    const state = staged.dump();
    await writeParts(state);
    const expected = revision;
    const verified = await readState();
    if (!verified || verified.revision !== expected) throw new Error("Impossible de confirmer la restauration.");
    repos.load(verified.state);
    if (verified.v2) repos.pricesLoaded(verified.priceLog ?? []);
  };
  const run = exclusive.get(repos);
  if (run) await run(restore);
  else await restore();
  return {
    savedAt: (s as { savedAt?: string }).savedAt,
    orbitVersion: (s as { orbitVersion?: string }).orbitVersion,
    wallets: (s.wallets ?? []).filter((w) => !(w as { archived?: boolean }).archived).length,
    transactions: (s.txs ?? []).filter((t) => !(t as { deleted?: boolean }).deleted).length,
    imports: (s.batches ?? []).filter((b) => !(b as { undone_at?: string | null }).undone_at).length,
  };
}

/**
 * Remise à zéro de la version navigateur : efface toutes les données d'Orbit de
 * ce navigateur. Le rechargement suivant ne recharge pas non plus les données
 * embarquées d'un fichier « Orbit avec mes données ».
 */
export async function resetBrowserData(repos?: PersistableRepos): Promise<void> {
  const reset = async () => {
    const db = await idb();
    await new Promise<void>((res, rej) => {
      const t = db.transaction("kv", "readwrite");
      t.objectStore("kv").clear();
      t.oncomplete = () => res();
      t.onerror = t.onabort = () => rej(t.error);
    });
    for (const key of Object.keys(localStorage)) {
      if (key === fallbackKey || key.startsWith("orbit_ab_") ||
          ["orbit-theme", "orbit_backup_done", "orbit_update", "orbit_lang", "orbit_private"].includes(key)) {
        localStorage.removeItem(key);
      }
    }
    promoteFallback = false;
    sessionStorage.setItem("orbit-skip-embedded", "1");
  };
  const run = repos && exclusive.get(repos);
  if (run) await run(reset, true);
  else await reset();
}
