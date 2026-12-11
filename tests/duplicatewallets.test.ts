import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });

describe("Wallets en double", () => {
  test("deux wallets d'import « Binance » identiques : signalés, régularisés sans rien perdre", async () => {
    const app = mk();
    const a = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    const b = await app.addWallet({ name: "binance", network: "manual", address: "" });
    const rows = (w: string, extra: string[]) => [...["1", "2", "3", "4"], ...extra].map((k, i) => ({ ...tx("BUY", "atom", String(10 + i), { walletId: w, fiatValue: "30", timestamp: `2024-0${(i % 8) + 1}-01T00:00:00.000Z` }), source: "import:binance", externalId: `${w === a.id ? "A" : "B"}-${k}`, txHash: `HASH${k}` }));
    await app.repos.transactions.insertMany([...rows(a.id, []), ...rows(b.id, ["5"])]);
    (app as unknown as { changed(): void }).changed();
    const d = await app.findDuplicateWallets();
    assert.equal(d.length, 1);
    assert.equal(d[0]!.shared, 4, "4 transactions en commun");
    await app.resolveDuplicateWallet(d[0]!.dup.id, d[0]!.keep.id);
    const ws = (await app.repos.wallets.all()).filter((w) => /binance/i.test(w.name));
    assert.equal(ws.length, 1, "un seul wallet Binance");
    const left = (await app.activeTransactions()).filter((t) => t.walletId === ws[0]!.id);
    assert.equal(new Set(left.map((t) => t.txHash)).size, 5, "les 5 transactions distinctes, aucune perdue ni en double");
    assert.equal(left.length, 5);
    assert.equal((await app.findDuplicateWallets()).length, 0, "plus rien à signaler");
  });

  test("deux vraies adresses qui échangent entre elles : PAS un doublon", async () => {
    const app = mk();
    const g = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const l = await app.addWallet({ name: "Ledger", network: "cosmoshub", address: "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz" });
    const rows = [];
    for (let i = 0; i < 20; i++) rows.push({ ...tx("STAKING_REWARD", "atom", "1", { walletId: g.id, timestamp: new Date(Date.UTC(2025, 0, i + 1)).toISOString() }), source: "sync:cosmoshub", externalId: `g${i}`, txHash: `G${i}` });
    for (let i = 0; i < 20; i++) rows.push({ ...tx("STAKING_REWARD", "atom", "1", { walletId: l.id, timestamp: new Date(Date.UTC(2025, 1, i + 1)).toISOString() }), source: "sync:cosmoshub", externalId: `l${i}`, txHash: `L${i}` });
    rows.push({ ...tx("INTERNAL_TRANSFER", "atom", "50", { walletId: g.id, counterWalletId: l.id }), source: "sync:cosmoshub", externalId: "t1", txHash: "T1" });
    await app.repos.transactions.insertMany(rows);
    (app as unknown as { changed(): void }).changed();
    assert.equal((await app.findDuplicateWallets()).length, 0);
  });
});
