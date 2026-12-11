import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  // ces tests partent de l'ancien comportement (règle « rewards d'abord » token par token) : désactivée par défaut ici
  await app.repos.settings.set("rewards_first_all", "0");
  const bin = await app.addWallet({ name: "Binance", network: "manual", address: "" });
  await app.repos.transactions.insertMany([
    { ...tx("BUY", "atom", "1000", { walletId: bin.id, fiatValue: "3000", timestamp: "2023-01-01T00:00:00.000Z" }), source: "import:binance", externalId: "1" },
    { ...tx("BUY", "steth", "2", { walletId: bin.id, fiatValue: "4000", timestamp: "2024-01-01T00:00:00.000Z" }), source: "import:binance", externalId: "2" },
    { ...tx("SWAP", "steth", "2", { walletId: bin.id, counterAsset: "atom", counterQuantity: "2000", timestamp: "2025-11-02T00:00:00.000Z" }), source: "manual", externalId: "3" },
    { ...tx("STAKING_REWARD", "atom", "200", { walletId: bin.id, timestamp: "2026-01-01T00:00:00.000Z" }), source: "manual", externalId: "4" },
    { ...tx("SWAP", "atom", "300", { walletId: bin.id, counterAsset: "inj", counterQuantity: "40", timestamp: "2026-06-01T00:00:00.000Z" }), source: "manual", externalId: "5" },
  ]);
  (app as unknown as { changed(): void }).changed();
  return app;
}
const row = (o: { rows: { label: string; quantity: { toFixed(n: number): string }; cost: { toFixed(n: number): string } }[] }, re: RegExp) => o.rows.find((r) => re.test(r.label))!;

describe("D'où vient le prix de revient", () => {
  test("coût moyen : chaque origine garde sa part ; total = prix de revient affiché", async () => {
    const app = await setup();
    const o = await app.costOrigins("atom");
    const pos = (await app.dashboard()).report.positions.find((p) => p.asset === "atom")!;
    assert.equal(o.cost.toFixed(2), pos.costBasis.toFixed(2), "total = prix de revient affiché");
    assert.equal(o.rows.reduce((a, r) => a + Number(r.cost.toFixed(4)), 0).toFixed(2), pos.costBasis.toFixed(2), "la somme des lignes tombe juste");
    assert.equal(row(o, /euros/).quantity.toFixed(2), "906.25");
    assert.equal(row(o, /stETH/i).cost.toFixed(2), "3625.00", "reçu contre du stETH : coût d'origine des stETH (report du coût)");
    assert.equal(row(o, /^Rewards de staking$/).cost.toFixed(2), "0.00");
  });

  test("règle « payé avec mes rewards » : les rewards partent d'abord", async () => {
    const app = await setup();
    await app.setRewardsFirst("atom", true);
    const o = await app.costOrigins("atom");
    const pos = (await app.dashboard()).report.positions.find((p) => p.asset === "atom")!;
    assert.equal(o.cost.toFixed(2), pos.costBasis.toFixed(2));
    assert.equal(row(o, /^Rewards de staking$/)?.quantity.toFixed(0) ?? "0", "0", "les 200 rewards ont servi à l'échange");
    assert.equal(row(o, /euros/).cost.toFixed(2), "2900.00");
  });
});
