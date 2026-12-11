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
