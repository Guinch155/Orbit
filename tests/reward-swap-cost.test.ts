/** Un échange transmet le coût de ce qui est donné : 0 € pour des rewards, le prix payé pour un achat. Données inventées. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Dec } from "../src/core/decimal/decimal";
import { createMemoryRepositories } from "../src/database/memory";
import type { Transaction } from "../src/domain/types";
import { PortfolioApp } from "../src/services/app";

const NOW = Date.parse("2026-12-30T12:00:00Z"), GG = "tf:ggatom:abc123";
const tx = (id: string, day: number, type: string, asset: string, quantity: string, x: object = {}) => ({ id, externalId: id, walletId: "w", type, asset, quantity, currency: "EUR", status: "OK", source: "manual", timestamp: `2026-02-${String(day).padStart(2, "0")}T10:00:00.000Z`, ...x }) as unknown as Transaction;
async function costs(list: Transaction[]) {
  const repos = createMemoryRepositories(), app = new PortfolioApp({ repos, fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [], now: () => NOW } as never);
  await repos.wallets.insert({ id: "w", name: "Test", network: "manual", address: null, isOwned: true, createdAt: "2026-01-01T00:00:00Z", lastSync: null, syncCursor: null } as never);
  for (const a of ["atom", "eth", GG]) await repos.assets.ensure(a);
  await repos.prices.save([["atom", "2"], ["eth", "2500"], [GG, "2"]].map(([asset_id, price]) => ({ asset_id, timestamp: "2026-02-20T10:00:00Z", price, currency: "EUR", source: "mock" })) as never);
  await repos.transactions.insertMany(list); await app.rebuildReconciliation();
  const at = new Map((await app.dashboard()).report.positions.map((p) => [p.asset, p]));
  return (a: string) => ({ quantity: at.get(a)?.quantity ?? Dec.ZERO, cost: at.get(a)?.costBasis ?? Dec.ZERO });
}
const near = (a: Dec, b: string) => assert.ok(a.sub(Dec.from(b)).abs().lt("0.0001"), `${a} au lieu de ${b}`);
const bought = [tx("e1", 1, "BUY", "eth", "1", { fiatValue: "3000" }), tx("e2", 5, "SWAP", "eth", "0.1", { counterAsset: GG, counterQuantity: "140" })];
const rewards = [tx("a1", 1, "BUY", "atom", "100", { fiatValue: "500" }), tx("a2", 2, "STAKING_REWARD", "atom", "50"), tx("a3", 6, "SWAP", "atom", "50", { counterAsset: GG, counterQuantity: "50" })];

test("ETH acheté en euros puis échangé : le token reçu coûte ce que cet ETH a coûté", async () => {
  const c = await costs(bought); near(c(GG).cost, "300"); near(c("eth").cost, "2700");
});
test("rewards échangés : le token reçu coûte 0 €, le coût des tokens achetés ne bouge pas", async () => {
  const c = await costs(rewards); near(c(GG).cost, "0"); near(c("atom").cost, "500"); near(c("atom").quantity, "100");
});
test("les deux ensemble : les coûts s'additionnent sur le même token", async () => {
  const c = await costs([...bought, ...rewards]); near(c(GG).cost, "300"); near(c(GG).quantity, "190");
});
test("plus d'ATOM échangés que de rewards : seule la part achetée apporte un coût", async () => {
  const c = await costs([...rewards.slice(0, 2), tx("a3", 6, "SWAP", "atom", "70", { counterAsset: GG, counterQuantity: "70" })]); near(c(GG).cost, "100"); near(c("atom").cost, "400");
});
