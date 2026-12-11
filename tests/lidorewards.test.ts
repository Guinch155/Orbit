import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const ME = "0x5a4f17291f5ec57ecdb6033ab595c60614520e41";
const word = (n: bigint) => n.toString(16).padStart(64, "0");
// rebase : croissance exacte de 1,0001 (éther/parts avant 1, après 1,0001)
const rebase = (ts: number, block: number) => ({ timeStamp: "0x" + ts.toString(16), blockNumber: "0x" + block.toString(16), data: "0x" + word(86400n) + word(10n ** 18n) + word(10n ** 18n) + word(10n ** 18n) + word(10001n * 10n ** 14n) + word(0n), topics: [] });
const day = (iso: string) => Math.floor(Date.parse(iso) / 1000);

test("stETH : rewards Lido datés, mois par mois, d'après le solde × chaque rebase", async () => {
  const logs = [rebase(day("2025-03-01T12:00:00Z"), 100), rebase(day("2025-03-20T12:00:00Z"), 101), rebase(day("2025-04-02T12:00:00Z"), 102)];
  const fetchFn = async (url: string) => (url.includes("module=logs") ? new Response(JSON.stringify({ status: "1", message: "OK", result: logs })) : new Response("", { status: 503 }));
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, now: () => Date.parse("2025-04-10T00:00:00Z"), priceProviders: () => [] });
  const w = await app.addWallet({ name: "Ledger", network: "ethereum", address: ME });
  // 10 stETH reçus le 10 mars : le rebase du 1er mars ne compte pas
  await app.repos.transactions.insertMany([{ id: "t1", walletId: w.id, timestamp: "2025-03-10T00:00:00Z", currency: "EUR", source: "sync:ethereum", status: "OK", type: "TRANSFER_IN", asset: "steth", quantity: "10" }]);
  await app.syncLidoRewards();
  const r = (await app.repos.transactions.all()).filter((t) => t.source === "lido:rebase").sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  assert.deepEqual(r.map((t) => [t.id.slice(-7), t.type, t.quantity]), [["2025-03", "STAKING_REWARD", "0.001"], ["2025-04", "STAKING_REWARD", "0.0010001"]]);
  // relancé : rien en double
  await app.syncLidoRewards();
  assert.equal((await app.repos.transactions.all()).filter((t) => t.source === "lido:rebase").length, 2);
});
