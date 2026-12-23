/** Archives en panne : la relecture prend ce que les serveurs ordinaires gardent encore, sans rien effacer ni doubler. Données INVENTÉES. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp, missingOperations } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { ARCHIVE_REST } from "../src/blockchain/cosmos/chains";
import { resetCircuitBreaker, setRetryDelayScale } from "../src/blockchain/common/connector";
import type { Transaction } from "../src/domain/types";

const ME = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", VAL = "cosmosvaloper1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const HEAD = 30_000_000, KEPT = 26_000_000; // sous KEPT, les serveurs ordinaires répondent « rien »
const j = (o: unknown) => new Response(JSON.stringify(o));
const ev = (type: string, attrs: Record<string, string>) => ({ type, attributes: Object.entries(attrs).map(([key, value]) => ({ key, value })) });
const compound = (h: number, hash: string, q: string) => ({ height: String(h), txhash: hash.repeat(64), code: 0, timestamp: new Date(Date.now() - (HEAD - h) * 6000).toISOString(),
  tx: { body: { messages: [{ "@type": "/cosmos.staking.v1beta1.MsgDelegate", delegator_address: ME, validator_address: VAL, amount: { denom: "uatom", amount: q } }] }, auth_info: { fee: { amount: [] } } },
  events: [ev("coin_received", { receiver: ME, amount: `${q}uatom` }), ev("withdraw_rewards", { amount: `${q}uatom`, delegator: ME, validator: VAL }), ev("coin_spent", { spender: ME, amount: `${q}uatom` })] });
const CHAIN = [compound(29_990_000, "A", "1000000"), compound(28_000_000, "B", "2000000"), compound(27_000_000, "C", "3000000"), compound(20_000_000, "D", "4000000")];
const archives = new Set((ARCHIVE_REST.cosmoshub ?? []).map((b) => new URL(b).host));
const server = (kept: number) => async (url: string) => {
  const u = new URL(url);
  if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: String(HEAD), time: new Date().toISOString(), chain_id: "cosmoshub-4" } } });
  if (u.pathname === "/cosmos/tx/v1beta1/txs") {
    if (archives.has(u.host)) return new Response("forbidden", { status: 403 });
    const q = u.searchParams.get("query") ?? "", lo = Number(/height>=(\d+)/.exec(q)?.[1] ?? 0), hi = Number(/height<=(\d+)/.exec(q)?.[1] ?? HEAD);
    return j({ tx_responses: q.startsWith("message.sender") ? CHAIN.filter((t) => Number(t.height) >= Math.max(lo, kept) && Number(t.height) <= hi) : [] });
  }
  if (/bank\/v1beta1\/balances/.test(u.pathname)) return j({ balances: [{ denom: "uatom", amount: "5000000" }], pagination: {} });
  if (/staking|distribution/.test(u.pathname)) return j({ delegation_responses: [], unbonding_responses: [], rewards: [], total: [], pagination: {} });
  return new Response("", { status: 404 });
};
const setup = async (kept: number) => {
  setRetryDelayScale(0); resetCircuitBreaker();
  const repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, fetchFn: server(kept) as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Exemple", network: "cosmoshub", address: ME });
  await repos.wallets.markSynced(w.id, String(HEAD - 1000));
  const base = { walletId: w.id, currency: "EUR", source: "sync:cosmoshub", status: "OK", asset: "atom" } as const;
  await repos.transactions.insertMany([
    { ...base, id: "vieux", externalId: "vieux:0", txHash: "E".repeat(64), timestamp: "2024-01-10T00:00:00Z", type: "TRANSFER_IN", quantity: "9" },
    // déjà connue en entier
    { ...base, id: "b0", externalId: `${"B".repeat(64)}:${w.id}:0`, txHash: "B".repeat(64), timestamp: CHAIN[1]!.timestamp, type: "STAKING_REWARD", quantity: "2" },
    { ...base, id: "b1", externalId: `${"B".repeat(64)}:${w.id}:1`, txHash: "B".repeat(64), timestamp: CHAIN[1]!.timestamp, type: "DELEGATE", quantity: "2" },
  ] as Transaction[]);
  return { app, repos, w };
};
const rewards = async (app: PortfolioApp) => (await app.allTransactions()).filter((t) => t.type === "STAKING_REWARD").map((t) => Number(t.quantity)).sort();

test("archives en panne : ce que les serveurs ordinaires gardent est ajouté, une seule fois, et le reste reste à lire", async () => {
  const { app, repos, w } = await setup(KEPT);
  for (let i = 0; i < 2; i++) {
    const [r] = await app.syncAll(undefined, undefined, [w.id], { archiveOnly: true });
    assert.deepEqual(await rewards(app), [1, 2, 3], `passage ${i + 1} : ni manque ni doublon`);
    if (!r!.ok) assert.doesNotMatch(r!.message, /cosmos1|txs\?query/);
    assert.ok((await repos.transactions.all()).some((t) => t.id === "vieux"), "opération ancienne gardée");
  }
  const st = await app.settings();
  assert.ok((await app.pendingRereads()).includes(w.id) || Number((st[`deep_from:${w.id}`] ?? "").split("|")[0]) > 0, "l'ancien historique reste noté à lire");
});

test("serveurs ordinaires vides : rien n'est effacé, rien ne passe pour complet", async () => {
  const { app, repos, w } = await setup(HEAD + 1);
  await app.syncAll(undefined, undefined, [w.id], { archiveOnly: true });
  assert.ok((await repos.transactions.all()).some((t) => t.id === "vieux"));
  assert.ok((await rewards(app)).includes(2), "opération connue gardée même si un serveur élagué ne la donne plus");
  const st = await app.settings();
  assert.ok((await app.pendingRereads()).includes(w.id) || Number((st[`deep_from:${w.id}`] ?? "").split("|")[0]) > 0);
});

test("transaction connue : seul le début perdu est ajouté, jamais une autre lecture", () => {
  const t = (n: number, type: string, hash = "H", source = "sync:cosmoshub") => ({ id: `${hash}${n}`, externalId: `${hash}:w:${n}`, txHash: hash, source, type }) as Transaction;
  const read = [t(0, "STAKING_REWARD"), t(1, "DELEGATE"), t(2, "TRANSFER_IN"), t(3, "FEE")];
  assert.deepEqual(missingOperations(read, [t(2, "TRANSFER_IN")]).map((x) => x.id), ["H0", "H1"]);
  assert.deepEqual(missingOperations(read, [t(0, "SWAP")]), []);
  assert.deepEqual(missingOperations(read, [t(5, "BUY", "H", "import:x")]), []);
  assert.equal(missingOperations(read, [t(0, "SWAP", "AUTRE")]).length, 4);
});
