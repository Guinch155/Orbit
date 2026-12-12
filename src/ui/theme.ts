/**
 * Thème de l'interface : sombre, clair, ou personnalisé (une image de fond choisie par
 * l'utilisateur, posée sous l'interface sombre, avec un voile réglable pour garder les chiffres
 * lisibles). L'image est réduite et compressée avant d'être gardée dans les réglages
 * (`wallpaper_custom`, data URL) ; `wallpaper_dim` = voile en % (0–85).
 */
export type ThemeChoice = "dark" | "light" | "custom";

export type ThemeSettings = { theme?: string; wallpaper_custom?: string; wallpaper_dim?: string; wallpaper_tf?: string };

/** Cadrage de l'image : décalage (en % de l'écran), zoom, rotation (degrés). */
export interface WallTf { x: number; y: number; s: number; r: number }
export const TF0: WallTf = { x: 0, y: 0, s: 1, r: 0 };
export function tfOf(v: string | undefined): WallTf {
  try {
    const o = JSON.parse(v ?? "") as Partial<WallTf>;
    const n = (x: unknown, d: number, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
    return { x: n(o.x, 0, -100, 100), y: n(o.y, 0, -100, 100), s: n(o.s, 1, 0.2, 5), r: n(o.r, 0, -180, 180) };
  } catch { return { ...TF0 }; }
}

/** Calque du fond personnalisé (créé à la demande, sous toute l'interface). */
function wallLayer(): HTMLElement {
  let el = document.getElementById("orbit-wall");
  if (!el) { el = document.createElement("div"); el.id = "orbit-wall"; el.setAttribute("aria-hidden", "true"); el.appendChild(document.createElement("i")); document.body.prepend(el); }
  return el;
}
/** Applique un cadrage (sans rien enregistrer) : utilisé en direct pendant l'ajustement. */
export function setWallTransform(tf: WallTf, dim?: number): void {
  const st = document.documentElement.style;
  st.setProperty("--wx", `${tf.x}vw`); st.setProperty("--wy", `${tf.y}vh`);
  st.setProperty("--ws", String(tf.s)); st.setProperty("--wr", `${tf.r}deg`);
  if (dim !== undefined) st.setProperty("--wall-dim", String(dim / 100));
}

export function applyTheme(s: ThemeSettings): void {
  const root = document.documentElement;
  const custom = s.theme === "custom" && !!s.wallpaper_custom;
  root.dataset.theme = custom ? "custom" : s.theme === "light" ? "light" : "dark";
  if (custom) {
    wallLayer();
    root.style.setProperty("--wallpaper-custom", `url("${s.wallpaper_custom}")`);
    setWallTransform(tfOf(s.wallpaper_tf), dimOf(s.wallpaper_dim));
  } else {
    root.style.removeProperty("--wallpaper-custom");
    document.getElementById("orbit-wall")?.remove();
  }
  // copie locale : appliquée dès le démarrage, avant la lecture des données (pas d'éclair sombre)
  try { localStorage.setItem(BOOT_KEY, JSON.stringify({ theme: s.theme, wallpaper_custom: custom ? s.wallpaper_custom : "", wallpaper_dim: s.wallpaper_dim, wallpaper_tf: s.wallpaper_tf })); } catch { /* plein ou indisponible */ }
}

const BOOT_KEY = "orbit-theme";
/** Au démarrage : dernier thème connu, tout de suite. */
export function applyBootTheme(): void {
  try {
    const v = localStorage.getItem(BOOT_KEY); if (!v) return;
    const s = JSON.parse(v) as ThemeSettings;
    // le calque se pose dans <body> : à faire dès qu'il existe
    if (document.body) applyTheme(s); else document.addEventListener("DOMContentLoaded", () => applyTheme(s), { once: true });
  } catch { /* rien */ }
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
