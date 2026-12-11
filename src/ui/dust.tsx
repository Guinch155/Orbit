import { Dec } from "../core/decimal/decimal";
import { useApp, useData } from "./context";
import { money } from "./format";
import { tr } from "./i18n";

/**
 * Filtre d'affichage des « poussières » : tokens dont la valeur en euros est
 * nulle ou quasi nulle. Différent du masquage des spams : ces tokens restent
 * comptés dans tous les totaux, ils sont seulement retirés des listes.
 * Un token SANS prix n'est jamais masqué ici : sa valeur est inconnue, pas nulle.
 */
/** « 0,00 € » serait trompeur pour un montant minuscule mais non nul. */
export const tinyMoney = (v: Dec, currency: string) => (v.isPos() && v.lt("0.01") ? tr("moins de {0}", money(Dec.from("0.01"), currency)) : money(v, currency));

export const DUST_THRESHOLDS = ["0.01", "1", "5", "10", "50"] as const;

export function useDust() {
  const { app } = useApp();
  const s = useData(() => app.settings());
  // Activé par défaut : il faut l'avoir explicitement désactivé
  const enabled = s.data?.hide_dust !== "0";
  const threshold = Dec.from(s.data?.dust_threshold || "1");
  /** true si la ligne doit être masquée. `value` null = prix inconnu → visible. */
  const isDust = (value: Dec | null | undefined) => enabled && !!value && value.abs().lt(threshold);
  return { enabled, threshold, isDust, ready: !!s.data };
}

/** Case à cocher + seuil, réutilisée sur plusieurs pages. */
export function DustToggle({ hiddenCount, hiddenValue }: { hiddenCount?: number; hiddenValue?: Dec }) {
  const { app, currency } = useApp();
  const { enabled, threshold } = useDust();
  return (
    <span className="btn-row muted" style={{ gap: 8 }}>
      <label className="btn-row" style={{ gap: 6 }}>
        <input type="checkbox" checked={enabled} onChange={(e) => app.setSetting("hide_dust", e.target.checked ? "1" : "0")} />{tr("Masquer les montants inférieurs à")}</label>
      <select
        className="input"
        style={{ width: "auto", padding: "4px 8px" }}
        value={threshold.toString()}
        onChange={(e) => app.setSetting("dust_threshold", e.target.value)}
        aria-label={tr("Seuil de masquage")}
      >
        {DUST_THRESHOLDS.map((t) => <option key={t} value={t}>{money(Dec.from(t), "EUR")}</option>)}
      </select>
      {enabled && !!hiddenCount && (
        <span style={{ fontSize: 13 }}>
          · {hiddenCount}{tr(" masqué")}{hiddenCount > 1 ? "s" : ""}{hiddenValue && hiddenValue.isPos() ? tr(" ({0} au total, inclus dans les totaux)", tinyMoney(hiddenValue, currency)) : ""}
        </span>
      )}
    </span>
  );
}
