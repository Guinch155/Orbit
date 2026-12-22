import { test } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import type { TxResponse } from "../src/blockchain/cosmos/tx-parser";

const address = "cosmos1adresse-fictive";
const A = "https://archive-a.example", B = "https://archive-b.example", N = "https://ordinary.example";
const json = (v: unknown) => new Response(JSON.stringify(v));
const head = (h: number) => json({ block: { header: { height: String(h) } } });
const row = (h: number, hash: string): TxResponse => ({ height: String(h), txhash: hash, timestamp: "2001-01-01T00:00:00Z", code: 0, events: [], tx: { body: { messages: [] } } });
const covers = (q: string, h: number) => h >= Number(q.match(/tx.height>=(\d+)/)?.[1] ?? 0) && h <= Number(q.match(/tx.height<=(\d+)/)?.[1] ?? Infinity);
const context = { walletId: "fake-wallet", address, currency: "EUR" as const, ownedAddresses: new Map<string, string>() };

test("hauteur reçue supérieure à la hauteur envoyée : curseur commun et non maximum des hashes", async () => {
  let n = 0;
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, async url => {
    const u = new URL(url);
    if (u.pathname.endsWith("/blocks/latest")) return head(++n === 1 ? 80 : 100);
    const q = u.searchParams.get("query") ?? "";
    if (u.pathname.includes("/txs")) return json({ tx_responses: q.includes("recipient") && covers(q, 95) ? [row(95, "FAKE95")] : [] });
    return json({});
  }, undefined, [A]);
  const r = await c.sync({ ...context, cursor: "50" });
  assert.equal(r.historyError, undefined);
  assert.equal(r.cursor, "80");
});

test("serveur en retard : l'archive de secours lit la plage profonde entière", async () => {
  const calls: string[] = [];
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, async url => {
    const u = new URL(url);
    if (u.pathname.endsWith("/blocks/latest")) return head(u.origin === A ? 500_000 : 1_000_000);
    const q = u.searchParams.get("query") ?? "";
    calls.push(u.origin);
    return json({ tx_responses: u.origin === B && q.includes("recipient") && covers(q, 20) ? [row(20, "FAKE20")] : [] });
  }, undefined, [A, B]);
  c.archiveEndpoints = new Set([A, B]);
  c.ordinaryEndpoints = [N];
  const r = await c.fetchTxs(address, 0);
  assert.deepEqual(r.map(t => t.txhash), ["FAKE20"]);
  assert.ok(calls.every(x => x === B));
  assert.equal(c.deepStop, null);
});

test("refus en cours de lecture : la seconde archive remonte au-delà de recentOnly", async () => {
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, async url => {
    const u = new URL(url);
    if (u.pathname.endsWith("/blocks/latest")) return head(5_000_000);
    const q = u.searchParams.get("query") ?? "";
    if (u.origin === A && !covers(q, 4_900_000)) return new Response("", { status: 403 });
    return json({ tx_responses: u.origin === B && covers(q, 30) && q.includes("recipient") ? [row(30, "FAKE30")] : [] });
  }, undefined, [A, B]);
  c.archiveEndpoints = new Set([A, B]);
  const r = await c.fetchTxs(address, 0);
  assert.ok(r.some(t => t.txhash === "FAKE30"));
  assert.equal(c.deepStop, null);
});

test("index invalide : pas de curseur avancé sur une réponse sans tableau", async () => {
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, async url => url.includes("/blocks/latest") ? head(100) : json({}), undefined, [A]);
  const r = await c.sync({ ...context, cursor: "50" });
  assert.equal(r.cursor, "50");
  assert.ok(r.historyError);
});
