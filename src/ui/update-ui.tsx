/** Nouvelle version d'Orbit : vérification quotidienne discrète + ligne d'état dans Réglages. */
import { useEffect, useRef, useState } from "react";
import { tr, lang, locale, displayNumber } from "./i18n";
import { Modal } from "./components";
import { ReleaseNotes, notesFor } from "./release-notes";
import { canInstall, installMessage, installUpdate } from "./update-install";
import { useApp, useData, useProgress } from "./context";
import { openExternal } from "./open-external";
import { ORBIT_VERSION } from "./backup-guard";
import { UPDATE_EVENT, availableUpdate, checkForUpdate, isNewer, storedUpdate, type UpdateInfo } from "./update-check";

/** À l'ouverture (après 3 secondes), à la fin de chaque synchro, au retour dans Orbit et
 *  toutes les 30 min : au plus une requête toutes les 5 minutes (MIN_GAP). */
export function useUpdateChecker() {
  const { app, demo } = useApp();
  const progress = useProgress();
  const run = useRef<() => Promise<void>>(async () => {});
  run.current = async () => { if (demo) return; const s = await app.settings().catch(() => null); if (s && s.update_check !== "0") await checkForUpdate(); };
  useEffect(() => {
    if (demo) return;
    const first = setTimeout(() => void run.current(), 3000);
    const every = setInterval(() => void run.current(), 30 * 60_000); // toutes les 30 min tant qu'Orbit est ouvert
    const vis = () => { if (document.visibilityState === "visible") void run.current(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(first); clearInterval(every); document.removeEventListener("visibilitychange", vis); };
  }, [demo]);
  // fin d'une synchro : on regarde aussi s'il y a du nouveau côté Orbit
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !progress.running) void run.current();
    wasRunning.current = progress.running;
  }, [progress.running]);
}

/** Se met à jour quand une vérification se termine. */
export function useUpdateInfo(): UpdateInfo | null {
  const [u, setU] = useState(storedUpdate);
  useEffect(() => { const on = () => setU(storedUpdate()); window.addEventListener(UPDATE_EVENT, on); return () => window.removeEventListener(UPDATE_EVENT, on); }, []);
  return u;
}

export const updateText = (u: UpdateInfo) =>
  tr("Nouvelle version d'Orbit : V{0} (tu as la V{1}).", u.latest ?? "", ORBIT_VERSION) + (u.file ? " " + tr("Fichier à prendre : {0}", u.file) : "");

const OPEN = "orbit:open-update";
/** Ouvre la fenêtre : nouvelle version (note + téléchargement) ou nouveautés de la version installée. */
export const openUpdateDialog = (what: "update" | "current" = "update") => { window.dispatchEvent(new CustomEvent(OPEN, { detail: what })); };
/** Note de la version installée, embarquée à la fabrication (lisible hors ligne). */
const CURRENT_NOTES: string = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ORBIT_NOTES || "";
const SEEN = "orbit_seen_version";
const mb = (n: number) => displayNumber(n / 1_000_000, 0);

/** Fenêtre « Nouvelle version » et « Nouveautés » (montée une fois dans App). */
export function UpdateDialog() {
  const { demo, toast } = useApp();
  const info = useUpdateInfo();
  const [open, setOpen] = useState<"update" | "current" | null>(null);
  const [step, setStep] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const on = (e: Event) => { setMsg(null); setOpen((e as CustomEvent<"update" | "current">).detail); };
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  // premier lancement après une mise à jour : ses nouveautés, une seule fois
  useEffect(() => {
    if (demo || !ORBIT_VERSION) return;
    try {
      const seen = localStorage.getItem(SEEN);
      localStorage.setItem(SEEN, ORBIT_VERSION);
      if (seen && isNewer(ORBIT_VERSION, seen) && CURRENT_NOTES) setOpen("current");
    } catch { /* sans importance */ }
  }, [demo]);
  const next = info ? availableUpdate() : null;
  if (!open || (open === "update" && !next)) return null;
  const notes = notesFor(open === "update" ? next!.notes ?? "" : CURRENT_NOTES, lang());
  const install = async () => {
    setMsg(null); setStep({ done: 0, total: next!.size ?? 0 });
    abort.current = new AbortController();
    try { setMsg({ text: installMessage(await installUpdate(next!, (done, total) => setStep({ done, total }), abort.current.signal)), error: false }); }
    catch (e) { setMsg({ text: tr("Mise à jour impossible : {0}", tr(e instanceof Error ? e.message : String(e))), error: true }); }
    finally { setStep(null); }
  };
  const close = () => { if (step) { toast(tr("Le téléchargement continue.")); } setOpen(null); };
  const direct = open === "update" && canInstall(next!);
  return (
    <Modal title={open === "update" ? tr("Orbit V{0} est disponible", next!.latest ?? "") : tr("Nouveautés d'Orbit V{0}", ORBIT_VERSION)} onClose={close}
      foot={open === "current" ? <button className="btn btn-primary" onClick={close}>{tr("Compris")}</button> : <>
        {!step && <button className="btn" onClick={() => void openExternal(next!.url)}>{tr("Voir sur GitHub")}</button>}
        {direct ? <button className="btn btn-primary" disabled={!!step} onClick={() => void install()}>{step ? tr("Téléchargement…") : next!.size ? tr("Installer ({0} Mo)", mb(next!.size)) : tr("Installer")}</button>
          : <button className="btn btn-primary" onClick={() => void openExternal(next!.url)}>{tr("Télécharger")}</button>}
      </>}>
      {step && <div role="status"><progress className="update-progress" value={step.total ? step.done : undefined} max={step.total || undefined} />
        <p className="muted">{step.total ? tr("{0} Mo sur {1} Mo", mb(step.done), mb(step.total)) : tr("Connexion à GitHub…")}</p></div>}
      {msg && <div className={"notice compact" + (msg.error ? " error" : "")} role="status">{msg.text}</div>}
      {open === "update" && <p className="muted">{tr("Tu as la V{0}. Fais une sauvegarde avant d'installer : tes données sont gardées, mais c'est plus sûr.", ORBIT_VERSION)}</p>}
      {notes ? <ReleaseNotes md={notes} /> : <p className="muted">{tr("La note de cette version n'a pas pu être lue. Elle est sur GitHub.")}</p>}
    </Modal>
  );
}

export function UpdateStatus() {
  const { app, toast } = useApp();
  const s = useData(() => app.settings());
  useUpdateInfo(); // redessine après une vérification
  const [busy, setBusy] = useState(false);
  const auto = s.data?.update_check !== "0"; // activé par défaut, sauf refus explicite
  const next = availableUpdate();
  const last = storedUpdate();
  const check = async () => {
    setBusy(true);
    const r = await checkForUpdate(true);
    setBusy(false);
    if (r.error) toast(tr("Vérification impossible pour l'instant (connexion à GitHub refusée). Réessaie plus tard."), true);
    else if (!availableUpdate()) toast(tr("Tu as la dernière version d'Orbit"));
  };
  return (
    <div className="update-status">
      {next ? (
        <p className="update-new">
          <strong>{tr("V{0} disponible", next.latest ?? "")}</strong>
          {next.file && <span className="faint">{tr(" · fichier : {0}", next.file)}</span>}
          <button className="btn btn-sm btn-primary" onClick={() => openUpdateDialog()}>{tr("Voir et installer")}</button>
        </p>
      ) : (
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>
          {last?.error ? tr("Dernière vérification impossible ({0})", tr(last.error)) : last && last.latest ? tr("À jour : V{0} (vérifié {1})", last.latest, new Date(last.checked).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })) : tr("Nouvelles versions : pas encore vérifié")}
          {" · "}<button className="link-btn" disabled={busy} onClick={() => void check()}>{busy ? tr("Vérification…") : tr("Vérifier maintenant")}</button>
        </p>
      )}
      {CURRENT_NOTES && <button className="link-btn" style={{ fontSize: 12 }} onClick={() => openUpdateDialog("current")}>{tr("Nouveautés de cette version")}</button>}
      <label className="btn-row" style={{ marginTop: 6, fontSize: 12, flexWrap: "nowrap", alignItems: "flex-start" }}>
        <input type="checkbox" checked={auto} onChange={(e) => void app.setSetting("update_check", e.target.checked ? "1" : "0")} />
        <span className="faint">{tr("Vérifier automatiquement les versions sur GitHub. Le serveur voit ton adresse IP.")}</span>
      </label>
    </div>
  );
}
