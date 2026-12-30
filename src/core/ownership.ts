import type { Transaction } from "../domain/types";

/**
 * Wallets suivis sans appartenir à l'utilisateur (case « m'appartient » décochée) : leurs opérations ne sont jamais les siennes.
 * Un transfert interne avec l'un d'eux redevient ce qu'il est : un envoi vers l'extérieur, ou une réception de l'extérieur.
 */
export function mineOnly(txs: Transaction[], foreign: ReadonlySet<string>): Transaction[] {
  if (!foreign.size) return txs;
  const out: Transaction[] = [];
  for (const t of txs) {
    const from = !!t.walletId && foreign.has(t.walletId), to = !!t.counterWalletId && foreign.has(t.counterWalletId);
    if (!from && !to) out.push(t);
    else if (!from) out.push({ ...t, type: t.type === "INTERNAL_TRANSFER" ? "TRANSFER_OUT" : t.type, counterWalletId: null });
    // frais payés par l'autre wallet : pas les siens
    else if (!to && t.type === "INTERNAL_TRANSFER" && t.counterWalletId) out.push({ ...t, type: "TRANSFER_IN", walletId: t.counterWalletId, counterWalletId: null, feeAsset: null, feeAmount: null, feeValue: null });
  }
  return out;
}
