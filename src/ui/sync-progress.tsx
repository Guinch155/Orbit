import { useEffect, useState } from "react";
import type { SyncProgress } from "../services/app";
import { useProgress } from "./context";
import { ProgressBar, Spinner } from "./components";
import { tr } from "./i18n";

/**
 * Avancement de la synchro, de 0 à 1. Un wallet terminé compte 1 ; un wallet en cours compte une
 * part estimée d'après la durée de sa dernière synchro (courbe qui ralentit, jamais 100 % avant la
 * fin réelle) ; la dernière étape (transferts internes, swaps) compte comme un wallet de plus.
 */
export function syncFraction(p: SyncProgress, now = Date.now()): number | null {
  const ws = p.wallets.filter((w) => w.id !== "__final");
  if (!ws.length) return null;
  const fin = p.wallets.find((w) => w.id === "__final");
  let units = 0;
  for (const w of ws) {
    if (w.status === "done" || w.status === "error") units += 1;
    else if (w.status === "running" && w.startedAt) units += Math.min(0.95, 1 - Math.exp((-1.2 * (now - w.startedAt)) / Math.max(1, w.expectedMs ?? 45_000)));
  }
  if (fin?.status === "done") units += 1;
  else if (fin?.status === "running") units += 0.5;
  return Math.min(1, units / (ws.length + 1));
}

/** Barre de synchro animée (se met à jour toute seule pendant la lecture d'un wallet). */
export function SyncBar({ compact }: { compact?: boolean }) {
  const progress = useProgress();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!progress.running) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [progress.running]);
  if (!progress.running) return null;
  const f = syncFraction(progress);
  const ws = progress.wallets.filter((w) => w.id !== "__final");
  const done = ws.filter((w) => w.status === "done" || w.status === "error").length;
  const fin = progress.wallets.find((w) => w.id === "__final");
  const cur = progress.wallets.find((w) => w.status === "running" && w.id !== "__final");
  const label = fin?.status === "running" ? tr(fin.step) : cur ? `${cur.name} — ${tr(cur.step)}` : tr("Démarrage…");
  return (
    <div className="sync-bar" role="status" aria-live="polite">
      <div className="sync-bar-row">
        <Spinner />
        <strong>{f === null ? tr("Synchronisation…") : tr("Synchronisation {0} %", Math.round(f * 100))}</strong>
        <span className="faint">{done}/{ws.length}</span>
      </div>
      <ProgressBar value={f} />
      {!compact && <span className="sync-bar-step faint" title={label}>{label}</span>}
    </div>
  );
}
