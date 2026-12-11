import { Dec } from "./decimal/decimal";
import type { Transaction } from "../domain/types";
import { PortfolioLedger, sortTransactions } from "./portfolio-engine/ledger";

export interface CostEngineOptions {
  method: ConstructorParameters<typeof PortfolioLedger>[0];
  swapMode: ConstructorParameters<typeof PortfolioLedger>[1];
  rewardsFirst: ReadonlySet<string>;
  rewardFunded?: ReadonlyMap<string, string>;
}

/**
 * D'OÙ VIENT LE PRIX DE REVIENT d'un token : relecture de l'historique (mêmes données et
 * mêmes règles que le calcul affiché) en suivant, origine par origine, la quantité et le
 * coût qui restent. `label` nomme l'origine d'une transaction d'entrée. Le total est le
 * prix de revient du moteur.
 */
export function computeCostOrigins(asset: string, transactions: readonly Transaction[], eo: CostEngineOptions, label: (t: Transaction) => string): { rows: { label: string; quantity: Dec; cost: Dec }[]; quantity: Dec; cost: Dec } {
  const ledger = new PortfolioLedger(eo.method, eo.swapMode, eo.rewardsFirst, eo.rewardFunded ?? new Map());
  const all = transactions;
  const buckets = new Map<string, { qty: Dec; cost: Dec }>();
  const freeFirst = eo.rewardsFirst.has(asset);
  for (const tx of sortTransactions(all)) {
    const before = ledger.assets.get(asset);
    const q0 = before ? before.pool.quantity() : Dec.ZERO, c0 = before ? before.pool.costBasis() : Dec.ZERO;
    ledger.apply(tx);
    const after = ledger.assets.get(asset);
    if (!after) continue;
    const dq = after.pool.quantity().sub(q0), dc = after.pool.costBasis().sub(c0);
    if (dq.isPos()) {
      const k = label(tx);
      const b = buckets.get(k) ?? { qty: Dec.ZERO, cost: Dec.ZERO };
      b.qty = b.qty.add(dq); b.cost = b.cost.add(dc.isPos() ? dc : Dec.ZERO);
      buckets.set(k, b);
    } else if (dq.isNeg() && q0.isPos()) {
      // sortie : retirée des origines au prorata — ou d'abord des tokens gratuits si la règle est active
      let left = dq.neg();
      if (freeFirst && tx.type === "SWAP" && tx.asset === asset) {
        for (const b of [...buckets.values()].filter((x) => x.cost.isZero() && x.qty.isPos())) {
          const take = Dec.min(left, b.qty);
          b.qty = b.qty.sub(take); left = left.sub(take);
          if (!left.isPos()) break;
        }
      }
      if (left.isPos()) {
        const tot = Dec.sum([...buckets.values()].map((x) => x.qty));
        const costOut = dc.isNeg() ? dc.neg() : Dec.ZERO;
        const paid = Dec.sum([...buckets.values()].filter((x) => x.cost.isPos()).map((x) => x.cost));
        for (const b of buckets.values()) {
          if (!tot.isPos()) break;
          b.qty = b.qty.sub(left.mul(b.qty).div(tot));
          // le coût sorti se répartit sur les origines payantes, au prorata de leur coût
          if (paid.isPos() && b.cost.isPos()) b.cost = b.cost.sub(costOut.mul(b.cost).div(paid));
        }
      }
    }
  }
  const st = ledger.assets.get(asset);
  const quantity = st ? st.pool.quantity() : Dec.ZERO, cost = st ? st.pool.costBasis() : Dec.ZERO;
  const rows = [...buckets].map(([label, b]) => ({ label, quantity: Dec.max(b.qty, Dec.ZERO), cost: Dec.max(b.cost, Dec.ZERO) })).filter((r) => r.quantity.gt("0.000001") || r.cost.abs().gte("0.01"));
  // écart d'arrondi éventuel : rattaché à la plus grosse origine payante
  const gap = cost.sub(Dec.sum(rows.map((r) => r.cost)));
  const biggest = rows.filter((r) => r.cost.isPos()).sort((x, y) => y.cost.cmp(x.cost))[0];
  if (biggest && gap.abs().gt("0")) biggest.cost = biggest.cost.add(gap);
  rows.sort((x, y) => y.cost.cmp(x.cost) || y.quantity.cmp(x.quantity));
  return { rows, quantity, cost };
}
