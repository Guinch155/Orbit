import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { simplifyTokenName } from "../src/services/tokens";
import { PortfolioApp, aggregateBalances } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const A = (id: string, symbol: string, name = symbol) => ({ id, symbol, name });

describe("Noms de tokens simplifiés", () => {
  test("vault Inflow, factory, IBC inconnu, tokens connus", () => {
    assert.deepEqual(simplifyTokenName(A("tf:inflow_usdc_l3_ushare:etf09u", "INFLOW USDC RISK LEVEL 3")), { symbol: "ivUSDC", name: "Vault Inflow USDC · risque 3" });
    assert.deepEqual(simplifyTokenName(A("tf:inflow_usdc_l3_ushare:etf09u", "INFLOW_USDC_L3_USHARE")), { symbol: "ivUSDC", name: "Vault Inflow USDC · risque 3" });
    assert.deepEqual(simplifyTokenName(A("tf:ustars:6hkvrq", "USTARS")), { symbol: "STARS", name: "Stars (non officiel)" });
    assert.deepEqual(simplifyTokenName(A("tf:cosmowarp:f374zg", "COSMOWARP")), { symbol: "COSMOWARP", name: "Cosmowarp (non officiel)" });
    assert.equal(simplifyTokenName(A("unknown:ibc/27394FB092D2ECCD56123C74F36E4C1F926001CEADA9CA97EA622B25F41E5EB2", "?")).name, "Token non identifié (IBC 27394F…)");
    assert.deepEqual(simplifyTokenName(A("atom", "ATOM", "Cosmos Hub")), { symbol: "ATOM", name: "Cosmos Hub" });
  });
});

describe("Soldes on-chain", () => {
  test("plusieurs dénominations du même token → une seule ligne (plus de doublon)", () => {
    const rows = aggregateBalances([
      { denom: "uatom", assetId: "atom", liquid: "10", staked: "4000", unbonding: "5", pendingRewards: "1.2" },
      { denom: "ibc/AAA", assetId: "atom", liquid: "2.5", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "ibc/USDC_NOBLE", assetId: "usdc", liquid: "100", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "ibc/USDC_INJ", assetId: "usdc", liquid: "50", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "ibc/UNKNOWN", assetId: null, liquid: "1", staked: "0", unbonding: "0", pendingRewards: "0" },
    ]);
    assert.deepEqual(rows.map(({ detail, ...r }) => r), [
      { asset_id: "atom", liquid: "12.5", staked: "4000", unbonding: "5", pending_rewards: "1.2" },
      { asset_id: "usdc", liquid: "150", staked: "0", unbonding: "0", pending_rewards: "0" },
    ]);
    assert.deepEqual(JSON.parse(rows[0]!.detail), [{ denom: "uatom", qty: "4015" }, { denom: "ibc/AAA", qty: "2.5" }], "on voit quelles dénominations composent la ligne");
  });

  test("SQLite accepte les soldes agrégés (avant : violation de clé primaire)", async () => {
    const repos = createRepositories(memoryDb());
    const rows = aggregateBalances([
      { denom: "a", assetId: "usdc", liquid: "1", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "b", assetId: "usdc", liquid: "2", staked: "0", unbonding: "0", pendingRewards: "0" },
    ]);
    await repos.balances.replaceForWallet("w1", rows);
    assert.equal((await repos.balances.all()).length, 1);
  });
});

describe("Doublons et logos", () => {
  const mk = (fetchFn: (u: string) => Promise<Response>) => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, now: () => Date.parse("2026-10-04T12:00:00Z"), priceProviders: () => [] });

  test("même opération importée puis synchronisée = doublon probable ; reward légitime ≠ doublon", async () => {
    const app = mk(async () => new Response("", { status: 503 }));
    const base = { walletId: "w1", timestamp: "2026-09-10T10:00:00.000Z", type: "BUY" as const, asset: "atom", quantity: "100", currency: "EUR" as const };
    await app.addTransaction(base);
    await app.repos.transactions.insertMany([{ ...base, id: "s1", source: "sync:cosmoshub", status: "OK", timestamp: "2026-09-10T18:00:00.000Z" }]);
    // deux rewards identiques le même jour depuis la même source : légitimes
    await app.repos.transactions.insertMany([
      { ...base, id: "r1", type: "STAKING_REWARD", quantity: "1", source: "sync:cosmoshub", status: "OK", txHash: "H1" },
      { ...base, id: "r2", type: "STAKING_REWARD", quantity: "1", source: "sync:cosmoshub", status: "OK", txHash: "H2" },
    ]);
    const d = await app.possibleDuplicates();
    assert.equal(d.length, 1);
    assert.equal(d[0]!.duplicate.id, "s1");
  });

  test("logos : CoinGecko pour les tokens cotés, chain-registry pour les autres", async () => {
    const calls: string[] = [];
    const app = mk(async (url) => {
      calls.push(url);
      if (url.includes("/coins/markets")) return new Response(JSON.stringify([{ id: "cosmos", image: "https://coin-images.coingecko.com/coins/images/1481/large/cosmos_hub.png" }]));
      if (url.endsWith("/cosmoshub/assetlist.json")) return new Response(JSON.stringify({ assets: [{ base: "factory/cosmos1xyz/inflow_usdc_l3_ushare", logo_URIs: { png: "https://raw.githubusercontent.com/cosmos/chain-registry/master/cosmoshub/images/inflow.png" } }] }));
      return new Response("", { status: 404 });
    });
    await app.addTransaction({ walletId: null, timestamp: "2026-09-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "1", fiatValue: "2", currency: "EUR" });
    await app.repos.assets.ensure("tf:inflow:xyz", "INFLOW");
    await app.repos.assets.saveDenom("cosmoshub", "factory/cosmos1xyz/inflow_usdc_l3_ushare", "tf:inflow:xyz", 6);
    await app.addTransaction({ walletId: null, timestamp: "2026-09-01T00:00:00.000Z", type: "TRANSFER_IN", asset: "tf:inflow:xyz", quantity: "1", currency: "EUR" });
    assert.equal(await app.refreshLogos(true), 2);
    const info = await app.tokenInfo();
    assert.match(info.atom!.logo!, /coingecko/);
    // part de vault Hydro : logo officiel de Hydro (le logo du registre reste enregistré)
    assert.match(info["tf:inflow:xyz"]!.logo!, /^data:image\/svg\+xml/);
    assert.match((await app.settings())["logo:tf:inflow:xyz"]!, /chain-registry/);
    assert.equal(await app.refreshLogos(), 0, "pas de nouvelle requête dans la journée");
  });
});

describe("Rattachement à un wallet", () => {
  test("les soldes importés sans wallet sont rattachés et se comparent au solde on-chain", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    await app.addTransaction({ walletId: null, timestamp: "2025-11-02T00:00:00.000Z", type: "DEPOSIT", asset: "atom", quantity: "15068", costBasisOverride: "69289.21", currency: "EUR" });
    await app.addTransaction({ walletId: null, timestamp: "2025-11-02T00:00:00.000Z", type: "DEPOSIT", asset: "link", quantity: "44.22", costBasisOverride: "998.93", currency: "EUR" });
    assert.equal(await app.assignToWallet("w1", ["atom"]), 1);
    const p = (await app.dashboard()).report.positions;
    assert.equal(p.find((x) => x.asset === "atom")!.byWallet[0]!.walletId, "w1");
    assert.equal(p.find((x) => x.asset === "link")!.byWallet[0]!.walletId, "__unassigned__");
  });
});

describe("Noms jamais illisibles", () => {
  test("ancien nom technique « FACTORY/… » réduit à sa dernière partie ; plus de « ? » anonyme", () => {
    assert.deepEqual(simplifyTokenName(A("factory/osmo1q77cw0mmlluxu0wr29fcdd0tdnh78gzhkvhe4n6ulal9qvrtu43qtd0nh8/ninedollers", "FACTORY/OSMO1Q77CW0MMLLUXU0WR29FCDD0TDNH78GZHKVHE4N6ULAL9QVRTU43QTD0NH8/NINEDOLLERS")), { symbol: "NINEDOLLERS", name: "Ninedollers (non officiel)" });
    assert.equal(simplifyTokenName(A("unknown:ibc/27394FB092D2ECCD56123C74F36E4C1F926001CEADA9CA97EA622B25F41E5EB2", "?")).symbol, "IBC·27394F");
  });
});

describe("Logos automatiques pour tout nouveau token", () => {
  test("AKT détenu seulement on-chain (aucune transaction) : logo officiel trouvé tout de suite, sans attendre 24 h", async () => {
    const calls: string[] = [];
    const app = new PortfolioApp({
      repos: createRepositories(memoryDb()),
      fetchFn: async (url) => {
        calls.push(url);
        if (url.includes("/coins/markets")) return new Response(JSON.stringify([]));
        if (url.endsWith("/akash/assetlist.json")) return new Response(JSON.stringify({ assets: [{ base: "uakt", logo_URIs: { png: "https://raw.githubusercontent.com/cosmos/chain-registry/master/akash/images/akt.png" } }] }));
        return new Response("", { status: 404 });
      },
      now: () => Date.parse("2026-10-05T12:00:00Z"),
      priceProviders: () => [],
    });
    const { convertPrefix } = await import("../src/blockchain/cosmos/bech32");
    const w = await app.addWallet({ name: "Akash", network: "akash", address: convertPrefix("cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu", "akash")! });
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "akt", liquid: "120", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    assert.equal(await app.refreshLogos(), 1);
    assert.match((await app.tokenInfo()).akt!.logo!, /akash\/images\/akt\.png/);
    // un token arrivé ensuite est traité immédiatement, sans attendre la journée suivante
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "akt", liquid: "120", staked: "0", unbonding: "0", pending_rewards: "0" }, { asset_id: "tia", liquid: "3", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    const before = calls.length;
    await app.refreshLogos();
    assert.ok(calls.slice(before).some((u) => u.includes("celestia/assetlist.json")), "registre de Celestia consulté pour le nouveau TIA");
  });
});
