import type { Dec } from "../core/decimal/decimal";
import type { Transaction } from "../domain/types";

/** Petites règles partagées par l'application et ses modules (sans dépendre de `app.ts`). */

/** Résultat de trading de contrats perpétuels (dYdX, Hyperliquid…) : produits dérivés. */
export const isPerpPnl = (t: { source: string }) => t.source === "dydx:pnl" || t.source.startsWith("perp:");
/** Plateforme d'un résultat de trading de perpétuels. */
export const perpPlatform = (t: { source: string }) => (t.source === "dydx:pnl" ? "dYdX" : t.source === "perp:hyperliquid" ? "Hyperliquid" : t.source.slice(5) || "autre");

export const TIP_TAG = "[tip]";
/** Tip reçu : un don, à un coût connu. */
export const isTip = (t: Transaction) => t.type === "TRANSFER_IN" && (t.notes ?? "").includes(TIP_TAG);

/** Cours le plus proche avant un instant (3 jours au plus), dans une liste triée du plus ancien au plus récent. */
export function nearestBefore(list: { t: number; p: Dec }[] | undefined, t: number): Dec | null {
  if (!list || list.length === 0) return null;
  let lo = 0,
    hi = list.length - 1;
  if (list[0]!.t > t) return list[0]!.t - t < 2 * 86400000 ? list[0]!.p : null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid]!.t <= t) lo = mid;
    else hi = mid - 1;
  }
  return t - list[lo]!.t < 3 * 86400000 ? list[lo]!.p : null;
}
