/** Capture des résultats actuels d'Orbit sur le jeu de référence (caractérisation). */
import { FISCAL } from "../helpers/fiscal";
import { buildReferenceApp } from "./reference";
import { costSplit } from "../../src/core/cost";

const s = (d: { toFixed(n: number): string } | null | undefined, n = 6) => (d ? d.toFixed(n) : null);

export async function captureReference() {
  const { app } = await buildReferenceApp();
  const d = await app.dashboard();
  const positions = Object.fromEntries(
    [...d.report.positions].sort((a, b) => a.asset.localeCompare(b.asset)).map((p) => {
      const c = costSplit(p);
      return [p.asset, {
        quantity: s(p.quantity), costBasis: s(p.costBasis, 4), averageCost: s(p.averageCost, 6), price: s(p.price, 6),
        currentValue: s(p.currentValue, 4), realizedPnl: s(p.realizedPnl, 4), unrealizedPnl: s(p.unrealizedPnl, 4),
        payé: s(c.achat, 6), revient: s(c.revient, 6),
      }];
    }),
  );
  const tax = FISCAL ? await app.taxReport(2023) : null;
  const inc = await app.stakingIncome();
  return {
    global: { value: s(d.global.value, 4), versed: s(d.global.versed, 4), result: s(d.global.result, 4) },
    positions,
    adjustments: d.adjustments.map((t) => `${t.type} ${t.asset} ${t.quantity}${t.costBasisOverride !== undefined && t.costBasisOverride !== null ? ` coût=${t.costBasisOverride}` : ""}`).sort(),
    activeTypes: (await app.activeTransactions()).map((t) => `${t.timestamp.slice(0, 10)} ${t.type} ${t.asset}${t.counterAsset ? "→" + t.counterAsset : ""} ${t.quantity}`).sort(),
    ...(tax && { tax2023: { complete: tax.complete, lines: tax.lines.map((l) => ({ C: s(l.l213, 2), V: s(l.l212, 2), PTA: s(l.l223, 2), PV: s(l.l224, 2) })), net: tax.complete ? s(tax.net, 2) : null } }),
    staking: { count: inc.count, total: s(inc.allTime, 2), last12: s(inc.last12, 2), unpriced: inc.unpriced },
  };
}
