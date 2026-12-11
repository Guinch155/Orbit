import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { computePortfolio } from "../src/core/index";
import { tx, day, eqDec, prices } from "./helpers";

describe("Base SQLite", () => {
  test("migrations appliquées, actifs de base présents", async () => {
    const db = memoryDb();
    const repos = createRepositories(db);
    const assets = await repos.assets.all();
    assert.ok(assets.find((a) => a.id === "atom" && a.coingeckoId === "cosmos"));
    const s = await repos.settings.all();
    assert.equal(s.currency, "EUR");
    assert.equal(s.cost_basis_method, "AVERAGE_COST");
  });

  test("aller-retour des transactions sans perte de précision", async () => {
    const repos = createRepositories(memoryDb());
    await repos.wallets.insert({ id: "w9", name: "Main", network: "cosmoshub", address: "cosmos1abc", isOwned: true, createdAt: day(0), lastSync: null, syncCursor: null });
    const txs = [
      tx("BUY", "atom", "4000", { fiatValue: "20000.000000000000000001", timestamp: day(0) }),
      tx("STAKING_REWARD", "atom", "300", { fiatValue: "1200", timestamp: day(1), txHash: "ABC" }),
    ];
    assert.equal(await repos.transactions.insertMany(txs), 2);
    const back = await repos.transactions.all();
    assert.equal(back[0]!.fiatValue, "20000.000000000000000001");
    const r = computePortfolio(back, prices({ atom: 4 }));
    eqDec(r.positions[0]!.quantity, 4300);
  });

  test("sync idempotente : même source + external_id jamais dupliqués ni écrasés", async () => {
    const repos = createRepositories(memoryDb());
    const a = tx("STAKING_REWARD", "atom", 1, { source: "sync:cosmoshub", externalId: "HASH:0", fiatValue: "4" });
    await repos.transactions.insertMany([a]);
    const b = { ...tx("STAKING_REWARD", "atom", 999, { source: "sync:cosmoshub", externalId: "HASH:0" }) };
    assert.equal(await repos.transactions.insertMany([b]), 0);
    const all = await repos.transactions.all();
    assert.equal(all.length, 1);
    assert.equal(all[0]!.quantity, "1");
  });

  test("filtres, pagination, annulation d'import", async () => {
    const repos = createRepositories(memoryDb());
    await repos.imports.create("b1", "perso.xlsx", 3, {});
    await repos.transactions.insertMany([
      tx("BUY", "atom", 1, { timestamp: day(0), importBatchId: "b1", fiatValue: "5" }),
      tx("BUY", "btc", 1, { timestamp: day(1), importBatchId: "b1", fiatValue: "5" }),
      tx("STAKING_REWARD", "atom", 1, { timestamp: day(2), status: "NEEDS_REVIEW" }),
    ]);
    const p = await repos.transactions.page({ asset: "atom", limit: 10 });
    assert.equal(p.total, 2);
    assert.equal(p.rows[0]!.type, "STAKING_REWARD"); // tri décroissant
    assert.equal(await repos.transactions.needsReviewCount(), 1);
    assert.equal((await repos.transactions.page({ types: ["BUY"] })).total, 2);
    assert.equal(await repos.transactions.softDeleteBatch("b1"), 2);
    assert.equal((await repos.transactions.all()).length, 1);
  });

  test("insertion de 5 000 transactions par lots", async () => {
    const repos = createRepositories(memoryDb());
    const many = Array.from({ length: 5000 }, (_, i) => tx("STAKING_REWARD", "atom", "0.1", { timestamp: day(i % 365), fiatValue: "0.4" }));
    const t0 = performance.now();
    assert.equal(await repos.transactions.insertMany(many), 5000);
    const back = await repos.transactions.all();
    assert.equal(back.length, 5000);
    assert.ok(performance.now() - t0 < 5000);
  });

  test("prix : plus proche dans une fenêtre", async () => {
    const repos = createRepositories(memoryDb());
    await repos.prices.save([
      { asset_id: "atom", timestamp: "2026-10-01T00:00:00.000Z", price: "4.1", currency: "EUR", source: "coingecko" },
      { asset_id: "atom", timestamp: "2026-10-02T00:00:00.000Z", price: "4.3", currency: "EUR", source: "coingecko" },
    ]);
    const n = await repos.prices.nearest("atom", "EUR", "2026-10-01T20:00:00.000Z", 86400000);
    assert.equal(n?.price, "4.3");
    assert.equal((await repos.prices.latest("atom", "EUR"))?.price, "4.3");
  });
});
