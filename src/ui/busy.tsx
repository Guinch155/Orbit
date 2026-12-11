import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { tr, locale } from "./i18n";

/**
 * Fenêtre « opération en cours » (sauvegarde…) par-dessus tout, avec barre de progression quand
 * l'avancement est connu. Un seul état pour toute l'application : `setBusy(null)` la ferme.
 */
export type Busy = { text: string; done?: number; total?: number } | null;
let current: Busy = null;
const subs = new Set<(b: Busy) => void>();
export function setBusy(b: Busy) {
  current = b;
  for (const f of subs) f(b);
}

const mo = (n: number) => (n / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 });

export function BusyVeil() {
  const [b, setB] = useState<Busy>(current);
  useEffect(() => {
    subs.add(setB);
    return () => { subs.delete(setB); };
  }, []);
  if (!b) return null;
  const pct = b.total ? Math.min(100, Math.round(((b.done ?? 0) / b.total) * 100)) : null;
  return createPortal(
    <div className="backdrop restore-veil">
      <div className="modal restore-modal" role="status" aria-live="polite">
        <p className="restore-busy"><span className="spinner lg" /> {tr(b.text)}</p>
        {pct !== null ? (
          <>
            <div className="busy-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
            <p className="muted">{mo(b.done ?? 0)} / {mo(b.total!)}{tr(" Mo · ")}{pct} %</p>
          </>
        ) : <div className="busy-bar indeterminate"><span /></div>}
        <p className="muted">{tr("Ne ferme pas Orbit pendant l'opération.")}</p>
      </div>
    </div>,
    document.body,
  );
}
