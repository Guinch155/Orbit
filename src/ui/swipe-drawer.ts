import { useEffect, useRef } from "react";

/**
 * Téléphone : le menu latéral suit le doigt. Glisser vers la droite (n'importe où, pas seulement
 * depuis le bord — le bord gauche est pris par le geste « retour » d'Android) l'ouvre ; glisser
 * vers la gauche le referme. Il s'ouvre ou se referme au lâcher selon la distance parcourue et la
 * vitesse du geste (un petit coup rapide suffit).
 *
 * Pas de conflit avec ce qui se manipule déjà au doigt : graphiques, curseurs, champs, planètes des
 * Liens, fenêtres ouvertes ; une zone qui défile horizontalement garde le geste tant qu'elle peut
 * encore défiler vers la gauche. Un appui long (déplacement des blocs de l'accueil) n'ouvre rien ;
 * un geste surtout vertical reste un défilement de la page.
 */
/** État d'historique sans les marques des autres couches (menu, fenêtre, bloc-notes) : chaque
 *  couche ne referme que la sienne au « retour ». */
export const baseHistoryState = () => Object.fromEntries(Object.entries((history.state as Record<string, unknown> | null) ?? {}).filter(([k]) => !k.startsWith("orbit")));

/** Lance `fn` une fois le « retour » d'historique de la fermeture du menu terminé (sinon ce retour
 *  refermerait aussitôt la fenêtre ou le bloc-notes qu'on vient d'ouvrir). */
export function afterHistorySettles(fn: () => void) {
  let done = false;
  const go = () => { if (done) return; done = true; window.removeEventListener("popstate", go); setTimeout(fn, 0); };
  window.addEventListener("popstate", go);
  setTimeout(go, 400);
}

const NO_SWIPE = "svg, canvas, input, textarea, select, [contenteditable], .brush, .orbit-scene, .mbars-plot, .home-grip, .backdrop, .modal, [data-noswipe]";
const PHONE = 760;

function blocked(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.closest(NO_SWIPE)) return true;
  // zone qui défile en largeur et peut encore aller vers la gauche : c'est elle qui reçoit le geste
  for (; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2 && el.scrollLeft > 0) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
  }
  return false;
}

export function useSwipeDrawer(open: boolean, setOpen: (v: boolean) => void) {
  const openRef = useRef(open);
  openRef.current = open;
  // bouton retour (Android) : referme le menu au lieu de quitter la page
  useEffect(() => {
    if (!open) return;
    history.pushState({ ...baseHistoryState(), orbitDrawer: true }, "");
    let byBack = false;
    const onPop = () => { byBack = true; setOpen(false); };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!byBack && (history.state as { orbitDrawer?: boolean } | null)?.orbitDrawer) history.back();
    };
  }, [open, setOpen]);
  useEffect(() => {
    type G = { x0: number; y0: number; t0: number; mode: "pending" | "drag"; opening: boolean; w: number; last: { x: number; t: number }[] };
    let g: G | null = null;
    const els = () => ({ d: document.querySelector<HTMLElement>(".drawer"), v: document.querySelector<HTMLElement>(".drawer-veil") });
    const paint = (p: number) => {
      const { d, v } = els();
      if (!d || !v) return;
      d.style.transition = "none";
      d.style.transform = `translateX(${((p - 1) * 105).toFixed(2)}%)`;
      v.style.transition = "none";
      v.style.opacity = String(p);
      v.style.pointerEvents = "auto";
    };
    const release = () => {
      const { d, v } = els();
      for (const e of [d, v]) if (e) { e.style.transition = ""; e.style.transform = ""; e.style.opacity = ""; e.style.pointerEvents = ""; }
    };
    const start = (e: TouchEvent) => {
      g = null;
      if (window.innerWidth > PHONE || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      const isOpen = openRef.current;
      if (!isOpen && (blocked(e.target) || document.querySelector(".backdrop"))) return;
      const d = document.querySelector<HTMLElement>(".drawer");
      g = { x0: t.clientX, y0: t.clientY, t0: performance.now(), mode: "pending", opening: !isOpen, w: d?.offsetWidth || Math.min(window.innerWidth * 0.84, 330), last: [{ x: t.clientX, t: performance.now() }] };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - g.x0, dy = t.clientY - g.y0;
      if (g.mode === "pending") {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // appui long (déplacement d'un bloc) ou geste vertical / dans le mauvais sens : on laisse faire
        if (performance.now() - g.t0 > 400 || Math.abs(dx) < Math.abs(dy) * 1.3 || (g.opening ? dx < 0 : dx > 0)) { g = null; return; }
        g.mode = "drag";
        g.x0 = t.clientX - Math.sign(dx) * 10; // pas de saut au démarrage
      }
      g.last.push({ x: t.clientX, t: performance.now() });
      if (g.last.length > 5) g.last.shift();
      const ddx = t.clientX - g.x0;
      const p = Math.min(1, Math.max(0, g.opening ? ddx / g.w : 1 + ddx / g.w));
      paint(p);
    };
    const end = () => {
      if (!g || g.mode !== "drag") { g = null; return; }
      const a = g.last[0]!, b = g.last[g.last.length - 1]!;
      const v = (b.x - a.x) / Math.max(1, b.t - a.t); // px/ms, > 0 vers la droite
      const ddx = b.x - g.x0;
      const p = g.opening ? ddx / g.w : 1 + ddx / g.w;
      const next = v > 0.35 ? true : v < -0.35 ? false : p > 0.4;
      g = null;
      release(); // la transition CSS reprend depuis la position du doigt
      setOpen(next);
    };
    window.addEventListener("touchstart", start, { passive: true });
    // non bloquant : la page ne défile que verticalement (« touch-action: pan-y » sur téléphone),
    // un glissement horizontal ne fait donc rien bouger d'autre que le menu
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, [setOpen]);
}
