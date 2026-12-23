/** Relecture de l'ancien historique refusée par l'archive (HTTP 403) : dite comme un échec, reproposée, sans perdre le point de reprise. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { resetCircuitBreaker, setRetryDelayScale } from "../src/blockchain/common/connector";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const j = (o: unknown) => new Response(JSON.stringify(o));
const fetchFn = async (url: string) => {
  const u = new URL(url);
  if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: "30000000", time: new Date().toISOString(), chain_id: "cosmoshub-4" } } });
  if (u.pathname === "/cosmos/tx/v1beta1/txs") return new Response("forbidden", { status: 403 });
  if (/bank\/v1beta1\/balances/.test(u.pathname)) return j({ balances: [{ denom: "uatom", amount: "5000000" }], pagination: {} });
  if (/staking|distribution/.test(u.pathname)) return j({ delegation_responses: [], unbonding_responses: [], rewards: [], total: [], pagination: {} });
  return new Response("", { status: 404 });
};
test("archive qui refuse : échec affiché, relecture reproposée, point de reprise et opérations gardés", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Exemple", network: "cosmoshub", address: ADDR });
  await app.repos.wallets.markSynced(w.id, "29000000");
  await app.repos.transactions.insertMany([{ id: "t1", walletId: w.id, timestamp: "2025-01-10T00:00:00Z", currency: "EUR", source: "sync:cosmoshub", status: "OK", type: "TRANSFER_IN", asset: "atom", quantity: "5", externalId: "h1:0", txHash: "H1" }]);
  const [r] = await app.syncAll(undefined, undefined, [w.id], { archiveOnly: true });
  assert.equal(r!.ok, false); assert.match(r!.message, /historique non lu/); assert.doesNotMatch(r!.message, /cosmos1|txs\?query/, "message lisible, sans adresse");
  assert.equal((await app.repos.wallets.get(w.id))!.syncCursor, "29000000", "point de reprise gardé");
  assert.deepEqual(await app.pendingRereads(), [w.id], "relecture toujours proposée");
  assert.equal((await app.repos.transactions.all()).filter((t) => t.id === "t1").length, 1);
  assert.equal((await app.syncStatus(w.id))!.ok, false);
});
