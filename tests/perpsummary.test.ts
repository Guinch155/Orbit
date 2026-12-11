import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); for (const i of ids) if (i === "usd-coin") m.set(i, { price: Dec.from("0.86"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };

describe("Trading de contrats perpétuels : résultat stable", () => {
  test("USDC perdus × cours du jour, indépendant du prix d'achat des USDC", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    await app.repos.transactions.insertMany([
      // USDC arrivés sans prix d'achat (transfert depuis une adresse non suivie) : coût 0 €
      { ...tx("TRANSFER_IN", "usdc", "7000", { timestamp: "2025-01-01T00:00:00.000Z", costBasisOverride: "0" }), source: "sync:dydx", externalId: "in" },
      { ...tx("SELL", "usdc", "6749", { timestamp: "2025-01-08T00:00:00.000Z", fiatValue: "0" }), source: "dydx:pnl", externalId: "mm" },
      { ...tx("TRANSFER_IN", "usdc", "550", { timestamp: "2025-03-01T00:00:00.000Z", costBasisOverride: "0" }), source: "dydx:pnl", externalId: "kp" },
      { ...tx("SELL", "usdc", "120", { timestamp: "2026-03-02T00:00:00.000Z", fiatValue: "0" }), source: "perp:hyperliquid", externalId: "hl" },
    ]);
    await app.repos.prices.save([{ asset_id: "usdc", currency: "EUR", timestamp: "2025-01-08T00:00:00.000Z", price: "0.96", source: "t" }, { asset_id: "usdc", currency: "EUR", timestamp: "2025-03-01T00:00:00.000Z", price: "0.92", source: "t" }] as never);
    (app as unknown as { changed(): void }).changed();
    const p = await app.perpSummary();
    const dydx = p.byPlatform.find((x) => x.platform === "dYdX")!;
    assert.equal(dydx.usdc.toFixed(0), "-6199", "−6 749 + 550 USDC");
    assert.equal(dydx.eur.toFixed(2), (-6749 * 0.96 + 550 * 0.92).toFixed(2), "au cours de l'USDC du jour");
    assert.equal(p.byPlatform.find((x) => x.platform === "Hyperliquid")!.usdc.toFixed(0), "-120");
    assert.ok(p.eur.lt("-5800"), `≈ −6 000 €, pas ≈ −1 000 € (${p.eur.toFixed(0)})`);
  });
});
