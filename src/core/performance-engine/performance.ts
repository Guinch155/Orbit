import { Dec } from "../decimal/decimal";
import type { CostBasisMethod } from "../cost-basis-engine/cost-basis";
import type { Transaction } from "../../domain/types";
import { PortfolioLedger, sortTransactions } from "../portfolio-engine/ledger";
import { valuate } from "../portfolio-engine/valuation";

/**
 * PERFORMANCE ENGINE
 *
 * - Historique de valeur (reconstruit depuis les transactions + prix
 *   historiques) en UNE seule passe sur les transactions : O(n + p·a)
 *   avec n transactions, p points, a actifs.
 * - TWR (time-weighted return) : neutralise les apports/retraits de capital.
 */

export interface HistoryPoint {
  timestamp: string;
  value: Dec;
  netInvested: Dec;
  costBasis: Dec;
  totalPnl: Dec;
  realizedPnl: Dec;
  unrealizedPnl: Dec;
  stakingValueAtReceipt: Dec;
  complete: boolean;
  /** Actifs détenus sans prix à la date du point (diagnostic, pas de calcul supplémentaire). */
  missingPrices?: string[];
}

export type HistoricalPriceFn = (asset: string, timestamp: string) => Dec | null;

export function computeHistory(...args: Parameters<typeof historySteps>): HistoryPoint[] {
  const steps = historySteps(...args);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}

/** Même calcul, en petites étapes : l'appelant peut rendre la main à l'écran entre deux. */
export function* historySteps(
  transactions: readonly Transaction[],
  points: readonly string[],
  priceAt: HistoricalPriceFn,
  method: CostBasisMethod = "AVERAGE_COST",
  swapMode: "market" | "carryover" = "market",
  /** wallets à NE PAS compter dans la valeur (ex. retraits partis vers une adresse inconnue) */
  excludeWallet?: (walletId: string) => boolean,
  rewardsFirst?: ReadonlySet<string>,
): Generator<void, HistoryPoint[]> {
  const txs = sortTransactions(transactions);
  const ledger = new PortfolioLedger(method, swapMode, rewardsFirst ?? new Set());
  const out: HistoryPoint[] = [];
  let i = 0;
  for (const ts of [...points].sort()) {
    if (out.length % 25 === 24) yield;
    while (i < txs.length && txs[i]!.timestamp <= ts) ledger.apply(txs[i++]!);
    const prices = new Map<string, Dec | null>();
    for (const asset of ledger.assets.keys()) prices.set(asset, priceAt(asset, ts));
    const { summary, positions } = valuate(ledger, prices);
    // Même convention que le P&L : un actif sans prix est compté à son coût,
    // pour qu'un seul token non coté ne fasse pas « tomber » toute la courbe.
    let value: Dec;
    if (excludeWallet) {
      // valeur de ce qui est réellement quelque part (adresses, exchanges), sans les tokens partis vers l'inconnu
      value = Dec.ZERO;
      for (const p of positions) {
        if (!p.quantity.isPos()) continue;
        const q = Dec.sum(p.byWallet.filter((b) => !excludeWallet(b.walletId) && b.quantity.isPos()).map((b) => b.quantity));
        if (!q.isPos()) continue;
        value = value.add(p.price ? q.mul(p.price) : p.costBasis.mul(Dec.min(q.div(p.quantity), Dec.ONE)));
      }
    } else {
      const unpricedAtCost = Dec.sum(positions.filter((p) => !p.price && p.quantity.isPos()).map((p) => p.costBasis));
      value = summary.currentValue.add(unpricedAtCost);
    }
    out.push({
      timestamp: ts,
      value,
      netInvested: summary.netInvested,
      costBasis: summary.costBasis,
      totalPnl: summary.totalPnl,
      realizedPnl: summary.realizedPnl,
      unrealizedPnl: summary.unrealizedPnl,
      stakingValueAtReceipt: summary.staking.totalValueAtReceipt,
      complete: summary.complete,
      ...(summary.missingPrices.length ? { missingPrices: summary.missingPrices } : {}),
    });
  }
  return out;
}

/**
 * TWR chaîné : pour chaque sous-période, r = (V_fin − flux) / V_début − 1,
 * où flux = variation du capital net investi sur la période (convention
 * « flux en fin de période »). Les rewards de staking ne sont PAS des flux :
 * ils font partie du rendement.
 */
export function timeWeightedReturn(series: readonly HistoryPoint[]): Dec | null {
  if (series.length < 2) return null;
  let growth = Dec.ONE;
  let used = false;
  for (let k = 1; k < series.length; k++) {
    const prev = series[k - 1]!;
    const cur = series[k]!;
    if (!prev.value.isPos()) continue;
    const flow = cur.netInvested.sub(prev.netInvested);
    const r = cur.value.sub(flow).div(prev.value);
    growth = growth.mul(r);
    used = true;
  }
  return used ? growth.sub(Dec.ONE) : null;
}

export type Range = "1D" | "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

export function rangeStart(range: Range, now: Date, inception: string | null): string | null {
  const d = new Date(now);
  switch (range) {
    case "1D":
      d.setUTCDate(d.getUTCDate() - 1);
      break;
    case "1W":
      d.setUTCDate(d.getUTCDate() - 7);
      break;
    case "1M":
      d.setUTCMonth(d.getUTCMonth() - 1);
      break;
    case "3M":
      d.setUTCMonth(d.getUTCMonth() - 3);
      break;
    case "6M":
      d.setUTCMonth(d.getUTCMonth() - 6);
      break;
    case "1Y":
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      break;
    case "ALL":
      return inception;
  }
  return d.toISOString();
}

/** Points quotidiens (fin de journée UTC) entre deux dates. */
export function dailyPoints(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  const d = new Date(fromIso);
  d.setUTCHours(23, 59, 59, 999);
  const end = new Date(toIso);
  while (d <= end) {
    out.push(d.toISOString());
    d.setUTCDate(d.getUTCDate() + 1);
  }
  if (out.length === 0 || out[out.length - 1]! < toIso) out.push(end.toISOString());
  return out;
}
