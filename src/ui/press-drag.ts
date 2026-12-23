import { bounds, scroller } from "./reorder";

/**
 * Appui long dans une liste à sections (wallets) — sans mode « édition » ni poignée :
 *  - appui long puis relâché sans bouger → l'élément est coché (`onPress`) ; clic droit à la souris : pareil ;
 *  - appui long puis glissé (ou glissé direct à la souris) → il suit le doigt, les autres s'écartent, y compris
 *    vers une autre section ; au lâcher, `onDrop` donne la section et l'élément devant lequel il est posé ;
 *  - appui long sur un titre → toute la section se déplace (lignes repliées pendant le geste).
 * Fluidité : pendant le geste, AUCUN rendu React — seulement `transform` sur les éléments déjà affichés, une mise en
 * place par image. Les écoutes sont posées une seule fois, sur la liste. Un doigt qui glisse avant la fin de l'appui
 * fait défiler la page normalement (défilement du système).
 * Éléments attendus : `[data-sec]` (section), `[data-sec-head]` (son titre), `[data-wallet]` (ligne).
 */
export interface PressDragHandlers {
  onPress(id: string): void;
  /** `before` : l'élément suivant dans la section (null = à la fin) */
  onDrop(id: string, section: string, before: string | null): void;
  onDropSection(id: string, before: string | null): void;
  /** juste avant de soulever une ligne : la refermer si elle est ouverte (synchrone) */
  onLift(id: string): void;
  /** déplacement limité à sa section (classement par type ou par réseau) */
  locked(): boolean;
  /** section qui ne reçoit rien (« Comptes clôturés ») ; `moving` : titre qui ne se déplace pas (« Sans groupe » non plus) */
  fixed(section: string, moving: boolean): boolean;
  /** autres lignes cochées qui partent avec celle-ci */
  together(id: string): string[];
}

export const PRESS_MS = 420;
const SLOP = 8;
const IGNORE = "input, select, textarea, a, form, summary, .menu-panel, .wl-sync-btn, .wl-actions, .wl-detail";

type Cell = { el: HTMLElement; sec: string; id: string | null; top: number; h: number };
type Drag = { id: string; section: boolean; el: HTMLElement; cells: Cell[]; from: number; to: number; min: number; max: number; grab: number; sc: HTMLElement; gone: Set<string>; badge?: HTMLElement };

export function attachPressDrag(root: HTMLElement, h: () => PressDragHandlers): () => void {
  let hold: { id: string; section: boolean; el: HTMLElement; x: number; y: number; timer: number; mouse: boolean } | null = null;
  let armed: { id: string; section: boolean; el: HTMLElement; x: number; y: number } | null = null; // appui long atteint, pas encore bougé
  let drag: Drag | null = null;
  let y = 0, frame = 0, auto = 0, quiet = 0, settling = false;
  const html = document.documentElement;

  const find = (t: EventTarget | null) => {
    if (!(t instanceof Element) || t.closest(IGNORE)) return null;
    const row = t.closest<HTMLElement>("[data-wallet]");
    if (row && root.contains(row)) return { id: row.dataset.wallet!, section: false, el: row };
    const head = t.closest<HTMLElement>("[data-sec-head]");
    const sec = head?.closest<HTMLElement>("[data-sec]");
    return sec && root.contains(sec) && !h().fixed(sec.dataset.sec!, true) && !h().locked() ? { id: sec.dataset.sec!, section: true, el: sec } : null;
  };
  const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* sans importance */ } };
  const drop = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
  const disarm = () => { armed?.el.classList.remove("lifted"); armed = null; if (!drag) html.classList.remove("press-drag"); };

  /** Appui long atteint : la ligne se soulève, on attend de voir si le doigt bouge. */
  const arm = () => {
    if (!hold) return;
    armed = { id: hold.id, section: hold.section, el: hold.el, x: hold.x, y: hold.y };
    hold = null;
    armed.el.classList.add("lifted"); html.classList.add("press-drag");
    buzz(15);
  };

  const begin = (id: string, section: boolean, y0: number) => {
    const H = h();
    const el = root.querySelector<HTMLElement>(section ? `[data-sec="${CSS.escape(id)}"]` : `[data-wallet="${CSS.escape(id)}"]`);
    if (!el) return;
    if (!section) H.onLift(id);
    else {
      // lignes repliées SANS que le titre saisi quitte le doigt ni que la page saute : la place perdue au-dessus est rendue
      const was = el.getBoundingClientRect().top;
      root.style.minHeight = `${root.offsetHeight}px`;
      root.classList.add("heads-only");
      root.style.paddingTop = `${Math.max(0, was - el.getBoundingClientRect().top)}px`;
    }
    const sc = scroller(el), gone = new Set(section ? [] : H.together(id));
    const cells: Cell[] = [];
    const add = (e: HTMLElement, sec: string, cid: string | null) => { const r = e.getBoundingClientRect(); cells.push({ el: e, sec, id: cid, top: r.top + sc.scrollTop, h: r.height }); };
    for (const s of root.querySelectorAll<HTMLElement>("[data-sec]")) {
      const sid = s.dataset.sec!;
      if (section) { add(s, sid, sid); continue; }
      const head = s.querySelector<HTMLElement>("[data-sec-head]");
      if (head) add(head, sid, null);
      for (const r of s.querySelectorAll<HTMLElement>("[data-wallet]")) add(r, sid, r.dataset.wallet!);
    }
    const from = cells.findIndex((c) => c.el === el);
    if (from < 0) return;
    const others = cells.filter((_, i) => i !== from), mine = cells[from]!;
    // places permises : jamais au-dessus du premier titre, jamais dans une section fixe, ou seulement sa section
    let min = section ? 0 : 1, max = others.length;
    const firstFixed = others.findIndex((c) => H.fixed(c.sec, section));
    if (H.fixed(mine.sec, section) || (H.locked() && !section)) {
      const a = others.findIndex((c) => c.sec === mine.sec);
      min = a < 0 ? from : a + 1; max = a < 0 ? from : others.length - [...others].reverse().findIndex((c) => c.sec === mine.sec);
    } else if (firstFixed >= 0) max = firstFixed;
    const r = el.getBoundingClientRect();
    drag = { id, section, el, cells, from, to: from, min, max, grab: Math.min(Math.max(6, y0 - r.top), Math.min(r.height, 64) / 2 + 6), sc, gone };
    if (gone.size > 1) { const b = document.createElement("span"); b.className = "wl-badge"; b.textContent = String(gone.size); el.append(b); drag.badge = b; }
    root.classList.add("reordering"); html.classList.add("press-drag");
    el.classList.remove("lifted"); el.classList.add("dragging");
    for (const c of cells) if (c.id && c.id !== id && gone.has(c.id)) c.el.classList.add("going");
    y = y0; paint();
  };

  const paint = () => {
    const d = drag;
    if (!d) return;
    const me = d.cells[d.from]!, top = y - d.grab + d.sc.scrollTop, dy = top - me.top;
    d.el.style.transform = `translate3d(0, ${dy}px, 0) scale(1.015)`;
    // un voisin cède sa place quand le bord saisi dépasse son milieu
    const edge = dy < 0 ? top : top + me.h;
    let to = 0;
    d.cells.forEach((c, i) => { if (i !== d.from && c.top + c.h / 2 < edge) to++; });
    d.to = Math.min(d.max, Math.max(d.min, to));
    d.cells.forEach((c, i) => {
      if (i === d.from) return;
      const t = i > d.from && i <= d.to ? -me.h : i < d.from && i >= d.to ? me.h : 0;
      const v = t ? `translate3d(0, ${t}px, 0)` : "";
      if (c.el.style.transform !== v) c.el.style.transform = v;
    });
  };
  const tick = () => {
    auto = 0;
    if (!drag || settling) return;
    const [lo, hi] = bounds();
    const step = y < lo ? -Math.ceil((lo - y) / 5) : y > hi ? Math.ceil((y - hi) / 5) : 0;
    if (!step) return;
    const b = drag.sc.scrollTop;
    drag.sc.scrollBy(0, step);
    if (drag.sc.scrollTop !== b) { paint(); auto = requestAnimationFrame(tick); }
  };
  const moveTo = (ny: number) => {
    y = ny;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (!drag || settling) return; paint(); if (!auto) tick(); });
  };

  const clean = (d: Drag) => {
    for (const c of d.cells) { c.el.style.transition = "none"; c.el.style.transform = ""; c.el.classList.remove("going"); }
    d.el.classList.remove("dragging", "settling"); d.badge?.remove();
    root.classList.remove("reordering", "heads-only"); root.style.minHeight = ""; root.style.paddingTop = ""; html.classList.remove("press-drag");
    requestAnimationFrame(() => { for (const c of d.cells) c.el.style.transition = ""; });
    drag = null; settling = false; quiet = performance.now() + 300;
  };
  const finish = (cancelled: boolean) => {
    const d = drag;
    if (!d || settling) return;
    if (auto) { cancelAnimationFrame(auto); auto = 0; }
    if (frame) { cancelAnimationFrame(frame); frame = 0; if (!cancelled) paint(); }
    if (cancelled) { d.to = d.from; for (const c of d.cells) if (c.el !== d.el) c.el.style.transform = ""; }
    // la ligne se pose en douceur à sa place, puis l'ordre est appliqué dans la même image
    settling = true; quiet = performance.now() + 500; // le clic du lâcher arrive avant la fin de la pose
    const me = d.cells[d.from]!, others = d.cells.filter((_, i) => i !== d.from), prev = others[d.to - 1];
    const shift = prev && d.cells.indexOf(prev) > d.from ? -me.h : 0;
    const dest = d.to === d.from ? 0 : prev ? prev.top + shift + prev.h - me.top : d.cells[0]!.top - me.top;
    d.el.classList.add("settling"); d.el.style.transform = `translate3d(0, ${dest}px, 0)`;
    setTimeout(() => {
      const H = h(), stay = d.to === d.from && d.gone.size < 2;
      clean(d);
      if (cancelled || stay) return;
      if (d.section) { const n = others[d.to]; return H.onDropSection(d.id, n && !H.fixed(n.sec, true) ? n.id : null); }
      const sec = prev!.sec;
      let before: string | null = null;
      for (let i = d.to; i < others.length && others[i]!.sec === sec; i++) if (others[i]!.id && !d.gone.has(others[i]!.id!)) { before = others[i]!.id; break; }
      H.onDrop(d.id, sec, before);
    }, 140);
  };

  const ts = (e: TouchEvent) => {
    drop();
    if (drag || armed || e.touches.length !== 1) return;
    const f = find(e.target);
    if (!f) return;
    const t = e.touches[0]!;
    hold = { ...f, x: t.clientX, y: t.clientY, mouse: false, timer: window.setTimeout(arm, PRESS_MS) };
  };
  const tm = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    if (hold) { if (Math.abs(t.clientY - hold.y) > SLOP || Math.abs(t.clientX - hold.x) > SLOP) drop(); return; } // défilement normal
    if (armed) {
      e.preventDefault();
      if (Math.abs(t.clientY - armed.y) > SLOP) { const a = armed; armed = null; begin(a.id, a.section, a.y); moveTo(t.clientY); }
      return;
    }
    if (drag) { e.preventDefault(); moveTo(t.clientY); }
  };
  const te = (e: TouchEvent) => {
    drop();
    if (armed) { const a = armed; disarm(); e.preventDefault(); quiet = performance.now() + 300; if (!a.section) h().onPress(a.id); return; }
    if (drag) { e.preventDefault(); finish(false); }
  };
  const tc = () => { drop(); disarm(); finish(true); };

  // souris : glisser direct (6 px), ou maintenir ; clic droit = cocher
  const pd = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || drag || settling) return;
    const f = find(e.target);
    if (f) hold = { ...f, x: e.clientX, y: e.clientY, mouse: true, timer: window.setTimeout(arm, PRESS_MS) };
  };
  const pm = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const a = armed ?? (hold?.mouse ? hold : null);
    if (a && Math.abs(e.clientY - a.y) > 6) { drop(); armed = null; begin(a.id, a.section, a.y); }
    if (drag) { e.preventDefault(); moveTo(e.clientY); }
  };
  const pu = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    drop();
    if (armed) { const a = armed; disarm(); quiet = performance.now() + 300; if (!a.section) h().onPress(a.id); }
    else finish(false);
  };
  const menu = (e: MouseEvent) => {
    const f = find(e.target);
    if (!f) return;
    e.preventDefault(); // Android l'envoie pendant l'appui long : pas de menu du système
    if ((e as PointerEvent).pointerType === "mouse" && !f.section) { drop(); h().onPress(f.id); }
  };
  // clic qui suit un appui long ou un déplacement : ignoré
  const click = (e: MouseEvent) => { if (performance.now() < quiet && e.target instanceof Node && root.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape" && (drag || armed)) { e.stopPropagation(); disarm(); finish(true); } };

  root.addEventListener("touchstart", ts, { passive: true });
  root.addEventListener("touchmove", tm, { passive: false }); // doit pouvoir retenir la page pendant un déplacement
  root.addEventListener("touchend", te, { passive: false });
  root.addEventListener("touchcancel", tc, { passive: true });
  root.addEventListener("pointerdown", pd);
  root.addEventListener("contextmenu", menu);
  root.addEventListener("click", click, true);
  document.addEventListener("pointermove", pm);
  document.addEventListener("pointerup", pu);
  document.addEventListener("keydown", key, true);
  return () => {
    drop(); if (drag) clean(drag); disarm();
    root.removeEventListener("touchstart", ts); root.removeEventListener("touchmove", tm); root.removeEventListener("touchend", te); root.removeEventListener("touchcancel", tc);
    root.removeEventListener("pointerdown", pd); root.removeEventListener("contextmenu", menu); root.removeEventListener("click", click, true);
    document.removeEventListener("pointermove", pm); document.removeEventListener("pointerup", pu); document.removeEventListener("keydown", key, true);
  };
}
