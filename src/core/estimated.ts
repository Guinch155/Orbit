import { Dec } from "./decimal/decimal";
import type { Transaction } from "../domain/types";

/**
 * Rewards de staking ESTIMÉS (déduits des soldes, sans date réelle) : étalés mois par
 * mois, de la première arrivée du token sur l'adresse jusqu'à aujourd'hui. Utilisé par
 * la courbe ET par le calcul des prix de revient : au moment d'un échange passé, les
 * rewards accumulés jusque-là existent déjà (sinon la règle « payé avec mes rewards »
 * ne trouvait presque rien, les estimés étant datés d'aujourd'hui).
 */
export function spreadEstimatedRewards(adjustments: readonly Transaction[], txs: readonly Transaction[], now: number): Transaction[] {
  const firstSeen = new Map<string, string>();
  for (const t of txs) for (const w of [t.walletId, t.counterWalletId]) if (w && (!firstSeen.has(w) || t.timestamp < firstSeen.get(w)!)) firstSeen.set(w, t.timestamp);
  const parked = txs.filter((t) => t.type === "INTERNAL_TRANSFER" && !t.counterWalletId);
  return adjustments.flatMap((t) => {
    if (t.type !== "STAKING_REWARD" || t.source !== "adjust") return [t];
    const firstIn = [t.walletId ? firstSeen.get(t.walletId) : undefined, parked.filter((x) => x.asset === t.asset).map((x) => x.timestamp).sort()[0]].filter(Boolean).sort()[0];
    const start = firstIn ? Date.parse(firstIn) : now - 365 * 86400000;
    if (start >= now) return [t];
    const months = Math.max(1, Math.round((now - start) / (30.4 * 86400000)));
    const q = Dec.from(t.quantity).div(months);
    return Array.from({ length: months }, (_, i) => ({ ...t, id: `${t.id}:m${i}`, quantity: q.toString(), timestamp: new Date(start + ((i + 1) * (now - start)) / months - 1000).toISOString() }));
  });
}
