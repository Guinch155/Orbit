import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

describe("Revenus de staking", () => {
  test("par mois, sur 12 mois, rendement réel ; rewards estimés exclus", async () => {
    const NOW = Date.parse("2026-10-20T00:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => NOW });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.wallets.markSynced(w.id, "1");
    const rows = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(2025, 10 + i, 10)); // nov. 2025 → oct. 2026
      rows.push({ ...tx("STAKING_REWARD", "atom", 120, { walletId: w.id, timestamp: d.toISOString(), fiatValue: "180" }), source: "sync:cosmoshub", externalId: "r" + i });
    }
    await app.repos.transactions.insertMany(rows);
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "atom", liquid: "0", staked: "10000", unbonding: "0", pending_rewards: "5" }]);
    (app as unknown as { changed(): void }).changed();
    const x = await app.stakingIncome();
    assert.equal(x.thisMonth.toFixed(2), "180.00", "octobre 2026");
    assert.equal(x.last12.toFixed(2), "2160.00", "12 × 180 €");
    assert.equal(x.avgMonthly.toFixed(2), "180.00");
    const atom = x.perAsset.find((r) => r.asset === "atom")!;
    assert.equal(atom.qty12.toFixed(0), "1440");
    assert.ok(Math.abs(atom.apr!.mul(100).toNumber() - (1440 / (10000 - 720)) * 100) < 0.3, "1 440 ATOM ÷ 9 280 ATOM qui ont travaillé ≈ 15,5 %/an");
    assert.equal(x.series.length, 24);
    assert.ok(x.years.some((y) => y.year === "2026"));
  });
});

describe("Rendement mesuré sur la période couverte", () => {
  test("historique de 5 mois seulement : rendement ramené à l'année, pas divisé par 2,4", async () => {
    const NOW = Date.parse("2026-10-30T00:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => NOW });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.wallets.markSynced(w.id, "1");
    // 10 000 ATOM stakés à ~17 %/an net : ~142 ATOM par mois, visibles seulement depuis le 30 mai
    const rows = [];
    for (let i = 0; i < 5; i++) rows.push({ ...tx("STAKING_REWARD", "atom", "141.7", { walletId: w.id, timestamp: new Date(Date.UTC(2026, 4 + i, 30)).toISOString(), fiatValue: "210" }), source: "sync:cosmoshub", externalId: "q" + i }); // 30 mai → 30 sept.
    await app.repos.transactions.insertMany(rows);
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "atom", liquid: "0", staked: "10000", unbonding: "0", pending_rewards: "0" }]);
    (app as unknown as { changed(): void }).changed();
    const a = (await app.stakingIncome()).perAsset.find((r) => r.asset === "atom")!;
    assert.equal(a.coveredMonths, 5);
    const pctY = a.apr!.mul(100).toNumber();
    assert.ok(pctY > 15 && pctY < 19, `≈ 17 %/an, pas ≈ 7 % (${pctY.toFixed(1)} %)`);
  });
});

describe("Rendement : uniquement sur le wallet où le token est staké", () => {
  test("rewards stETH reçus sur Binance ≠ stETH détenus sur le Ledger : pas de faux « 0,0 %/an »", async () => {
    const NOW = Date.parse("2026-10-30T00:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => NOW });
    const bin = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    const led = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41" });
    const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const rows = [];
    for (let i = 0; i < 6; i++) rows.push({ ...tx("STAKING_REWARD", "steth", "0.0000123", { walletId: bin.id, timestamp: new Date(Date.UTC(2026, 3 + i, 5)).toISOString(), fiatValue: "0.03" }), source: "import:binance", externalId: "b" + i });
    for (let i = 0; i < 6; i++) rows.push({ ...tx("STAKING_REWARD", "atom", "120", { walletId: hub.id, timestamp: new Date(Date.UTC(2026, 3 + i, 5)).toISOString(), fiatValue: "170" }), source: "sync:cosmoshub", externalId: "h" + i });
    await app.repos.transactions.insertMany(rows);
    await app.repos.balances.replaceForWallet(led.id, [{ asset_id: "steth", liquid: "3.2393", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "0", staked: "10000", unbonding: "0", pending_rewards: "0" }]);
    (app as unknown as { changed(): void }).changed();
    const x = await app.stakingIncome();
    assert.equal(x.perAsset.find((r) => r.asset === "steth")!.apr, null, "stETH : rien de mesurable, pas de rendement affiché");
    const atom = x.perAsset.find((r) => r.asset === "atom")!.apr!.mul(100).toNumber();
    assert.ok(atom > 14 && atom < 20, `ATOM mesuré sur le wallet qui stake (${atom.toFixed(1)} %)`);
  });
});
