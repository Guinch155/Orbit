import { useEffect, useState } from "react";
import { useApp, useData } from "./context";
import { relative } from "./format";
import { tr } from "./i18n";

/**
 * Fraîcheur des prix, en haut, près de la synchro : un point et un mot.
 *  - vert « Prix à jour » : mis à jour récemment (moins de 3 rafraîchissements automatiques) ;
 *  - bleu qui pulse « Prix… » : mise à jour en cours ;
 *  - ambre « Prix il y a … » : en retard (pas de réseau, service lent) — derniers prix connus affichés ;
 *  - rouge « Prix indisponibles » : jamais obtenus, ou le dernier essai a échoué depuis longtemps.
 * Un appui relance la mise à jour tout de suite.
 */
export function PriceDot() {
  const { app, toast } = useApp();
  const [, tick] = useState(0);
  const [interval, setInterval_] = useState(60_000);
  useEffect(() => {
    void app.priceRefreshMs().then(setInterval_).catch(() => undefined);
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [app]);
  const ps = app.priceStatus();
  // hors ligne au démarrage : les montants affichés sont les derniers prix connus (enregistrés) —
  // on dit leur âge plutôt que « indisponibles »
  const d = useData(() => app.dashboard());
  const known = ps.lastSuccess ?? (d.data ? [...d.data.prices.values()].reduce<string | null>((m, q) => (q?.timestamp && (!m || q.timestamp > m) ? q.timestamp : m), null) : null);
  const age = known ? Date.now() - Date.parse(known) : Infinity;
  const state = ps.refreshing && age > interval * 3 ? "busy" : age <= interval * 3 ? "ok" : known ? "late" : ps.lastError ? "down" : "busy";
  const label = state === "ok" ? tr("Prix à jour") : state === "busy" ? tr("Prix…") : state === "late" ? tr("Prix {0}", relative(known)) : tr("Prix indisponibles");
  const title = [
    known ? tr("Prix mis à jour {0}", relative(known)) : tr("Aucun prix obtenu pour le moment"),
    ps.lastError ? tr("dernier essai : {0}", tr(ps.lastError)) : null,
    tr("Mise à jour automatique toutes les {0} s. Appuie pour mettre à jour maintenant.", Math.round(interval / 1000)),
  ].filter(Boolean).join(" · ");
  return (
    <button type="button" className={"price-dot " + state} title={title} aria-label={title}
      onClick={async () => { tick((n) => n + 1); const ok = await app.refreshPricesIfDue(true).catch(() => false); tick((n) => n + 1); if (!ok && app.priceStatus().lastError) toast(tr("Prix : {0}", tr(app.priceStatus().lastError!)), true); }}>
      <span className="dot" aria-hidden="true" /><span className="lbl">{label}</span>
    </button>
  );
}
