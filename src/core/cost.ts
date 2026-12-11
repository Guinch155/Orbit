import { Dec } from "./decimal/decimal";

/**
 * Prix d'achat moyen et prix de revient d'une position :
 *   achat   = prix payé ÷ tokens ACHETÉS (rewards et airdrops exclus)
 *   revient = prix payé ÷ TOUS les tokens détenus (rewards et airdrops compris, à 0 €)
 *   baisse  = 1 − revient ÷ achat : ce que le staking (et les airdrops) ont fait baisser
 */
export function costSplit(p: { quantity: Dec; costBasis: Dec; staking?: { heldQuantity: Dec }; airdrop?: { heldQuantity: Dec } }, missing: Dec = Dec.ZERO) {
  // Tokens à coût d'acquisition manquant : exclus du PRU (ni gratuits ni au coût moyen)
  if (missing.isPos()) p = { ...p, quantity: Dec.max(p.quantity.sub(missing), Dec.ZERO) };
  const free = Dec.max((p.staking?.heldQuantity ?? Dec.ZERO).add(p.airdrop?.heldQuantity ?? Dec.ZERO), Dec.ZERO);
  const bought = p.quantity.sub(free);
  const revient = p.quantity.isPos() ? p.costBasis.div(p.quantity) : null;
  const achat = bought.gt("0.000001") && p.costBasis.isPos() ? p.costBasis.div(bought) : null;
  const baisse = achat && revient && achat.isPos() ? Dec.ONE.sub(revient.div(achat)) : null;
  return { achat, revient, baisse, free };
}
