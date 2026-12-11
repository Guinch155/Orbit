import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { eqDec } from "./helpers";

describe("Prix à l'instant t", () => {
  test("actualisation en continu : un appel par intervalle, valeur mise à jour sans changer de page", async () => {
    let now = Date.parse("2026-10-05T10:00:00Z");
    let atom = "1.56";
    let calls = 0;
    const prov: PriceProvider = { id: "coingecko", async current(ids) { calls++; const m = new Map(); if (ids.includes("cosmos")) m.set("cosmos", { price: Dec.from(atom), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("{}"), now: () => now, priceProviders: () => [prov] });
    await app.addTransaction({ walletId: null, timestamp: "2026-01-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "200", currency: "EUR" });
    let notified = 0;
    app.subscribe(() => notified++);

    assert.equal(await app.refreshPricesIfDue(), true);
    eqDec((await app.dashboard()).report.summary.currentValue, 156);
    const c1 = calls;
    now += 20_000; // 20 s plus tard : pas de nouvelle requête (intervalle 60 s)
    assert.equal(await app.refreshPricesIfDue(), false);
    assert.equal(calls, c1);

    atom = "1.62";
    now += 45_000; // 65 s après : actualisation, la valeur suit le marché
    notified = 0;
    assert.equal(await app.refreshPricesIfDue(), true);
    await new Promise((r) => setTimeout(r, 400)); // l'écran est prévenu de façon groupée (≤ 300 ms)
    assert.ok(notified > 0, "les pages sont prévenues");
    eqDec((await app.dashboard()).report.summary.currentValue, 162);
  });

  test("intervalle réglable et prix inchangé : aucune remise à jour inutile des pages", async () => {
    let now = Date.parse("2026-10-05T10:00:00Z");
    const prov: PriceProvider = { id: "coingecko", async current(ids) { const m = new Map(); if (ids.includes("cosmos")) m.set("cosmos", { price: Dec.from("1.56"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("{}"), now: () => now, priceProviders: () => [prov] });
    await app.addTransaction({ walletId: null, timestamp: "2026-01-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "1", fiatValue: "2", currency: "EUR" });
    await app.setSetting("price_refresh_seconds", "300");
    assert.equal(await app.priceRefreshMs(), 300_000);
    await app.refreshPricesIfDue();
    now += 120_000;
    assert.equal(await app.refreshPricesIfDue(), false, "2 min < 5 min réglées");
    now += 200_000;
    assert.equal(await app.refreshPricesIfDue(), false, "actualisé, mais prix identique : pas de recalcul");
  });

  test("un seul client CoinGecko pour toute l'app (sa limite de requêtes est respectée)", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("{}") });
    const a = ((await app.priceEngine()) as unknown as { providers: unknown[] }).providers[0];
    const b = ((await app.priceEngine()) as unknown as { providers: unknown[] }).providers[0];
    assert.equal(a, b);
  });
});
