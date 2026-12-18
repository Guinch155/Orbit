/**
 * Verrouillage d'Orbit par un code à 4 chiffres (pavé numérique) : à l'ouverture, après un temps
 * sans utilisation, ou à la demande (bouton « Verrouiller », Alt+L). Écran seulement : voir lock-core.ts.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tr } from "./i18n";
import { useApp, useData } from "./context";
import { Wordmark } from "./brand";
import { RestoreButton } from "./restore-button";
import {
  LOCK_DELAYS, PIN_LENGTH, RESET_KEY, checkPassword, clearFails, isIdle, isPin, lastActive, lockedAtStart,
  makeLock, markActive, readLock, recordFail, waitBeforeTry, writeLock, type LockConfig,
} from "./lock-core";

const LOCK_NOW = "orbit:lock-now";
export const lockNow = () => window.dispatchEvent(new Event(LOCK_NOW));

/** Le verrou est-il configuré sur cet appareil ? (se met à jour quand on le crée ou le retire) */
export function useLockConfig(): LockConfig | null {
  const [cfg, setCfg] = useState(readLock);
  useEffect(() => { const on = () => setCfg(readLock()); window.addEventListener("orbit:lock-config", on); return () => window.removeEventListener("orbit:lock-config", on); }, []);
  return cfg;
}

/* ── Pavé numérique ─────────────────────────────────────────────────────── */

export function PinPad({ value, onChange, onComplete, disabled, error, keyboard = true, label }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void;
  disabled?: boolean; error?: string | null; keyboard?: boolean; label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef({ value, disabled, onChange, onComplete });
  ref.current = { value, disabled, onChange, onComplete };
  const press = useCallback((k: string) => {
    const { value: v, disabled: d, onChange: ch, onComplete: done } = ref.current;
    if (d) return;
    if (k === "back") { ch(v.slice(0, -1)); return; }
    if (v.length >= PIN_LENGTH) return;
    const next = v + k; ch(next);
    if (next.length === PIN_LENGTH) done?.(next);
  }, []);
  // chiffres du clavier (rangée du haut ou pavé), Retour arrière pour effacer
  useEffect(() => {
    if (!keyboard) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // écran verrouillé par-dessus : seul son pavé écoute le clavier
      if (document.body.classList.contains("orbit-locked") && !box.current?.closest(".lock-screen")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === "Backspace") { e.preventDefault(); press("back"); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [keyboard, press]);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];
  return (
    <div ref={box} className={"pinpad" + (error ? " pin-error" : "")}>
      <div className="pin-dots" role="img" aria-label={tr("{0} chiffre(s) sur {1}", value.length, PIN_LENGTH)}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => <span key={i} className={i < value.length ? "on" : ""} />)}
      </div>
      <p className="pin-msg" role={error ? "alert" : undefined} aria-live="polite">{error ?? label}</p>
      <div className="pin-keys" role="group" aria-label={tr("Pavé numérique")}>
        {keys.map((k, i) => k === "" ? <span key={i} />
          : <button key={i} type="button" className={"pin-key" + (k === "back" ? " pin-back" : "")} disabled={disabled || (k === "back" && !value)}
              onClick={() => press(k)} aria-label={k === "back" ? tr("Effacer le dernier chiffre") : k}>
              {k === "back" ? "⌫" : k}
            </button>)}
      </div>
    </div>
  );
}

/* ── Écran verrouillé ───────────────────────────────────────────────────── */

function LockScreen({ cfg, onUnlock }: { cfg: LockConfig; onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [wait, setWait] = useState(() => waitBeforeTry());
  const [forgot, setForgot] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait(waitBeforeTry()), 500);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const secs = Math.ceil(wait / 1000);
  const tryPin = async (p: string) => {
    if (waitBeforeTry() > 0) { setWait(waitBeforeTry()); setPin(""); return; }
    setChecking(true);
    const ok = await checkPassword(cfg, p).catch(() => false);
    setChecking(false);
    if (ok) {
      clearFails(); markActive();
      try { sessionStorage.removeItem(RESET_KEY); } catch { /* sans importance */ }
      onUnlock(); return;
    }
    const w = recordFail();
    setPin(""); setWait(w);
    setErr(tr("Code incorrect"));
  };
  return (
    <div className="lock-screen" role="dialog" aria-modal="true" aria-label={tr("Orbit est verrouillé")}>
      <div className="lock-box">
        <Wordmark height={52} />
        <h2 className="lock-title">{tr("Orbit est verrouillé")}</h2>
        <PinPad value={pin} onChange={(v) => { setPin(v); if (v) setErr(null); }} onComplete={(v) => void tryPin(v)}
          disabled={checking || wait > 0 || forgot}
          error={wait > 0 ? tr("Trop d'essais : réessaie dans {0} s", secs) : err}
          label={checking ? tr("Vérification…") : tr("Tape ton code")} />
        <p className="lock-hint faint">{tr("Tes montants restent cachés tant que le code n'est pas tapé.")}</p>
        {!forgot
          ? <button type="button" className="btn btn-ghost btn-sm lock-forgot" onClick={() => { setForgot(true); try { sessionStorage.setItem(RESET_KEY, "1"); } catch { /* sans importance */ } }}>{tr("Code oublié ?")}</button>
          : (
            <div className="lock-forgot-box">
              <p>{tr("Restaure ta dernière sauvegarde : elle remplace les données de cet appareil et retire le code. Tu pourras en créer un nouveau dans Réglages.")}</p>
              <div className="btn-row" style={{ justifyContent: "center" }}>
                <RestoreButton label={tr("Restaurer une sauvegarde")} className="btn btn-primary" />
                <button type="button" className="btn btn-ghost" onClick={() => { setForgot(false); try { sessionStorage.removeItem(RESET_KEY); } catch { /* sans importance */ } }}>{tr("Retour")}</button>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}

/* ── Gardien : écran verrouillé + suivi de l'inactivité ─────────────────── */

export function AppLock() {
  const cfg = useLockConfig();
  const [locked, setLocked] = useState(() => lockedAtStart(readLock()));
  const lock = useCallback(() => { if (readLock()) setLocked(true); }, []);

  // pendant le verrouillage : rien d'autre n'est atteignable (clavier, lecteur d'écran, dépôt de fichier)
  useEffect(() => {
    document.body.classList.toggle("orbit-locked", locked);
    const root = document.getElementById("root") as (HTMLElement & { inert?: boolean }) | null;
    if (root) root.inert = locked;
    if (locked) (document.activeElement as HTMLElement | null)?.blur?.();
  }, [locked]);

  useEffect(() => {
    window.addEventListener(LOCK_NOW, lock);
    const key = (e: KeyboardEvent) => { if (e.altKey && (e.key === "l" || e.key === "L")) { e.preventDefault(); lock(); } };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener(LOCK_NOW, lock); window.removeEventListener("keydown", key); };
  }, [lock]);

  // inactivité : chaque geste repousse l'échéance ; contrôle régulier et au retour au premier plan
  useEffect(() => {
    if (!cfg || locked) return;
    markActive();
    let lastWrite = Date.now();
    const active = () => { const n = Date.now(); if (n - lastWrite > 3000) { lastWrite = n; markActive(n); } };
    const check = () => { const c = readLock(); const last = lastActive(); if (c && last != null && isIdle(c, last)) setLocked(true); };
    const vis = () => { if (document.visibilityState === "visible") check(); else markActive(lastWrite); };
    const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const e of evs) window.addEventListener(e, active, { passive: true, capture: true });
    document.addEventListener("visibilitychange", vis);
    const t = setInterval(check, 10_000);
    return () => {
      for (const e of evs) window.removeEventListener(e, active, { capture: true });
      document.removeEventListener("visibilitychange", vis);
      clearInterval(t);
    };
  }, [cfg, locked]);

  if (!cfg) return <LockSuggest />;
  return locked ? createPortal(<LockScreen cfg={cfg} onUnlock={() => setLocked(false)} />, document.body) : null;
}

/** Après la restauration d'une sauvegarde venant d'un appareil protégé : proposer un code ici (une fois). */
function LockSuggest() {
  const { app, navigate } = useApp();
  const s = useData(() => app.settings());
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem("orbit_lock_suggest") === "0"; } catch { return false; } });
  if (hidden || s.data?.lock_wanted !== "1" || readLock()) return null;
  const close = (forever: boolean) => {
    setHidden(true);
    try { sessionStorage.setItem("orbit_lock_suggest", "0"); } catch { /* sans importance */ }
    if (forever) void app.setSetting("lock_wanted", "0");
  };
  return (
    <div className="lock-suggest" role="status">
      <span>{tr("Sur ton autre appareil, Orbit était protégé par un code. En créer un ici ?")}</span>
      <button className="btn btn-sm btn-primary" onClick={() => { close(false); navigate("settings"); setTimeout(() => document.getElementById("verrouillage")?.scrollIntoView({ block: "center" }), 300); }}>{tr("Créer un code")}</button>
      <button className="btn btn-sm btn-ghost" onClick={() => close(true)}>{tr("Non merci")}</button>
    </div>
  );
}

/* ── Réglages ───────────────────────────────────────────────────────────── */

const delayLabel = (m: number) => (m === 0 ? tr("Jamais") : m === 60 ? tr("1 h") : tr("{0} min", m));

export function LockSettings() {
  const { app, toast } = useApp();
  const cfg = useLockConfig();
  type Step = null | "new" | "confirm" | "old-change" | "old-remove";
  const [step, setStep] = useState<Step>(null);
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => { setStep(null); setPin(""); setFirst(""); setErr(null); };

  const complete = async (p: string) => {
    if (!isPin(p)) return;
    if (step === "new") { setFirst(p); setPin(""); setErr(null); setStep("confirm"); return; }
    if (step === "confirm") {
      if (p !== first) { setPin(""); setFirst(""); setErr(tr("Les deux codes sont différents : recommence.")); setStep("new"); return; }
      setBusy(true);
      const c = await makeLock(p, cfg?.minutes ?? 5, cfg?.atStart ?? true);
      writeLock(c); clearFails(); markActive();
      await app.setSetting("lock_wanted", "1");
      setBusy(false); reset();
      toast(tr("Code enregistré sur cet appareil"));
      return;
    }
    if ((step === "old-change" || step === "old-remove") && cfg) {
      setBusy(true);
      const ok = await checkPassword(cfg, p).catch(() => false);
      setBusy(false);
      if (!ok) { setPin(""); setErr(tr("Code incorrect")); return; }
      if (step === "old-change") { setPin(""); setErr(null); setStep("new"); return; }
      writeLock(null); await app.setSetting("lock_wanted", "0"); reset();
      toast(tr("Code retiré : Orbit ne se verrouille plus sur cet appareil"));
    }
  };
  const update = (patch: Partial<LockConfig>) => { if (cfg) writeLock({ ...cfg, ...patch }); };
  const label = step === "new" ? tr("Choisis un code à 4 chiffres") : step === "confirm" ? tr("Tape-le une seconde fois") : tr("Tape ton code actuel");

  return (
    <section className="panel" id="verrouillage" style={{ marginTop: 16 }}>
      <h2 className="panel-title">{tr("Verrouillage")}</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        {tr("Un code à 4 chiffres cache Orbit si tu t'éloignes : à l'ouverture et après quelques minutes sans y toucher. Utile quand l'ordinateur ou le téléphone reste ouvert.")}
      </p>
      {step ? (
        <div className="lock-setup">
          <PinPad value={pin} onChange={(v) => { setPin(v); if (v) setErr(null); }} onComplete={(v) => void complete(v)} disabled={busy} error={err} label={busy ? tr("Un instant…") : label} />
          <button className="btn btn-ghost btn-sm" onClick={reset}>{tr("Annuler")}</button>
        </div>
      ) : !cfg ? (
        <div className="btn-row"><button className="btn btn-primary" onClick={() => { reset(); setStep("new"); }}>{tr("Créer un code")}</button></div>
      ) : (
        <>
          <div className="field">
            <span>{tr("Verrouiller après")}</span>
            <div className="seg" role="group" aria-label={tr("Verrouiller après")}>
              {LOCK_DELAYS.map((m) => <button key={m} type="button" aria-pressed={cfg.minutes === m} onClick={() => update({ minutes: m })}>{delayLabel(m)}</button>)}
            </div>
            <small>{tr("Temps sans clic, touche ni défilement. Une synchro ou une sauvegarde en cours continue derrière l'écran verrouillé.")}</small>
          </div>
          <label className="btn-row" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={cfg.atStart} onChange={(e) => update({ atStart: e.target.checked })} /> {tr("Demander le code à l'ouverture d'Orbit")}
          </label>
          <div className="btn-row" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn" onClick={lockNow}>{tr("Verrouiller maintenant")}</button>
            <button className="btn" onClick={() => { reset(); setStep("old-change"); }}>{tr("Changer le code")}</button>
            <button className="btn btn-ghost" onClick={() => { reset(); setStep("old-remove"); }}>{tr("Retirer le code")}</button>
          </div>
          <small className="faint" style={{ display: "block", marginTop: 10 }}>{tr("Raccourci : Alt+L. Le code reste sur cet appareil (il n'est pas dans les sauvegardes). Il cache l'écran mais ne chiffre pas les fichiers : pour un fichier protégé, utilise la sauvegarde chiffrée.")}</small>
        </>
      )}
    </section>
  );
}
