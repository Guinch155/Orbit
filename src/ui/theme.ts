/**
 * Thème de l'interface : sombre, clair, ou personnalisé (une image de fond choisie par
 * l'utilisateur, posée sous l'interface sombre, avec un voile réglable pour garder les chiffres
 * lisibles). L'image est réduite et compressée avant d'être gardée dans les réglages
 * (`wallpaper_custom`, data URL) ; `wallpaper_dim` = voile en % (0–85).
 */
export type ThemeChoice = "dark" | "light" | "custom";

export function applyTheme(s: { theme?: string; wallpaper_custom?: string; wallpaper_dim?: string }): void {
  const root = document.documentElement;
  const custom = s.theme === "custom" && !!s.wallpaper_custom;
  root.dataset.theme = custom ? "custom" : s.theme === "light" ? "light" : "dark";
  if (custom) {
    root.style.setProperty("--wallpaper-custom", `url("${s.wallpaper_custom}")`);
    root.style.setProperty("--wall-dim", String(dimOf(s.wallpaper_dim) / 100));
  } else {
    root.style.removeProperty("--wallpaper-custom");
  }
  // copie locale : appliquée dès le démarrage, avant la lecture des données (pas d'éclair sombre)
  try { localStorage.setItem(BOOT_KEY, JSON.stringify({ theme: s.theme, wallpaper_custom: custom ? s.wallpaper_custom : "", wallpaper_dim: s.wallpaper_dim })); } catch { /* plein ou indisponible */ }
}

const BOOT_KEY = "orbit-theme";
/** Au démarrage : dernier thème connu, tout de suite. */
export function applyBootTheme(): void {
  try { const v = localStorage.getItem(BOOT_KEY); if (v) applyTheme(JSON.parse(v)); } catch { /* rien */ }
}

export const dimOf = (v: string | undefined): number => {
  const n = Number(v ?? 45);
  return Number.isFinite(n) ? Math.max(0, Math.min(85, n)) : 45;
};

/** Image choisie → JPEG d'au plus 2560 px de large (≈ 200–500 Ko), prête à être gardée. */
export async function imageToDataUrl(file: File, max = 2560): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image illisible")); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("image illisible");
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
