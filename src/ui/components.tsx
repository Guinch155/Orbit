import { baseHistoryState } from "./swipe-drawer";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Dec } from "../core/decimal/decimal";
import { assetColor, money, tone } from "./format";
import { tr, locale, displayNumber } from "./i18n";

// ─────────────────────────── Icônes (SVG inline, sans dépendance) ───────────

const PATHS: Record<string, string> = {
  nft: "M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4zM8 13.5l2.5-3 2 2.4 1.5-1.8 2 2.4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
  phone: "M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM9.5 7h5v4h-5zM11 18.5h2",
  bell: "M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2 2 0 0 0 4 0",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9s1.2-6.4 3.7-9z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 12h.01",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.8l-5.3 2.9 1.1-5.9L3.5 9.7l5.9-.8z",
  sheets: "M4 8h16v12H4zM4 8V5h5l1.5 3M10.5 8V5h5L17 8M4 13h16M10 13v7",
  layers: "M12 3.5l8.5 4.5L12 12.5 3.5 8zM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  send: "M21 3.5L10.5 14M21 3.5l-6.5 17-4-6.5-6.5-4z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.7 10.7c.8.7 1.2 1.4 1.2 2.3h5c0-.9.4-1.6 1.2-2.3A6 6 0 0 0 12 3z",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01",
  dashboard: "M3 13h8V3H3zm10 8h8V11h-8zM3 21h8v-6H3zm10-18v6h8V3z",
  portfolio: "M4 7h16v12H4zM9 7V5h6v2",
  assets: "M12 3l8 4.5v9L12 21l-8-4.5v-9z",
  transactions: "M4 7h13l-3-3M20 17H7l3 3",
  wallets: "M3 7h18v12H3zM3 7l3-3h12M16 13h2",
  performance: "M4 19V5M4 19h16M8 15l4-5 3 3 5-7",
  taxes: "M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7",
  import: "M12 3v12m0 0l-4-4m4 4l4-4M4 19h16",
  download: "M12 3v12m0 0l-4-4m4 4l4-4M4 19h16",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2 3.4-.2-.1a1.6 1.6 0 0 0-1.8.1 7 7 0 0 1-1.6.9 1.6 1.6 0 0 0-1 1.5V23h-4v-.3a1.6 1.6 0 0 0-1-1.5 7 7 0 0 1-1.6-.9 1.6 1.6 0 0 0-1.8-.1l-.2.1-2-3.4.1-.1a1.6 1.6 0 0 0 .3-1.8A7 7 0 0 1 3 13.2 1.6 1.6 0 0 0 1.6 12v0a1.6 1.6 0 0 0 1.4-1.2 7 7 0 0 1 .4-1.6 1.6 1.6 0 0 0-.3-1.8l-.1-.1 2-3.4.2.1a1.6 1.6 0 0 0 1.8-.1 7 7 0 0 1 1.6-.9A1.6 1.6 0 0 0 9.6 1.5V1h4v.5a1.6 1.6 0 0 0 1 1.5 7 7 0 0 1 1.6.9 1.6 1.6 0 0 0 1.8.1l.2-.1 2 3.4-.1.1a1.6 1.6 0 0 0-.3 1.8 7 7 0 0 1 .4 1.6A1.6 1.6 0 0 0 21.4 12",
  sync: "M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16m0 4v-4h-4",
  plus: "M12 5v14M5 12h14",
  back: "M15 18l-6-6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  note: "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6",
  warn: "M12 9v4m0 4h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
};

/** Dessin connu de cette version d'Orbit ? (une liste publiée plus tard peut en citer un nouveau) */
export const knownIcon = (name: string | undefined) => !!name && name in PATHS;

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

// ─────────────────────────── Chargement ─────────────────────────────────────

export function Spinner({ large }: { large?: boolean }) {
  return <span className={"spinner" + (large ? " lg" : "")} role="status" aria-label={tr("Chargement")} />;
}

export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div className={"progress" + (value === null ? " indeterminate" : "")} role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <span style={value === null ? undefined : { width: `${Math.max(3, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function Skeleton({ h = 16, w = "100%", style }: { h?: number; w?: number | string; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ height: h, width: w, ...style }} aria-hidden="true" />;
}

/** Squelette d'une page pendant le calcul initial. */
export function PageSkeleton({ label = tr("Calcul du portefeuille…") }: { label?: string }) {
  return (
    <div className="page" aria-busy="true">
      <div className="btn-row muted" style={{ marginBottom: 18 }}><Spinner /> {tr(label)}</div>
      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1fr)" }}>
        <div className="panel"><Skeleton w="35%" /><Skeleton h={46} w="60%" style={{ margin: "14px 0" }} /><Skeleton w="45%" /><Skeleton h={10} style={{ marginTop: 26 }} /></div>
        <div className="panel"><Skeleton w="40%" /><Skeleton h={26} w="55%" style={{ margin: "14px 0" }} /><Skeleton h={26} w="50%" /></div>
      </div>
      <div className="panel" style={{ marginTop: 16 }}><Skeleton h={220} /></div>
      <div className="panel" style={{ marginTop: 16 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={22} style={{ margin: "10px 0" }} />)}</div>
    </div>
  );
}

// ─────────────────────────── Valeurs ────────────────────────────────────────

export function Money({ v, currency, sign, colored, compact }: { v: Dec | null | undefined; currency: string; sign?: boolean; colored?: boolean; compact?: boolean }) {
  return <span className={colored ? tone(v) : undefined}>{money(v, currency, { sign, compact })}</span>;
}

export function Stat({ k, v, s, cls, hint }: { k: ReactNode; v: ReactNode; s?: ReactNode; cls?: string; hint?: string }) {
  return (
    <div className="stat">
      <span className="k">{typeof k === "string" ? tr(k) : k}{hint && <span className="hint" title={hint} aria-label={hint} tabIndex={0}> ⓘ</span>}</span>
      <span className={"v " + (cls ?? "")}>{v}</span>
      {s !== undefined && <span className="s">{typeof s === "string" ? tr(s) : s}</span>}
    </div>
  );
}

/** Noms et logos officiels des tokens, renseignés par App au démarrage. */
const TOKEN_INFO: Record<string, { symbol: string; name: string; logo: string | null; under?: string | null }> = {};
export function setTokenInfo(info: Record<string, { symbol: string; name: string; logo: string | null; under?: string | null }>) {
  Object.assign(TOKEN_INFO, info);
}
const BROKEN = new Set<string>();

export function AssetBadge({ id, symbol, size = 30 }: { id: string; symbol: string; size?: number }) {
  const [, rerender] = useState(0);
  const logo = TOKEN_INFO[id]?.logo;
  const under = TOKEN_INFO[id]?.under;
  if (logo && !BROKEN.has(logo)) {
    const img = (
      <img
        src={logo}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        style={{ width: size, height: size, borderRadius: "50%", flex: "none", objectFit: "cover", background: "var(--raised)" }}
        onError={() => { BROKEN.add(logo); rerender((n) => n + 1); }}
      />
    );
    // produit Hydro : logo Hydro + petit médaillon du token sous-jacent (ATOM, USDC…)
    if (!under || BROKEN.has(under)) return img;
    const m = Math.round(size * 0.46);
    return (
      <span style={{ position: "relative", width: size, height: size, flex: "none", display: "inline-block" }}>
        {img}
        <img src={under} alt="" width={m} height={m} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => { BROKEN.add(under); rerender((n) => n + 1); }}
          style={{ position: "absolute", right: -m * 0.18, bottom: -m * 0.18, width: m, height: m, borderRadius: "50%", border: "1.5px solid var(--panel)", background: "var(--raised)" }} />
      </span>
    );
  }
  return (
    <span className="asset-badge" style={{ background: assetColor(id), width: size, height: size, fontSize: size * (symbol.length > 3 ? 0.27 : 0.34) }} aria-hidden="true">
      {symbol.replace(/^UNKNOWN:?/i, "?").replace(/^FACTORY\//i, "").slice(0, 4)}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{tr(title)}</h3>
      {children}
    </div>
  );
}

/** Fenêtres ouvertes en ce moment (entrées d'historique encore utiles). */
const openModals = new Set<string>();

/**
 * Retire l'entrée d'historique d'une fenêtre. Le retour du navigateur n'est pas immédiat : si une page est demandée
 * entre-temps (appui rapide juste après la fermeture), il l'annulerait — elle est alors redemandée.
 */
function backKeepingPage() {
  const from = location.hash;
  let wanted: string | null = null;
  const stop = () => window.removeEventListener("hashchange", on);
  const on = (e: HashChangeEvent) => {
    const to = new URL(e.newURL).hash;
    if (to !== from) wanted = to;
    else if (wanted && location.hash === from) { stop(); location.hash = wanted; }
  };
  window.addEventListener("hashchange", on);
  setTimeout(stop, 600);
  history.back();
}

export function Modal({ title, onClose, children, foot, action }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; /** bouton principal en haut, toujours visible (même clavier ouvert) */ action?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // la fonction de fermeture la plus récente, sans relancer les effets à chaque affichage
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // curseur placé UNE fois, à l'ouverture (pas à chaque rafraîchissement de la page :
  // sinon, pendant une synchro, la saisie en cours était interrompue chaque seconde)
  useEffect(() => {
    // le focus ne doit jamais faire défiler la fenêtre : une case à cocher en bas (fenêtre de
    // bienvenue) l'ouvrait directement en bas sur Android. On lit toujours depuis le début.
    ref.current?.querySelector<HTMLElement>("input, select, button:not(.modal-x, .modal-act)")?.focus({ preventScroll: true });
    const top = () => { for (const el of [ref.current, ...(ref.current?.querySelectorAll<HTMLElement>(".modal-body, .modal-content") ?? [])]) if (el) el.scrollTop = 0; };
    top(); requestAnimationFrame(top);
  }, []);
  // Téléphone : tirer la fenêtre vers le bas la ferme (elle suit le doigt). Seulement quand son
  // contenu est tout en haut (sinon le geste fait défiler la fenêtre), jamais depuis un champ.
  useEffect(() => {
    const el = ref.current;
    const veil = el?.parentElement;
    if (!el || !veil || window.innerWidth > 760) return;
    let g: { y0: number; x0: number; t0: number; mode: "pending" | "drag"; last: { y: number; t: number }[] } | null = null;
    const reset = () => { el.style.transition = ""; el.style.transform = ""; veil.style.transition = ""; veil.style.opacity = ""; };
    const start = (e: TouchEvent) => {
      g = null;
      if (e.touches.length !== 1 || el.scrollTop > 0) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], svg, canvas, .brush, [data-noswipe]")) return;
      const t = e.touches[0]!;
      g = { y0: t.clientY, x0: t.clientX, t0: performance.now(), mode: "pending", last: [{ y: t.clientY, t: performance.now() }] };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      if (!t) return;
      const dy = t.clientY - g.y0, dx = t.clientX - g.x0;
      if (g.mode === "pending") {
        if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
        if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * 1.3 || el.scrollTop > 0) { g = null; return; }
        g.mode = "drag";
        g.y0 = t.clientY;
      }
      e.preventDefault();
      e.stopPropagation(); // ni défilement de la page, ni « tirer pour synchroniser »
      g.last.push({ y: t.clientY, t: performance.now() });
      if (g.last.length > 5) g.last.shift();
      const d = Math.max(0, t.clientY - g.y0);
      el.style.transition = "none";
      el.style.transform = `translateY(${d}px)`;
      veil.style.transition = "none";
      veil.style.opacity = String(Math.max(0.25, 1 - d / 500));
    };
    const end = () => {
      if (!g || g.mode !== "drag") { g = null; return; }
      const a = g.last[0]!, b = g.last[g.last.length - 1]!;
      const v = (b.y - a.y) / Math.max(1, b.t - a.t);
      const d = b.y - g.y0;
      g = null;
      if (d > 110 || v > 0.5) {
        el.style.transition = "transform .18s ease-in";
        el.style.transform = `translateY(${window.innerHeight}px)`;
        veil.style.transition = "opacity .18s ease-in";
        veil.style.opacity = "0";
        setTimeout(() => closeRef.current(), 170);
      } else {
        el.style.transition = "transform .22s cubic-bezier(0.2, 0.8, 0.2, 1)";
        el.style.transform = "translateY(0)";
        veil.style.transition = "opacity .22s ease";
        veil.style.opacity = "1";
        setTimeout(reset, 240);
      }
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", end, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // bouton « retour » (téléphone, souris) : ferme la fenêtre au lieu de quitter la page.
  // Une entrée d'historique marquée est ajoutée à l'ouverture ; fermée autrement, elle est retirée.
  useEffect(() => {
    const id = `m${Date.now()}${Math.random()}`;
    // une fenêtre qui en remplace une autre reprend son entrée : sinon le « retour » de la première fermait aussitôt la seconde
    const old = (history.state as { orbitModal?: string } | null)?.orbitModal;
    const state = { ...baseHistoryState(), orbitModal: id };
    try { if (old && !openModals.has(old)) history.replaceState(state, ""); else history.pushState(state, ""); } catch { return; }
    openModals.add(id);
    let closedByBack = false;
    const onPop = () => { if ((history.state as { orbitModal?: string } | null)?.orbitModal !== id) { closedByBack = true; closeRef.current(); } };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      openModals.delete(id);
      // juste après cet affichage : une fenêtre suivante a repris l'entrée ; pas plus tard, sinon un changement de page
      // demandé aussitôt serait annulé
      if (!closedByBack) queueMicrotask(() => { if ((history.state as { orbitModal?: string } | null)?.orbitModal === id && !openModals.has(id)) backKeepingPage(); });
    };
  }, []);
  // rendue directement dans <body> : une fenêtre ouverte depuis la barre latérale (♥, notifications…)
  // couvre tout l'écran, au lieu de rester enfermée dans la barre
  return createPortal(
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && closeRef.current()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        {action ? <div className="modal-top"><h2>{tr(title)}</h2>{action}<button type="button" className="modal-x" onClick={() => closeRef.current()} aria-label={tr("Fermer")} title={tr("Fermer")}>×</button></div> : <>
          <button type="button" className="modal-x" onClick={() => closeRef.current()} aria-label={tr("Fermer")} title={tr("Fermer")}>×</button>
          <h2>{tr(title)}</h2></>}
        {children}
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} aria-pressed={o === value} onClick={() => onChange(o)}>
          {tr(o)}
        </button>
      ))}
    </div>
  );
}

// ─────────────────────────── Graphiques ────────────────────────────────────

export interface Series {
  name: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
  step?: boolean;
  area?: boolean;
}

/** Courbe multi-séries avec info-bulle au survol. */
export function LineChart({ labels, series, height = 240, format, loading, onSelect, times }: {
  labels: string[]; series: Series[]; height?: number; format: (n: number) => string; loading?: boolean;
  /** date de chaque point (ms) : repères d'années / de mois sous la courbe */
  times?: number[];
  /** cliquer-glisser sur le graphique pour choisir une période (indices des points) */
  onSelect?: (from: number, to: number) => void;
}) {
  const [hoverAt, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const W = 1000;
  const H = height;
  const pad = { t: 10, b: 24, l: 0, r: 0 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  // échelle « ronde » : 3 à 5 graduations (1, 2, 2,5 ou 5 × 10ⁿ), de 0 si tout est positif
  const { min, max, yTicks } = useMemo(() => {
    if (all.length === 0) return { min: 0, max: 1, yTicks: [0, 1] };
    let mn = Math.min(...all), mx = Math.max(...all);
    if (mn >= 0 && mn < mx * 0.6) mn = 0;
    if (mn === mx) (mn -= 1), (mx += 1);
    const raw = (mx - mn) / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw)!;
    const lo = Math.floor(mn / step) * step, hi = Math.ceil(mx / step) * step;
    const t: number[] = [];
    for (let v = lo; v <= hi + step / 2; v += step) t.push(Math.round(v * 1e6) / 1e6);
    return { min: lo, max: hi + (hi - lo) * 0.04, yTicks: t };
  }, [all.join(",")]);
  const short = (v: number) => format(v).replace(/[,.]00(?=\s*\D*$)/, "");
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? W / 2 : pad.l + (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const path = (vals: (number | null)[], step = false) => {
    let d = "", pen = false;
    vals.forEach((v, i) => {
      if (v === null) return void (pen = false);
      if (step && pen) d += `H${x(i).toFixed(1)}V${y(v).toFixed(1)}`;
      else d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  // repères de dates : années si plus de 18 mois, sinon mois (8 au plus) ; sinon début / milieu / fin
  const xTicks: { i: number; label: string }[] = (() => {
    if (!times || times.length !== n || n < 2) return (n > 1 ? [0, Math.floor((n - 1) / 2), n - 1] : [0]).map((i) => ({ i, label: labels[i]! }));
    const span = times[n - 1]! - times[0]!;
    const out: { i: number; label: string }[] = [];
    if (span > 540 * 86400000) {
      let y = new Date(times[0]!).getFullYear();
      times.forEach((t, i) => { const yy = new Date(t).getFullYear(); if (yy !== y) { out.push({ i, label: String(yy) }); y = yy; } });
    } else {
      const months = Math.max(1, Math.round(span / (30.44 * 86400000)));
      const every = Math.max(1, Math.ceil(months / 8));
      let m = new Date(times[0]!).getMonth(), k = 0, lastY = -1;
      times.forEach((t, i) => {
        const d = new Date(t);
        if (d.getMonth() !== m) {
          m = d.getMonth();
          if (k++ % every === 0) {
            // l'année au premier repère et à chaque changement d'année
            const withYear = d.getFullYear() !== lastY;
            lastY = d.getFullYear();
            out.push({ i, label: d.toLocaleDateString(locale(), withYear ? { month: "short", year: "numeric" } : { month: "short" }) });
          }
        }
      });
    }
    return out.length ? out : [{ i: 0, label: labels[0]! }, { i: n - 1, label: labels[n - 1]! }];
  })();
  // après un zoom, la souris n'a pas bougé mais la courbe a moins de points : pas d'infobulle hors de la courbe (« NaN € »)
  const hover = hoverAt !== null && hoverAt < n ? hoverAt : null;
  const idxAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const i = idxAt(e);
    setHover(i);
    if (sel) setSel([sel[0], i]);
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!onSelect || e.button !== 0 || n < 3) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const i = idxAt(e);
    setSel([i, i]);
  };
  const onUp = () => {
    if (!sel) return;
    const [i0, i1] = [Math.min(...sel), Math.max(...sel)];
    setSel(null);
    if (i1 - i0 >= 2 && onSelect) onSelect(i0, i1); // un simple clic ne zoome pas
  };
  if (n === 0 || all.length === 0) return loading ? <div className="skeleton" style={{ height: 220 }} aria-busy="true" /> : <Empty title={tr("Pas encore de données")}>{tr("L'historique apparaîtra après tes premières transactions.")}</Empty>;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: H, cursor: onSelect ? "crosshair" : undefined, touchAction: onSelect ? "pan-y" : undefined }}
        onPointerMove={onMove} onPointerLeave={() => { if (!sel) setHover(null); }} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setSel(null)}
        role="img" aria-label={tr("Évolution du portefeuille")}>
        <defs>
          {series.filter((s) => s.area).map((s) => (
            <linearGradient key={s.name} id={`g-${s.name.replace(/\W/g, "")}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity="0.22" />
              <stop offset="1" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {yTicks.map((v) => (
          <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray={v === 0 ? undefined : "2 6"} vectorEffect="non-scaling-stroke" />
        ))}
        {series.map((s) => {
          const d = path(s.values, s.step);
          const first = s.values.findIndex((v) => v !== null);
          const last = s.values.length - 1 - [...s.values].reverse().findIndex((v) => v !== null);
          return (
            <g key={s.name}>
              {first >= 0 && first === last && <circle cx={x(first)} cy={y(s.values[first]!)} r={4} fill={s.color} />}
              {s.area && first >= 0 && <path d={`${d}L${x(last)},${H - pad.b}L${x(first)},${H - pad.b}Z`} fill={`url(#g-${s.name.replace(/\W/g, "")})`} />}
              <path d={d} fill="none" stroke={s.color} strokeWidth={s.dashed ? 1.4 : 2} strokeDasharray={s.dashed ? "5 5" : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </g>
          );
        })}
        {sel && sel[0] !== sel[1] && <rect className="chart-sel" x={x(Math.min(...sel))} width={Math.abs(x(sel[1]) - x(sel[0]))} y={pad.t} height={H - pad.t - pad.b} />}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--faint)" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="y-axis" style={{ width: "100%" }}>
        {yTicks.filter((v) => y(v) >= pad.t && y(v) <= H - pad.b + 1).map((v) => (
          <span key={v} style={{ top: y(v) }}>{short(v)}</span>
        ))}
      </div>
      <div className="x-axis" style={{ marginTop: -18 }}>
        {xTicks.map((t) => { const f = x(t.i) / W; return <span key={t.i} style={{ left: `${f * 100}%`, transform: `translateX(${f < 0.12 ? 0 : f > 0.88 ? -100 : -50}%)` }}>{tr(t.label)}</span>; }) /* près d'un bord : jamais hors du cadre */}
      </div>
      {hover !== null && sel && sel[0] !== sel[1] && (
        <div className="chart-tip" style={tipAt(x((sel[0] + sel[1]) / 2) / W)}>
          <span><strong>{labels[Math.min(...sel)]}</strong> → <strong>{labels[Math.max(...sel)]}</strong></span>
        </div>
      )}
      {hover !== null && !(sel && sel[0] !== sel[1]) && (
        <div className="chart-tip" style={tipAt(x(hover) / W)}>
          <span className="muted">{labels[hover]}</span>
          {series.map((s) => (
            <span key={s.name}>
              <span className="dot" style={{ background: s.color }} /> {s.name} : <strong>{s.values[hover] === null ? "—" : format(s.values[hover]!)}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Position d'une infobulle de graphique (f = 0 à gauche, 1 à droite) : elle glisse de
 * l'ancrage à gauche vers l'ancrage à droite, et ne déborde donc jamais du cadre.
 */
export function tipAt(f: number): { left: string; transform: string } {
  const c = Math.min(1, Math.max(0, f));
  return { left: `${c * 100}%`, transform: `translateX(-${c * 100}%)` };
}

/**
 * Anneau de répartition en relief : disque incliné avec une tranche (épaisseur),
 * éclairage par part (dégradé + reflet), ombre portée, fines séparations.
 * Au survol, la part se soulève ; `active` permet de la piloter depuis la légende.
 */
/** Logo officiel d'un token (CoinGecko, registre Cosmos…), s'il est connu. */
export const tokenLogo = (id: string): string | null => TOKEN_INFO[id]?.logo ?? null;

/**
 * Anneau de répartition en relief : segments aux bouts arrondis séparés par un petit
 * espace, dégradé lumineux (lumière en haut à gauche), reflet brillant, ombre portée.
 * Le segment survolé ressort vers l'extérieur ; logo officiel posé sur les grosses parts.
 */
export function Donut({ parts, size = 200, center, active, onHover }: {
  parts: { id: string; value: number; color: string; label?: string; logo?: string | null }[];
  size?: number;
  center?: ReactNode;
  active?: string | null;
  onHover?: (id: string | null) => void;
}) {
  const uid = useRef(`d${Math.random().toString(36).slice(2, 8)}`).current;
  const R = 72, SW = 26, CX = 100, CY = 96, RC = 3.5; // RC : rayon des coins arrondis
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((a, p) => a + p.value, 0);
  const deg = Math.PI / 180;
  const gap = shown.length > 1 ? 1.6 * deg : 0;
  const minA = 1.4 * deg; // une toute petite part reste visible, sans être grossie
  const free = 2 * Math.PI - gap * shown.length;
  const pt = (a: number, r: number, dx = 0, dy = 0) => `${(CX + dx + r * Math.sin(a)).toFixed(2)} ${(CY + dy - r * Math.cos(a)).toFixed(2)}`;
  let a0 = gap / 2;
  const segs = shown.map((p) => {
    const sweep = Math.max(minA, (p.value / total) * free);
    const s = { ...p, from: a0, to: a0 + sweep, mid: a0 + sweep / 2, share: p.value / total, key: p.id.replace(/[^a-z0-9]/gi, "_") };
    a0 += sweep + gap;
    return s;
  });
  // secteur d'anneau, réduit de RC de chaque côté : le contour (même couleur, joints
  // arrondis, épaisseur 2·RC) lui rend sa taille avec des coins arrondis
  const sector = (from: number, to: number, grow = 0, dx = 0, dy = 0) => {
    const ro = R + SW / 2 - RC + grow, ri = R - SW / 2 + RC - grow / 2;
    // un seul token : anneau complet, en deux demi-tours (un tour entier d'un seul trait se dessinait de travers)
    const ring = (r: number, turn: 0 | 1) => `M ${pt(0, r, dx, dy)} A ${r} ${r} 0 1 ${turn} ${pt(Math.PI, r, dx, dy)} A ${r} ${r} 0 1 ${turn} ${pt(0, r, dx, dy)} Z`;
    if (shown.length === 1) return `${ring(ro, 1)} ${ring(ri, 0)}`;
    const dOut = Math.min((to - from) / 2.2, RC / ro), dIn = Math.min((to - from) / 2.2, RC / ri);
    const f1 = from + dOut, t1 = to - dOut, f2 = from + dIn, t2 = to - dIn;
    const large = t1 - f1 > Math.PI ? 1 : 0;
    return `M ${pt(f1, ro, dx, dy)} A ${ro} ${ro} 0 ${large} 1 ${pt(t1, ro, dx, dy)} L ${pt(t2, ri, dx, dy)} A ${ri} ${ri} 0 ${large} 0 ${pt(f2, ri, dx, dy)} Z`;
  };
  return (
    <div className="donut3d" style={{ position: "relative", width: size, height: size, flex: "none" }} onMouseLeave={() => onHover?.(null)}>
      <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={tr("Répartition")}>
        <defs>
          <filter id={`${uid}-sh`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
          <radialGradient id={`${uid}-gloss`} gradientUnits="userSpaceOnUse" cx={CX - 30} cy={CY - 45} r={R + 30}>
            <stop offset="0%" stopColor="#fff" stopOpacity="0.42" />
            <stop offset="40%" stopColor="#fff" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-shade`} gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R + SW / 2}>
            <stop offset={`${((R - SW / 2) / (R + SW / 2)) * 100}%`} stopColor="#000" stopOpacity="0.28" />
            <stop offset={`${((R - SW / 4) / (R + SW / 2)) * 100}%`} stopColor="#000" stopOpacity="0" />
            <stop offset="88%" stopColor="#000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.3" />
          </radialGradient>
          {segs.map((s) => (
            <linearGradient key={s.key} id={`${uid}-g-${s.key}`} gradientUnits="userSpaceOnUse" x1={CX - R} y1={CY - R} x2={CX + R} y2={CY + R}>
              <stop offset="0%" stopColor={`color-mix(in srgb, ${s.color} 72%, #fff)`} />
              <stop offset="50%" stopColor={s.color} />
              <stop offset="100%" stopColor={`color-mix(in srgb, ${s.color} 60%, #000)`} />
            </linearGradient>
          ))}
        </defs>
        {/* ombre portée */}
        <ellipse cx={CX} cy={CY + R + 17} rx={R * 0.92} ry={6.5} fill="#000" opacity="0.5" filter={`url(#${uid}-sh)`} />
        {segs.map((s) => {
          const on = active === s.id;
          const ox = on ? 5 * Math.sin(s.mid) : 0, oy = on ? -5 * Math.cos(s.mid) : 0;
          const side = `color-mix(in srgb, ${s.color} 42%, #000)`;
          return (
            <g key={s.id} className="donut3d-seg" onMouseEnter={() => onHover?.(s.id)}>
              {/* tranche : l'épaisseur du disque */}
              <path d={sector(s.from, s.to, on ? 3 : 0, ox, oy + 5)} fill={side} stroke={side} strokeWidth={RC * 2} strokeLinejoin="round" />
              {/* dessus */}
              <path d={sector(s.from, s.to, on ? 3 : 0, ox, oy)} fill={`url(#${uid}-g-${s.key})`} stroke={`url(#${uid}-g-${s.key})`} strokeWidth={RC * 2} strokeLinejoin="round" />
              <path d={sector(s.from, s.to, on ? 3 : 0, ox, oy)} fill={`url(#${uid}-shade)`} stroke="none" style={{ pointerEvents: "none" }} />
              <path d={sector(s.from, s.to, on ? 3 : 0, ox, oy)} fill={`url(#${uid}-gloss)`} stroke="none" style={{ pointerEvents: "none" }} />
              {s.logo && s.share >= 0.06 && (() => {
                const lx = CX + ox + R * Math.sin(s.mid), ly = CY + oy - R * Math.cos(s.mid);
                return (
                  <g style={{ pointerEvents: "none", filter: "drop-shadow(0 1px 1.5px rgba(0,0,0,.6))" }}>
                    <clipPath id={`${uid}-c-${s.key}`}><circle cx={lx} cy={ly} r={8.5} /></clipPath>
                    <circle cx={lx} cy={ly} r={9.5} fill="rgba(255,255,255,0.92)" />
                    <image href={s.logo} x={lx - 8.5} y={ly - 8.5} width={17} height={17} clipPath={`url(#${uid}-c-${s.key})`} preserveAspectRatio="xMidYMid slice" />
                  </g>
                );
              })()}
              {s.label && <title>{tr(s.label)}{` · ${displayNumber(s.share * 100, 1, 1)} %`}</title>}
            </g>
          );
        })}
      </svg>
      {center && <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${CY}%`, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>{center}</div>}
    </div>
  );
}

/** Barres horizontales divergentes (gains à droite, pertes à gauche). */
/**
 * Barre de navigation d'un graphique : aperçu miniature de toute la courbe, et une
 * fenêtre [start, end] (indices) qu'on agrandit par ses poignées et qu'on fait glisser.
 */
export function RangeBrush({ values, labels, start, end, onChange }: { values: number[]; labels: string[]; start: number; end: number; onChange: (start: number, end: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = values.length;
  const drag = useRef<{ mode: "a" | "b" | "move"; x0: number; s0: number; e0: number } | null>(null);
  const W = 1000, H = 46;
  const mn = Math.min(...values), mx = Math.max(...values);
  const y = (v: number) => H - 4 - ((v - mn) / (mx - mn || 1)) * (H - 8);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, n - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const pctOf = (i: number) => (i / Math.max(1, n - 1)) * 100;
  const idxAt = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (n - 1));
  };
  const minSpan = Math.max(2, Math.round(n / 120));
  function onDown(mode: "a" | "b" | "move", e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    drag.current = { mode, x0: e.clientX, s0: start, e0: end };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }
  function onMove(e: React.PointerEvent) {
    const g = drag.current;
    if (!g || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const di = Math.round(((e.clientX - g.x0) / r.width) * (n - 1));
    if (g.mode === "move") {
      const span = g.e0 - g.s0;
      const s0 = Math.min(Math.max(0, g.s0 + di), n - 1 - span);
      onChange(s0, s0 + span);
    } else if (g.mode === "a") onChange(Math.min(Math.max(0, g.s0 + di), end - minSpan), end);
    else onChange(start, Math.max(Math.min(n - 1, g.e0 + di), start + minSpan));
  }
  function onUp() { drag.current = null; }
  // clic ailleurs dans la barre : centre la fenêtre à cet endroit
  function onTrackDown(e: React.PointerEvent) {
    const span = end - start;
    const c = idxAt(e.clientX);
    const s0 = Math.min(Math.max(0, c - Math.round(span / 2)), n - 1 - span);
    onChange(s0, s0 + span);
    onDown("move", e);
  }
  if (n < 3) return null;
  return (
    <div className="brush" ref={ref} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerDown={onTrackDown}
      role="slider" aria-label={tr("Période affichée")} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={start} tabIndex={0}
      onKeyDown={(e) => {
        const span = end - start, step = Math.max(1, Math.round(span / 10));
        if (e.key === "ArrowLeft") { const s0 = Math.max(0, start - step); onChange(s0, s0 + span); }
        if (e.key === "ArrowRight") { const s0 = Math.min(n - 1 - span, start + step); onChange(s0, s0 + span); }
      }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="brush-spark" aria-hidden><path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.7" /></svg>
      <div className="brush-shade" style={{ left: 0, width: `${pctOf(start)}%` }} />
      <div className="brush-shade" style={{ left: `${pctOf(end)}%`, right: 0 }} />
      <div className="brush-window" style={{ left: `${pctOf(start)}%`, width: `${pctOf(end) - pctOf(start)}%` }} onPointerDown={(e) => onDown("move", e)}>
        <span className="brush-handle left" onPointerDown={(e) => onDown("a", e)} />
        <span className="brush-handle right" onPointerDown={(e) => onDown("b", e)} />
      </div>
      <div className="brush-labels"><span>{labels[0]}</span><span>{labels[n - 1]}</span></div>
    </div>
  );
}

/**
 * Période d'un graphique : raccourcis 1M · 6M · 1A · 5A · Tout (seuls ceux plus courts que
 * l'historique), plus le zoom à la souris (cliquer-glisser). Avec un très long historique
 * (> 6 ans), la vue par défaut est les 5 dernières années : la courbe reste lisible en 2050.
 * Le choix est retenu par graphique (navigateur seulement, sans importance s'il est perdu).
 */
const PERIODS: { label: string; days: number | null }[] = [
  { label: "1M", days: 30 }, { label: "6M", days: 182 }, { label: "1A", days: 365 }, { label: "5A", days: 1826 }, { label: "Tout", days: null },
];
export function usePeriodWindow(timestamps: readonly string[], key: string, minDays = 0) {
  const n = timestamps.length;
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [period, setPeriodState] = useState<number | null | undefined>(() => {
    try { const v = localStorage.getItem(`period:${key}`); return v === null ? undefined : v === "all" ? null : Number(v); } catch { return undefined; }
  });
  const first = n ? Date.parse(timestamps[0]!) : 0, last = n ? Date.parse(timestamps[n - 1]!) : 0;
  const spanDays = (last - first) / 86400000;
  const effective = period === undefined ? (spanDays > 6 * 365 ? 1826 : null) : period;
  const fromPeriod = (): [number, number] => {
    if (n < 2 || effective === null) return [0, Math.max(0, n - 1)];
    const from = last - effective * 86400000;
    const i = timestamps.findIndex((t) => Date.parse(t) >= from);
    return [Math.max(0, i), n - 1];
  };
  const [a, b] = drag && drag[1] < n ? drag : fromPeriod();
  const choose = (days: number | null) => {
    setDrag(null); setPeriodState(days);
    try { localStorage.setItem(`period:${key}`, days === null ? "all" : String(days)); } catch { /* sans importance */ }
  };
  const options = PERIODS.filter((p) => p.days === null || (p.days < spanDays * 0.95 && p.days >= minDays));
  const chips = n < 2 || options.length < 2 ? null : (
    <span className="period-chips" role="group" aria-label={tr("Période")}>
      {options.map((p) => (
        <button key={p.label} type="button" className={"period-chip" + (!drag && effective === p.days ? " on" : "")} onClick={() => choose(p.days)}>{tr(p.label)}</button>
      ))}
      {drag && <button type="button" className="period-chip on" title={tr("Zoom à la souris — clique sur une période pour en sortir")} onClick={() => setDrag(null)}>{tr("zoom ×")}</button>}
    </span>
  );
  /** zoom à la souris, en indices de la vue courante */
  const zoom = (i0: number, i1: number) => setDrag([a + i0, a + i1]);
  return { a, b, chips, zoom, zoomed: !!drag };
}
