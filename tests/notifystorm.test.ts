import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

describe("Pas de tempête de rafraîchissements (page figée)", () => {
  test("rapprochements de 200 échanges hors synchro : l'écran n'est prévenu que quelques fois", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const a = await app.addWallet({ name: "Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp" });
    const b = await app.addWallet({ name: "Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const rows = [];
    for (let i = 0; i < 200; i++) {
      const t = Date.parse("2025-01-01T00:00:00Z") + i * 86400000;
      rows.push({ ...tx("TRANSFER_OUT", "osmo", "100", { walletId: a.id, fiatValue: "60", timestamp: new Date(t).toISOString() }), source: "sync:osmosis", externalId: "o" + i, txHash: "O" + i });
      rows.push({ ...tx("TRANSFER_IN", "atom", "10", { walletId: b.id, fiatValue: "61", timestamp: new Date(t + 120000).toISOString() }), source: "sync:cosmoshub", externalId: "i" + i, txHash: "I" + i });
    }
    await app.repos.transactions.insertMany(rows);
    let notes = 0;
    app.subscribe(() => notes++);
    const t0 = Date.now();
    await app.rebuildReconciliation();
    await new Promise((r) => setTimeout(r, 400));
    const swaps = (await app.activeTransactions()).filter((t) => t.type === "SWAP").length;
    assert.equal(swaps, 200, "les 200 échanges sont bien reconnus");
    assert.ok(notes <= Math.ceil((Date.now() - t0) / 300) + 2, `rafraîchissements regroupés (${notes} pour ${Date.now() - t0} ms)`);
  });
});
