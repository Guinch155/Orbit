/** Première lecture par étapes enregistrées, et archive en panne (transactions inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import "./helpers";

const ADDR = bech32Encode("cosmos", new Uint8Array(20).fill(5)), FROM = bech32Encode("cosmos", new Uint8Array(20).fill(6));
const HEAD = 30_000_000, NOW = Date.parse("2026-12-22T12:00:00Z");
const txAt = (h: number) => ({ height: String(h), txhash: `TX${h}`, code: 0, timestamp: new Date(NOW - (HEAD - h) * 6000).toISOString(), logs: [],
  tx: { body: { messages: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: FROM, to_address: ADDR, amount: [{ denom: "uatom", amount: "1000000" }] }], memo: "" }, auth_info: { fee: { amount: [] } } },
  events: [{ type: "coin_received", attributes: [{ key: "receiver", value: ADDR }, { key: "amount", value: "1000000uatom" }] }, { type: "transfer", attributes: [{ key: "recipient", value: ADDR }, { key: "sender", value: FROM }, { key: "amount", value: "1000000uatom" }] }] });
const heights = [29_999_000, 26_000_000, 20_000_000, 12_000_000, 5_000_000, 1_000_000];
const world = (opts: { archiveDown?: boolean; onDeep?: (hi: number) => void; hosts?: string[] } = {}) => async (url: string) => {
  const u = new URL(url), j = (v: unknown) => new Response(JSON.stringify(v));
  if (u.host === "raw.githubusercontent.com") return j({ apis: { rest: [] } });
  const archive = /citizenweb3|ccvalidators/.test(u.host);
  if (archive && opts.archiveDown) return new Response("", { status: 503 });
  if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: String(HEAD) } } });
  if (u.pathname === "/cosmos/tx/v1beta1/txs") {
    const q = u.searchParams.get("query") ?? "";
    if (!q.includes("recipient")) return j({ tx_responses: [] });
    const lo = Number(q.match(/height>=(\d+)/)?.[1] ?? 1), hi = Number(q.match(/height<=(\d+)/)?.[1] ?? HEAD);
    if (q.includes("height>=")) { opts.hosts?.push(u.host); opts.onDeep?.(hi); }
    const asc = u.searchParams.get("order_by") === "1";
    const rows = heights.filter((h) => h >= lo && h <= hi && (archive || h > HEAD - 1_500_000)).sort((a, b) => (asc ? a - b : b - a)).map(txAt);
    return j({ tx_responses: rows.slice(0, Number(u.searchParams.get("limit") ?? 100)) });
  }
  if (u.pathname.includes("/bank/")) return j({ balances: [] });
  if (u.pathname.includes("/staking/")) return j({ delegation_responses: [], unbonding_responses: [] });
  return new Response("", { status: 404 });
};
const make = (f: unknown) => { const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: f as never, priceProviders: () => [], now: () => NOW }); app.deepStageMs = 300; return app; };
const read = async (app: PortfolioApp) => [...new Set((await app.repos.transactions.all()).map((t) => t.txHash))].map((h) => Number(h!.slice(2))).sort((a, b) => b - a);

test("fermeture pendant la première lecture : les étapes déjà lues sont gardées, la suite reprend sans doublon", async () => {
  const stop = new AbortController();
  const opts = { onDeep: (hi: number) => { if (hi < 13_000_000) stop.abort(); } };
  const app = make(world(opts));
  const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
  await assert.rejects(app.syncWallet(w.id, undefined, stop.signal, { finalize: false }));
  const kept = await read(app);
  assert.ok(kept.includes(29_999_000) && kept.includes(20_000_000), `gardées : ${kept}`);
  assert.ok(Number(((await app.settings())[`deep_from:${w.id}`] ?? "").split("|")[0]) > 0, "la suite est notée « à lire »");
  opts.onDeep = () => {};
  for (let n = 0; n < 12 && ((await app.settings())[`deep_from:${w.id}`] ?? ""); n++) await app.syncWallet(w.id, undefined, undefined, { finalize: false });
  assert.deepEqual(await read(app), heights);
  assert.equal((await app.repos.transactions.all()).length, heights.length, "aucun doublon");
});

test("première lecture non interrompue : tout l'historique en une seule synchro", async () => {
  const app = make(world());
  const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
  const r = await app.syncWallet(w.id, undefined, undefined, { finalize: false });
  assert.deepEqual(await read(app), heights);
  assert.equal(r.inserted, heights.length);
});

test("archives en panne : les nouveautés sont quand même lues sur un serveur ordinaire, l'ancien historique reste « à lire »", async () => {
  const app = make(world({ archiveDown: true }));
  const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
  await app.syncWallet(w.id, undefined, undefined, { finalize: false });
  assert.deepEqual(await read(app), [29_999_000]);
  assert.ok((await app.settings())[`deep_from:${w.id}`]);
  // archive toujours en panne (et écartée 24 h) à la synchro suivante : jamais cru complet pour autant
  await app.syncWallet(w.id, undefined, undefined, { finalize: false });
  assert.ok((await app.settings())[`deep_from:${w.id}`], "toujours « à lire »");
});
