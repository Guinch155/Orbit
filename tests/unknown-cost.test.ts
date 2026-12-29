/** Tokens à coût inconnu : une sortie en emporte sa part, comme elle emporte sa part du coût. Tout est INVENTÉ. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { tx, day, eqDec } from "./helpers";
import { costSplit } from "../src/core/cost";
import { computePortfolio, type ComputeOptions } from "../src/core/portfolio-engine/valuation";
import type { Transaction } from "../src/domain/types";
const op = (type: Transaction["type"], q: string | number, i: number, extra: Partial<Transaction> = {}) => tx(type, "atom", q, { timestamp: day(i), ...extra });
const lost = (q: number, i: number) => op("TRANSFER_IN", q, i, { notes: "[coût manquant] exemple", costBasisOverride: "0" });
const at = (ts: Transaction[], o?: ComputeOptions) => { const p = computePortfolio(ts, new Map(), o).positions.find((x) => x.asset === "atom")!; return { ...p, revient: costSplit(p, p.unknownQuantity).revient }; };

test("tout vendu puis racheté : l'ancienne part inconnue ne compte plus (affichait 6 € pour des tokens payés 2 €)", () => {
  const p = at([lost(100, 0), op("SELL", 100, 1, { fiatValue: "150" }), op("BUY", 150, 2, { fiatValue: "300" })]);
  assert.ok(p.unknownQuantity.isZero()); eqDec(p.revient, 2);
});
test("vendu en partie : la part inconnue baisse au prorata, le prix de revient ne bouge pas", () => {
  const ts = [op("BUY", 100, 0, { fiatValue: "300" }), lost(100, 1)]; eqDec(at(ts).revient, 3);
  for (const out of [op("SELL", 50, 2, { fiatValue: "90" }), op("TRANSFER_OUT", 50, 2), op("FEE", 50, 2), op("SWAP", 50, 2, { counterAsset: "osmo", counterQuantity: "9" })]) { const p = at([...ts, out]); eqDec(p.unknownQuantity, 75); eqDec(p.revient, 3); }
});
test("rien que des tokens à coût inconnu : jamais de prix de revient, même après une vente aux décimales sans fin", () => {
  const p = at([lost(100, 0), op("SELL", "33.333333333333333333", 1, { fiatValue: "9" }), op("SELL", "7.7", 2, { fiatValue: "9" })]);
  assert.equal(p.unknownQuantity.toString(), p.quantity.toString()); assert.equal(p.revient, null);
});
test("« payé avec mes rewards » : les tokens gratuits partent d'abord, la part inconnue reste, sans dépasser le stock", () => {
  const ts = [lost(10, 0), op("STAKING_REWARD", 10, 1), op("BUY", 10, 2, { fiatValue: "40" })], swap = (q: number) => op("SWAP", q, 3, { counterAsset: "osmo", counterQuantity: "5" }), o: ComputeOptions = { rewardsFirst: new Set(["atom"]), swapMode: "carryover" };
  const a = at([...ts, swap(5)], o); eqDec(a.unknownQuantity, 10); eqDec(a.revient, "2.666666666666666666");
  const b = at([...ts, swap(20)], o); eqDec(b.unknownQuantity, 5); eqDec(b.revient, 4);
});
test("entrée à coût inconnu qui comble un découvert : seule la part détenue est inconnue", () => {
  const p = at([op("SELL", 30, 0, { fiatValue: "60" }), lost(100, 1)]); eqDec(p.quantity, 70); eqDec(p.unknownQuantity, 70); assert.equal(p.revient, null);
});
test("échange : la part inconnue suit le token reçu, jamais comptée comme gratuite", () => {
  const x = (ts: Transaction[]) => { const p = computePortfolio(ts, new Map(), { swapMode: "carryover" }).positions.find((y) => y.asset === "osmo")!; return [p.unknownQuantity.toString(), costSplit(p, p.unknownQuantity).revient?.toString()]; };
  const swap = (q: number, extra: Partial<Transaction> = {}) => op("SWAP", q, 2, { counterAsset: "osmo", counterQuantity: "100", ...extra });
  assert.deepEqual(x([op("BUY", 100, 0, { fiatValue: "200" }), lost(100, 1), swap(200)]), ["50", "4"]);
  assert.deepEqual(x([lost(100, 0), swap(100), tx("BUY", "osmo", 100, { timestamp: day(3), fiatValue: "200" })]), ["100", "2"]);
  assert.deepEqual(x([op("BUY", 100, 0, { fiatValue: "200" }), swap(100)]), ["0", "2"]);
});
