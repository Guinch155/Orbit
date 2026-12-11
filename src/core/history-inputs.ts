import { Dec } from "./decimal/decimal";
import type { Transaction } from "../domain/types";
import { spreadEstimatedRewards } from "./estimated";

/**
 * DONNÉES DE LA COURBE « ÉVOLUTION » : l'historique, plus les corrections déduites des
 * soldes, datées dans le passé (rewards estimés étalés mois par mois ; tokens hors suivi
 * sortis à la date de leur retrait). Partagé par la courbe et le « détail d'un point ».
 */
const OUTFLOW = new Set(["WITHDRAWAL", "TRANSFER_OUT", "SELL"]);

export function datedHistoryInputs(txs: readonly Transaction[], adjustments: readonly Transaction[], now: number): Transaction[] {
  // Corrections déduites des soldes (tokens absents de l'historique visible, rewards
  // estimés, origine inconnue) : elles concernent la période AVANT le début de
  // l'historique visible de l'adresse — datées là, pas aujourd'hui (pas de saut final).
  const firstSeen = new Map<string, string>();
  for (const t of txs) for (const w of [t.walletId, t.counterWalletId]) if (w && (!firstSeen.has(w) || t.timestamp < firstSeen.get(w)!)) firstSeen.set(w, t.timestamp);
  const lastSeen = new Map<string, string>();
  for (const t of txs) for (const w of [t.walletId, t.counterWalletId]) if (w && (!lastSeen.has(w) || t.timestamp > lastSeen.get(w)!)) lastSeen.set(w, t.timestamp);
  const lastIn = new Map<string, string>();
  const bump = (k: string, ts: string) => { if (!lastIn.has(k) || ts > lastIn.get(k)!) lastIn.set(k, ts); };
  for (const t of txs) {
    if (t.walletId && ["TRANSFER_IN", "BUY", "STAKING_REWARD", "AIRDROP", "DEPOSIT"].includes(t.type)) bump(`${t.walletId}|${t.asset}`, t.timestamp);
    if (t.type === "SWAP" && t.counterAsset) bump(`${t.counterWalletId ?? t.walletId}|${t.counterAsset}`, t.timestamp);
    if (t.type === "INTERNAL_TRANSFER" && t.counterWalletId) bump(`${t.counterWalletId}|${t.asset}`, t.timestamp);
  }
  const recent = now - 3 * 86400000;
  const parked = txs.filter((t) => t.type === "INTERNAL_TRANSFER" && !t.counterWalletId).sort((x, y) => (x.timestamp < y.timestamp ? 1 : -1));
  const adj = adjustments.filter((t) => t.source !== "scope").flatMap((t) => {
    if (Date.parse(t.timestamp) < recent || t.type === "INTERNAL_TRANSFER") return [t]; // déjà datée, ou simple liaison sans effet sur la valeur
    if (t.type === "STAKING_REWARD" && t.source === "adjust") return spreadEstimatedRewards([t], txs, now);
    // Une SORTIE non vue (tokens comptés par l'historique mais absents on-chain) a eu lieu APRÈS
    // leurs arrivées : datée juste après la dernière opération du wallet. Avant, elle était datée
    // avant le début de l'historique, ce qui rendait le wallet négatif sur toute la courbe (ex. un
    // wallet Stride archivé, courbe plafonnée bien en dessous de sa vraie hauteur).
    if (t.walletId && OUTFLOW.has(t.type)) {
      // juste après la dernière ARRIVÉE de ce token sur ce wallet (sinon la dernière opération du wallet) :
      // le moins longtemps possible compté à tort (ex. des USDC fantômes sur Osmosis,
      // « sortis » d'un coup à la dernière opération du wallet → chute brutale de la courbe)
      const l = lastIn.get(`${t.walletId}|${t.asset}`) ?? lastSeen.get(t.walletId);
      return [l ? { ...t, timestamp: new Date(Date.parse(l) + 1000).toISOString() } : t];
    }
    const f = t.walletId ? firstSeen.get(t.walletId) : undefined;
    return [f ? { ...t, timestamp: new Date(Date.parse(f) - 1000).toISOString() } : t];
  });
  const exits: Transaction[] = [];
  for (const sc of adjustments.filter((t) => t.source === "scope")) {
    let left = Dec.from(sc.quantity);
    for (const w of parked.filter((t) => t.asset === sc.asset)) {
      if (!left.isPos()) break;
      const q = Dec.min(left, Dec.from(w.quantity));
      exits.push({ ...sc, id: `hx:${sc.id}:${w.id}`, walletId: null, quantity: q.toString(), timestamp: new Date(Date.parse(w.timestamp) + 1000).toISOString(), type: "TRANSFER_OUT", fiatValue: null });
      left = left.sub(q);
    }
    if (left.isPos()) exits.push({ ...sc, id: `hx:${sc.id}:rest`, walletId: null, quantity: left.toString(), type: "TRANSFER_OUT", fiatValue: null });
  }
  return [...txs, ...adj, ...exits];
}
