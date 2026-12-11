import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

// prix historiques disponibles à toute date (comme CoinGecko + Binance)
const prov = {
  id: "p", maxHistoryDays: Number.POSITIVE_INFINITY,
  async current(ids: string[]) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from("1.5"), change24h: null, marketCap: null }); return m; },
  async range(_id: string, _c: string, from: number, to: number) { await new Promise((r) => setTimeout(r, 30)); const out = []; for (let t = from; t <= to; t += 3600000) out.push({ ms: t, price: Dec.from("9") }); return out; },
} as unknown as PriceProvider;
const settle = async (app: PortfolioApp) => { for (let i = 0; i < 5; i++) { await app.idle(); await new Promise((r) => setTimeout(r, 40)); } };

describe("Valorisation des rewards anciens", () => {
  test("deux valorisations en même temps : la seconde attend au lieu d'être perdue", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    await app.repos.transactions.insertMany([
      { ...tx("STAKING_REWARD", "atom", "10", { timestamp: "2022-06-01T00:00:00.000Z" }), source: "import:chain", externalId: "o1" },
      { ...tx("STAKING_REWARD", "atom", "5", { timestamp: "2026-09-01T00:00:00.000Z" }), source: "sync:cosmoshub", externalId: "n1" },
    ]);
    const all = await app.transactions();
    await Promise.all([app.valueInBackground(all.filter((t) => t.externalId === "n1")), app.valueInBackground(all.filter((t) => t.externalId === "o1"))]);
    await settle(app);
    const after = await app.transactions();
    assert.ok(after.every((t) => t.fiatValue), `toutes valorisées, y compris 2022 (${after.map((t) => t.fiatValue ?? "∅").join(", ")})`);
  });

  test("rattrapage à l'ouverture : les rewards encore sans valeur sont valorisés", async () => {
    const repos = createRepositories(memoryDb());
    await repos.transactions.insertMany([{ ...tx("STAKING_REWARD", "atom", "3", { timestamp: "2023-01-01T00:00:00.000Z" }), source: "import:chain", externalId: "o9" }]);
    const app = new PortfolioApp({ repos, fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    assert.equal(await app.valueMissing(), 1);
    assert.equal(await app.valueMissing(), 0, "pas deux rattrapages à moins de 10 minutes d'intervalle");
    await settle(app);
    assert.equal((await app.transactions()).find((t) => t.externalId === "o9")?.fiatValue, "27", "3 ATOM × 9 €");
  });
});

describe("Rattrapage des prix : de plus en plus rare pour une transaction toujours sans prix", () => {
  test("pas avant 30 minutes, puis seulement quand son délai (1 h, 6 h…) est écoulé", async () => {
    let now = Date.parse("2026-11-05T10:00:00Z");
    const failing = { id: "p", maxHistoryDays: Number.POSITIVE_INFINITY, async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
    const repos = createRepositories(memoryDb());
    await repos.transactions.insertMany([{ ...tx("STAKING_REWARD", "atom", "2", { timestamp: "2026-10-01T00:00:00.000Z" }), source: "sync:cosmoshub", externalId: "z1" }]);
    const app = new PortfolioApp({ repos, fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [failing], now: () => now });
    assert.equal(await app.valueMissing(), 1, "à l'ouverture");
    await settle(app);
    now += 5 * 60000;
    assert.equal(await app.valueMissing(), 0, "5 minutes après : on attend");
    now += 30 * 60000;
    assert.equal(await app.valueMissing(), 0, "35 minutes après : son délai d'1 h n'est pas écoulé");
    now += 30 * 60000;
    assert.equal(await app.valueMissing(), 1, "65 minutes après : nouvel essai (toujours sans prix)");
  });
});
