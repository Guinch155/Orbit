import { githubResourcesEnabled, RESOURCE_KEY } from "./github-access";
/** Nouvelle version d'Orbit : vérification quotidienne discrète + ligne d'état dans Réglages. */
import { useEffect, useRef, useState } from "react";
import { tr } from "./i18n";
import { useApp, useData, useProgress } from "./context";
import { openExternal } from "./open-external";
import { ORBIT_VERSION } from "./backup-guard";
import { UPDATE_EVENT, availableUpdate, checkForUpdate, storedUpdate, type UpdateInfo } from "./update-check";

/** À l'ouverture (après 3 secondes), à la fin de chaque synchro, au retour dans Orbit et
 *  toutes les 30 min : au plus une requête toutes les 5 minutes (MIN_GAP). */
export function useUpdateChecker() {
  const { app, demo } = useApp();
  const progress = useProgress();
  const run = useRef<() => Promise<void>>(async () => {});
  run.current = async () => { if (demo) return; const s = await app.settings().catch(() => null); if (s?.update_check === "1") await checkForUpdate(); };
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

export function UpdateStatus() {
  const { app, toast } = useApp();
  const s = useData(() => app.settings());
  useUpdateInfo(); // redessine après une vérification
  const [busy, setBusy] = useState(false);
  const [resources, setResources] = useState(githubResourcesEnabled);
  const auto = s.data?.update_check === "1";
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
          <button className="btn btn-sm btn-primary" onClick={() => void openExternal(next.url)}>{tr("Télécharger")}</button>
        </p>
      ) : (
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>
          {last?.error ? tr("Dernière vérification impossible ({0})", last.error) : last && last.latest ? tr("À jour : V{0} (vérifié {1})", last.latest, new Date(last.checked).toLocaleString([], { dateStyle: "short", timeStyle: "short" })) : tr("Nouvelles versions : pas encore vérifié")}
          {" · "}<button className="link-btn" disabled={busy} onClick={() => void check()}>{busy ? tr("Vérification…") : tr("Vérifier maintenant")}</button>
        </p>
      )}
      <label className="btn-row" style={{ marginTop: 6, fontSize: 12, flexWrap: "nowrap", alignItems: "flex-start" }}>
        <input type="checkbox" checked={auto} onChange={(e) => void app.setSetting("update_check", e.target.checked ? "1" : "0")} />
        <span className="faint">{tr("Vérifier automatiquement les versions sur GitHub. Le serveur voit ton adresse IP.")}</span>
      </label>
      <label className="btn-row" style={{ marginTop: 6, fontSize: 12, flexWrap: "nowrap", alignItems: "flex-start" }}>
        <input type="checkbox" checked={resources} onChange={e => {
          try {
            localStorage.setItem(RESOURCE_KEY, e.target.checked ? "1" : "0");
            setResources(e.target.checked);
          } catch { toast(tr("Impossible de mémoriser ce réglage sur cet appareil."), true); }
        }} />
        <span className="faint">{tr("Charger les logos et la liste des tokens depuis GitHub (décoché : certains logos ou réseaux peuvent manquer).")}</span>
      </label>
    </div>
  );
}
