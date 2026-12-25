/** Bittensor : solde, staking et sous-réseaux. Adresse d'exemple publique de Substrate (« Alice »), montants INVENTÉS. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BittensorConnector, bittensorKey, blake2b, readPrices, readStakes } from "../src/blockchain/bittensor/connector";
import { createMemoryRepositories } from "../src/database/memory";
import { Dec } from "../src/core/index";
import { PortfolioApp, detectNetwork } from "../src/services/app";

const ME = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY", KEY = "d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d", VAL = "11".repeat(32);
const le = (n: bigint | number, size: number) => { let x = BigInt(n), o = ""; for (let i = 0; i < size; i++) { o += Number(x & 255n).toString(16).padStart(2, "0"); x >>= 8n; } return o; };
const compact = (v: bigint | number) => { const n = BigInt(v); if (n < 64n) return le(n << 2n, 1); if (n < 16384n) return le((n << 2n) | 1n, 2); if (n < 1n << 30n) return le((n << 2n) | 2n, 4); let s = 4; while (n >> BigInt(8 * s)) s++; return le(BigInt((s - 4) << 2) | 3n, 1) + le(n, s); };
const TAO = 1_000_000_000n;
const stake = (netuid: number, q: bigint, who = KEY) => VAL + who + compact(netuid) + compact(q) + compact(0) + compact(12345) + compact(0) + compact(0) + "01";
const stakes = (...l: string[]) => "0x" + compact(l.length) + l.join("");
const account = (free: bigint, reserved = 0n) => "0x" + le(5, 4) + le(0, 4) + le(1, 4) + le(0, 4) + le(free, 8) + le(reserved, 8) + le(0, 8) + le(0, 16);
const prices = (...l: [number, bigint][]) => "0x" + compact(l.length) + l.map(([n, p]) => le(n, 2) + le(p, 8)).join("");

const node = (o: { account?: string | null; stakes?: string; prices?: string; down?: RegExp } = {}) => {
  const seen: { url: string; method: string; params: unknown[] }[] = [];
  const fetchFn = async (url: string, rq?: RequestInit) => {
    if (!rq?.body) return new Response("", { status: 503 });
    const b = JSON.parse(String(rq.body)); seen.push({ url, method: b.method, params: b.params });
    if (o.down?.test(url)) return new Response("", { status: 429 });
    const ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (b.method === "chain_getFinalizedHead") return ok("0xbloc");
    if (b.method === "chain_getHeader") return ok({ number: "0x895440" });
    if (b.method === "state_getStorage") return ok(String(b.params[0]).startsWith("0x26aa") ? (o.account === undefined ? account(2n * TAO) : o.account) : "0x" + compact(6) + Buffer.from("Exempl").toString("hex") + "00");
    if (b.method === "state_call") return ok(String(b.params[0]).startsWith("Stake") ? o.stakes ?? stakes() : o.prices ?? prices([0, TAO]));
    return ok(null);
  };
  return { seen, fetchFn: fetchFn as never };
};
const read = async (o?: Parameters<typeof node>[0]) => (await new BittensorConnector(node(o).fetchFn).getBalances(ME)).map((b) => [b.assetId, b.liquid, b.staked, b.meta?.peg?.rate ?? null]);

test("BLAKE2b : identique à la bibliothèque standard, sur un et plusieurs blocs", () => {
  for (const n of [0, 1, 32, 127, 128, 129, 256, 1000]) { const d = Uint8Array.from({ length: n }, (_, i) => (i * 7) & 255); assert.equal(Buffer.from(blake2b(d, 64)).toString("hex"), createHash("blake2b512").update(d).digest("hex"), String(n)); }
});
test("adresse : clé exacte, faute de frappe et autres réseaux refusés, réseau reconnu tout seul", () => {
  assert.equal(Buffer.from(bittensorKey(ME)!).toString("hex"), KEY);
  assert.equal(bittensorKey(ME.slice(0, -1) + "Z"), null); assert.equal(bittensorKey("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"), null);
  assert.equal(detectNetwork(ME), "bittensor"); assert.equal(detectNetwork("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"), "solana");
});
test("solde libre et réservé, staking TAO, alphas : montants exacts au milliardième", async () => {
  assert.deepEqual(await read({ account: account(1_234_567_891n, 9n), stakes: stakes(stake(0, 5n * TAO + 1n), stake(64, 700n * TAO), stake(64, 1n), stake(300, 3n * 10n ** 18n)), prices: prices([0, TAO], [64, 123_456_789n], [300, 7n]) }), [
    ["tao", "1.2345679", "5.000000001", null], ["tao:sn64", "0", "700.000000001", "0.123456789"], ["tao:sn300", "0", "3000000000", "0.000000007"]]);
});
test("compte jamais utilisé : 0, sans erreur ; alpha sans cours : quantité gardée, aucun prix inventé", async () => {
  assert.deepEqual(await read({ account: null }), [["tao", "0", "0", null]]);
  assert.deepEqual(await read({ stakes: stakes(stake(9, TAO)) }), [["tao", "2", "0", null], ["tao:sn9", "0", "1", null]]);
});
test("format inconnu, réponse coupée ou staking d'un autre : jamais un chiffre faux", async () => {
  const me = bittensorKey(ME)!, one = stakes(stake(0, TAO));
  for (const bad of [one.slice(0, -2), one + "00", stakes(stake(0, TAO, "22".repeat(32))), "0xzz"]) assert.throws(() => readStakes(bad, me));
  assert.throws(() => readPrices(prices([1, 5n]) + "01"));
  await assert.rejects(read({ account: "0x00" }), /injoignables \(format inattendu\)/); await assert.rejects(read({ stakes: one + "00" }), /format inattendu/);
});
test("serveur saturé : le suivant répond ; tout est lu sur le même serveur et au même bloc", async () => {
  const n = node({ down: /opentensor/, stakes: stakes(stake(1, TAO)), prices: prices([1, 5n]) }); await new BittensorConnector(n.fetchFn).getBalances(ME);
  const used = n.seen.filter((x) => !/opentensor/.test(x.url)); assert.equal(new Set(used.map((x) => x.url)).size, 1);
  assert.ok(used.filter((x) => x.method !== "chain_getFinalizedHead").every((x) => x.params.at(-1) === "0xbloc"));
  await assert.rejects(new BittensorConnector(node({ down: /./ }).fetchFn).getBalances(ME), (e: Error) => /HTTP 429/.test(e.message) && !e.message.includes(ME));
});

const mk = (o: Parameters<typeof node>[0]) => {
  const n = node(o), repos = createMemoryRepositories();
  const provider = { id: "p", async current(ids: string[]) { return new Map(ids.filter((i) => i === "bittensor").map((i) => [i, { price: Dec.from("300"), change24h: null, marketCap: null }])); }, async range() { return []; } };
  return { app: new PortfolioApp({ repos, priceProviders: () => [provider], fetchFn: n.fetchFn } as never) as any, repos };
};
const pos = (d: any, id: string) => d.report.positions.find((p: any) => p.asset === id);
test("application : solde affiché dès la synchro ; origine à justifier, aucune récompense supposée", async () => {
  const { app, repos } = mk({ stakes: stakes(stake(0, 3n * TAO), stake(64, 100n * TAO)), prices: prices([0, TAO], [64, 50_000_000n]) });
  const w = await app.addWallet({ name: "TAO", network: "bittensor", address: ME }); await app.syncWallet(w.id);
  const d = await app.dashboard();
  assert.equal(d.global.value.toFixed(2), "3000.00", "(2 + 3) × 300 + 100 × 0,05 × 300"); assert.equal(pos(d, "tao").quantity.toFixed(2), "5.00");
  assert.equal(d.adjustments.filter((t: any) => t.type === "STAKING_REWARD").length, 0); assert.ok(d.adjustments.every((t: any) => /coût manquant/.test(t.notes)));
  assert.equal((await repos.assets.all()).find((a) => a.id === "tao:sn64")!.name, "Exempl · Bittensor SN64");
});
test("application : TAO saisis puis placés dans un sous-réseau : le coût suit, rien ne sort, rien de compté deux fois", async () => {
  const { app } = mk({ account: account(1n * TAO), stakes: stakes(stake(64, 100n * TAO)), prices: prices([0, TAO], [64, 90_000_000n]) });
  const w = await app.addWallet({ name: "TAO", network: "bittensor", address: ME });
  await app.addAccountOperation({ walletId: w.id, timestamp: "2026-11-09T10:00:00.000Z", given: { quantity: "2000", asset: "EUR" }, received: { quantity: "10", asset: "TAO" } });
  await app.syncWallet(w.id); const d = await app.dashboard();
  assert.equal(pos(d, "tao").quantity.toFixed(4), "1.0000"); assert.equal(pos(d, "tao:sn64").quantity.toFixed(4), "100.0000");
  assert.equal(pos(d, "tao").costBasis.toFixed(2), "200.00"); assert.equal(pos(d, "tao:sn64").costBasis.toFixed(2), "1800.00");
  assert.equal(d.global.value.toFixed(2), "3000.00"); assert.equal(d.global.versed.toFixed(2), "2000.00");
});
