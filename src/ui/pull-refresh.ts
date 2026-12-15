import { createElement, useEffect, useRef } from "react";
import { tr } from "./i18n";

/**
 * Téléphone : en haut de chaque page, une petite poignée (« bandeau ») ; l'attraper et la tirer
 * vers le bas lance la synchro. Seulement depuis cette poignée et page tout en haut : défiler
 * normalement (même vers le haut) ne lance JAMAIS rien. Un rond descend avec le doigt et tourne ; passé le seuil il se
 * colore (« relâche pour synchroniser ») ; au lâcher il remonte, et la synchro part. En plus du
 * bouton « Synchroniser », jamais à la place.
 *
 * Pas pendant qu'une fenêtre ou le menu est ouvert, ni sur un champ ou un graphique ; un geste
 * surtout horizontal (menu latéral) ou commencé plus bas que le haut de la page n'est pas concerné.
 */
const PHONE = 760;
const THRESHOLD = 72; // px de tirage (après résistance) pour déclencher
const MAX = 110;
/** Seul point de départ du geste : la poignée en haut de la page. */
const HANDLE = ".ptr-handle";

function atTop(): boolean {
  const main = document.getElementById("main");
  // sur téléphone, c'est le <body> qui défile (pas la fenêtre) : tous les conteneurs possibles
  return (window.scrollY || document.documentElement.scrollTop || 0) <= 0 && document.body.scrollTop <= 0 && (!main || main.scrollTop <= 0);
}

export function usePullToRefresh(onRefresh: () => void, busy: boolean) {
  const cb = useRef(onRefresh);
  cb.current = onRefresh;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const ind = document.createElement("div");
    ind.className = "ptr";
    ind.setAttribute("aria-hidden", "true");
    ind.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>`;
    document.body.appendChild(ind);
    let g: { y0: number; x0: number; mode: "pending" | "pull"; d: number; handle: HTMLElement | null; ready: boolean } | null = null;
    // une seule mise à jour par image (le doigt envoie souvent plus d'événements que l'écran n'affiche d'images)
    let frame = 0;
    let want = 0;
    const draw = () => {
      frame = 0;
      const d = want;
      const p = Math.min(1, d / THRESHOLD);
      ind.style.transition = "none";
      ind.style.transform = `translate3d(-50%, ${(d - 56).toFixed(1)}px, 0) rotate(${(d * 3).toFixed(1)}deg)`;
      ind.style.opacity = String(Math.min(1, p * 1.4));
      if (g?.handle) { g.handle.style.transition = "none"; g.handle.style.transform = `translate3d(0, ${(d * 0.45).toFixed(1)}px, 0)`; }
    };
    const show = (d: number) => { want = d; if (!frame) frame = requestAnimationFrame(draw); };
    const settle = (handle: HTMLElement | null) => {
      if (handle) { handle.style.transition = "transform .28s cubic-bezier(.2,.8,.2,1)"; handle.style.transform = ""; }
    };
    // départ en douceur : le rond remonte et s'efface (jamais de disparition sèche)
    const hide = () => {
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      ind.style.transition = "transform .42s cubic-bezier(.4,0,.2,1), opacity .36s ease";
      ind.style.transform = "translate3d(-50%, -64px, 0) scale(.85)";
      ind.style.opacity = "0";
      ind.classList.remove("ready");
      setTimeout(() => { if (!g) { ind.classList.remove("spin"); ind.style.transition = ""; ind.style.transform = ""; ind.style.opacity = ""; } }, 460);
    };
    const start = (e: TouchEvent) => {
      g = null;
      if (window.innerWidth > PHONE || e.touches.length !== 1 || !atTop()) return;
      if (document.querySelector(".backdrop, .drawer.on")) return;
      const handle = e.target instanceof Element ? e.target.closest<HTMLElement>(HANDLE) : null;
      if (!handle) return;
      const t = e.touches[0]!;
      g = { y0: t.clientY, x0: t.clientX, mode: "pending", d: 0, handle, ready: false };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0;
      if (g.mode === "pending") {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * 1.3 || !atTop()) { g = null; return; }
        g.mode = "pull";
      }
      // élastique : ça suit le doigt au début, puis freine de plus en plus (jamais d'arrêt sec)
      const raw = Math.max(0, t.clientY - g.y0);
      g.d = MAX * (1 - Math.exp(-raw / 130));
      const ready = g.d >= THRESHOLD;
      if (ready !== g.ready) {
        g.ready = ready;
        ind.classList.toggle("ready", ready);
        if (ready) { try { navigator.vibrate?.(8); } catch { /* sans importance */ } }
      }
      show(g.d);
    };
    const end = () => {
      if (!g || g.mode !== "pull") { g = null; return; }
      const go = g.ready;
      const handle = g.handle;
      g = null;
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      settle(handle);
      if (go && !busyRef.current) {
        // le rond se pose et tourne ; la synchro démarre APRÈS l'animation (son démarrage occupe
        // le téléphone un instant : lancé en même temps, il rendait le retour saccadé)
        ind.classList.add("spin");
        ind.style.transition = "transform .24s cubic-bezier(.2,.8,.2,1)";
        ind.style.transform = `translate3d(-50%, ${THRESHOLD - 56}px, 0)`;
        setTimeout(() => cb.current(), 260);
        // il reste visible et tourne le temps que la synchro démarre (la barre de progression prend le relais)
        setTimeout(hide, 1400);
      } else hide();
    };
    window.addEventListener("touchstart", start, { passive: true });
    // non bloquant : la poignée a « touch-action: none », la page ne bouge pas sous le doigt ;
    // une écoute bloquante sur toute la fenêtre faisait attendre CHAQUE défilement
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      ind.remove();
    };
  }, []);
}

/** Poignée à tirer (téléphone seulement, en haut de la page : elle défile avec elle). */
export function PullHandle() {
  return createElement("div", { className: "ptr-handle", "aria-hidden": true },
    createElement("span", { className: "ptr-grip" }),
    createElement("span", { className: "ptr-hint" }, tr("Tire pour synchroniser")));
}
