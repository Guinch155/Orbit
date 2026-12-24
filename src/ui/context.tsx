import { touchedWithin } from "./breathe";
import { applyTheme, type ThemeSettings } from "./theme";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PortfolioApp } from "../services/app";
import { logToast } from "./toast-log";
import { tr } from "./i18n";

export interface Toast { id: number; text: string; error?: boolean }
interface Ctx {
  app: PortfolioApp;
  demo: boolean;
  version: number;
  navigate: (path: string) => void;
  route: string[];
  toast: (text: string, error?: boolean, sticky?: boolean) => void;
  currency: string;
  setCurrency: (c: string) => void;
}
const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error(tr("AppProvider manquant"));
  return c;
}

/** la prochaine page ouverte s'affiche depuis le haut (navigation voulue, pas le bouton retour) */
let wantTop = false;
const parseHash = () => (location.hash.replace(/^#\/?/, "") || "dashboard").split("/").map(decodeURIComponent);

export function AppProvider({ app, demo, children }: { app: PortfolioApp; demo: boolean; children: (toasts: Toast[], closeToast: (id: number) => void) => ReactNode }) {
  const [version, setVersion] = useState(0);
  const [route, setRoute] = useState(parseHash);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [currency, setCurrency] = useState("EUR");
  const seq = useRef(0);

  // Pendant que le doigt fait défiler, on ne recalcule pas l'écran (nouveaux prix, synchro…) : un
  // recalcul au milieu d'un geste fait sauter des images. La mise à jour attend la fin du geste
  // (au plus 4 s de retard).
  useEffect(() => {
    let touching = false, lastScroll = 0, pendingSince = 0, timer: ReturnType<typeof setTimeout> | null = null;
    const busy = () => touching || performance.now() - lastScroll < 350;
    const flush = () => {
      timer = null;
      if (!pendingSince) return;
      if (busy() && performance.now() - pendingSince < 4000) { timer = setTimeout(flush, 200); return; }
      pendingSince = 0;
      setVersion((v) => v + 1);
    };
    const onTouchStart = () => { touching = true; };
    const onTouchEnd = (e: TouchEvent) => { if (!e.touches.length) touching = false; };
    const onScroll = () => { lastScroll = performance.now(); };
    window.addEventListener("touchstart", onTouchStart, { passive: true, capture: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    const unsub = app.subscribe(() => {
      if (!busy()) { setVersion((v) => v + 1); return; }
      if (!pendingSince) pendingSince = performance.now();
      if (!timer) timer = setTimeout(flush, 200);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
      window.removeEventListener("touchstart", onTouchStart, true);
      window.removeEventListener("touchend", onTouchEnd, true);
      window.removeEventListener("touchcancel", onTouchEnd, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [app]);
  useEffect(() => {
    // Ouvrir une page (clic sur un token, un lien, le menu…) l'affiche TOUJOURS depuis le haut.
    // Le bouton « retour » du navigateur, lui, garde la position d'avant.
    const top = () => {
      for (const el of [document.scrollingElement, document.documentElement, document.body, document.getElementById("main"), document.querySelector(".main")]) if (el && el.scrollTop) el.scrollTop = 0;
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    };
    const on = () => {
      setRoute(parseHash());
      if (!wantTop) return;
      wantTop = false;
      top(); requestAnimationFrame(top); setTimeout(top, 120);
    };
    const click = (e: MouseEvent) => { const a = (e.target as Element | null)?.closest?.("a[href^='#/']"); if (a) wantTop = true; };
    window.addEventListener("hashchange", on);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("hashchange", on); document.removeEventListener("click", click, true); };
  }, []);
  useEffect(() => {
    app.settings().then((s) => {
      setCurrency(s.display_unit || "EUR");
      applyTheme(s as ThemeSettings);
    });
  }, [app, version]);

  const toast = useCallback((raw: string, error = false, sticky = false) => {
    // jamais de message vide (une erreur sans texte affichait une notification vide)
    const text = (typeof raw === "string" ? raw : String(raw ?? "")).trim() || (error ? tr("Une erreur s'est produite (sans détail).") : "");
    if (!text) return;
    const id = ++seq.current;
    // même message déjà affiché : pas de doublon empilé
    setToasts((t) => (t.some((x) => x.text === text) ? t : [...t, { id, text, error }]));
    // gardé dans la cloche (« Messages récents ») : rien ne reste affiché indéfiniment à l'écran
    logToast({ id, text, error, at: Date.now() });
    if (!sticky) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 6000 : 3500);
  }, []);
  const closeToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const navigate = useCallback((p: string) => { wantTop = true; location.hash = "/" + p; }, []);

  return <AppCtx.Provider value={{ app, demo, version, navigate, route, toast, currency, setCurrency }}>{children(toasts, closeToast)}</AppCtx.Provider>;
}

/** Progression de la synchronisation / des prix (mise à jour légère, sans recharger les pages). */
export function useProgress() {
  const { app } = useApp();
  const [p, setP] = useState(app.progress);
  useEffect(() => {
    const off = app.onProgress(setP);
    return () => { off(); };
  }, [app]);
  return p;
}

/** Charge des données asynchrones et les recharge à chaque écriture. */
/**
 * `heavy` : calcul coûteux (courbe, détails…). Pendant une synchro, il garde son affichage
 * et ne se recalcule qu'à la fin — la page reste fluide.
 */
/**
 * Dernier résultat de chaque calcul de page (en mémoire) : en revenant sur une page, elle
 * s'affiche AUSSITÔT avec ce qu'elle montrait, puis se met à jour quand le nouveau calcul est
 * prêt — au lieu d'un squelette « Chargement… » à chaque navigation (lent sur téléphone).
 */
const lastResults = new Map<string, unknown>();
function cacheKey(load: () => unknown, deps: unknown[]): string | null {
  try { return String(load) + "\u0000" + JSON.stringify(deps); } catch { return null; }
}

/**
 * Recalculs de fond (un prix, une synchro) : un par un, chacun dans sa propre tâche. Lancés ensemble, ils
 * s'enchaînaient sans jamais rendre la main : un appui ou un défilement attendait la fin du dernier.
 * Doigt posé ou tout juste levé : on patiente (au plus 1,5 s), l'écran passe d'abord.
 */
/** place de chaque bloc : gardée quand son calcul est redemandé (sinon, pendant une synchro, le dernier n'aurait jamais son tour) */
type Slot = { run: (() => void) | null };
const waiting = new Set<Slot>();
let pumping = false, waitingSince = 0;
function pump() {
  const now = performance.now();
  if (touchedWithin(250) && now - waitingSince < 1500) { setTimeout(pump, 60); return; }
  const next = waiting.values().next().value;
  if (!next) { pumping = false; return; }
  waiting.delete(next);
  waitingSince = now;
  const run = next.run;
  next.run = null;
  run?.();
  setTimeout(pump, 0);
}
function whenIdle(slot: Slot, run: () => void): () => void {
  slot.run = run;
  waiting.add(slot);
  if (!pumping) { pumping = true; waitingSince = performance.now(); setTimeout(pump, 0); }
  return () => { slot.run = null; };
}

export function useData<T>(load: () => Promise<T>, deps: unknown[] = [], opts: { heavy?: boolean } = {}): { data: T | null; error: Error | null; loading: boolean; reload: () => void } {
  const { version, app } = useApp();
  // clé recalculée seulement quand les dépendances changent (et non à chaque affichage :
  // texte de la fonction + JSON des dépendances, coûteux sur les pages riches)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const key = useMemo(() => cacheKey(load, deps), deps);
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>(() => ({ data: key && lastResults.has(key) ? (lastResults.get(key) as T) : null, error: null, loading: true }));
  const [nonce, setNonce] = useState(0);
  // Numéro de chaque calcul lancé, et du dernier affiché : un calcul terminé
  // s'affiche s'il est plus récent que ce qui est à l'écran, même si un autre
  // est déjà relancé (pendant une synchro, les mises à jour sont continues).
  const seq = useRef(0);
  const shown = useRef(0);
  const slot = useRef<Slot>({ run: null });
  const lastRun = useRef<unknown[] | null>(null);
  const runKey = useMemo(() => [nonce], [nonce, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (opts.heavy && state.data !== null && app.progress.running) return; // recalcul à la fin de la synchro
    const mine = ++seq.current;
    // autre élément affiché (ex. autre token) dont un résultat est connu : montré tout de suite
    const known = key && lastResults.has(key) ? (lastResults.get(key) as T) : undefined;
    // Même écran, seules les données ont bougé : à son tour, sans figer l'écran.
    const background = lastRun.current === runKey && state.data !== null;
    lastRun.current = runKey;
    if (!background) setState((s) => ({ ...s, ...(known !== undefined ? { data: known } : {}), loading: true }));
    const run = () => void load().then(
      (data) => {
        if (mine < shown.current) return; // un résultat plus récent est déjà affiché
        shown.current = mine;
        if (key) { lastResults.delete(key); lastResults.set(key, data); if (lastResults.size > 150) lastResults.delete(lastResults.keys().next().value!); }
        setState({ data, error: null, loading: mine !== seq.current });
      },
      (error: Error) => mine === seq.current && setState((s) => ({ data: s.data, error, loading: false })),
    );
    if (background) return whenIdle(slot.current, run);
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, nonce, ...deps]);
  return { ...state, reload: () => setNonce((n) => n + 1) };
}
