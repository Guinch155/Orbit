import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { createMemoryRepositories } from "../src/database/memory";
import { tx } from "./helpers";

for (const [label, repos] of [["base SQLite (app installée)", () => createRepositories(memoryDb())], ["navigateur", () => createMemoryRepositories()]] as const) {
  describe(`Supprimer définitivement un wallet — ${label}`, () => {
    test("le wallet, ses transactions et ses soldes disparaissent ; les autres wallets restent intacts", async () => {
      const app = new PortfolioApp({ repos: repos() as never, fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
      const a = await app.addWallet({ name: "Ledger", network: "cosmoshub", address: "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz" });
      const b = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
      await app.repos.transactions.insertMany([
        { ...tx("STAKING_REWARD", "atom", "1", { walletId: a.id }), source: "sync:cosmoshub", externalId: "a1" },
        { ...tx("BUY", "atom", "10", { walletId: a.id, fiatValue: "20" }), source: "import:binance", externalId: "a2" },
        { ...tx("INTERNAL_TRANSFER", "atom", "5", { walletId: b.id, counterWalletId: a.id }), source: "sync:cosmoshub", externalId: "b1" },
        { ...tx("STAKING_REWARD", "atom", "2", { walletId: b.id }), source: "sync:cosmoshub", externalId: "b2" },
      ]);
      await app.repos.balances.replaceForWallet(a.id, [{ asset_id: "atom", liquid: "0", staked: "6236", unbonding: "0", pending_rewards: "12" }]);
      (app as unknown as { changed(): void }).changed();
      assert.deepEqual(await app.walletFootprint(a.id), { synced: 1, imported: 1, manual: 0 });
      await app.deleteWallet(a.id);
      assert.ok(!(await app.repos.wallets.findByAddress("cosmoshub", "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz")), "wallet effacé (pas seulement archivé)");
      const left = await app.transactions();
      assert.ok(!left.some((t) => t.walletId === a.id), "ses transactions effacées");
      assert.equal(left.filter((t) => t.walletId === b.id).length, 2, "celles de l'autre wallet intactes");
      assert.equal(left.find((t) => t.externalId === "b1")!.counterWalletId ?? null, null, "le transfert vers lui reste, sans lien");
      assert.ok(!(await app.repos.balances.all()).some((r) => r.wallet_id === a.id), "ses soldes effacés");
      // rajouter l'adresse repart de zéro (aucun historique fantôme)
      const again = await app.addWallet({ name: "Ledger", network: "cosmoshub", address: "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz" });
      assert.equal((await app.transactions()).filter((t) => t.walletId === again.id).length, 0);
    });
  });
}
