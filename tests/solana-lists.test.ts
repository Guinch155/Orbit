/** Solana : listes de comptes refusées par les serveurs publics — rien n'est sauté, rien n'est redemandé pour rien. Adresses et montants INVENTÉS. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaConnector, readCursor, writeCursor } from "../src/blockchain/solana/connector";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";

const ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", OTHER = "7dGTkagoFCpSvzehA8uZq5PzbwNLTFbwoyxhMWSV17zj";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", ATA = "Ata11111111111111111111111111111111111111111", L = 1_000_000_000;
const bal = (amount: string) => [{ accountIndex: 1, mint: USDC, owner: ME, uiTokenAmount: { amount, decimals: 6 } }];
const DETAIL: Record<string, unknown> = {
  // 2 SOL reçus (cite le wallet) ; 70 USDC reçus sur le compte de tokens (ne cite PAS le wallet)
  a1: { slot: 1, blockTime: 1735689600, meta: { fee: 5000, preBalances: [9 * L, 0], postBalances: [7 * L, 2 * L] }, transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ME }], instructions: [] } } },
  t1: { slot: 2, blockTime: 1735776000, meta: { fee: 5000, preBalances: [7 * L, 0], postBalances: [7 * L, 0], preTokenBalances: bal("0"), postTokenBalances: bal("70000000") }, transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ATA }], instructions: [] } } },
  a2: { slot: 3, blockTime: 1735862400, meta: { fee: 5000, preBalances: [9 * L, 2 * L], postBalances: [8 * L, 3 * L] }, transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ME }], instructions: [] } } },
};
const LISTS: Record<string, string[]> = { [ME]: ["a2", "a1"], [ATA]: ["t1"] };
const world = () => {
  const st = { deny: new Set<string>(), denyTimes: Infinity, calls: [] as string[], detail: [] as string[] };
  const fetchFn = async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://lite-api")) return Response.json([{ id: USDC, symbol: "USDC", decimals: 6, isVerified: true, usdPrice: 1 }]);
    const b = JSON.parse(String(init!.body)), ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    st.calls.push(b.method);
    if (st.deny.has(b.method) && st.denyTimes-- > 0) return new Response("", { status: 403 });
    if (b.method === "getBalance") return ok({ value: 3 * L });
    if (b.method === "getEpochInfo") return ok({ epoch: 10, slotIndex: 0, slotsInEpoch: 432000 });
    if (b.method === "getProgramAccounts") return ok([]);
    if (b.method === "getTokenAccountsByOwner") return ok({ value: b.params[1].programId.startsWith("Tokenkeg") ? [{ pubkey: ATA, account: { data: { parsed: { info: { mint: USDC, tokenAmount: { amount: "70000000", decimals: 6 } } } } } }] : [] });
    if (b.method === "getSignaturesForAddress") { const l = LISTS[b.params[0]] ?? [], u = b.params[1].until, slot = u ? (DETAIL[u] as { slot: number }).slot : 0; return ok(l.filter((x) => (DETAIL[x] as { slot: number }).slot > slot).map((signature) => ({ signature, slot: (DETAIL[signature] as { slot: number }).slot, err: null }))); }
    if (b.method === "getTransaction") { st.detail.push(b.params[0]); return ok(DETAIL[b.params[0]]); }
    return ok(null);
  };
  const sync = (cursor: string | null, more = {}) => new SolanaConnector(fetchFn as never, ["rpc-a"]).sync({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR", ...more } as never);
  return { st, sync, fetchFn };
};
const LISTING = ["getProgramAccounts", "getTokenAccountsByOwner"];

test("listes refusées : anciens soldes à garder, raison dite, et la réception de tokens est lue à la synchro suivante", async () => {
  const { st, sync } = world();
  st.deny = new Set(LISTING);
  const r = await sync("a1|A|E9");
  assert.equal(r.balancesIncomplete, true);
  assert.match(r.historyError!, /· tokens à compléter \(accès refusé\)/); // staking : établi d'après l'historique
  assert.deepEqual(r.transactions.map((t) => t.txHash), ["a2"]);
  assert.equal(r.cursor, "a2|A|Ha1|E9|S"); // le repère avance, le trou est retenu
  const again = await sync(r.cursor); // toujours refusées : le point de reprise ne bouge pas
  assert.equal(readCursor(again.cursor).hole, "a1");
  st.deny.clear(); st.detail.length = 0;
  const next = await new Promise<typeof r>((res, rej) => { const w2 = world(); w2.sync(again.cursor).then(res, rej); });
  assert.equal(next.balancesIncomplete, false); assert.equal(next.historyError, undefined);
  assert.deepEqual(next.transactions.map((t) => [t.txHash, t.asset, t.quantity]), [["t1", "usdc", "70"]]);
  assert.equal(readCursor(next.cursor).hole, undefined);
});

test("refus passager : le second essai de la même synchro complète les soldes", async () => {
  const { st, sync } = world();
  st.deny = new Set(["getTokenAccountsByOwner"]); st.denyTimes = 2; // un refus par programme de tokens
  const r = await sync("a1|A|E9");
  assert.equal(r.balancesIncomplete, false);
  assert.ok(r.balances.some((b) => b.assetId === "usdc" && b.liquid === "70"));
  assert.match(r.historyError!, /transactions à relire/); // déclenche l'étape suivante, qui lit ce compte
  const x = await sync(r.cursor, { nextStep: true });
  assert.deepEqual(x.transactions.map((t) => t.txHash), ["t1"]); assert.equal(x.historyError, undefined);
});

test("étapes d'une même synchro : les listes complètes ne sont pas redemandées ; une synchro suivante, si", async () => {
  const { st, sync } = world(), n = () => st.calls.filter((m) => LISTING.includes(m)).length;
  const r = await sync(null); assert.equal(r.historyError, undefined);
  const first = n(); assert.equal(first, 4);
  await sync(r.cursor, { nextStep: true }); assert.equal(n(), first);
  await sync(r.cursor); assert.equal(n(), first * 2);
});

test("méthode interdite : le serveur n'est pas sollicité en boucle", async () => {
  const { st, sync } = world();
  st.deny = new Set(["getProgramAccounts"]);
  const t = Date.now(); await sync("a1|A|E9");
  assert.ok(st.calls.filter((m) => m === "getProgramAccounts").length <= 4); assert.ok(Date.now() - t < 15_000);
});

test("curseur : le point de reprise survit à l'aller-retour, les anciens curseurs restent lus", () => {
  for (const c of ["s5|A|E9", "s5|A|H|E9", "s5|A|Hs2|E9|Xa:b"]) assert.equal(writeCursor(readCursor(c)), c);
  assert.equal(readCursor("s5|A|E9").hole, undefined); assert.equal(readCursor("s5|A|H").hole, null);
});

test("application : comptes relistés une fois depuis le début, sans relire le détail des transactions connues", async () => {
  const { st, fetchFn } = world(), repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn } as never) as any;
  await repos.wallets.insert({ id: "w", name: "w", network: "solana", address: ME, isOwned: true, createdAt: "2025-01-01T00:00:00.000Z", lastSync: null, syncCursor: "a2|A|E9" } as never);
  await repos.settings.set("solana_history_v2", "1"); await repos.settings.set("denom_rules", (PortfolioApp as any).DENOM_RULES);
  await repos.assets.ensure("sol");
  await repos.transactions.insertMany(["a1", "a2"].map((h, i) => ({ id: `sol:${h}:0`, externalId: `${h}:0`, walletId: "w", source: "sync:solana", type: "TRANSFER_IN", asset: "sol", quantity: String(2 - i), currency: "EUR", status: "OK", txHash: h, timestamp: `2025-01-0${1 + 2 * i}T00:00:00.000Z` })) as never);
  assert.equal(await app.solanaHoleOnce(), 1); assert.equal(await app.solanaHoleOnce(), 0);
  const r = await app.syncWallet("w");
  assert.equal(r.inserted, 1); assert.deepEqual(st.detail, ["t1"]);
  assert.ok((await repos.transactions.all()).some((t) => t.txHash === "t1" && t.asset === "usdc"));
  assert.equal((await app.settings())["solana_hole:w"], ""); assert.ok(!(await repos.wallets.get("w"))!.syncCursor!.includes("|H"));
});

const ALCH = "https://solana-mainnet.g.alchemy.com/v2";
/** Serveurs publics qui refusent les listes ; Alchemy répond `alch` à tout. */
const keyed = (alch: () => Response) => {
  const w = world(); w.st.deny = new Set(LISTING);
  const f = async (url: string, init?: RequestInit) => (url === ALCH ? alch() : w.fetchFn(url, init));
  return new SolanaConnector(f as never, [ALCH, "rpc-a"]).sync({ walletId: "w", address: ME, cursor: "a1|A|E9", ownedAddresses: new Map(), currency: "EUR" } as never);
};
test("clé Alchemy sans Solana activé : le message le dit, sans citer le texte du service ; autres raisons distinguées", async () => {
  const say = async (alch: () => Response) => (await keyed(alch)).historyError!;
  const closed = await say(() => new Response('{"error":{"message":"SOLANA_MAINNET is not enabled for this app. Visit https://dashboard.exemple.test/apps/secret"}}', { status: 403 }));
  assert.match(closed, /à compléter \(clé Alchemy sans accès à Solana\)/); assert.doesNotMatch(closed, /secret|exemple/);
  assert.match(await say(() => new Response("Monthly capacity limit exceeded.", { status: 403 })), /\(quota Alchemy du mois atteint\)/);
  assert.match(await say(() => Response.json({ error: { code: -32010, message: "excluded" } })), /\(Alchemy : erreur -32010\)/);
  assert.match(await say(() => new Response("", { status: 400 })), /\(Alchemy : erreur HTTP 400\)/);
});
