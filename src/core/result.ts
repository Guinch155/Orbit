import { Dec } from "./decimal/decimal";

/**
 * DÉCOMPOSITION DU RÉSULTAT (valeur − versé) en trois parts qui s'additionnent exactement :
 *  - sur les tokens détenus : Σ (valeur − coût) des positions encore détenues et cotées ;
 *  - trading de contrats perpétuels : résultat en euros fourni par les plateformes ;
 *  - le reste : ventes, frais, tokens partis hors suivi (déduit, pour que la somme tombe juste).
 */
export interface PositionForSplit {
  quantity: Dec;
  price: Dec | null;
  unrealizedPnl: Dec | null;
}

export function splitResult(result: Dec, positions: readonly PositionForSplit[], perpsEur: Dec): { current: Dec; perps: Dec; rest: Dec } {
  const current = Dec.sum(positions.filter((p) => p.quantity.gt("0.000001") && p.price && p.unrealizedPnl).map((p) => p.unrealizedPnl!));
  return { current, perps: perpsEur, rest: result.sub(current).sub(perpsEur) };
}
