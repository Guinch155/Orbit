import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

describe("Synchronisation : jamais deux à la fois", () => {
  test("deux demandes simultanées → une seule synchro réelle", async () => {
    let calls = 0;
    const fetchFn = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return new Response("", { status: 503 }); };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    // un wallet avec un solde (sinon, vide et déjà vérifié, il serait sauté par la 2e synchro)
    await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "1", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    const p1 = app.syncAll(); const p2 = app.syncAll();
    assert.ok(app.isSyncing());
    const [a, b] = await Promise.all([p1, p2]);
    assert.equal(a, b, "le second appel reçoit le résultat du premier");
    const once = calls;
    calls = 0;
    await app.syncAll();
    assert.ok(once <= calls * 1.5 + 2, `pas de double synchro (${once} requêtes vs ${calls} pour une seule)`);
    assert.ok(!app.isSyncing());
  });
});
