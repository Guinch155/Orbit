import { useEffect, useRef } from "react";

/**
 * Téléphone : tirer la page vers le bas quand elle est tout en haut lance la synchro (comme dans
 * Keplr). La page suit un peu le doigt (élastique) ; un petit rond sort de sous la barre du haut,
 * son arc se dessine avec le tirage ; passé le seuil il se colore ; au lâcher il tourne et la
 * synchro part. En plus du bouton « Synchroniser », jamais à la place.
 *
 * Jamais par accident : la page doit déjà être en haut AU DÉBUT du geste (et immobile depuis un
 * instant : un défilement vers le haut qui arrive en butée ne compte pas). Pas pendant qu'une
 * fenêtre ou le menu est ouvert, ni sur un champ, un graphique ou une poignée de déplacement ; un
 * geste surtout horizontal (menu latéral) n'est pas concerné.
 */
const PHONE = 760;
const THRESHOLD = 62; // px de tirage (après résistance) pour déclencher (≈ 1 cm et demi de doigt)
const MAX = 120;
const SIZE = 36;
/** Là où le geste ne doit jamais tirer la page : champs, et ce qui se fait glisser au doigt (curseurs,
 *  barres par mois, zoom des courbes, poignées). Partout ailleurs — cartes, tableaux, donut… — on peut tirer. */
const NOT_HERE = "input, textarea, select, [contenteditable], input[type=range], .mbars-plot, .brush, .chart svg, .home-grip, .modal, .drawer, .wall-edit-surface, [data-noptr]";

function scrollTop(): number {
  const main = document.getElementById("main");
  return Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0, document.body.scrollTop || 0, main?.scrollTop ?? 0);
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
    // arc fin (comme Keplr) : sa longueur suit le tirage
    ind.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 12 12)"/></svg>`;
    const arc = ind.querySelector("circle")!;
    document.body.appendChild(ind);
    let g: { y0: number; x0: number; mode: "pending" | "pull"; d: number; ready: boolean } | null = null;
    let lastScroll = 0;
    // un rebond de quelques pixels en haut de page ne compte pas comme un défilement
    const onScroll = () => { if (scrollTop() > 2) lastScroll = performance.now(); };
    let page: HTMLElement | null = null; // le contenu, qui suit un peu le doigt
    let frame = 0, want = 0;
    const draw = () => {
      frame = 0;
      const d = want, p = Math.min(1, d / THRESHOLD);
      ind.style.transition = "none";
      ind.style.transform = `translate3d(-50%, ${(d - SIZE - 6).toFixed(1)}px, 0) rotate(${(d * 2.2).toFixed(1)}deg)`;
      ind.style.opacity = String(Math.min(1, p * 2));
      arc.setAttribute("stroke-dasharray", `${(p * 78).toFixed(1)} 100`);
      if (page) { page.style.transition = "none"; page.style.transform = `translate3d(0, ${(d * 0.42).toFixed(1)}px, 0)`; }
    };
    const show = (d: number) => { want = d; if (!frame) frame = requestAnimationFrame(draw); };
    const release = () => {
      if (!page) return;
      const el = page; page = null;
      el.style.transition = "transform .32s cubic-bezier(.2,.8,.2,1)";
      el.style.transform = "translate3d(0, 0, 0)";
      setTimeout(() => { if (page !== el) { el.style.transition = ""; el.style.transform = ""; el.style.willChange = ""; } }, 360);
    };
    // départ en douceur : le rond remonte sous la barre et s'efface
    const hide = () => {
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      ind.style.transition = "transform .3s cubic-bezier(.4,0,.2,1), opacity .22s ease";
      ind.style.transform = `translate3d(-50%, ${-SIZE - 6}px, 0)`;
      ind.style.opacity = "0";
      ind.classList.remove("ready");
      setTimeout(() => { if (!g) { ind.classList.remove("spin"); ind.style.transition = ""; ind.style.transform = ""; ind.style.opacity = ""; arc.setAttribute("stroke-dasharray", "0 100"); } }, 330);
    };
    const start = (e: TouchEvent) => {
      g = null;
      if (window.innerWidth > PHONE || e.touches.length !== 1) return;
      // déjà en haut, et immobile (pas un élan vers le haut qui vient d'arriver en butée)
      if (scrollTop() > 2 || performance.now() - lastScroll < 250) return; // Android : parfois 0,4 px sous le haut
      if (document.querySelector(".backdrop, .drawer.on, .home-widget.dragging, .wall-editing")) return;
      if (e.target instanceof Element && e.target.closest(NOT_HERE)) return;
      // doigt posé dans une liste qui défile seule (« Gagnés ce mois-ci »…) et pas tout en haut : c'est
      // elle qui défile, jamais un tirage de la page (avant, la page partait d'abord, la liste ensuite)
      for (let n = e.target instanceof Element ? e.target : null; n && n !== document.body; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && n.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return;
      }
      const t = e.touches[0]!;
      g = { y0: t.clientY, x0: t.clientX, mode: "pending", d: 0, ready: false };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0;
      if (g.mode === "pending") {
        if (document.documentElement.classList.contains("press-drag")) { g = null; return; } // appui long : un wallet est saisi
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * 1.2 || scrollTop() > 2) { g = null; return; }
        g.mode = "pull";
        g.y0 = t.clientY - 8; // pas de saut au démarrage
        // le rond sort juste sous la barre du haut ; le contenu suit le doigt
        const bar = document.querySelector(".sidebar");
        ind.style.top = `${Math.round(bar ? bar.getBoundingClientRect().bottom : 0)}px`;
        page = document.getElementById("main");
        if (page) page.style.willChange = "transform";
      }
      // élastique : ça suit le doigt au début, puis freine de plus en plus (jamais d'arrêt sec)
      const raw = Math.max(0, t.clientY - g.y0);
      g.d = MAX * (1 - Math.exp(-raw / 125));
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
      g = null;
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      release();
      if (go && !busyRef.current) {
        // le rond se pose et tourne ; la synchro démarre APRÈS l'animation (son démarrage occupe
        // le téléphone un instant : lancé en même temps, il rendait le retour saccadé)
        ind.classList.add("spin");
        arc.setAttribute("stroke-dasharray", "70 100");
        ind.style.transition = "transform .28s cubic-bezier(.2,.8,.2,1)";
        ind.style.transform = `translate3d(-50%, 14px, 0)`;
        setTimeout(() => cb.current(), 300);
        // il tourne le temps que la synchro démarre (la barre de progression prend le relais)
        setTimeout(hide, 1300);
      } else hide();
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    // tout est non bloquant : le défilement normal n'attend jamais ce code
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end, { passive: true });
    window.addEventListener("touchcancel", end, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      release();
      ind.remove();
    };
  }, []);
}
