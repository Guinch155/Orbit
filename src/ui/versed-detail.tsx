import { useApp } from "./context";
import { useState } from "react";
import type { GlobalSummary } from "../services/app";
import { money } from "./format";
import { tr } from "./i18n";

/** Sous « Tu as versé » : de quoi se compose le total, source par source. */
export function VersedDetail({ g, currency }: { g: GlobalSummary; currency: string }) {
  const { navigate } = useApp();
  const [open, setOpen] = useState(false);
  if (g.bySource.length === 0 && g.otherCurrency.length === 0) return null;
  return (
    <div className="tile-help faint">
      <button className="link-btn" onClick={() => setOpen(!open)} aria-expanded={open}>{tr("Détail par source ")}{open ? "▴" : "▾"}</button>
      {open && (
        <div className="oos-detail">
          {g.bySource.map((s) => (
            <div key={s.label} className="oos-row">
              {s.label === "Saisies manuelles" ? <button className="link-btn" style={{ fontWeight: 600, padding: 0 }} onClick={() => navigate("import")} title={tr("Voir, modifier ou supprimer tes saisies")}>{tr("Saisies manuelles →")}</button> : <strong>{tr(s.label)}</strong>}
              <span>{money(s.bought, "EUR")}{tr(" d'achats")}{s.sold.isPos() ? tr(" − {0} de ventes", money(s.sold, "EUR")) : ""} · {s.count}{tr(" opération")}{s.count > 1 ? "s" : ""}</span>
            </div>
          ))}
          {g.otherCurrency.map((o) => (
            <div key={o.currency} className="oos-row">
              <strong className="loss">{o.count}{tr(" achat")}{o.count > 1 ? "s" : ""}{tr(" / vente")}{o.count > 1 ? "s" : ""}{tr(" en ")}{o.currency}{tr(" : non comptés")}</strong>
              <span className="muted">{tr("« Tu as versé » ne compte que les euros. Corrige leur montant en euros dans Transactions pour les inclure.")}</span>
            </div>
          ))}
          <p className="muted" style={{ margin: "6px 0 0" }}>{tr("Compare chaque ligne au total des achats indiqué par l'exchange : ils doivent correspondre.")}</p>
        </div>
      )}
    </div>
  );
}
