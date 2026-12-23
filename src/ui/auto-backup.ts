import type { PortfolioApp } from "../services/app";
import { IN_APP } from "./save-file";
import { browserRepos, backupStamp } from "./backup";
import { encryptBackup } from "./backup-crypto";
import { ORBIT_BUILD } from "./backup-guard";
import { orRecord } from "../services/errors";
import { tr, displayNumber } from "./i18n";
import { isDiskFull } from "../services/disk";
export { isDiskFull };

/**
 * SAUVEGARDE (application Windows) — quand tu cliques « Sauvegarder », ou si tu réponds « Oui » à
 * la question posée à la fermeture d'Orbit ; jamais automatiquement :
 *  - une copie CHIFFRÉE dans un dossier synchronisé (Google Drive pour ordinateur, OneDrive…) :
 *    « Orbit-sauvegarde-<date>_<heure>.orbit », la dernière comme les précédentes (la date se lit sur le
 *    téléphone) + les précédentes datées ;
 *  - une copie EN CLAIR sur le PC (dossier local), au cas où le mot de passe serait perdu.
 * Réglages propres à l'appareil (localStorage) : dossiers et mot de passe, jamais copiés dans une
 * sauvegarde. Nombre de copies gardées : aussi dans les réglages d'Orbit (`backup_keep`), donc dans
 * chaque sauvegarde, et repris après une restauration.
 */
const K = { drive: "orbit_ab_drive_dir", local: "orbit_ab_local_dir", pw: "orbit_ab_pw", last: "orbit_ab_last", lastErr: "orbit_ab_error", keep: "orbit_ab_keep" };

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } },
  set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sans importance */ } },
};

export const IS_ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
/** Sauvegarde automatique possible : application de bureau (pas la version navigateur, pas Android). */
export const AUTO_BACKUP_AVAILABLE = IN_APP && !IS_ANDROID;

export interface AutoBackupConfig { driveDir: string; localDir: string; hasPassword: boolean; last: string; lastError: string; keep: number }
export function autoBackupConfig(): AutoBackupConfig {
  const keep = clampKeep(Number(ls.get(K.keep)) || 3);
  return { driveDir: ls.get(K.drive), localDir: ls.get(K.local), hasPassword: !!ls.get(K.pw), last: ls.get(K.last), lastError: ls.get(K.lastErr), keep };
}
/** Nombre de copies gardées (aussi enregistré dans les données d'Orbit). */
/** Au plus 5 copies par endroit (au-delà, la place prise sur le disque grimpe vite). */
export const MAX_KEEP = 5;
const clampKeep = (n: number) => Math.max(1, Math.min(MAX_KEEP, Math.round(n) || 3));
export function setBackupKeep(keep: number) {
  const k = String(clampKeep(keep));
  ls.set(K.keep, k);
  void appRef?.setSetting("backup_keep", k).catch(orRecord("auto-backup:réglage", undefined));
  // nombre baissé : les copies en trop sont effacées tout de suite (pas au prochain « Sauvegarder »)
  void pruneBackups().catch(orRecord("auto-backup:ménage", undefined));
}
const LOCAL_RE = /^Orbit-donnees-.*\.json$/;
const DRIVE_RE = /^Orbit-sauvegarde-\d.*\.orbit$/;
/** Efface les copies au-delà du nombre gardé (N copies par endroit). */
export async function pruneBackups(): Promise<void> {
  if (!AUTO_BACKUP_AVAILABLE) return;
  const c = autoBackupConfig();
  const { exists } = await import("@tauri-apps/plugin-fs");
  if (c.localDir && (await exists(c.localDir))) await keepLatest(c.localDir, LOCAL_RE, c.keep);
  if (c.driveDir && (await exists(c.driveDir))) { await archiveLatest(c.driveDir); await keepLatest(c.driveDir, DRIVE_RE, c.keep); }
}
/** Place prise par les sauvegardes d'Orbit, par endroit (fichiers d'Orbit seulement). */
export async function backupUsage(): Promise<{ local: { n: number; bytes: number } | null; drive: { n: number; bytes: number } | null }> {
  const c = autoBackupConfig();
  const { readDir, stat, exists } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const one = async (dir: string, re: RegExp) => {
    if (!dir || !(await exists(dir))) return null;
    let n = 0, bytes = 0;
    for (const e of await readDir(dir)) {
      if (!e.isFile || !re.test(e.name)) continue;
      n++; bytes += Number((await stat(await join(dir, e.name)).catch(() => ({ size: 0 }))).size) || 0;
    }
    return { n, bytes };
  };
  return { local: await one(c.localDir, LOCAL_RE), drive: await one(c.driveDir, /^Orbit-sauvegarde.*\.orbit$/) };
}
let appRef: PortfolioApp | null = null;
/** Réglage gardé dans les données d'Orbit (restauré avec elles) → cet appareil. */
async function adoptSavedKeep(app: PortfolioApp) {
  const s = (await app.settings()) as Record<string, string | undefined>;
  if (Number(s.backup_keep) > 0) ls.set(K.keep, String(clampKeep(Number(s.backup_keep))));
  else if (ls.get(K.keep)) await app.setSetting("backup_keep", ls.get(K.keep));
}
/** Mot de passe de sauvegarde enregistré sur cet appareil (affiché à la demande, 👁). */
export function savedBackupPassword(): string { return ls.get(K.pw); }
export function setAutoBackupConfig(c: { driveDir?: string; localDir?: string; password?: string }) {
  if (c.driveDir !== undefined) ls.set(K.drive, c.driveDir);
  if (c.localDir !== undefined) ls.set(K.local, c.localDir);
  if (c.password !== undefined) ls.set(K.pw, c.password);
}

/** Choisir un dossier (fenêtre du système). */
export async function pickFolder(title: string): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ directory: true, multiple: false, title });
  return typeof r === "string" ? r : null;
}
/** Dossier local proposé par défaut : Documents\Orbit-sauvegardes. */
export async function defaultLocalDir(): Promise<string> {
  const { documentDir, join } = await import("@tauri-apps/api/path");
  return join(await documentDir(), "Orbit-sauvegardes");
}

async function keepLatest(dir: string, re: RegExp, keep: number) {
  const { readDir, remove } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const files = (await readDir(dir)).filter((e) => e.isFile && re.test(e.name)).map((e) => e.name).sort().reverse();
  for (const f of files.slice(Math.max(0, keep))) await remove(await join(dir, f)).catch(orRecord("auto-backup:remove", undefined));
}

/** Message lisible pour une écriture refusée. */
function explain(msg: string, where: string): string {
  if (isDiskFull(msg)) return tr("disque plein ({0}) : libère de la place sur ton PC (Corbeille, Téléchargements…) puis réessaie. Tes données dans Orbit ne sont pas touchées.", where);
  // depuis V1.27.1, Orbit n'a accès qu'aux dossiers choisis dans une fenêtre du système : un dossier réglé avant doit être rechoisi une fois
  if (/forbidden|not allowed|scope|denied/i.test(msg)) return tr("Orbit n'a plus accès à ce dossier ({0}) : pour ta sécurité, il n'accède désormais qu'aux dossiers que tu choisis toi-même. Rechoisis-le une fois dans Réglages → Sauvegarde automatique (« Changer »).", where);
  return msg;
}

/**
 * Écrit un fichier de sauvegarde SANS JAMAIS perdre la dernière bonne copie :
 *  1. les copies au-delà du nombre gardé (restes d'anciennes versions) sont effacées ;
 *  2. le nouveau fichier est écrit ; en cas d'échec (disque plein…), le morceau écrit est supprimé
 *     et les copies existantes restent intactes ;
 *  3. seulement ensuite, la plus ancienne copie en trop est effacée.
 */
async function writeBackup(dir: string, name: string, text: string, rotate: { re: RegExp; keep: number } | null) {
  const { writeTextFile, mkdir, exists, remove } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  if (rotate) await keepLatest(dir, rotate.re, rotate.keep);
  const path = await join(dir, name);
  try { await writeTextFile(path, text); }
  catch (e) { await remove(path).catch(() => undefined); throw e; }
  if (rotate) await keepLatest(dir, rotate.re, rotate.keep);
}

/**
 * Drive : chaque copie porte sa date et son heure (« Orbit-sauvegarde-2026-01-15_18h30.orbit ») : la plus récente se
 * reconnaît tout de suite sur le téléphone. La nouvelle est d'abord écrite à côté (« .partiel »), puis prend son nom
 * une fois complète ; les copies en trop sont effacées ensuite. Une ancienne « Orbit-sauvegarde.orbit » (versions
 * jusqu'à la 1.38.4) reçoit sa propre date.
 */
async function writeDriveBackup(dir: string, enc: string, keep: number, stamp: string) {
  const { writeTextFile, mkdir, exists, remove, rename } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  await keepLatest(dir, DRIVE_RE, keep); // restes d'anciennes versions (sans toucher la dernière)
  const part = await join(dir, "Orbit-sauvegarde.orbit.partiel");
  try { await writeTextFile(part, enc); }
  catch (e) { await remove(part).catch(() => undefined); throw e; }
  await archiveLatest(dir);
  const dest = await join(dir, `Orbit-sauvegarde-${stamp}.orbit`);
  if (await exists(dest)) await remove(dest); // deux sauvegardes dans la même minute : la nouvelle, déjà complète, remplace
  await rename(part, dest);
  await keepLatest(dir, DRIVE_RE, keep);
}

/** « Orbit-sauvegarde.orbit » actuel → « Orbit-sauvegarde-<sa date>.orbit » (avant d'écrire le nouveau). */
async function archiveLatest(dir: string) {
  const { exists, stat, rename, remove } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const cur = await join(dir, "Orbit-sauvegarde.orbit");
  if (!(await exists(cur))) return;
  const st = await stat(cur).catch(() => null);
  const when = st?.mtime ? new Date(st.mtime) : new Date(Date.now() - 60_000);
  const stamp = when.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "_").replace(":", "h");
  const dest = await join(dir, `Orbit-sauvegarde-${stamp}.orbit`);
  // une copie datée identique existe déjà (anciennes versions d'Orbit) : l'ancienne « dernière » est en double
  if (await exists(dest)) await remove(cur).catch(orRecord("auto-backup:doublon", undefined));
  else await rename(cur, dest).catch(orRecord("auto-backup:renommer", undefined));
}

/** Fait la sauvegarde maintenant (copie chiffrée + copie en clair). Renvoie un résumé. */
export async function runAutoBackup(app: PortfolioApp): Promise<string> {
  const c = autoBackupConfig();
  if (!c.driveDir && !c.localDir) return tr("Sauvegarde non réglée");
  const repos = browserRepos();
  if (!repos) return tr("Données indisponibles");
  const { exportBackup } = await import("../database/browser-store");
  const json = await exportBackup(repos, ORBIT_BUILD);
  const stamp = backupStamp();
  const mo = displayNumber(new Blob([json]).size / 1048576, 1, 1);
  const done: string[] = [];
  const failed: string[] = [];
  // chaque copie est indépendante : si l'une échoue (disque plein…), l'autre est quand même faite
  if (c.localDir) {
    try {
      await writeBackup(c.localDir, `Orbit-donnees-${stamp}.json`, json, { re: LOCAL_RE, keep: c.keep });
      done.push(tr("copie en clair sur le PC"));
    } catch (e) { failed.push(tr("copie sur le PC : {0}", explain((e as Error).message || String(e), c.localDir.slice(0, 2)))); }
  }
  const pw = ls.get(K.pw);
  if (c.driveDir && pw) {
    try {
      const enc = await encryptBackup(json, pw);
      // une seule copie de chaque sauvegarde (avant, la dernière existait en double)
      await writeDriveBackup(c.driveDir, enc, c.keep, stamp);
      done.push(tr("copie chiffrée dans le dossier synchronisé"));
    } catch (e) { failed.push(tr("copie chiffrée : {0}", explain((e as Error).message || String(e), c.driveDir.slice(0, 2)))); }
  }
  if (done.length) {
    const now = new Date().toISOString();
    ls.set(K.last, now);
    // écrit sans « modification » (sinon la sauvegarde se relancerait elle-même sans fin)
    await app.repos.settings.set("last_backup_at", now);
  }
  ls.set(K.lastErr, failed.join(" · "));
  if (!done.length) throw new Error(tr("Sauvegarde impossible — {0}", failed.join(" · ")));
  return tr("Sauvegarde faite ({0} Mo) : {1}", mo, done.join(" et ")) + (failed.length ? tr(" — mais {0}", failed.join(" · ")) : "");
}

/**
 * Téléphone : sauvegarde chiffrée « Orbit-sauvegarde-<date>.orbit », enregistrée où l'on veut
 * (Google Drive, dans le sélecteur du téléphone). Sans mot de passe enregistré : en clair (.json).
 */
export async function phoneBackup(app: PortfolioApp): Promise<string | null> {
  const repos = browserRepos();
  if (!repos) return tr("Données indisponibles");
  const { exportBackup } = await import("../database/browser-store");
  const { saveFile } = await import("./save-file");
  const { setBusy } = await import("./busy");
  // gardée active si Orbit passe en arrière-plan, avec sa progression dans la notification Android
  // (avant : sans service, Android mettait la page en pause et la sauvegarde ne reprenait qu'au retour)
  const { backgroundTask } = await import("./keepalive");
  const job = backgroundTask(tr("Orbit sauvegarde"));
  try {
    setBusy({ text: tr("Préparation des données…") });
    job.step(tr("Préparation des données…"), 2);
    const json = await exportBackup(repos, ORBIT_BUILD);
    const pw = ls.get(K.pw);
    const stamp = backupStamp();
    if (pw) { setBusy({ text: tr("Chiffrement de la sauvegarde…") }); job.step(tr("Chiffrement de la sauvegarde…"), 15); }
    const blob = pw ? new Blob([await encryptBackup(json, pw)], { type: "application/octet-stream" }) : new Blob([json], { type: "application/json" });
    const name = pw ? `Orbit-sauvegarde-${stamp}.orbit` : `Orbit-donnees-${stamp}.json`;
    const mo = displayNumber(blob.size / 1048576, 1, 1);
    setBusy(null); // le sélecteur du téléphone s'ouvre : choix de l'emplacement
    await job.pause(); // fenêtre du système : service en pause, repris dès le fichier choisi
    const ok = await saveFile(blob, name, (done, total) => {
      setBusy({ text: tr("Enregistrement de la sauvegarde…"), done, total });
      job.progress(tr("Enregistrement : {0} % ({1} Mo)", Math.round((done / Math.max(1, total)) * 100), mo), done, total, 20, 100);
    });
    if (!ok) { await job.cancel(); return null; } // annulé
    const at = new Date().toISOString();
    await app.repos.settings.set("last_backup_at", at);
    rememberBackupDone({ at, name, mo });
    await job.done(tr("Sauvegarde terminée ✓"), tr("{0} ({1} Mo) enregistrée.", name, mo));
    return tr("Sauvegarde enregistrée : {0} ({1} Mo){2}", name, mo, pw ? "" : tr(" — en clair : choisis un mot de passe pour la chiffrer"));
  } catch (e) {
    await job.fail(tr("Sauvegarde non terminée"), (e as Error).message || String(e));
    throw e;
  } finally {
    setBusy(null);
  }
}

/** Dernière sauvegarde réussie sur cet appareil : montrée dans la cloche d'Orbit (« Sauvegarde réalisée »). */
export const BACKUP_DONE_KEY = "orbit_backup_done";
export const BACKUP_DONE_EVENT = "orbit:backup-done";
export function rememberBackupDone(info: { at: string; name: string; mo: string }): void {
  ls.set(BACKUP_DONE_KEY, JSON.stringify(info));
  try { window.dispatchEvent(new Event(BACKUP_DONE_EVENT)); } catch { /* hors navigateur */ }
}
export function lastBackupDone(): { at: string; name: string; mo: string } | null {
  try { return JSON.parse(ls.get(BACKUP_DONE_KEY) || "null"); } catch { return null; }
}

/**
 * Fermeture d'Orbit (PC) : « Voulez-vous sauvegarder avant de quitter ? » — Oui : sauvegarde
 * (même chemin que le bouton « Sauvegarder »), puis fermeture ; Non : fermeture. Si la
 * sauvegarde échoue, Orbit le dit et demande s'il faut quand même quitter. Aucune sauvegarde
 * automatique par ailleurs.
 */
export function startAutoBackup(app: PortfolioApp) {
  appRef = app;
  void adoptSavedKeep(app).catch(orRecord("auto-backup:réglages", undefined));
  if (!IN_APP || IS_ANDROID) return;
  void (async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const { ask } = await import("@tauri-apps/plugin-dialog");
    await getCurrentWindow().onCloseRequested(async (event) => {
      // rien à sauvegarder (Orbit vide) : on ferme sans question
      if (!(await app.repos.wallets.all()).length && !(await app.repos.transactions.all()).length) return;
      const yes = await ask(tr("Voulez-vous sauvegarder avant de quitter ?"), { title: "Orbit", kind: "info", okLabel: tr("Oui"), cancelLabel: tr("Non") }).catch(() => false);
      if (!yes) return;
      try {
        await saveNow(app);
      } catch (e) {
        const quit = await ask(tr("La sauvegarde a échoué : {0}\n\nQuitter quand même ?", tr((e as Error).message)), { title: "Orbit", kind: "warning", okLabel: tr("Quitter"), cancelLabel: tr("Rester dans Orbit") }).catch(() => true);
        if (!quit) event.preventDefault();
      }
    });
  })().catch(orRecord("auto-backup:fermeture-init", undefined));
}

/**
 * « Sauvegarder » (Réglages, guide) : même chemin partout — sauvegarde automatique réglée sur PC
 * (Drive chiffré + PC en clair) ; téléphone : fichier « Orbit-sauvegarde-<date>.orbit » ; sinon fichiers à
 * télécharger. Renvoie le message à afficher.
 */
export async function saveNow(app: PortfolioApp): Promise<string | null> {
  const c = autoBackupConfig();
  if (AUTO_BACKUP_AVAILABLE && (c.localDir || (c.driveDir && c.hasPassword))) return runAutoBackup(app);
  if (IS_ANDROID && IN_APP) return phoneBackup(app);
  const { saveBackup } = await import("./backup");
  return saveBackup(app);
}
