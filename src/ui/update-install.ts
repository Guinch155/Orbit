import { tr } from "./i18n";
import { IN_APP, saveFile } from "./save-file";
import type { UpdateInfo } from "./update-check";

/**
 * Mise à jour depuis Orbit : télécharge le fichier de CET appareil, vérifie qu'il est intact, puis
 * ouvre l'installateur du système. Rien ne s'installe sans l'accord donné au système.
 *  - Seul un fichier publié dans le dépôt d'Orbit est accepté, avec l'empreinte SHA-256 donnée par GitHub.
 *  - Android refuse en plus toute mise à jour qui n'a pas la signature de la version installée.
 */
export const DOWNLOAD_PREFIX = "https://github.com/Guinch155/Orbit/releases/download/";
export type InstallResult = "opened" | "permission" | "saved" | "cancelled";

/** Cette version peut-elle être installée depuis Orbit ? (sinon : page GitHub) */
export const canInstall = (u: UpdateInfo, inApp = IN_APP): boolean =>
  inApp && !!u.file && !!u.fileUrl?.startsWith(DOWNLOAD_PREFIX) && /^[0-9a-f]{64}$/.test(u.sha256 ?? "");

export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Lit la réponse en entier, avec la progression, et contrôle son empreinte. */
export async function readVerified(r: Response, sha256: string, size: number, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const total = size || Number(r.headers.get("content-length")) || 0;
  const parts: Uint8Array[] = [];
  let done = 0;
  const reader = r.body?.getReader();
  if (reader) for (;;) {
    if (signal?.aborted) { await reader.cancel().catch(() => undefined); throw new Error("Téléchargement annulé"); }
    const x = await reader.read();
    if (x.done) break;
    parts.push(x.value); done += x.value.length; onProgress(done, total);
  } else { const b = new Uint8Array(await r.arrayBuffer()); parts.push(b); done = b.length; }
  const bytes = new Uint8Array(done);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== sha256) throw new Error("Fichier incomplet ou modifié : il n'a pas été ouvert. Réessaie.");
  onProgress(done, total || done);
  return bytes;
}

export async function installUpdate(u: UpdateInfo, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<InstallResult> {
  if (!canInstall(u)) throw new Error("Cette version ne peut pas être installée depuis Orbit.");
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) {
    const { invoke } = await import("@tauri-apps/api/core");
    const { keepAwakeDuring } = await import("./keepalive");
    // téléchargement fait par Android (95 Mo ne passent pas bien par la page) ; progression relue chaque demi-seconde
    const timer = setInterval(() => void invoke<{ done?: number; total?: number }>("plugin:keepalive|update_progress").then((p) => { if (p.done) onProgress(p.done, p.total || u.size || 0); }).catch(() => undefined), 500);
    try {
      const r = await keepAwakeDuring("Orbit se met à jour", "Téléchargement en cours…", () => invoke<{ state?: string }>("plugin:keepalive|install_update", { url: u.fileUrl, sha256: u.sha256, size: u.size ?? 0 }));
      return r.state === "permission" ? "permission" : "opened";
    } finally { clearInterval(timer); }
  }
  const http = await import("@tauri-apps/plugin-http");
  const bytes = await readVerified(await http.fetch(u.fileUrl!, { headers: { "User-Agent": "Orbit-update-check" }, signal }), u.sha256!, u.size ?? 0, onProgress, signal);
  // Linux : l'AppImage remplace l'ancienne à l'endroit choisi (rien à « installer »)
  if (/linux/i.test(ua)) return (await saveFile(new Blob([bytes as BlobPart], { type: "application/octet-stream" }), u.file!)) ? "saved" : "cancelled";
  const { appCacheDir, join } = await import("@tauri-apps/api/path");
  const { mkdir, writeFile } = await import("@tauri-apps/plugin-fs");
  const dir = await join(await appCacheDir(), "mise-a-jour");
  await mkdir(dir, { recursive: true });
  const path = await join(dir, u.file!);
  await writeFile(path, bytes);
  const { openPath } = await import("@tauri-apps/plugin-opener");
  await openPath(path);
  return "opened";
}

export const installMessage = (r: InstallResult): string =>
  r === "permission" ? tr("Autorise Orbit à installer des applications, puis reviens ici et appuie de nouveau.")
    : r === "saved" ? tr("Fichier enregistré : remplace l'ancien, puis rends-le exécutable si ton système le demande.")
      : r === "cancelled" ? tr("Téléchargement annulé") : tr("L'installateur s'ouvre : suis ses étapes. Tes données sont gardées.");
