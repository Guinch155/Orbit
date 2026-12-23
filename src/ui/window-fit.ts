import { IN_APP } from "./save-file";
import { orRecord } from "../services/errors";

/**
 * Application PC : fenêtre agrandie restée plus large (ou plus haute) que l'écran, par exemple après un jeu
 * qui a changé la définition ou un écran débranché. Le bord droit sort de l'écran, les pages ont l'air
 * décalées et le bloc-notes est coupé. La fenêtre est réagrandie une fois, à la bonne taille. Une fenêtre
 * NON agrandie n'est jamais touchée : sa taille et sa place sont ton choix.
 */
export interface FitWindow {
  isMaximized(): Promise<boolean>;
  innerSize(): Promise<{ width: number; height: number }>;
  unmaximize(): Promise<void>;
  maximize(): Promise<void>;
}
/** Marge en pixels physiques : une fenêtre agrandie dépasse normalement de quelques pixels (bordures). */
const MARGIN = 40;
let tried = ""; // même débordement déjà traité : jamais de boucle

export async function fitToScreen(win: FitWindow, screen: { width: number; height: number } | null, wait = 150): Promise<boolean> {
  if (!screen || !(await win.isMaximized())) return false;
  const s = await win.innerSize();
  if (s.width <= screen.width + MARGIN && s.height <= screen.height + MARGIN) { tried = ""; return false; }
  const key = `${s.width}x${s.height}|${screen.width}x${screen.height}`;
  if (key === tried) return false;
  tried = key;
  await win.unmaximize();
  await new Promise((r) => setTimeout(r, wait));
  await win.maximize();
  return true;
}

/** Vérifié à l'ouverture et à chaque retour dans Orbit. */
export function startWindowFit(): () => void {
  if (!IN_APP || /Android|iPhone|iPad/i.test(navigator.userAgent)) return () => undefined;
  let busy = false;
  const check = async () => {
    if (busy) return;
    busy = true;
    try {
      const { getCurrentWindow, currentMonitor } = await import("@tauri-apps/api/window");
      await fitToScreen(getCurrentWindow(), (await currentMonitor())?.size ?? null);
    } finally { busy = false; }
  };
  const run = () => { void check().catch(orRecord("window-fit", undefined)); };
  const first = setTimeout(run, 1000);
  window.addEventListener("focus", run);
  return () => { clearTimeout(first); window.removeEventListener("focus", run); };
}
