import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";

// Exemple inventé : 10 ATOM achetés 50 €, 2 ATOM de rewards, puis 4 ATOM → 4 hATOM (taux 1,000),
// le taux monte à 1,05 ; enfin les 4 hATOM reviennent en 4,2 ATOM.
const H = "tf:hatom:960spc";
const now = Date.parse("2026-12-20T12:00:00Z");

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("{}", { status: 404 })) as never, priceProviders: () => [], now: () => now });
  await app.repos.assets.ensure(H, "hATOM");
  await app.addTransaction({ walletId: null, timestamp: "2026-11-01T10:00:00.000Z", type: "BUY", asset: "atom", quantity: "10", priceAtTransaction: "5", fiatValue: "50", currency: "EUR" });
  await app.addTransaction({ walletId: null, timestamp: "2026-11-10T10:00:00.000Z", type: "STAKING_REWARD", asset: "atom", quantity: "2", currency: "EUR" });
  await app.addTransaction({ walletId: null, timestamp: "2026-12-01T10:00:00.000Z", type: "SWAP", asset: "atom", quantity: "4", counterAsset: H, counterQuantity: "4", currency: "EUR" });
  await app.setSetting(`vault_meta:${H}`, JSON.stringify({ label: null, contract: "c", depositAsset: "atom", underlyingPerShare: "1.05", method: "state (taux de change)", at: new Date(now).toISOString(), kind: "lst" }));
  await app.repos.prices.save([
    { asset_id: "atom", timestamp: new Date(now).toISOString(), price: "6", currency: "EUR", source: "mock" },
    { asset_id: H, timestamp: new Date(now).toISOString(), price: "6.3", currency: "EUR", source: "vault" },
  ] as never);
  (app as unknown as { changed(): void }).changed();
  return app;
}

describe("ATOM + hATOM ensemble", () => {
  test("l'échange déplace le coût d'une ligne à l'autre ; le total ne change pas", async () => {
    const app = await setup();
    const c = (await app.lstCombined("atom"))!;
    assert.ok(c, "bloc présent dès qu'il y a du hATOM");
    assert.equal(c.quantity.toFixed(2), "12.20", "8 ATOM + 4 hATOM × 1,05");
    assert.equal(c.cost.toFixed(2), "50.00", "coût total inchangé par l'échange (rewards à 0 €)");
    assert.equal(c.value!.toFixed(2), "73.20", "8 × 6 + 4 × 6,3");
    assert.equal(c.gain!.toFixed(2), "23.20");
    assert.equal(await app.lstCombined(H), null, "pas de bloc sur la page du hATOM lui-même");
  });

  test("retour hATOM → ATOM : le coût suit, jamais négatif ; plus d'ATOM pour le même coût", async () => {
    const app = await setup();
    await app.addTransaction({ walletId: null, timestamp: "2026-12-15T10:00:00.000Z", type: "SWAP", asset: H, quantity: "4", counterAsset: "atom", counterQuantity: "4.2", currency: "EUR" });
    const d = await app.dashboard();
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    assert.equal(atom.quantity.toFixed(2), "12.20", "8 + 4,2 ATOM");
    assert.equal(atom.costBasis.toFixed(2), "50.00", "même coût total : les ATOM gagnés en plus ne coûtent rien");
    assert.ok(!atom.costBasis.isNeg(), "jamais négatif");
    assert.equal(await app.lstCombined("atom"), null, "plus de hATOM : plus de bloc");
  });
});
