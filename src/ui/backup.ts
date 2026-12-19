import type { PortfolioApp } from "../services/app";
import type { PersistableRepos } from "../database/memory";
import { ORBIT_BUILD, versionLabel, versionSlug } from "./backup-guard";

/** Stockage du navigateur (version sans installation), ou null dans l'app installée. */
import { IN_APP, saveFile } from "./save-file";
import { locale, tr } from "./i18n";
/** Application installée (Tauri) : pas de « logiciel » HTML à sauvegarder (l'installeur le remplace). */
export { IN_APP };
export const browserRepos = () => (window as unknown as { __portfoliox?: { repos: PersistableRepos } }).__portfoliox?.repos ?? null;

/**
 * Orbit + tes données dans un seul fichier HTML : il s'ouvre d'un double-clic
 * dans n'importe quel navigateur, sur n'importe quel ordinateur, et charge tes
 * données (automatiquement si le navigateur est vide, sinon après confirmation).
 * Reconstruit à partir de la page elle-même : style, script et icône d'Orbit.
 */
export function selfContainedHtml(json: string | null): string {
  const css = [...document.querySelectorAll("style")].map((x) => x.textContent ?? "").join("\n");
  const js = [...document.querySelectorAll("script:not([type])")].map((x) => x.textContent ?? "").join("\n").replace(/<\/script/gi, "<\\/script");
  const icon = (document.querySelector('link[rel="icon"]') as HTMLLinkElement | null)?.href ?? "";
  // les données en base64 : aucun caractère ne peut casser la page
  const bytes = new TextEncoder().encode(json ?? "");
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return tr("<!doctype html>\n<html lang=\"fr\" data-theme=\"dark\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{0}</title>\n<link rel=\"icon\" href=\"{1}\">\n<style>{2}</style>\n</head>\n<body>\n<div id=\"root\"><p style=\"font-family:system-ui;padding:40px;color:#8d98ad\">Chargement de Orbit{3}…</p></div>\n{4}\n<script>{5}</script>\n</body>\n</html>", json === null ? tr("Orbit — version {0}", versionLabel()) : tr("Orbit — SAUVEGARDE du {0}", new Date().toLocaleDateString(locale())), icon, css, json === null ? "" : tr(" et de tes données"), json === null ? "" : `<script type="application/json" id="orbit-data">${btoa(bin)}</script>`, js);
}

/** Texte du fichier LISEZMOI rangé dans le dossier de sauvegarde. */
function readme(software: string, data: string): string {
  return [
    "ORBIT — SAUVEGARDE",
    "",
    tr("Ce dossier contient deux choses distinctes :"),
    "",
    `  ${software}`,
    tr("      Le LOGICIEL Orbit, version {0}.", versionLabel()),
    tr("      Double-clic pour l'ouvrir. La version est écrite dans le nom du fichier,"),
    tr("      et dans Orbit : Réglages → Tes données."),
    "",
    `  ${data}`,
    tr("      Tes DONNÉES (wallets, transactions, imports, réglages, notes), du {0}.", new Date().toLocaleString(locale())),
    tr("      Pour les reprendre : ouvre ton Orbit le plus récent, puis glisse ce fichier"),
    tr("      (ou tout ce dossier .zip) dans sa fenêtre, ou Réglages → Restaurer."),
    "",
    tr("Tu peux garder plusieurs dossiers : le nom de chaque fichier dit sa version et sa date."),
    "",
  ].join("\r\n");
}

/** Nom du dossier de sauvegarde du jour. */
export const backupStamp = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "_").replace(":", "h");

/** Télécharge un fichier (dossier Téléchargements). */
function download(blob: Blob, name: string) {
  void saveFile(blob, name);
}

interface DirHandle {
  name: string;
  getDirectoryHandle(n: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(n: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob | string): Promise<void>; close(): Promise<void> }> }>;
}
type DirPicker = (o?: { id?: string; mode?: "readwrite"; startIn?: string }) => Promise<DirHandle>;

/**
 * Sauvegarde, et retient la date (pour le rappel). Renvoie le message à afficher, ou
 * null si l'utilisateur a annulé.
 *  - « dossier » (par défaut) : un vrai dossier « Orbit-sauvegarde-<date> » avec, séparés,
 *    le LOGICIEL (Orbit-logiciel-<version>.html), les DONNÉES (Orbit-donnees-<date>.json)
 *    et un LISEZMOI. Sur PC (Chrome, Edge) : écrit dans le dossier choisi ; ailleurs
 *    (téléphone, Firefox, Safari) : les fichiers arrivent séparément dans Téléchargements.
 *  - « zip » : les mêmes fichiers dans un dossier compressé ; « html » : logiciel et données
 *    en un seul fichier ; « json » : les données seules.
 */
/** Sauvegarde, gardée active si Orbit passe en arrière-plan (Android : notification « Orbit sauvegarde »). */
export async function saveBackup(app: PortfolioApp, kind: "dossier" | "zip" | "html" | "json" = "dossier"): Promise<string | null> {
  const { keepAwakeDuring } = await import("./keepalive");
  return keepAwakeDuring(tr("Orbit sauvegarde"), tr("Sauvegarde de tes données en cours…"), () => saveBackupNow(app, kind));
  // (version navigateur / PC : pas de notification de fin, le message s'affiche dans Orbit)
}

async function saveBackupNow(app: PortfolioApp, kind: "dossier" | "zip" | "html" | "json"): Promise<string | null> {
  const repos = browserRepos();
  if (!repos) return null;
  const { exportBackup } = await import("../database/browser-store");
  const json = await exportBackup(repos, ORBIT_BUILD);
  const day = new Date().toISOString().slice(0, 10);
  const stamp = backupStamp();
  const software = `Orbit-logiciel-${versionSlug()}.html`;
  const data = `Orbit-donnees-${stamp}.json`;
  const files = () => IN_APP
    ? [{ name: data, blob: new Blob([json], { type: "application/json" }) }]
    : [
      { name: software, blob: new Blob([selfContainedHtml(null)], { type: "text/html" }) },
      { name: data, blob: new Blob([json], { type: "application/json" }) },
      { name: "LISEZMOI.txt", blob: new Blob([readme(software, data)], { type: "text/plain" }) },
    ];
  if (IN_APP) {
    // application (Windows, Android) : un seul fichier de données (le logiciel, c'est
    // l'installeur), enregistré où tu veux par la fenêtre « Enregistrer sous » du système
    // (une WebView Android ne sait pas « télécharger » un fichier généré).
    if (!(await saveFile(new Blob([json], { type: "application/json" }), data))) return null; // annulé
    await app.setSetting("last_backup_at", new Date().toISOString());
    return tr("Sauvegarde enregistrée : {0}. Pour la reprendre : Réglages → Restaurer (ou glisse le fichier dans la fenêtre sur PC).", data);
  }
  let msg: string;
  if (kind === "dossier") {
    const picker = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker;
    let written: string | null = null;
    if (picker) {
      try {
        const root = await picker({ id: "orbit-sauvegarde", mode: "readwrite", startIn: "documents" });
        const dir = await root.getDirectoryHandle(`Orbit-sauvegarde-${stamp}`, { create: true });
        for (const f of files()) {
          const w = await (await dir.getFileHandle(f.name, { create: true })).createWritable();
          await w.write(f.blob); await w.close();
        }
        written = `${root.name} / Orbit-sauvegarde-${stamp}`;
      } catch (e) {
        if ((e as Error).name === "AbortError") return null; // annulé par l'utilisateur
        // accès au dossier refusé (réglage du navigateur…) : téléchargements séparés ci-dessous
      }
    }
    if (written) msg = tr("Sauvegarde enregistrée : dossier « {0} » (logiciel + données)", written);
    else {
      // navigateur sans accès aux dossiers : deux fichiers distincts dans Téléchargements
      const [sw, dt] = files();
      download(sw!.blob, sw!.name);
      await new Promise((r) => setTimeout(r, 600));
      download(dt!.blob, dt!.name);
      msg = tr("Sauvegarde téléchargée : deux fichiers, le logiciel (Orbit-logiciel-…) et tes données (Orbit-donnees-…). Si le navigateur demande d'autoriser plusieurs téléchargements, accepte.");
    }
  } else if (kind === "zip") {
    const { makeZip } = await import("./zip");
    const parts = await Promise.all(files().map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })));
    download(new Blob([makeZip(parts) as Uint8Array<ArrayBuffer>], { type: "application/zip" }), `Orbit-sauvegarde-${stamp}.zip`);
    msg = tr("Sauvegarde téléchargée (dossier compressé .zip)");
  } else if (kind === "html") {
    download(new Blob([selfContainedHtml(json)], { type: "text/html" }), `Orbit-SAUVEGARDE-${day}.html`);
    msg = tr("Sauvegarde téléchargée (un seul fichier)");
  } else {
    download(new Blob([json], { type: "application/json" }), data);
    msg = tr("Données téléchargées");
  }
  await app.setSetting("last_backup_at", new Date().toISOString());
  return msg;
}
