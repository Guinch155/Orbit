import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import "./helpers";

test("synchro : les wallets où tu as le plus d'argent passent en premier", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
  const now = new Date().toISOString();
  const W = (id: string, network: string) => app.repos.wallets.insert({ id, name: id, network, address: network === "osmosis" ? "osmo1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts" : network === "celestia" ? "celestia1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts" : "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await W("petit", "osmosis"); await W("gros", "cosmoshub"); await W("moyen", "celestia");
  await app.repos.balances.replaceForWallet("petit", [{ asset_id: "osmosis", liquid: "10", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.balances.replaceForWallet("gros", [{ asset_id: "cosmos", liquid: "0", staked: "10000", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.balances.replaceForWallet("moyen", [{ asset_id: "celestia", liquid: "500", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.prices.save([
    { asset_id: "osmosis", timestamp: now, price: "0.1", currency: "EUR", source: "t" },
    { asset_id: "cosmos", timestamp: now, price: "1.5", currency: "EUR", source: "t" },
    { asset_id: "celestia", timestamp: now, price: "0.5", currency: "EUR", source: "t" },
  ]);
  const order: string[] = [];
  await app.syncAll();
  const ids = app.progress.wallets.map((w) => w.id);
  assert.deepEqual(ids.filter((x) => x !== "__final"), ["gros", "moyen", "petit"]);
});

test("quatre premières lectures bloquées laissent un créneau pour une mise à jour demandée ensuite", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const first = Array.from({ length: 5 }, (_, i) => `initial-${i}`);
  const ts = "2001-01-01T00:00:00Z";
  for (const id of [...first, "update"]) await app.repos.wallets.insert({
    id, name: id, network: "cosmoshub", address: `cosmos1-fictif-${id}`, isOwned: true, createdAt: ts,
    lastSync: id === "update" ? ts : null, syncCursor: id === "update" ? "100" : null,
  });
  const started = new Set<string>();
  app.syncWallet = async (id, _progress, signal) => {
    started.add(id);
    if (id !== "update") await new Promise<void>(resolve => signal?.addEventListener("abort", () => resolve(), { once: true }));
    return { inserted: 0, skipped: 0, unpriced: 0, unknownDenoms: [], historyError: undefined, partialError: undefined, ignoredSpam: 0, rescued: undefined };
  };
  const run = app.syncAll(undefined, undefined, first);
  const wait = async (predicate: () => boolean) => {
    for (let n = 0; n < 100 && !predicate(); n++) await new Promise(r => setTimeout(r, 10));
    assert.ok(predicate());
  };
  try {
    await wait(() => started.size >= 4);
    assert.equal(started.size, 4);
    assert.equal(await app.syncOne("update"), "queued");
    await wait(() => started.has("update"));
  } finally { app.stopSync(); await run; }
});
