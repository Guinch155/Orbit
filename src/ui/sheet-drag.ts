/**
 * Onglets déplaçables à l'horizontale (feuillets). Souris : cliquer et glisser. Doigt : appui long puis glisser ; un doigt qui
 * glisse avant la fin de l'appui fait défiler la bande normalement. Pendant le geste, aucun rendu React : seulement `transform`.
 * Appui long relâché sans bouger (doigt ou souris) : `onHold`, pour renommer.
 * Éléments : `[data-sheet]` ; « Tout » et « + » n'en portent pas, ils ne bougent jamais.
 */
export const SHEET_PRESS_MS = 350;
type Cell = { el: HTMLElement; left: number; w: number };

export function attachSheetDrag(root: HTMLElement, onDrop: (ids: string[]) => void, onHold: (id: string) => void): () => void {
  let hold: { el: HTMLElement; x: number; y: number; timer: number; at: number } | null = null;
  let drag: { el: HTMLElement; cells: Cell[]; from: number; to: number; x0: number; s0: number; moved: boolean } | null = null;
  let x = 0, frame = 0, quiet = 0;
  const cells = () => [...root.querySelectorAll<HTMLElement>("[data-sheet]")];
  const tab = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-sheet]") : null);
  const drop = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };

  const start = (el: HTMLElement, at: number) => {
    const list = cells(), from = list.indexOf(el);
    if (from < 0) return;
    drag = { el, from, to: from, x0: at, s0: root.scrollLeft, moved: false, cells: list.map((c) => ({ el: c, left: c.offsetLeft, w: c.offsetWidth })) };
    x = at; root.classList.add("dragging"); el.classList.add("lifted");
    try { navigator.vibrate?.(15); } catch { /* sans importance */ }
  };
  const layout = () => {
    frame = 0;
    if (!drag) return;
    const d = drag, box = root.getBoundingClientRect(), edge = x < box.left + 36 ? -8 : x > box.right - 36 ? 8 : 0, before = root.scrollLeft;
    if (edge) root.scrollLeft += edge;
    const me = d.cells[d.from]!, dx = x - d.x0 + (root.scrollLeft - d.s0), mid = me.left + dx + (dx < 0 ? 0 : me.w), gap = d.cells.length > 1 ? Math.max(0, d.cells[1]!.left - d.cells[0]!.left - d.cells[0]!.w) : 0;
    d.to = d.cells.reduce((n, c, i) => n + (i !== d.from && c.left + c.w / 2 < mid ? 1 : 0), 0);
    d.el.style.transform = `translateX(${dx}px)`;
    d.cells.forEach((c, i) => { if (i !== d.from) { const s = d.from < d.to && i > d.from && i <= d.to ? -(me.w + gap) : d.from > d.to && i >= d.to && i < d.from ? me.w + gap : 0; c.el.style.transform = s ? `translateX(${s}px)` : ""; } });
    if (edge && root.scrollLeft !== before) frame = requestAnimationFrame(layout);
  };
  const move = (at: number) => { x = at; if (drag && Math.abs(at - drag.x0) > 6) drag.moved = true; if (!frame) frame = requestAnimationFrame(layout); };
  const end = (keep: boolean) => {
    drop();
    if (!drag) return;
    if (frame) { cancelAnimationFrame(frame); layout(); if (frame) { cancelAnimationFrame(frame); frame = 0; } }
    const d = drag; drag = null; quiet = Date.now();
    root.classList.remove("dragging"); d.el.classList.remove("lifted");
    for (const c of d.cells) c.el.style.transform = "";
    const ids = d.cells.map((c) => c.el.dataset.sheet!);
    if (keep && d.to !== d.from) { const [m] = ids.splice(d.from, 1); ids.splice(d.to, 0, m!); onDrop(ids); }
    else if (keep && !d.moved) onHold(d.el.dataset.sheet!);
  };

  const ts = (e: TouchEvent) => { drop(); const el = tab(e.target), t = e.touches[0]; if (!el || !t || e.touches.length !== 1 || drag) return; hold = { el, x: t.clientX, y: t.clientY, at: Date.now(), timer: window.setTimeout(() => { const h = hold; hold = null; if (h) start(h.el, h.x); }, SHEET_PRESS_MS) }; };
  const tm = (e: TouchEvent) => { const t = e.touches[0]; if (!t) return; if (drag) { e.preventDefault(); move(t.clientX); } else if (hold && Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > 8) drop(); };
  // touchend annulé après un appui long : pas de clic fantôme sur la fenêtre qui s'ouvre
  const te = (e: TouchEvent) => { if (drag && e.cancelable) e.preventDefault(); end(true); };
  const tc = () => end(false);
  const pd = (e: PointerEvent) => { const el = e.pointerType === "mouse" && e.button === 0 ? tab(e.target) : null; if (el) hold = { el, x: e.clientX, y: e.clientY, at: Date.now(), timer: 0 }; };
  const pm = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; if (!drag && hold && Math.abs(e.clientX - hold.x) > 5) { const h = hold; hold = null; start(h.el, h.x); } if (drag) { e.preventDefault(); move(e.clientX); } };
  const pu = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; const h = !drag && hold && Date.now() - hold.at >= SHEET_PRESS_MS && tab(e.target) === hold.el ? hold : null; end(true); if (h) { quiet = Date.now(); onHold(h.el.dataset.sheet!); } };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape" && drag) end(false); };
  // le clic qui termine un déplacement ne choisit rien ; l'appui long n'ouvre pas le menu du navigateur
  const click = (e: MouseEvent) => { if (Date.now() - quiet < 300) { e.preventDefault(); e.stopPropagation(); } };
  const menu = (e: Event) => { if (drag || hold) e.preventDefault(); };
  root.addEventListener("touchstart", ts, { passive: true }); root.addEventListener("touchmove", tm, { passive: false }); root.addEventListener("touchend", te); root.addEventListener("touchcancel", tc);
  root.addEventListener("pointerdown", pd); root.addEventListener("click", click, true); root.addEventListener("contextmenu", menu);
  window.addEventListener("pointermove", pm); window.addEventListener("pointerup", pu); window.addEventListener("keydown", key);
  return () => {
    end(false);
    root.removeEventListener("touchstart", ts); root.removeEventListener("touchmove", tm); root.removeEventListener("touchend", te); root.removeEventListener("touchcancel", tc);
    root.removeEventListener("pointerdown", pd); root.removeEventListener("click", click, true); root.removeEventListener("contextmenu", menu);
    window.removeEventListener("pointermove", pm); window.removeEventListener("pointerup", pu); window.removeEventListener("keydown", key);
  };
}
