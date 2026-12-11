import { useApp, useData } from "./context";
import { relative } from "./format";
import type { RestakeInfo } from "../services/app";
import { locale, tr } from "./i18n";

/** Texte détaillé : validateur(s), date de fin de chaque autorisation, moment de la lecture. */
export function restakeDetail(info: RestakeInfo, wallet?: string): string {
  const d = (iso: string | null) => (iso ? tr("jusqu'au {0}", new Date(iso).toLocaleDateString(locale())) : tr("sans date de fin"));
  const lines = info.grants?.length
    ? info.grants.map((g) => `${g.validators.length ? g.validators.join(", ") : tr("tous validateurs")} : ${d(g.until)}`)
    : [tr("autorisation {0}", d(info.until))];
  return tr("{0}restake automatique actif (lu sur la blockchain {1}) :\n• {2}", wallet ? wallet + " — " : "", relative(new Date(info.at).toISOString()), lines.join("\n• "));
}

/**
 * Petite pastille « ↻ restake auto » : le recompound automatique (REStake…) est actif
 * sur ce wallet. Orange quand l'autorisation expire dans moins de 30 jours.
 * Rien n'est affiché sans restake (ou tant que la blockchain n'a pas été lue).
 */
export function RestakeChip({ walletId }: { walletId: string }) {
  const { app } = useApp();
  const r = useData(() => app.restakeByWallet());
  const info = r.data?.get(walletId);
  if (!info?.on) return null;
  const days = info.until ? Math.ceil((Date.parse(info.until) - Date.now()) / 86400000) : null;
  const soon = days !== null && days <= 30;
  const title = restakeDetail(info) + (soon ? tr("\nPense à la renouveler (sur restake.app par exemple).") : "");
  return (
    <span className={"restake-chip" + (soon ? " soon" : "")} title={title} aria-label={title}>
      ↻ {soon ? (days! <= 0 ? tr("restake : expire aujourd'hui") : tr("restake : expire dans {0} j", days)) : tr("restake auto")}
    </span>
  );
}
