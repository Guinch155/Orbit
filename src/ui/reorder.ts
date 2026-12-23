import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { flushSync } from "react-dom";

/**
 * Réordonner une liste à la main (widgets de l'accueil, wallets), en temps réel et sans à-coups :
 *  - l'élément saisi SUIT le doigt / la souris au pixel près (transform, pas de nouveau rendu) ;
 *  - les autres glissent en douceur pour lui faire de la place, là où il atterrira ;
 *  - l'ordre n'est enregistré qu'au lâcher (`onPreview` puis `onCommit`), sans saut visible.
 * Départ : poignée (`grip`) à la souris ou au doigt (immédiat), ou appui long (450 ms, sans bouger)
 * sur l'élément au doigt. Bord de l'écran pendant le déplacement : la page défile toute seule.
 * Les éléments portent `data-rid={id}` dans un conteneur `data-reorder`. Un appui long qui commence
 * dans un graphique, un champ ou une liste qui défile est ignoré (sélecteur `ignore`).
 */
type Drag = {
  id: string;
  box: HTMLElement;
  el: HTMLElement;
  order: string[]; // ordre au départ
  items: { id: string; el: HTMLElement; top: number; h: number }[]; // positions de départ (dans le document)
  y0: number; // pointeur au départ (écran)
  sc: HTMLElement; // conteneur qui défile
  s0: number; // son défilement au départ
  gap: number;
  from: number;
  to: number;
};

/** Conteneur qui défile autour d'un élément. */
export const scroller = (el: HTMLElement): HTMLElement => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  // téléphone : c'est souvent le <body> qui défile, pas la fenêtre
  if (document.body.scrollHeight > document.body.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(document.body).overflowY)) return document.body;
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
};

/** Zones de défilement automatique : 80 px sous la barre du haut (collante sur téléphone) et au-dessus du bas. */
export const bounds = (): [number, number] => {
  const bar = document.querySelector<HTMLElement>(".sidebar");
  const r = bar?.getBoundingClientRect();
  const top = r && getComputedStyle(bar!).position === "sticky" && r.top <= 0 && r.width > window.innerWidth / 2 ? r.bottom : 0;
  return [top + 80, window.innerHeight - 80];
};

/** Durée d'appui immobile sur la poignée (au doigt) avant de pouvoir déplacer un bloc. */
export const HOLD_MS = 750;

export function useReorder(opts: {
  onPreview: (ids: string[]) => void;
  onCommit: (ids: string[]) => void | Promise<void>;
  ignore?: string;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false); // un déplacement vient de finir : le clic qui suit est ignoré
  const o = useRef(opts);
  o.current = opts;
  const lastY = useRef(0);
  const auto = useRef<number | null>(null);

  /** Place l'élément saisi sous le doigt et décale les autres vers sa future place. */
  const layout = () => {
    const d = drag.current;
    if (!d) return;
    const dy = lastY.current - d.y0 + (d.sc.scrollTop - d.s0);
    d.el.style.transform = `translateY(${dy}px) scale(1.02)`;
    const me = d.items[d.from]!;
    // nouvelle place : dès que le BORD du bloc saisi (haut en montant, bas en descendant) — ou le
    // doigt, s'il est plus loin — dépasse le milieu d'un voisin, ils échangent leur place
    const finger = lastY.current + d.sc.scrollTop;
    const at = dy < 0 ? Math.min(finger, me.top + dy) : Math.max(finger, me.top + me.h + dy);
    let to = 0;
    d.items.forEach((it, i) => { if (i !== d.from && it.top + it.h / 2 < at) to++; });
    d.to = to;
    const shift = me.h + d.gap;
    d.items.forEach((it, i) => {
      if (i === d.from) return;
      const t = d.from < to && i > d.from && i <= to ? -shift : d.from > to && i >= to && i < d.from ? shift : 0;
      it.el.style.transform = t ? `translateY(${t}px)` : "";
    });
  };

  const tick = () => {
    auto.current = null;
    const d = drag.current;
    if (!d) return;
    const y = lastY.current, [lo, hi] = bounds();
    const step = y < lo ? -Math.ceil((lo - y) / 5) : y > hi ? Math.ceil((y - hi) / 5) : 0;
    if (!step) return;
    const before = d.sc.scrollTop;
    d.sc.scrollBy(0, step);
    if (d.sc.scrollTop === before) return; // déjà tout en haut (ou en bas)
    layout();
    if (drag.current && auto.current === null) auto.current = requestAnimationFrame(tick);
  };

  // une seule mise en place par image : le doigt envoie souvent 2 à 3 événements par image, et
  // chaque mise en place relit la position de défilement (recalcul de la page) : regroupées, plus
  // aucune saccade
  const frame = useRef(0);
  const move = (y: number) => {
    const d = drag.current;
    if (!d) return;
    lastY.current = y;
    if (!frame.current) frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (!drag.current) return;
      layout();
      const [lo, hi] = bounds();
      const yy = lastY.current;
      if (auto.current === null && (yy < lo || yy > hi)) auto.current = requestAnimationFrame(tick);
    });
  };

  const start = (id: string, el: HTMLElement, y: number) => {
    const box = el.closest<HTMLElement>("[data-reorder]");
    if (!box) return;
    const els = [...box.querySelectorAll<HTMLElement>("[data-rid]")].filter((x) => x.closest("[data-reorder]") === box);
    const from = els.findIndex((x) => x.dataset.rid === id);
    if (from < 0) return;
    const sc = scroller(el);
    const items = els.map((x) => { const r = x.getBoundingClientRect(); return { id: x.dataset.rid!, el: x, top: r.top + sc.scrollTop, h: r.height }; });
    const gap = items.length > 1 ? Math.max(0, items[1]!.top - (items[0]!.top + items[0]!.h)) : 0;
    box.classList.add("reordering");
    drag.current = { id, box, el, order: items.map((x) => x.id), items, y0: y, sc, s0: sc.scrollTop, gap, from, to: from };
    lastY.current = y;
    setDragId(id);
    try { navigator.vibrate?.(15); } catch { /* sans importance */ }
  };

  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (auto.current !== null) { cancelAnimationFrame(auto.current); auto.current = null; }
    if (frame.current) { cancelAnimationFrame(frame.current); frame.current = 0; }
    if (!d) return;
    const next = [...d.order];
    const [m] = next.splice(d.from, 1);
    next.splice(d.to, 0, m!);
    // nouvel ordre appliqué ET positions forcées retirées dans la même image : aucun saut
    for (const it of d.items) { it.el.style.transition = "none"; it.el.style.transform = ""; }
    flushSync(() => { setDragId(null); if (next.join() !== d.order.join()) o.current.onPreview(next); });
    d.box.classList.remove("reordering");
    requestAnimationFrame(() => { for (const it of d.items) it.el.style.transition = ""; });
    moved.current = true;
    setTimeout(() => { moved.current = false; }, 300);
    if (next.join() !== d.order.join()) void o.current.onCommit(next);
  };

  useEffect(() => {
    const tmove = (e: TouchEvent) => {
      // la poignée a « touch-action: none » : la page ne défile pas sous le doigt, inutile de bloquer
      if (drag.current) move(e.touches[0]!.clientY);
    };
    const tend = () => { if (drag.current) end(); };
    const pmove = (e: PointerEvent) => { if (drag.current && e.pointerType === "mouse") { e.preventDefault(); move(e.clientY); } };
    const pup = (e: PointerEvent) => { if (drag.current && e.pointerType === "mouse") end(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && drag.current) { const d = drag.current; d.to = d.from; end(); } };
    document.addEventListener("touchmove", tmove, { passive: true }); // jamais bloquant : le défilement reste fluide
    document.addEventListener("touchend", tend);
    document.addEventListener("touchcancel", tend);
    document.addEventListener("pointermove", pmove);
    document.addEventListener("pointerup", pup);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("touchmove", tmove);
      document.removeEventListener("touchend", tend);
      document.removeEventListener("touchcancel", tend);
      document.removeEventListener("pointermove", pmove);
      document.removeEventListener("pointerup", pup);
      document.removeEventListener("keydown", key);
    };
  }, []);

  // appui maintenu sur une poignée (doigt) ; écoutes posées sur la poignée seule : seuls les gestes
  // qui commencent dessus peuvent être retenus, le reste de la page défile librement
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const gripRef = (id: string) => {
    let cb = refs.current.get(id);
    if (cb) return cb;
    let off: (() => void) | null = null;
    cb = (el: HTMLElement | null) => {
      off?.(); off = null;
      if (!el) return;
      let hold: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
      let y = 0;
      // la poignée garde le doigt (« touch-action: none ») : Android ne peut pas le reprendre pendant
      // le déplacement. Un doigt qui glisse AVANT la fin de l'appui fait défiler la page, par Orbit
      // lui-même, avec l'élan d'un défilement normal.
      let pan: { y: number; sc: HTMLElement; v: number; t: number } | null = null;
      let fling = 0;
      const cancel = () => { if (hold) { clearTimeout(hold.timer); hold = null; } el.classList.remove("holding"); };
      const endPan = () => {
        if (!pan) return;
        const p = pan; pan = null;
        let v = Math.abs(p.v) > 0.05 ? p.v : 0; // px/ms
        let last = performance.now();
        const step = (now: number) => {
          const dt = Math.min(32, now - last); last = now;
          if (Math.abs(v) < 0.02) { fling = 0; return; }
          p.sc.scrollTop -= v * dt;
          v *= Math.pow(0.95, dt / 16);
          fling = requestAnimationFrame(step);
        };
        if (v) fling = requestAnimationFrame(step);
      };
      const release = () => { cancel(); endPan(); };
      const ts = (e: TouchEvent) => {
        if (fling) { cancelAnimationFrame(fling); fling = 0; } // un nouveau contact arrête l'élan
        pan = null;
        if (drag.current || e.touches.length !== 1) return cancel();
        const t = e.touches[0]!;
        y = t.clientY;
        el.classList.add("holding");
        hold = { x: t.clientX, y: t.clientY, timer: setTimeout(() => {
          hold = null;
          el.classList.remove("holding");
          try { navigator.vibrate?.(15); } catch { /* sans importance */ }
          const box = el.closest<HTMLElement>("[data-rid]");
          if (box) start(id, box, y);
        }, HOLD_MS) };
      };
      const tm = (e: TouchEvent) => {
        const t = e.touches[0];
        if (!t) return;
        y = t.clientY;
        if (drag.current) { e.preventDefault(); return; } // le bloc suit le doigt, la page ne défile pas
        if (hold && (Math.abs(t.clientY - hold.y) > 8 || Math.abs(t.clientX - hold.x) > 8)) {
          cancel(); // c'était un défilement : la page suit le doigt
          pan = { y: t.clientY, sc: scroller(el), v: 0, t: performance.now() };
          return;
        }
        if (pan) {
          e.preventDefault();
          const now = performance.now(), dy = t.clientY - pan.y;
          pan.sc.scrollTop -= dy;
          const dt = Math.max(1, now - pan.t);
          pan.v = 0.8 * (dy / dt) + 0.2 * pan.v; // vitesse lissée pour l'élan au lâcher
          pan.y = t.clientY; pan.t = now;
        }
      };
      el.addEventListener("touchstart", ts, { passive: true });
      el.addEventListener("touchmove", tm, { passive: false });
      el.addEventListener("touchend", release, { passive: true });
      el.addEventListener("touchcancel", release, { passive: true });
      off = () => { cancel(); pan = null; if (fling) cancelAnimationFrame(fling); el.removeEventListener("touchstart", ts); el.removeEventListener("touchmove", tm); el.removeEventListener("touchend", release); el.removeEventListener("touchcancel", release); };
    };
    refs.current.set(id, cb);
    return cb;
  };

  return {
    dragId,
    /** vrai juste après un déplacement : le clic qui le termine ne doit rien ouvrir */
    justMoved: () => moved.current,
    /** propriétés de l'élément déplaçable (appui long au doigt) */
    item: (id: string, _enabled = true) => ({
      // au doigt, on déplace par la poignée seulement : un appui long sur tout le bloc armait un
      // minuteur au début de chaque défilement et obligeait à bloquer le défilement natif
      "data-rid": id,
    }),
    /**
     * propriétés de la poignée. Souris : départ immédiat. Doigt : il faut rester appuyé
     * HOLD_MS sans bouger (une jauge se remplit) — un doigt qui défile la page en passant sur la
     * poignée n'embarque plus le bloc ; s'il bouge avant, c'est un défilement normal.
     */
    grip: (id: string) => ({
      ref: gripRef(id),
      onPointerDown: (e: RPointerEvent<HTMLElement>) => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const el = e.currentTarget.closest<HTMLElement>("[data-rid]");
        if (el) start(id, el, e.clientY);
      },
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    }),
  };
}
