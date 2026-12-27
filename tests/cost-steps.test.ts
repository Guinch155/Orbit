import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { tx, day, eqDec } from "./helpers";
import { costSteps, visibleCostSteps } from "../src/core/cost-steps";
import { costSplit } from "../src/core/cost";
import { Dec } from "../src/core/decimal/decimal";
import { type ComputeOptions, computePortfolio, replay } from "../src/core/portfolio-engine/valuation";
import { sortTransactions } from "../src/core/portfolio-engine/ledger";
import type { Transaction } from "../src/domain/types";
import { CostMention, CostDetailView } from "../src/ui/cost-step";
import { setPrivate } from "../src/ui/format";
import { applyLang } from "../src/ui/i18n";

const run = (ts: Transaction[], opts?: ComputeOptions) => {
  const gen = costSteps(ts, opts);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
};
const op = (type: Transaction["type"], asset: string, q: string | number, i: number, extra: Partial<Transaction> = {}) => tx(type, asset, q, { timestamp: day(i), ...extra });
const buy = (asset: string, q: number, cost: number, i: number, extra: Partial<Transaction> = {}) => op("BUY", asset, q, i, { fiatValue: String(cost), ...extra });

test("achats, rewards, airdrops, frais fiat / même token / tiers, wallets réunis", () => {
  const a = buy("atom", 10, 100, 1, { feeAsset: "EUR", feeAmount: "2" });
  const b = buy("atom", 10, 40, 2, { walletId: "w2", feeAsset: "atom", feeAmount: "2" });
  const c = op("STAKING_REWARD", "atom", 2, 3);
  const d = op("AIRDROP", "atom", 3, 4);
  const e = buy("bnb", 10, 20, 5);
  const f = buy("osmo", 4, 20, 6, { feeAsset: "bnb", feeAmount: "1" });
  const r = run([f, e, c, b, d, a]);
  const step = (t: Transaction, asset: string) => r.byTx.get(t.id)!.find(x => x.asset === asset)!;
  assert.equal(step(a, "atom").before.pru, null);
  eqDec(step(a, "atom").after.pru, 10.2);
  eqDec(step(b, "atom").after.pru, Dec.from(142).div(18).toString());
  eqDec(step(c, "atom").after.pru, 7.1);
  eqDec(step(d, "atom").after.pru, Dec.from(142).div(23).toString());
  eqDec(step(f, "osmo").after.pru, 5.5);
  eqDec(step(f, "bnb").after.pru, 2);
});

test("sorties au prorata, transferts, staking, OTHER, swap (deux jambes) et sortie totale", () => {
  const a = buy("atom", 10, 100, 0), b = buy("osmo", 10, 20, 1);
  const ts = [
    op("INTERNAL_TRANSFER", "atom", 2, 2, { counterWalletId: "w2" }),
    op("DELEGATE", "atom", 2, 3), op("UNDELEGATE", "atom", 2, 4), op("REDELEGATE", "atom", 2, 5),
    op("SELL", "atom", 1, 6, { fiatValue: "30" }), op("TRANSFER_OUT", "atom", 1, 7),
    op("WITHDRAWAL", "atom", 1, 8), op("FEE", "atom", 1, 9), op("OTHER", "atom", 1, 10),
  ];
  const swap = op("SWAP", "atom", 2, 11, { counterAsset: "osmo", counterQuantity: "5", fiatValue: "20", counterWalletId: "w2" });
  const closed = op("SWAP", "atom", 4, 12, { counterAsset: "new", counterQuantity: "2", fiatValue: "40" });
  const ignored = buy("atom", 10, 5, 13, { excluded: true });
  const r = run([a, b, ...ts, swap, closed, ignored]);
  for (const t of ts) assert.equal(visibleCostSteps(r.byTx.get(t.id) ?? [], t).length, 0, t.type);
  const legs = visibleCostSteps(r.byTx.get(swap.id)!, swap);
  assert.equal(legs.length, 2); assert.equal(legs[0]!.changed, false);
  eqDec(legs[1]!.before.pru, 2); eqDec(legs[1]!.after.pru, Dec.from(40).div(15).toString());
  assert.equal(r.byTx.get(closed.id)![0]!.after.pru, null); assert.equal(r.byTx.get(closed.id)![1]!.before.pru, null);
  assert.equal(r.byTx.has(ignored.id), false);
});

test("coût manquant borné, aucune variation trompeuse lors d'une vente", () => {
  const a = buy("atom", 10, 100, 0), b = op("TRANSFER_IN", "atom", 5, 1, { notes: "[coût manquant]", costBasisOverride: "0" });
  const c = op("SELL", "atom", 12, 2, { fiatValue: "70" });
  const d = op("DEPOSIT", "other", 2, 3, { notes: "[coût manquant]", costBasisOverride: "0" });
  const r = run([a, b, c, d]);
  eqDec(r.byTx.get(b.id)![0]!.after.pru, 10);
  const s = r.byTx.get(c.id)![0]!;
  assert.ok(!s.incomplete && !s.changed); eqDec(s.after.pru, 10); eqDec(s.after.missing, 1); // 12 vendus sur 15 : 5 inconnus → 1
  assert.equal(visibleCostSteps([s], c).length, 0);
  assert.equal(r.final.get("other")!.pru, null);
});

test("coût manquant : achats et récompenses restent montrés, une sortie ne change rien, miettes sans effet", () => {
  const a = buy("atom", 100, 200, 0), miss = op("TRANSFER_IN", "atom", 20, 1, { notes: "[coût manquant]", costBasisOverride: "0" });
  const reward = op("STAKING_REWARD", "atom", 10, 2), more = buy("atom", 50, 200, 3), swap = op("SWAP", "atom", 30, 4, { counterAsset: "osmo", counterQuantity: "10", fiatValue: "60" });
  const r = run([a, miss, reward, more, swap]);
  assert.equal(visibleCostSteps(r.byTx.get(miss.id)!, miss).length, 0); // les lots connus ne bougent pas
  const w = visibleCostSteps(r.byTx.get(reward.id)!, reward); assert.equal(w.length, 1); eqDec(w[0]!.before.pru, 2); eqDec(w[0]!.after.pru, Dec.from(200).div(110).toString()); assert.ok(w[0]!.partial && !w[0]!.incomplete);
  const b = visibleCostSteps(r.byTx.get(more.id)!, more); eqDec(b[0]!.before.pru, Dec.from(200).div(110).toString()); eqDec(b[0]!.after.pru, 2.5);
  // échange : les deux tokens sont toujours là ; le token donné garde son prix de revient, sa part inconnue part au prorata
  const legs = visibleCostSteps(r.byTx.get(swap.id)!, swap); assert.deepEqual(legs.map((x) => [x.asset, x.incomplete]), [["atom", false], ["osmo", false]]);
  assert.ok(!legs[0]!.changed); eqDec(legs[0]!.after.pru, 2.5); assert.match(renderToStaticMarkup(createElement(CostMention, { step: legs[0]!, symbol: "ATOM", currency: "EUR", swap: true })), /inchangé/);
  const carried = run([a, miss, op("SWAP", "atom", 30, 4, { id: "k", counterAsset: "osmo", counterQuantity: "10" })], { swapMode: "carryover" }).byTx.get("k")!.find((x) => x.asset === "osmo")!; assert.ok(carried.incomplete);
  assert.match(renderToStaticMarkup(createElement(CostMention, { step: carried, symbol: "OSMO", currency: "EUR", swap: true })), /coût en partie inconnu/);
  // une miette à coût inconnu ne fait pas disparaître l'information
  const dust = op("TRANSFER_IN", "atom", "0.0001", 1, { notes: "[coût manquant]", costBasisOverride: "0" }), sale = op("SELL", "atom", 10, 2, { fiatValue: "30" }), sw = op("SWAP", "atom", 30, 4, { counterAsset: "osmo", counterQuantity: "10" });
  const d = run([a, dust, sale, sw], { swapMode: "carryover" }); assert.ok(!d.byTx.get(sale.id)![0]!.incomplete); assert.deepEqual(visibleCostSteps(d.byTx.get(sw.id)!, sw).map((x) => [x.asset, x.incomplete, x.changed]), [["atom", false, false], ["osmo", false, true]]);
});

test("rewardsFirst et rewardFunded : sortie gratuite augmente réellement le PRU", () => {
  const a = buy("atom", 10, 100, 0), b = op("STAKING_REWARD", "atom", 10, 1);
  const c = op("SWAP", "atom", 5, 2, { counterAsset: "vault", counterQuantity: "5", fiatValue: "30" });
  for (const opts of [{ rewardsFirst: new Set(["atom"]) }, { rewardFunded: new Map([["vault", ""]]) }]) {
    const s = run([a,b,c], opts).byTx.get(c.id)![0]!;
    eqDec(s.before.pru, 5); eqDec(s.after.pru, Dec.from(100).div(15).toString()); assert.ok(s.delta?.isPos());
  }
});

test("dérivés et remboursement de marge (même moteur)", () => {
  const a = op("DEPOSIT", "usdc", 10, 0, { source: "perp:pnl", fiatValue: "10" });
  const b = op("SELL", "usdc", 2, 1, { source: "perp:pnl", fiatValue: "2" });
  const c = op("SWAP", "usdc", 12, 2, { counterAsset: "atom", counterQuantity: "4" });
  const d = buy("usdc", 4, 4, 3);
  const r = run([a,b,c,d], { swapMode: "carryover" });
  eqDec(r.byTx.get(a.id)![0]!.after.pru, 1);
  assert.equal(visibleCostSteps(r.byTx.get(b.id)!, b).length, 0);
  const s = r.byTx.get(d.id)!.find(x => x.asset === "atom")!;
  eqDec(s.before.pru, 2); eqDec(s.after.pru, 3);
});

test("récompense minuscule : détail et précision, mode discret", () => {
  const a = buy("atom", 100, 245, 0);
  const b = op("STAKING_REWARD", "atom", "0.0001", 1);
  const s = run([a,b]).byTx.get(b.id)![0]!;
  assert.equal(visibleCostSteps([s], b).length, 0);
  const html = () => renderToStaticMarkup(createElement(CostDetailView, { steps: [s], sym: x => x.toUpperCase(), currency: "EUR" }));
  assert.match(html(), /↓/);
  setPrivate(true);
  try { assert.match(html(), /••••/); assert.doesNotMatch(html(), /2[,.]45/); }
  finally { setPrivate(false); }
  const mention = renderToStaticMarkup(createElement(CostMention, { step: s, symbol: "ATOM", currency: "EUR", swap: false }));
  assert.doesNotMatch(mention, /2[,.]45[^→]*→\s*2[,.]45\s/);
});

test("mentions : précision progressive, deux langues, acquisition et sortie totale", () => {
  const a = buy("atom", 100, 245, 0), b = op("STAKING_REWARD", "atom", "0.01", 1);
  const c = op("SWAP", "atom", "100.01", 2, { counterAsset: "osmo", counterQuantity: "1", fiatValue: "3" });
  const result = run([a,b,c]);
  const html = (t: Transaction, i = 0) => renderToStaticMarkup(createElement(CostMention, { step: result.byTx.get(t.id)![i]!, symbol: i ? "OSMO" : "ATOM", currency: "EUR", swap: t.type === "SWAP" }));
  assert.match(html(a), /2,45/); assert.doesNotMatch(html(a), /→/);
  assert.match(html(b), /2,4500/); assert.match(html(b), /2,4498/); assert.match(html(b), /↓/);
  assert.match(html(c), /plus rien/);
  assert.match(html(c, 1), /3,00/); assert.doesNotMatch(html(c, 1), /→/);
  applyLang("en");
  try { assert.match(html(c), /none left/); assert.match(html(b), /2\.4498/); }
  finally { applyLang("fr"); }
});

test("tirage déterministe : chaîne et dernier après conformes à chaque position, 3 méthodes", () => {
  let seed = 43;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const assets = ["atom", "osmo", "bnb"];
  const list = assets.map(a => buy(a, 1000, 1000, 0));
  for (let i=1; i<=400; i++) {
    const a = assets[rand() % assets.length]!, b = assets[(assets.indexOf(a) + 1) % assets.length]!;
    const q = rand() % 3 + 1;
    const type = (["BUY", "SELL", "STAKING_REWARD", "SWAP", "FEE"] as const)[rand() % 5]!;
    list.push(op(type, a, q, i, { fiatValue: String(rand() % 10 + 1), ...(type === "SWAP" ? { counterAsset: b, counterQuantity: "2" } : {}), walletId: rand() % 2 ? "w1" : "w2" }));
  }
  for (const method of ["AVERAGE_COST", "FIFO", "LIFO"] as const) {
    const r = run(list, { method });
    const last = new Map<string, Dec | null>();
    for (const t of sortTransactions(list)) for (const s of r.byTx.get(t.id) ?? []) {
      if (last.has(s.asset)) assert.equal(s.before.pru?.toString(), last.get(s.asset)?.toString());
      last.set(s.asset, s.after.pru);
    }
    const report = computePortfolio(list, new Map(), { method });
    for (const p of report.positions) assert.equal(r.final.get(p.asset)?.pru?.toString(), costSplit(p).revient?.toString());
  }
});

test("benchmark 5000 opérations inventées (rejeu identique + relevés)", () => {
  const rows = Array.from({ length: 5000 }, (_, i) => op(i % 5 === 0 ? "STAKING_REWARD" : i % 5 === 4 ? "SELL" : "BUY", "token" + i % 11, 1, i, { fiatValue: String(10 + i % 7) }));
  replay(rows); run(rows);
  const base: number[] = [], after: number[] = [], maxChunk: number[] = [];
  for (let i=0; i<5; i++) {
    let at = performance.now(); replay(rows); base.push(performance.now()-at);
    at = performance.now(); const g = costSteps(rows); let max = 0, start = at;
    for (;;) { const r = g.next(); const now = performance.now(); max = Math.max(max, now-start); start = now; if(r.done) break; }
    maxChunk.push(max); after.push(performance.now()-at);
  }
  const med = (r: number[]) => r.sort((a,b)=>a-b)[2]!.toFixed(1);
  console.log("PRU benchmark (ms), médianes : moteur seul", med(base), "avec relevés", med(after), "plus long tronçon", Math.max(...maxChunk).toFixed(1));
});
