/**
 * Verrouillage d'Orbit (application Android) : à l'ouverture, après un temps sans utilisation ou
 * avec « Verrouiller » ; déverrouillage par le code, le schéma ou l'empreinte du téléphone.
 * Voir lock-core.ts. Sur PC et dans la version HTML : rien (lockSupported() faux).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { tr } from "./i18n";
import { useApp, useData } from "./context";
import { Wordmark } from "./brand";
import { LOCK_DELAYS, deviceAuth, isIdle, lastActive, lockSupported, lockedAtStart, markActive, noDeviceLock, readLock, writeLock, type LockConfig } from "./lock-core";

const LOCK_NOW = "orbit:lock-now";
export const lockNow = () => window.dispatchEvent(new Event(LOCK_NOW));

/** Le verrou est-il activé sur cet appareil ? (se met à jour quand on l'active ou le retire) */
export function useLockConfig(): LockConfig | null {
  const [cfg, setCfg] = useState(readLock);
  useEffect(() => { const on = () => setCfg(readLock()); window.addEventListener("orbit:lock-config", on); return () => window.removeEventListener("orbit:lock-config", on); }, []);
  return cfg;
}

const NO_LOCK_MSG = () => tr("Ton téléphone n'a pas de verrouillage d'écran : ajoute un code, un schéma ou une empreinte dans les paramètres d'Android, puis réessaie.");

/* ── Écran verrouillé ───────────────────────────────────────────────────── */

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const asking = useRef(false);
  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true; setBusy(true); setErr(null);
    try {
      await deviceAuth(tr("Déverrouiller Orbit"));
      markActive(); onUnlock();
    } catch (e) {
      setErr(noDeviceLock(e) ? NO_LOCK_MSG() : null); // simple annulation : pas de message, le bouton reste
    } finally { asking.current = false; setBusy(false); }
  }, [onUnlock]);
  // la fenêtre du téléphone s'ouvre d'elle-même (et au retour au premier plan)
  useEffect(() => {
    if (document.visibilityState === "visible") void ask();
    const vis = () => { if (document.visibilityState === "visible") void ask(); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [ask]);
  return (
    <div className="lock-screen" role="dialog" aria-modal="true" aria-label={tr("Orbit est verrouillé")}>
      <div className="lock-box">
        <Wordmark height={52} />
        <h2 className="lock-title">{tr("Orbit est verrouillé")}</h2>
        <p className="lock-hint faint">{tr("Tes montants restent cachés : déverrouille avec le code, le schéma ou l'empreinte de ton téléphone.")}</p>
        {err && <p className="lock-err" role="alert">{err}</p>}
        <button type="button" className="btn btn-primary lock-go" disabled={busy} onClick={() => void ask()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          {busy ? tr("En attente du téléphone…") : tr("Déverrouiller")}
        </button>
      </div>
    </div>
  );
}

/* ── Gardien : écran verrouillé + suivi de l'inactivité ─────────────────── */

export function AppLock() {
  const cfg = useLockConfig();
  const [locked, setLocked] = useState(() => lockedAtStart(readLock()));
  const lock = useCallback(() => { if (readLock()) setLocked(true); }, []);
  // stable : une fonction recréée à chaque rendu rouvrait la demande du téléphone et effaçait le message
  const unlock = useCallback(() => setLocked(false), []);

  // pendant le verrouillage : rien d'autre n'est atteignable (clavier, lecteur d'écran, dépôt de fichier)
  useEffect(() => {
    document.body.classList.toggle("orbit-locked", locked);
    const root = document.getElementById("root") as (HTMLElement & { inert?: boolean }) | null;
    if (root) root.inert = locked;
    if (locked) (document.activeElement as HTMLElement | null)?.blur?.();
  }, [locked]);

  useEffect(() => { window.addEventListener(LOCK_NOW, lock); return () => window.removeEventListener(LOCK_NOW, lock); }, [lock]);

  // passage en arrière-plan : Orbit est flouté tout de suite — l'aperçu des applis récentes et le
  // retour au premier plan ne montrent rien, le temps de décider s'il faut verrouiller
  useEffect(() => {
    if (!cfg) { document.body.classList.remove("orbit-shield"); return; }
    const vis = () => {
      if (document.visibilityState === "hidden") { document.body.classList.add("orbit-shield"); return; }
      const c = readLock(); const last = lastActive();
      if (c && last != null && isIdle(c, last)) setLocked(true);
      // le voile tombe une fois l'écran verrouillé dessiné (ou tout de suite si pas besoin de verrouiller)
      requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("orbit-shield")));
    };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", vis);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", vis); };
  }, [cfg]);

  // inactivité : chaque geste repousse l'échéance ; contrôle régulier et au retour au premier plan
  useEffect(() => {
    if (!cfg || locked) return;
    markActive();
    let lastWrite = Date.now();
    const active = () => { const n = Date.now(); if (n - lastWrite > 3000) { lastWrite = n; markActive(n); } };
    const check = () => { const c = readLock(); const last = lastActive(); if (c && last != null && isIdle(c, last)) setLocked(true); };
    const vis = () => { if (document.visibilityState === "visible") check(); else markActive(lastWrite); };
    const evs = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const e of evs) window.addEventListener(e, active, { passive: true, capture: true });
    document.addEventListener("visibilitychange", vis);
    const t = setInterval(check, 10_000);
    return () => {
      for (const e of evs) window.removeEventListener(e, active, { capture: true });
      document.removeEventListener("visibilitychange", vis);
      clearInterval(t);
    };
  }, [cfg, locked]);

  if (!lockSupported()) return null;
  if (!cfg) return <LockSuggest />;
  return locked ? createPortal(<LockScreen onUnlock={unlock} />, document.body) : null;
}

/** Après la restauration d'une sauvegarde venant d'un téléphone protégé : proposer le verrouillage ici (une fois). */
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
      <span>{tr("Sur ton autre téléphone, Orbit était verrouillé. Le verrouiller ici aussi ?")}</span>
      <button className="btn btn-sm btn-primary" onClick={() => { close(false); navigate("settings"); setTimeout(() => document.getElementById("verrouillage")?.scrollIntoView({ block: "center" }), 300); }}>{tr("Activer")}</button>
      <button className="btn btn-sm btn-ghost" onClick={() => close(true)}>{tr("Non merci")}</button>
    </div>
  );
}

/* ── Réglages (Android) ─────────────────────────────────────────────────── */

const delayLabel = (m: number) => (m === 0 ? tr("Jamais") : m === 60 ? tr("1 h") : tr("{0} min", m));

export function LockSettings() {
  const { app, toast } = useApp();
  const cfg = useLockConfig();
  const [busy, setBusy] = useState(false);
  if (!lockSupported()) return null;

  // activer ou retirer : confirmé par le téléphone (personne d'autre ne peut le couper)
  const confirmed = async (reason: string) => {
    setBusy(true);
    try { await deviceAuth(reason); return true; }
    catch (e) { if (noDeviceLock(e)) toast(NO_LOCK_MSG(), true); return false; }
    finally { setBusy(false); }
  };
  const enable = async () => {
    if (!(await confirmed(tr("Activer le verrouillage d'Orbit")))) return;
    writeLock({ v: 2, minutes: 5, atStart: true }); markActive();
    await app.setSetting("lock_wanted", "1");
    toast(tr("Verrouillage activé"));
  };
  const disable = async () => {
    if (!(await confirmed(tr("Retirer le verrouillage d'Orbit")))) return;
    writeLock(null); await app.setSetting("lock_wanted", "0");
    toast(tr("Verrouillage retiré"));
  };
  const update = (patch: Partial<LockConfig>) => { if (cfg) writeLock({ ...cfg, ...patch }); };

  return (
    <section className="panel" id="verrouillage" style={{ marginTop: 16 }}>
      <h2 className="panel-title">{tr("Verrouillage")}</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
        {tr("Cache Orbit si tu prêtes ton téléphone ou le laisses ouvert : il se déverrouille avec ton code, ton schéma ou ton empreinte, comme le téléphone.")}
      </p>
      {!cfg ? (
        <div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={() => void enable()}>{busy ? tr("En attente du téléphone…") : tr("Activer le verrouillage")}</button></div>
      ) : (
        <>
          <div className="field">
            <span>{tr("Verrouiller après")}</span>
            <div className="seg" role="group" aria-label={tr("Verrouiller après")}>
              {LOCK_DELAYS.map((m) => <button key={m} type="button" aria-pressed={cfg.minutes === m} onClick={() => update({ minutes: m })}>{delayLabel(m)}</button>)}
            </div>
            <small>{tr("Temps sans toucher Orbit (ou passé en arrière-plan). Une synchro ou une sauvegarde en cours continue derrière l'écran verrouillé.")}</small>
          </div>
          <label className="btn-row" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={cfg.atStart} onChange={(e) => update({ atStart: e.target.checked })} /> {tr("Verrouiller à chaque ouverture d'Orbit")}
          </label>
          <div className="btn-row" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn" onClick={lockNow}>{tr("Verrouiller maintenant")}</button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => void disable()}>{tr("Retirer le verrouillage")}</button>
          </div>
        </>
      )}
    </section>
  );
}
