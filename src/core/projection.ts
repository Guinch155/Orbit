import { Dec } from "./decimal/decimal";

/** Horizons proposés (années). */
export const PROJECTION_YEARS = [1, 2, 5, 10] as const;

/**
 * Projection d'une détention avec le staking : la part stakée produit `rate` par an.
 * Réinvestie (restake), elle se capitalise chaque jour : staké × (1 + apr/365)^(365·t) ;
 * sinon les rewards s'ajoutent sans produire : staké × (1 + apr·t). La part non stakée
 * reste constante. Rien sur le prix : la quantité seule, le prix est une hypothèse.
 */
export function projectTokens(o: { quantity: Dec; staked: Dec; apr: number; compound: boolean; years: number }): Dec {
  const staked = o.staked.gt(o.quantity) ? o.quantity : o.staked;
  const liquid = o.quantity.sub(staked);
  if (!(o.apr > 0) || !staked.isPos()) return o.quantity;
  const factor = o.compound ? Math.pow(1 + o.apr / 365, 365 * o.years) : 1 + o.apr * o.years;
  return liquid.add(staked.mul(Dec.from(factor.toFixed(12))));
}

/**
 * Token de staking liquide à taux de change (hATOM…) : le NOMBRE de tokens ne change pas, c'est ce que vaut chacun en
 * token sous-jacent qui grandit. `apr` est le rendement annuel effectif observé (capitalisation comprise).
 */
export function projectWorth(o: { worth: Dec; apr: number; years: number }): Dec {
  const f = Math.pow(1 + o.apr, o.years);
  return Number.isFinite(f) && f > 0 ? o.worth.mul(Dec.from(f.toFixed(12))) : o.worth;
}

/**
 * Prix de revient après un achat simulé et des rewards à venir. L'achat ajoute son coût et ses tokens ; les rewards
 * n'ajoutent que des tokens (0 €). `known` : tokens détenus dont le coût est connu, comme partout dans Orbit.
 */
export function projectCost(o: { costBasis: Dec; known: Dec; spent?: Dec; bought?: Dec; rewards?: Dec }): Dec | null {
  const q = o.known.add(o.bought ?? Dec.ZERO).add(o.rewards ?? Dec.ZERO);
  return q.isPos() ? o.costBasis.add(o.spent ?? Dec.ZERO).div(q) : null;
}

/** « 1 500,50 », « 1500.5 » → nombre positif, sinon null. */
export function parseAmount(v: string): Dec | null {
  const x = v.replace(/[\s\u00a0\u202f€$]/g, "").replace(",", ".");
  const d = /^\d{1,15}(\.\d{1,18})?$/.test(x) ? Dec.from(x) : null;
  return d?.isPos() ? d : null;
}
