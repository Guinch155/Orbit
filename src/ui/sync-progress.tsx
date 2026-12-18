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
export function SyncBar({ compact, short }: { compact?: boolean; short?: boolean }) {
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
      {!compact && <PhaseNote wallets={ws} short={short} />}
    </div>
  );
}

/**
 * Ce qui se passe, en clair : une première lecture longue ou une relecture qui repart du début
 * surprennent si rien ne l'annonce. Une seule phrase, la plus importante en cours.
 */
export function PhaseNote({ wallets, short }: { wallets: SyncProgress["wallets"]; short?: boolean }) {
  const [open, setOpen] = useState(false);
  // seulement le(s) wallet(s) en cours de lecture — pas ceux qui attendent leur tour
  const running = wallets.filter((w) => w.status === "running");
  const retry = running.find((w) => w.retrying);
  const first = running.filter((w) => w.phase === "first");
  const full = running.filter((w) => w.phase === "full");
  const names = (l: typeof running) => l.map((w) => `« ${w.name} »`).join(", ");
  let text: string | null = null, brief: string | null = null;
  if (retry) {
    text = tr("Le serveur qui garde l'historique ancien de « {0} » répond lentement : Orbit patiente et réessaie. C'est normal, rien n'est perdu — tu peux laisser faire.", retry.name);
    brief = tr("Serveur lent pour « {0} » : Orbit réessaie, rien n'est perdu", retry.name);
  } else if (first.length) {
    text = tr("Première lecture de {0} : Orbit récupère tout l'historique depuis la création du wallet, ce qui peut prendre plusieurs minutes (parfois plus pour un wallet très actif). C'est une seule fois : ensuite, chaque synchro ne lit que les nouveautés et dure quelques secondes.", names(first));
    brief = tr("Première lecture de {0} : quelques minutes, une seule fois", names(first));
  } else if (full.length) {
    text = tr("Relecture complète de {0} (une seule fois) : une meilleure source d'historique a été trouvée, Orbit relit tout depuis le début. La barre repart de zéro, mais tes chiffres actuels restent affichés jusqu'à la fin et ne sont remplacés qu'une fois la lecture réussie.", names(full));
    brief = tr("Relecture complète de {0}, une seule fois : tes chiffres restent affichés", names(full));
  }
  if (!text) return null;
  // téléphone : une ligne, le détail au toucher (le paragraphe entier masquait la page)
  if (short) return (
    <button type="button" className="sync-bar-note-short" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? text : brief}<span className="sync-note-i" aria-hidden="true">{open ? " ▴" : " ⓘ"}</span>
    </button>
  );
  return <p className="sync-bar-note">{text}</p>;
}
