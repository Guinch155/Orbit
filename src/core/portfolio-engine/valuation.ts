import { Dec } from "../decimal/decimal";
import type { CostBasisMethod } from "../cost-basis-engine/cost-basis";
import type { EngineWarning, Transaction } from "../../domain/types";
import { PortfolioLedger, type AssetState, type IncomeKind, type TxEffect } from "./ledger";

export type PriceMap = ReadonlyMap<string, Dec | null>;

export interface IncomeView {
  totalQuantity: Dec;
  totalValueAtReceipt: Dec;
  heldQuantity: Dec;
  heldValueAtReceipt: Dec;
  /** Valeur actuelle des tokens reçus encore détenus. */
  heldCurrentValue: Dec | null;
  /** Variation depuis la réception (prix actuel − prix à réception). */
  performanceSinceReceipt: Dec | null;
  realizedProceeds: Dec;
  /** Contribution économique totale = valeur actuelle détenue + produits réalisés. */
  contribution: Dec | null;
  count: number;
  unpricedCount: number;
}

export interface Position {
  asset: string;
  quantity: Dec;
  /** Part détenue à coût d'acquisition inconnu : hors du prix de revient. */
  unknownQuantity: Dec;
  costBasis: Dec;
  averageCost: Dec | null;
  price: Dec | null;
  currentValue: Dec | null;
  unrealizedPnl: Dec | null;
  unrealizedPct: Dec | null;
  realizedPnl: Dec;
  feeCost: Dec;
  totalPnl: Dec | null;
  allocation: Dec | null;
  byWallet: { walletId: string; quantity: Dec }[];
  staking: IncomeView;
  airdrop: IncomeView;
  txCount: number;
}

export interface PortfolioSummary {
  /** Capital injecté (achats + dépôts au coût). */
  capitalIn: Dec;
  /** Capital récupéré (ventes nettes + sorties). */
  capitalOut: Dec;
  /** Capital net investi = capitalIn − capitalOut. */
  netInvested: Dec;
  currentValue: Dec;
  costBasis: Dec;
  realizedPnl: Dec;
  /** Part du P&L réalisé antérieure au suivi (soldes d'ouverture). */
  historicalPnl: Dec;
  unrealizedPnl: Dec;
  feeCost: Dec;
  /** P&L total = réalisé + latent − frais. */
  totalPnl: Dec;
  /** ROI = P&L total / capital injecté. */
  roi: Dec | null;
  staking: IncomeView;
  airdrop: IncomeView;
  /** Part du P&L total due à l'évolution des prix (hors staking/airdrop). */
  priceContribution: Dec;
  /** false si au moins un actif détenu n'a pas de prix. */
  complete: boolean;
  missingPrices: string[];
}

export interface PortfolioReport {
  asOf: string | null;
  method: CostBasisMethod;
  positions: Position[];
  summary: PortfolioSummary;
  warnings: EngineWarning[];
  effects: ReadonlyMap<string, TxEffect>;
}

const DUST = Dec.from("0.000000000001");

function incomeView(states: AssetState[], kind: IncomeKind, prices: PriceMap): IncomeView {
  let totalQuantity = Dec.ZERO,
    totalValueAtReceipt = Dec.ZERO,
    heldQuantity = Dec.ZERO,
    heldValueAtReceipt = Dec.ZERO,
    realizedProceeds = Dec.ZERO,
    heldCurrent = Dec.ZERO,
    heldReceiptPriced = Dec.ZERO,
    count = 0,
    unpricedCount = 0,
    anyUnpriced = false;
  for (const s of states) {
    const b = s.income[kind];
    totalQuantity = totalQuantity.add(b.totalQuantity);
    totalValueAtReceipt = totalValueAtReceipt.add(b.totalValueAtReceipt);
    heldQuantity = heldQuantity.add(b.heldQuantity);
    heldValueAtReceipt = heldValueAtReceipt.add(b.heldValueAtReceipt);
    realizedProceeds = realizedProceeds.add(b.realizedProceeds);
    count += b.count;
    unpricedCount += b.unpricedCount;
    const p = prices.get(s.asset) ?? null;
    if (b.heldQuantity.isPos()) {
      if (p) {
        heldCurrent = heldCurrent.add(b.heldQuantity.mul(p));
        heldReceiptPriced = heldReceiptPriced.add(b.heldValueAtReceipt);
      } else anyUnpriced = true;
    }
  }
  const heldCurrentValue = anyUnpriced && heldCurrent.isZero() ? null : heldCurrent;
  return {
    totalQuantity,
    totalValueAtReceipt,
    heldQuantity,
    heldValueAtReceipt,
    heldCurrentValue,
    performanceSinceReceipt: heldCurrentValue ? heldCurrentValue.sub(heldReceiptPriced) : null,
    realizedProceeds,
    contribution: heldCurrentValue ? heldCurrentValue.add(realizedProceeds) : null,
    count,
    unpricedCount,
  };
}

export function valuate(ledger: PortfolioLedger, prices: PriceMap): PortfolioReport {
  const states = [...ledger.assets.values()];
  const warnings = [...ledger.warnings];
  const missingPrices: string[] = [];

  const raw = states.map((s) => {
    const quantity = s.pool.quantity();
    const costBasis = s.pool.costBasis();
    const price = prices.get(s.asset) ?? null;
    const holds = quantity.abs().gt(DUST);
    if (holds && quantity.isPos() && !price) {
      missingPrices.push(s.asset);
      warnings.push({ code: "MISSING_PRICE", asset: s.asset, message: `Prix indisponible pour ${s.asset}.` });
    }
    const currentValue = price && quantity.isPos() ? quantity.mul(price) : price ? Dec.ZERO : null;
    const unrealizedPnl = currentValue ? currentValue.sub(costBasis) : null;
    return { s, quantity, costBasis, price, currentValue, unrealizedPnl, holds };
  });

  const totalValue = Dec.sum(raw.map((r) => r.currentValue ?? Dec.ZERO));

  const positions: Position[] = raw.map(({ s, quantity, costBasis, price, currentValue, unrealizedPnl }) => {
    const single = [s];
    return {
      asset: s.asset,
      quantity,
      unknownQuantity: s.unknown,
      costBasis,
      averageCost: s.pool.averageCost(),
      price,
      currentValue,
      unrealizedPnl,
      unrealizedPct: unrealizedPnl && costBasis.isPos() ? unrealizedPnl.div(costBasis) : null,
      realizedPnl: s.realizedPnl,
      feeCost: s.feeCost,
      // Actif non valorisé : on le compte au coût (P&L latent nul).
      totalPnl: s.realizedPnl.add(unrealizedPnl ?? Dec.ZERO).sub(s.feeCost),
      allocation: currentValue && totalValue.isPos() ? currentValue.div(totalValue) : null,
      byWallet: [...s.byWallet.entries()].map(([walletId, q]) => ({ walletId, quantity: q })),
      staking: incomeView(single, "STAKING", prices),
      airdrop: incomeView(single, "AIRDROP", prices),
      txCount: s.txCount,
    };
  });
  positions.sort((a, b) => (b.currentValue ?? Dec.ZERO).cmp(a.currentValue ?? Dec.ZERO));

  const capitalIn = Dec.sum(states.map((s) => s.fiatIn)).add(ledger.standaloneFiatFees);
  const capitalOut = Dec.sum(states.map((s) => s.fiatOut));
  const realizedPnl = Dec.sum(states.map((s) => s.realizedPnl));
  const unrealizedPnl = Dec.sum(raw.map((r) => r.unrealizedPnl ?? Dec.ZERO));
  const feeCost = Dec.sum(states.map((s) => s.feeCost)).add(ledger.standaloneFiatFees);
  const totalPnl = realizedPnl.add(unrealizedPnl).sub(feeCost);
  const staking = incomeView(states, "STAKING", prices);
  const airdrop = incomeView(states, "AIRDROP", prices);

  return {
    asOf: ledger.lastTimestamp,
    method: ledger.method,
    positions,
    warnings,
    effects: ledger.effects,
    summary: {
      capitalIn,
      capitalOut,
      netInvested: capitalIn.sub(capitalOut),
      currentValue: totalValue,
      costBasis: Dec.sum(raw.map((r) => (r.quantity.isPos() ? r.costBasis : Dec.ZERO))),
      realizedPnl,
      historicalPnl: Dec.sum(states.map((s) => s.historicalPnl)),
      unrealizedPnl,
      feeCost,
      totalPnl,
      roi: capitalIn.isPos() ? totalPnl.div(capitalIn) : null,
      staking,
      airdrop,
      priceContribution: totalPnl.sub(staking.contribution ?? Dec.ZERO).sub(airdrop.contribution ?? Dec.ZERO),
      complete: missingPrices.length === 0,
      missingPrices,
    },
  };
}

export interface ComputeOptions {
  method?: CostBasisMethod;
  swapMode?: "market" | "carryover";
  /** Tokens dont les échanges utilisent d'abord les tokens reçus gratuitement */
  rewardsFirst?: ReadonlySet<string>;
  /** Tokens déclarés « payés avec mes rewards » (voir PortfolioLedger). */
  rewardFunded?: ReadonlyMap<string, string>;
  /** Ne rejouer que les transactions jusqu'à cette date incluse. */
  until?: string;
}

/** Rejoue les opérations. Les cours n'y entrent pas : le résultat peut être valorisé plusieurs fois (`valuate`). */
export function replay(transactions: readonly Transaction[], opts: ComputeOptions = {}): PortfolioLedger {
  const ledger = new PortfolioLedger(opts.method ?? "AVERAGE_COST", opts.swapMode ?? "market", opts.rewardsFirst ?? new Set(), opts.rewardFunded ?? new Map());
  ledger.applyAll(opts.until ? transactions.filter((t) => t.timestamp <= opts.until!) : transactions);
  return ledger;
}

/** Point d'entrée principal du moteur. Pur, sans I/O. */
export function computePortfolio(
  transactions: readonly Transaction[],
  prices: PriceMap,
  opts: ComputeOptions = {},
): PortfolioReport {
  return valuate(replay(transactions, opts), prices);
}
