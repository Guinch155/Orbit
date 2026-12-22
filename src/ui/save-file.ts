
import { tr } from "./i18n";/**
 * Enregistrer un fichier produit par Orbit (sauvegarde, CSV, rapport fiscal…).
 * - Version HTML : téléchargement classique (dossier Téléchargements).
 * - Application (Windows, Android) : fenêtre « Enregistrer sous » du système, puis écriture
 *   par le plugin fs — une WebView Android ne sait pas télécharger un fichier généré.
 * Renvoie false si l'utilisateur a annulé.
 */
export const IN_APP = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Chemin du dernier fichier enregistré dans l'application (null dans un navigateur) : pour l'ouvrir ensuite. */
export let lastSavedPath: string | null = null;

export async function saveFile(blob: Blob, name: string, onProgress?: (done: number, total: number) => void): Promise<boolean> {
  if (IN_APP) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1];
    // Android : le type du fichier est donné directement (type MIME). Une extension inconnue du
    // téléphone (« .orbit ») donnait une liste de types VIDE au sélecteur, qui cachait alors
    // Google Drive et la liste des emplacements.
    const MIME: Record<string, string> = { orbit: "application/octet-stream", json: "application/json", csv: "text/csv", pdf: "application/pdf", zip: "application/zip", html: "text/html", htm: "text/html", txt: "text/plain" };
    const filters = ext ? [{ name: ext.toUpperCase(), extensions: [IS_ANDROID ? MIME[ext.toLowerCase()] ?? "application/octet-stream" : ext] }] : IS_ANDROID ? [{ name: "Fichier", extensions: ["application/octet-stream"] }] : undefined;
    const { aroundSystemDialog } = await import("./keepalive");
    const path = await aroundSystemDialog(() => save({ defaultPath: name, ...(filters ? { filters } : {}) }));
    if (!path) return false;
    lastSavedPath = String(path);
    onProgress?.(0, blob.size);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (IS_ANDROID && /^content:/.test(String(path))) await saveViaCopy(String(path), bytes, name, onProgress);
    else await writeAppFile(path, bytes, name, onProgress);
    return true;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}

const IS_ANDROID = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

/**
 * Android, emplacement choisi dans le sélecteur (Google Drive…) : la sauvegarde est d'abord écrite
 * dans le cache d'Orbit (fichier local, fiable), puis COPIÉE par Android lui-même vers
 * l'emplacement choisi. Écrite morceau par morceau directement sur Drive, elle arrivait parfois
 * VIDE (0 Ko). La taille finale est contrôlée quand le fournisseur la donne.
 */
async function saveViaCopy(uri: string, bytes: Uint8Array, name: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  const { appCacheDir, join } = await import("@tauri-apps/api/path");
  const { mkdir } = await import("@tauri-apps/plugin-fs");
  const dir = await appCacheDir();
  await mkdir(dir, { recursive: true }).catch(() => undefined);
  const tmp = await join(dir, `envoi-${Date.now()}.tmp`);
  // écriture locale : 90 % de la barre ; la copie vers Drive : le reste
  await writeAppFile(tmp, bytes, name, (d, t) => onProgress?.(Math.round(d * 0.9), t));
  const { invoke } = await import("@tauri-apps/api/core");
  let r: { written?: number; size?: number; readBack?: number };
  try { r = await invoke<{ written?: number; size?: number; readBack?: number }>("plugin:keepalive|copy_to_uri", { src: tmp, uri }); }
  catch (e) { throw new Error(tr("« {0} » n'a pas pu être copié vers l'emplacement choisi ({1}). Recommence, ou choisis un autre emplacement.", name, tr(e instanceof Error ? e.message : String(e)))); }
  if ((r.written ?? 0) < bytes.length) throw new Error(tr("« {0} » a été mal enregistré ({1} octets au lieu de {2}). Recommence.", name, r.written ?? 0, bytes.length));
  // taille annoncée trop petite (Google Drive : 0 tant que l'envoi est en cours) : c'est la relecture
  // du fichier qui tranche ; elle seule peut confirmer qu'il est complet
  const complete = typeof r.readBack === "number" && r.readBack >= bytes.length;
  if (!complete && typeof r.size === "number" && r.size >= 0 && r.size < bytes.length) throw new Error(tr("« {0} » est arrivé incomplet sur l'emplacement choisi ({1} octets au lieu de {2}). Recommence, ou choisis un autre emplacement.", name, r.size, bytes.length));
  onProgress?.(bytes.length, bytes.length);
}
const CHUNK = 512 * 1024;

/**
 * Écrit un fichier choisi par l'utilisateur (application).
 * Android : par morceaux de 512 Ko. Un gros fichier (une sauvegarde fait plusieurs dizaines de
 * Mo) envoyé d'un seul bloc ne passait pas le pont entre l'interface et le téléphone : le
 * fichier restait vide (0 octet) — cas réel d'une sauvegarde sur Google Drive.
 * Puis contrôle de la taille écrite : un fichier incomplet est signalé tout de suite, jamais le
 * jour où l'on veut le restaurer.
 */
export async function writeAppFile(path: string, bytes: Uint8Array, name = tr("le fichier"), onProgress?: (done: number, total: number) => void): Promise<void> {
  const fs = await import("@tauri-apps/plugin-fs");
  if (!IS_ANDROID) { await fs.writeFile(path, bytes); onProgress?.(bytes.length, bytes.length); return; }
  // mode « w » (sans « t ») : le seul que tous les fournisseurs acceptent, Google Drive compris ;
  // le fichier choisi dans le sélecteur est neuf (vide). Écrasé, un ancien fichier plus long
  // laisserait une fin parasite : la restauration la reconnaît et l'ignore.
  const why = (e: unknown) => (e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e) ?? "") || tr("sans détail");
  let file: Awaited<ReturnType<typeof fs.open>>;
  // « read: false » explicite : sinon le module de fichiers d'Android ouvre en lecture-écriture (« rw »),
  // mode que Google Drive refuse (« Unsupported mode: rw ») — en écriture seule (« w ») tout passe
  try { file = await fs.open(path, { read: false, write: true, create: true }); }
  catch (e) { throw new Error(tr("Impossible d'ouvrir « {0} » pour l'écrire ({1}). Choisis un autre emplacement.", name, why(e))); }
  let size: number | null = null;
  try {
    for (let off = 0; off < bytes.length; ) {
      const part = bytes.subarray(off, Math.min(off + CHUNK, bytes.length));
      // un morceau refusé une fois (Google Drive, connexion) : un second essai avant d'abandonner
      let n: number;
      try { n = await file.write(part); } catch { await new Promise((r) => setTimeout(r, 400)); n = await file.write(part).catch((e: unknown) => { throw new Error(tr("« {0} » : écriture interrompue à {1} % ({2}). Recommence.", name, Math.round((off / bytes.length) * 100), why(e))); }); }
      // certains fournisseurs ne renvoient pas le nombre d'octets écrits : le morceau est alors compté entier
      off += typeof n === "number" && n > 0 ? n : part.length;
      onProgress?.(Math.min(off, bytes.length), bytes.length);
    }
    try { size = Number((await file.stat()).size); } catch { size = null; } // contrôle impossible : rien à conclure
  } finally {
    await file.close().catch(() => undefined);
  }
  if (size !== null && Number.isFinite(size) && size < bytes.length) {
    throw new Error(tr("« {0} » a été mal enregistré ({1} octets au lieu de {2}). Recommence, ou choisis un autre emplacement.", name, size, bytes.length));
  }
}
