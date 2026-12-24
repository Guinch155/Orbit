/** L'écran passe avant les calculs : dernier geste vu, et pause au milieu d'un long calcul. */
let touchedAt = -Infinity;
if (typeof window !== "undefined") for (const e of ["pointerdown", "pointermove", "touchmove", "wheel", "scroll", "keydown"]) window.addEventListener(e, () => { touchedAt = performance.now(); }, { passive: true, capture: true });

/** Doigt posé, défilement ou touche il y a moins de `ms`. */
export const touchedWithin = (ms: number): boolean => performance.now() - touchedAt < ms;

/** Appelée par les calculs (`AppDeps.breathe`). Application cachée : aucune pause (les minuteries y sont ralenties). */
export async function letScreenBreathe(): Promise<void> {
  if (document.visibilityState !== "visible") return;
  await new Promise((r) => setTimeout(r, touchedWithin(150) ? 40 : 0));
}
