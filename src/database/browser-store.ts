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
async function readState(): Promise<MemoryState | null> {
  try {
    const db = await idb();
    return await new Promise((res, rej) => {
      const q = db.transaction("kv").objectStore("kv").get(KEY);
      q.onsuccess = () => res((q.result as MemoryState) ?? null);
      q.onerror = () => rej(q.error);
    });
  } catch {
    const s = localStorage.getItem(DB + ":" + KEY);
    return s ? (JSON.parse(s) as MemoryState) : null;
  }
}
async function writeState(s: MemoryState): Promise<void> {
  const put = async (v: MemoryState) => {
    const db = await idb();
    await new Promise<void>((res, rej) => {
      const t = db.transaction("kv", "readwrite");
      t.objectStore("kv").put(v, KEY);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  };
  try {
    // enregistrement direct (le navigateur copie lui-même) ; copie texte seulement si refusé
    try { await put(s); }
    catch (e) { if ((e as Error)?.name === "DataCloneError") await put(JSON.parse(JSON.stringify(s)) as MemoryState); else throw e; }
  } catch {
    localStorage.setItem(DB + ":" + KEY, JSON.stringify(s));
  }
}

/**
 * Lectures pures : tout le reste est considéré comme une écriture et déclenche
 * la sauvegarde. (L'inverse — lister les écritures — faisait oublier chaque
 * nouvelle opération : annulation d'import, restauration, resynchronisation…)
 */
const READS = new Set(["all", "get", "page", "latest", "nearest", "range", "series", "denoms", "findByAddress", "existingExternalIds", "needsReviewCount", "count", "list"]);

export async function openBrowserRepositories(seed: Asset[]): Promise<{ repos: PersistableRepos; flush: () => Promise<void> }> {
  const repos = createMemoryRepositories({ assets: seed });
  const saved = await readState();
  if (saved) repos.load(saved);
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // les enregistrements s'enchaînent dans l'ordre : un ancien état, plus long à écrire,
  // ne peut pas recouvrir un plus récent ; flush() attend aussi celui déjà en cours
  let writing: Promise<void> = Promise.resolve();
  const flush = async () => {
    if (dirty) {
      dirty = false;
      const state = repos.dump();
      writing = writing.catch(() => undefined).then(() => writeState(state));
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
  const schedule = () => {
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
    timer = setTimeout(() => void flush(), wait);
  };
  // Chaque méthode d'écriture déclenche une sauvegarde différée
  for (const repo of Object.values(repos)) {
    if (typeof repo !== "object" || repo === null) continue;
    for (const [name, fn] of Object.entries(repo)) {
      if (READS.has(name) || typeof fn !== "function") continue;
      (repo as Record<string, unknown>)[name] = async (...args: unknown[]) => {
        const r = await (fn as (...a: unknown[]) => unknown).apply(repo, args);
        schedule();
        return r;
      };
    }
  }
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
  // réglages imposés par la restauration (guide terminé, date de restauration…) : écrits
  // AVEC les données, avant le rechargement de la page
  s.settings = { ...(s.settings ?? {}), ...extraSettings };
  // une sauvegarde EST une sauvegarde : sa date compte comme « dernière sauvegarde »
  const savedAt = (s as { savedAt?: string }).savedAt;
  if (savedAt && !(s.settings.last_backup_at && s.settings.last_backup_at >= savedAt)) s.settings.last_backup_at = savedAt;
  repos.load(s);
  await writeState(repos.dump());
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
export async function resetBrowserData(): Promise<void> {
  try {
    const db = await idb();
    await new Promise<void>((res, rej) => {
      const q = db.transaction("kv", "readwrite").objectStore("kv").delete(KEY);
      q.onsuccess = () => res();
      q.onerror = () => rej(q.error);
    });
  } catch { /* repli localStorage ci-dessous */ }
  try { localStorage.removeItem(DB + ":" + KEY); } catch { /* indisponible */ }
  try { sessionStorage.setItem("orbit-skip-embedded", "1"); } catch { /* indisponible */ }
}
