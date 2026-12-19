import { useEffect, useState } from "react";
import { browserRepos } from "./backup";
import { IN_APP } from "./save-file";
import { embeddedData } from "../database/browser-store";
import { tr, locale, lang } from "./i18n";
import { sendToImport } from "./drop-bridge";

/**
 * Protections pour ne jamais rouvrir une ancienne version d'Orbit par erreur.
 *
 * Une sauvegarde « Orbit + mes données » embarque la version d'Orbit du jour où
 * elle a été faite. La bonne façon de la reprendre : ouvrir l'Orbit le plus
 * récent, puis la restaurer (Réglages, ou glisser-déposer dans la fenêtre).
 *  - BackupBanner : bandeau quand on a ouvert une sauvegarde directement ;
 *  - useDropRestore : glisser un fichier de sauvegarde n'importe où restaure.
 */

/** Date (et heure) de fabrication de cette version d'Orbit (AAAA-MM-JJTHH:MM), « » hors build. */
export const ORBIT_BUILD: string = import.meta.env.VITE_ORBIT_BUILD || "";

/** Numéro de version (package.json, ex. « 1.1.0 »), « » hors build. */
export const ORBIT_VERSION: string = import.meta.env.VITE_ORBIT_VERSION || "";
/** « V1.1 » (le dernier chiffre seulement s'il n'est pas nul : V1.1.2) */
export const versionNumber = (v = ORBIT_VERSION) => v ? "V" + v.replace(/\.0$/, "") : "";
/** « 23/11/2026 à 23:40 » */
export function buildDate(build = ORBIT_BUILD): string {
  if (!build) return "";
  const [d, t] = build.split("T");
  const [y, m, j] = d!.split("-");
  if (lang() === "en") return `${m}/${j}/${y}${t ? ` at ${t}` : ""}`;
  return `${j}/${m}/${y}${t ? ` à ${t}` : ""}`;
}
/**
 * La version telle qu'on la montre : « V1.1 du 23/11/2026 à 23:40 » ;
 * « du 23/11/2026 à 23:40 » quand seul la date est connue (autre fichier).
 */
export function versionLabel(build = ORBIT_BUILD, version = build === ORBIT_BUILD ? ORBIT_VERSION : ""): string {
  if (!build) return tr("de développement");
  return `${versionNumber(version)}${version ? " " : ""}${lang() === "en" ? "of" : "du"} ${buildDate(build)}`;
}
/** « v1.1_2026-11-23_23h40 » : la version dans un nom de fichier. */
export const versionSlug = (build = ORBIT_BUILD, version = build === ORBIT_BUILD ? ORBIT_VERSION : "") =>
  build ? `${version ? `v${version.replace(/\.0$/, "")}_` : ""}${build.replace("T", "_").replace(":", "h")}` : "dev";

const LATEST_KEY = "orbit-latest-build";

export interface BackupContext {
  /** ce fichier est une sauvegarde (il embarque des données) */
  isBackupFile: boolean;
  /** date de la sauvegarde embarquée (ISO), si connue */
  savedAt?: string;
  /** version la plus récente d'Orbit déjà ouverte dans ce navigateur, si plus récente que celle-ci */
  newerBuild?: string;
}

let ctx: BackupContext = { isBackupFile: false };
export const backupContext = () => ctx;

/** À appeler au démarrage : retient la version la plus récente vue dans ce navigateur. */
export function noteBuild(embedded: { savedAt?: string } | null): void {
  let latest = "";
  try { latest = localStorage.getItem(LATEST_KEY) ?? ""; } catch { /* stockage indisponible */ }
  const newer = ORBIT_BUILD && latest && latest > ORBIT_BUILD ? latest : undefined;
  if (ORBIT_BUILD && (!latest || ORBIT_BUILD > latest)) {
    try { localStorage.setItem(LATEST_KEY, ORBIT_BUILD); } catch { /* idem */ }
  }
  ctx = { isBackupFile: !!embedded, savedAt: embedded?.savedAt, newerBuild: newer };
}

const day = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  return isNaN(+d) ? "" : d.toLocaleDateString(locale());
};

/** Bandeau affiché quand ce fichier est une sauvegarde, ou une version dépassée. */
export function BackupBanner() {
  const [hidden, setHidden] = useState(false);
  const c = backupContext();
  if (hidden || IN_APP || !browserRepos() || (!c.isBackupFile && !c.newerBuild)) return null;
  return (
    <div className="backup-banner" role="alert">
      <div>
        {c.isBackupFile ? (
          <strong>{tr("Tu as ouvert une sauvegarde")}{day(c.savedAt) ? ` du ${day(c.savedAt)}` : ""}{tr(", pas l'Orbit à jour.")}</strong>
        ) : (
          <strong>{tr("Ce fichier est une ancienne version d'Orbit.")}</strong>
        )}
        {" "}
        {c.newerBuild
          ? <>{tr("Une version plus récente (")}{versionLabel(c.newerBuild)}{tr(") a déjà été ouverte dans ce navigateur. ")}</>
          : <>{tr("Une sauvegarde contient la version d'Orbit du jour où elle a été faite. ")}</>}{tr("Pour avoir la dernière version : ouvre ton ")}<strong>{tr("Orbit.html le plus récent")}</strong>{tr(", puis ")}<strong>{tr("glisse ")}{c.isBackupFile ? tr("ce fichier de sauvegarde") : tr("ta dernière sauvegarde")}{tr(" dans sa fenêtre")}</strong>{tr(" (ou Réglages → Restaurer).")}</div>
      <button className="btn btn-sm" onClick={() => setHidden(true)} title={tr("Masquer pour cette fois")}>{tr("Compris")}</button>
    </div>
  );
}

const isBackupName = (f: File) => /\.(html?|json|zip|orbit)$/i.test(f.name);

interface FsEntry { isFile: boolean; isDirectory: boolean; name: string; file?(ok: (f: File) => void, ko: (e: unknown) => void): void; createReader?(): { readEntries(ok: (l: FsEntry[]) => void, ko: (e: unknown) => void): void } }

/**
 * Le fichier de sauvegarde parmi ce qui a été déposé : un fichier seul, plusieurs fichiers
 * (on prend celui des données), ou le dossier de sauvegarde entier (lu à l'intérieur).
 */
export async function droppedBackup(dt: DataTransfer): Promise<File | null> {
  const rank = (n: string) => /^Orbit-donnees.*\.json$/i.test(n) ? 0 : /\.json$/i.test(n) ? 1 : /\.zip$/i.test(n) ? 2 : /SAUVEGARDE.*\.html?$/i.test(n) ? 3 : /\.html?$/i.test(n) ? 4 : 9;
  const best = (l: File[]) => l.filter((f) => rank(f.name) < 9).sort((a, b) => rank(a.name) - rank(b.name))[0] ?? l[0] ?? null;
  const entries = [...(dt.items ?? [])].map((it) => ((it as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.() ?? null));
  const dir = entries.find((x) => x?.isDirectory);
  if (dir?.createReader) {
    const list = await new Promise<FsEntry[]>((ok, ko) => dir.createReader!().readEntries(ok, ko)).catch(() => []);
    const files = await Promise.all(list.filter((x) => x.isFile && x.file).map((x) => new Promise<File | null>((ok) => x.file!(ok, () => ok(null)))));
    return best(files.filter((x): x is File => !!x));
  }
  return best([...(dt.files ?? [])]);
}

/**
 * Lit un fichier de sauvegarde, quel qu'il soit : dossier .zip (logiciel + données),
 * fichier de données .json, ou « Orbit avec mes données » .html. Renvoie le texte des
 * données, et la version du logiciel rangé dans le dossier si elle est plus récente que
 * celle qui tourne (pour le dire).
 */
export async function readBackupFile(f: File): Promise<{ text: string; newerSoftware?: string }> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  // fichier vide : le plus souvent une sauvegarde pas encore envoyée par le téléphone (Google Drive
  // attend le Wi-Fi, ou l'envoi a été interrompu) — le dire clairement plutôt que « illisible »
  if (!bytes.length) throw new Error(tr("« {0} » est vide (0 octet). Si cette sauvegarde vient du téléphone, Google Drive ne l'a sans doute pas encore envoyée en entier (envoi en attente du Wi-Fi ou interrompu) : ouvre Drive sur le téléphone, attends la fin de l'envoi, puis réessaie. Sinon, choisis une sauvegarde plus ancienne (taille de plusieurs Mo).", f.name));
  const { isZip, readZip } = await import("./zip");
  if (!isZip(bytes)) return { text: new TextDecoder().decode(bytes) };
  const entries = await readZip(bytes);
  const dec = new TextDecoder();
  const data = entries.find((e) => /\.json$/i.test(e.name))
    ?? entries.find((e) => /\.html?$/i.test(e.name) && embeddedData(dec.decode(e.data)));
  if (!data) throw new Error(tr("Ce dossier ne contient pas de données Orbit (fichier Orbit-donnees-….json)."));
  let newerSoftware: string | undefined;
  for (const e of entries) {
    const m = /Orbit-logiciel-(?:v[\d.]+_)?(\d{4}-\d{2}-\d{2})_(\d{2})h(\d{2})/i.exec(e.name);
    const b = m ? `${m[1]}T${m[2]}:${m[3]}` : "";
    if (b && ORBIT_BUILD && b > ORBIT_BUILD) newerSoftware = b;
  }
  return { text: dec.decode(data.data), newerSoftware };
}

/**
 * Glisser-déposer une sauvegarde n'importe où dans la fenêtre : restauration
 * après confirmation. Les zones de dépôt des pages (import de relevés) gardent
 * la main : on n'intervient que si personne n'a traité le dépôt.
 */
export function useDropRestore(toast: (text: string, error?: boolean) => void): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!browserRepos()) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const locked = () => document.body.classList.contains("orbit-locked"); // Orbit verrouillé : aucun dépôt
    const enter = (e: DragEvent) => { if (hasFiles(e) && !locked()) { depth++; setOver(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e)) { depth = Math.max(0, depth - 1); if (!depth) setOver(false); } };
    const dragover = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      depth = 0; setOver(false);
      if (!hasFiles(e)) return;
      if (e.defaultPrevented) return; // déjà traité par une zone de dépôt de la page (Importer)
      e.preventDefault(); // sinon le navigateur ouvrirait le fichier (= l'ancienne version)
      if (locked()) return;
      const f = await droppedBackup(e.dataTransfer!);
      if (!f) return;
      // pas une sauvegarde : c'est un relevé (CSV, Excel, PDF…) → directement à l'import
      if (!isBackupName(f)) {
        if (/\.(csv|tsv|txt|xlsx|xls|ods|pdf)$/i.test(f.name)) { sendToImport(f, () => { location.hash = "#/import"; }); return; }
        toast(tr("Fichier non reconnu : glisse une sauvegarde Orbit (Orbit-donnees….json, .zip, .html) ou un relevé de plateforme (.csv, .xlsx, .ods, .pdf)."), true);
        return;
      }
      let text = "";
      try {
        const r = await readBackupFile(f);
        text = r.text;
        if (r.newerSoftware) toast(tr("Ce dossier contient un Orbit plus récent (version {0}) que celui-ci : ouvre plutôt son fichier Orbit-logiciel-….html.", versionLabel(r.newerSoftware)), true);
      } catch (err) { toast((err as Error).message, true); return; }
      if (text.trimStart().startsWith("{") && text.includes('"format":"orbit-chiffre-1"')) {
        toast(tr("Sauvegarde chiffrée : ouvre Réglages → Restaurer pour taper son mot de passe."), true);
        return;
      }
      if (/^\s*<(!doctype|html)/i.test(text) && !embeddedData(text)) {
        toast(tr("Ce fichier est un Orbit sans données : ce n'est pas une sauvegarde."), true);
        return;
      }
      if (!confirm(tr("Restaurer la sauvegarde « {0} » dans cet Orbit ?\n\nTout ce qu'Orbit contient MAINTENANT sera remplacé par le contenu de la sauvegarde. Tu gardes la version d'Orbit actuelle (la plus récente).", f.name))) return;
      try { await restoreFromText(text, f.name); }
      catch (err) { toast((err as Error).message, true); }
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", dragover);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", dragover);
      window.removeEventListener("drop", drop);
    };
  }, [toast]);
  return over;
}

/** Voile affiché pendant qu'on survole la fenêtre avec un fichier. */
export function DropVeil({ on }: { on: boolean }) {
  if (!on) return null;
  return (
    <div className="drop-veil" aria-hidden="true">
      <div>{tr("Lâche ta sauvegarde ici pour la restaurer dans cet Orbit")}</div>
    </div>
  );
}

const RESTORED_KEY = "orbit-restored";

/** Réglages écrits avec toute restauration : guide terminé, date de restauration. */
export const restoreSettings = (fileName?: string): Record<string, string> => ({
  onboarding_active: "",
  onboarding_done: "1",
  last_restore_at: new Date().toISOString(),
  last_restore_file: fileName ?? "",
});

/** Retient le résumé à afficher après le rechargement (bandeau « Sauvegarde restaurée »). */
export function rememberRestore(summary: object, fileName?: string): void {
  try { sessionStorage.setItem(RESTORED_KEY, JSON.stringify({ ...summary, fileName })); } catch { /* sans bandeau */ }
}

/**
 * Restauration complète, quel que soit le chemin (Réglages, guide, glisser-déposer) :
 * données + guide terminé enregistrés ensemble, puis ouverture du Dashboard avec
 * un bandeau de confirmation.
 */
export async function restoreFromText(text: string, fileName?: string): Promise<void> {
  const { importBackup } = await import("../database/browser-store");
  const { keepAwakeDuring } = await import("./keepalive");
  // gardée active si Orbit passe en arrière-plan (Android : notification « Orbit restaure ») ; service arrêté avant le rechargement
  const summary = await keepAwakeDuring(tr("Orbit restaure"), tr("Restauration de tes données en cours…"), () => importBackup(browserRepos()!, text, restoreSettings(fileName)),
    { ok: (r) => ({ title: tr("Restauration terminée ✓"), text: tr("{0} wallets et {1} transactions chargés.", r.wallets, r.transactions) }), fail: tr("Restauration non terminée") });
  rememberRestore(summary, fileName);
  location.hash = "#/dashboard";
  location.reload();
}

/** Bandeau vert affiché juste après une restauration : ce qui a été chargé. */
export function RestoredBanner() {
  const [info, setInfo] = useState<{ savedAt?: string; orbitVersion?: string; wallets: number; transactions: number; imports: number; fileName?: string } | null>(() => {
    try {
      const raw = sessionStorage.getItem(RESTORED_KEY);
      sessionStorage.removeItem(RESTORED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  if (!info) return null;
  const n = (k: number, one: string, many: string) => `${k.toLocaleString(locale())} ${k > 1 ? many : one}`;
  return (
    <div className="restored-banner" role="status">
      <span className="restored-check" aria-hidden="true">✓</span>
      <div>
        <strong>{tr("Sauvegarde restaurée")}{day(info.savedAt) ? tr(" (faite le {0}{1})", day(info.savedAt), info.orbitVersion ? tr(" avec Orbit version {0}", versionLabel(info.orbitVersion)) : "") : ""}.</strong>{" "}
        {n(info.wallets, "wallet", "wallets")}, {n(info.transactions, "transaction", "transactions")}{tr(" et ")}{n(info.imports, "import", "imports")}{tr(" chargés.")}{info.fileName ? <span className="faint">{tr(" Fichier : ")}{info.fileName}.</span> : null}
        <span className="faint">{tr(" Orbit ouvert : version ")}{versionLabel()}.</span>
      </div>
      <button className="btn btn-sm" onClick={() => setInfo(null)}>{tr("OK")}</button>
    </div>
  );
}
