/** Relais EVM quand Blockscout refuse, clés gratuites, transferts d'une transaction (données inventées). */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { EvmConnector } from "../src/blockchain/evm/connector";
import { withKeys, looksFake, txTokenTransfers } from "../src/blockchain/evm/sources";
import { PortfolioApp } from "../src/services/app";
import { simplifyTokenName } from "../src/services/tokens";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { resetCircuitBreaker, setRetryDelayScale } from "../src/blockchain/common/connector";

const ME = "0x5a4f17291f5ec57ecdb6033ab595c60614520e41", BOB = "0x" + "b".repeat(40), USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", FAKE = "0x" + "f".repeat(40);
const H = (n: number) => "0x" + n.toString(16).padStart(64, "0"), E18 = 10n ** 18n;
const ctx = (cursor: string | null = null) => ({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR" as const });
const json = (o: unknown) => new Response(JSON.stringify(o));
const word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
beforeEach(() => { setRetryDelayScale(0); resetCircuitBreaker(); });

/** Service au format Routescan : respecte startblock, coupe à `cap` lignes. */
function routescan(rows: Record<string, any[]>, cap = 1000, seen: string[] = []) {
  return async (url: string, init?: RequestInit) => {
    if (/blockscout/.test(url)) return new Response("<html>", { status: 403 });
    const u = new URL(url);
    if (/erc20-holdings/.test(url)) return json({ items: [{ tokenAddress: USDC, tokenSymbol: "USDC", tokenDecimals: 6, tokenQuantity: "1", tokenPrice: "1" }, { tokenAddress: FAKE, tokenSymbol: "USDC", tokenDecimals: 6, tokenQuantity: "99" }], link: {} });
    if (/routescan/.test(url)) { const a = u.searchParams.get("action")!, s = Number(u.searchParams.get("startblock")); seen.push(a); return json({ status: "1", result: (rows[a] ?? []).filter((x) => Number(x.blockNumber) >= s).slice(0, cap) }); }
    const b = JSON.parse(String(init!.body));
    if (Array.isArray(b)) return json(b.map((x: any) => ({ id: x.id, result: word(x.params[0].to === USDC ? 5_000_000n : 9n) })));
    return json({ result: "0x0" });
  };
}
const row = (block: number, h: number, from: string, to: string, value: bigint, more = {}) => ({ blockNumber: String(block), timeStamp: String(1_700_000_000 + block), hash: H(h), from, to, value: value.toString(), gasUsed: "21000", gasPrice: "1000000000", isError: "0", ...more });
const usdc = { contractAddress: USDC, tokenSymbol: "USDC", tokenName: "USD Coin", tokenDecimal: "6" };

test("Ethereum : Routescan prend le relais ; interne non doublé, frais, échange, quantités relues sur la blockchain", async () => {
  const f = routescan({
    txlist: [row(10, 1, BOB, ME, 2n * E18), row(20, 2, ME, BOB, E18), row(30, 3, ME, BOB, E18, { isError: "1" })],
    tokentx: [row(20, 2, BOB, ME, 5_000_000n, usdc), row(25, 4, ME, BOB, 9n, { ...usdc, contractAddress: FAKE })],
    txlistinternal: [row(10, 1, BOB, ME, 2n * E18), row(40, 5, BOB, ME, E18 / 2n)],
  });
  const r = await new EvmConnector("ethereum", f as never).sync(ctx());
  assert.equal(r.historyError, undefined); assert.equal(r.balancesIncomplete, undefined); assert.equal(r.cursor, "40");
  const sig = r.transactions.map((t) => `${t.type}:${t.asset}:${t.quantity}${t.counterAsset ? ">" + t.counterAsset + ":" + t.counterQuantity : ""}`).sort();
  assert.deepEqual(sig, ["FEE:eth:0.000021", "SWAP:eth:1>usdc:5", "TRANSFER_IN:eth:0.5", "TRANSFER_IN:eth:2"]);
  assert.equal(r.balances.find((b) => b.assetId === "usdc")!.liquid, "5", "quantité de la blockchain, pas celle de l'indexeur");
  assert.equal(r.balances.find((b) => b.denom === FAKE)!.meta!.spam, true);
});
for (const cap of [3, 7, 25]) test(`pages coupées à ${cap} lignes : aucune opération perdue ni doublée`, async () => {
  // deux transactions par bloc : une page peut couper un bloc en deux
  const rows = Array.from({ length: 101 }, (_, k) => row(100 + Math.floor(k / 2), 1000 + k, BOB, ME, E18));
  const r = await new EvmConnector("ethereum", routescan({ txlist: rows }, cap) as never).sync(ctx("50"));
  assert.equal(r.historyError, undefined); assert.equal(r.transactions.length, 101); assert.equal(new Set(r.transactions.map((t) => t.id)).size, 101);
});
test("Routescan qui ignore le bloc demandé ou répond un texte : erreur, le curseur n'avance pas", async () => {
  for (const result of [[row(5, 1, BOB, ME, E18)], "NOTOK"]) {
    const base = routescan({}); const f = async (u: string, i?: RequestInit) => (/action=txlist&/.test(u) ? json({ result }) : base(u, i));
    const r = await new EvmConnector("ethereum", f as never).sync(ctx("50"));
    assert.match(r.historyError!, /Routescan/); assert.equal(r.cursor, "50"); assert.equal(r.transactions.length, 0);
  }
});
test("L2 sans clé : message clair, soldes précédents gardés", async () => {
  for (const [net, re] of [["arbitrum", /Arbitrum demande une clé Blockscout gratuite/], ["optimism", /Optimism demande une clé/], ["base", /Base demande une clé Alchemy gratuite/]] as const) {
    const r = await new EvmConnector(net, withKeys(routescan({}) as never, async () => ({}))).sync(ctx("7"));
    assert.match(r.historyError!, re); assert.equal(r.balancesIncomplete, true); assert.equal(r.cursor, "7");
  }
});
test("clé Blockscout : bonne adresse, clé jamais dans une erreur, rien d'ajouté aux autres services", async () => {
  const seen: string[] = [];
  const f = withKeys((async (u: string) => { seen.push(u); if (/boom/.test(u)) throw new Error(`error sending request for url (${u})`); return json({}); }) as never, async () => ({ blockscout: "secret-1" }));
  await f("https://arbitrum.blockscout.com/api/v2/addresses/x/token-transfers?type=ERC-20"); await f("https://optimism.blockscout.com/api/v2/stats"); await f("https://api.routescan.io/x");
  assert.deepEqual(seen, ["https://api.blockscout.com/42161/api/v2/addresses/x/token-transfers?type=ERC-20&apikey=secret-1", "https://api.blockscout.com/10/api/v2/stats?apikey=secret-1", "https://api.routescan.io/x"]);
  await assert.rejects(f("https://eth.blockscout.com/boom"), (e: Error) => !e.message.includes("secret-1") && /•••/.test(e.message));
});
test("Base par Alchemy : dépôt venu d'Ethereum = réception, frais L1 compris, échec = frais seuls", async () => {
  const REAL = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const t = (id: string, h: number, block: number, from: string, to: string, category: string, value: bigint, address: string | null = null) => ({ uniqueId: id, hash: H(h), blockNum: "0x" + block.toString(16), from, to, asset: "ETH", category, rawContract: { value: "0x" + value.toString(16), address, decimal: address ? "0x6" : "0x12" }, metadata: { blockTimestamp: "2026-01-02T03:04:05.000Z" } });
  const out = [t("a", 1, 10, ME, ME, "external", 3n * E18), t("b", 2, 20, ME, BOB, "external", E18), t("c", 3, 30, ME, BOB, "external", 0n)], into = [out[0]!, t("d", 2, 20, BOB, ME, "erc20", 7_000_000n, REAL), t("e", 4, 40, BOB, ME, "internal", E18)];
  const f = async (url: string, init?: RequestInit) => {
    if (/blockscout/.test(url)) return new Response("", { status: 402 });
    const b = JSON.parse(String(init!.body));
    if (!/alchemy/.test(url)) return Array.isArray(b) ? json(b.map((x: any) => ({ id: x.id, result: word(7_000_000n) }))) : json({ result: "0x0" });
    assert.ok(url.endsWith("/v2/k2"));
    const res: Record<string, () => unknown> = {
      alchemy_getAssetTransfers: () => { const p = b.params[0], l = p.fromAddress ? out : into; return p.pageKey ? { transfers: l.slice(1) } : { transfers: l.slice(0, 1), pageKey: "n" }; },
      eth_getTransactionReceipt: () => (b.params[0] === H(1) ? { type: "0x7e", gasUsed: "0x5208", effectiveGasPrice: "0x0", status: "0x1" } : { type: "0x2", gasUsed: "0x5208", effectiveGasPrice: "0x3b9aca00", l1Fee: "0xe8d4a51000", status: b.params[0] === H(3) ? "0x0" : "0x1" }),
      alchemy_getTokenBalances: () => ({ tokenBalances: [{ contractAddress: REAL, tokenBalance: word(1n) }] }),
      alchemy_getTokenMetadata: () => ({ decimals: 6, symbol: "USDC", name: "USD Coin", logo: null }),
    };
    return json({ result: res[b.method]!() });
  };
  const r = await new EvmConnector("base", withKeys(f as never, async () => ({ alchemy: "k2" }))).sync(ctx());
  assert.equal(r.historyError, undefined); assert.equal(r.balancesIncomplete, undefined);
  const sig = r.transactions.map((x) => `${x.type}:${x.quantity}:${x.feeAmount ?? ""}`).sort();
  assert.deepEqual(sig, ["FEE:0.000022:", "SWAP:1:0.000022", "TRANSFER_IN:1:", "TRANSFER_IN:3:"]);
  assert.equal(r.balances[1]!.liquid, "7"); assert.equal(r.balances[1]!.meta!.spam, false);
});
test("tokens piégés reconnus, vrais tokens gardés", () => {
  for (const [s, n] of [["USDC", ""], ["Visit abc.xyz", ""], ["ЕТН", ""], ["GIFT", "claim at site.com"]]) assert.equal(looksFake(FAKE, s, n), true, s);
  for (const [c, s, n] of [[USDC, "USDC", "USD Coin"], [FAKE, "PEPE", "Pepe"], [FAKE, "aEthUSDC", "Aave Ethereum USDC"], [FAKE, "FET", "Fetch.ai"]] as const) assert.equal(looksFake(c, s, n), false, s);
});
test("multi-hop : transferts lus dans le reçu quand l'explorateur refuse", async () => {
  const f = async (url: string, init?: RequestInit) => {
    if (/blockscout/.test(url)) return new Response("", { status: 403 });
    const b = JSON.parse(String(init!.body));
    if (b.method === "eth_getTransactionReceipt") return json({ result: { logs: [{ address: USDC, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", word(BigInt(BOB)), word(BigInt(ME))], data: word(12n) }] } });
    return json({ result: b.params[0].data === "0x313ce567" ? word(6n) : word(32n) + word(4n).slice(2) + "55534443".padEnd(64, "0") });
  };
  assert.deepEqual(await txTokenTransfers(f as never, "ethereum", H(9)), [{ from: { hash: BOB }, to: { hash: ME }, token: { address_hash: USDC, decimals: "6", symbol: "USDC" }, total: { value: "12", decimals: "6" } }]);
});
test("compte intelligent (EIP-7702) : ETH envoyés par un appel interne comptés, delegatecall ignoré, appel principal jamais doublé", async () => {
  const f = routescan({
    txlist: [row(10, 1, BOB, ME, 5n * E18), row(20, 2, ME, BOB, E18)],
    txlistinternal: [row(20, 2, ME, BOB, E18, { type: "call" }), row(30, 3, ME, BOB, 2n * E18, { type: "call" }), row(30, 3, ME, BOB, 2n * E18, { type: "delegatecall" })],
  });
  const r = await new EvmConnector("ethereum", f as never).sync(ctx());
  assert.deepEqual(r.transactions.filter((t) => t.type !== "FEE").map((t) => `${t.type}:${t.quantity}`).sort(), ["TRANSFER_IN:5", "TRANSFER_OUT:1", "TRANSFER_OUT:2"]);
});

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const weth = { contractAddress: WETH, tokenSymbol: "WETH", tokenName: "Wrapped Ether", tokenDecimal: "18" };
const sigs = (r: { transactions: any[] }) => r.transactions.map((t) => `${t.type}:${t.asset}:${t.quantity}${t.counterAsset ? ">" + t.counterAsset + ":" + t.counterQuantity : ""}`).sort();
test("ETH ↔ WETH : la conversion est un échange, même si l'indexeur ne donne aucun transfert de WETH", async () => {
  const r = await new EvmConnector("ethereum", routescan({
    // 3 ETH emballés, 1 WETH déballé (appel sans ETH, l'ETH revient par un appel interne), une conversion ratée
    txlist: [row(10, 1, ME, WETH, 3n * E18), row(20, 2, ME, WETH, 0n), row(30, 3, ME, WETH, 5n * E18, { isError: "1" })],
    txlistinternal: [row(20, 2, WETH, ME, E18)],
  }) as never).sync(ctx());
  assert.deepEqual(sigs(r), ["FEE:eth:0.000021", "SWAP:eth:3>weth:3", "SWAP:weth:1>eth:1"]);
});
test("ETH ↔ WETH : conversion déjà donnée par l'indexeur, comptée une seule fois ; envoi ordinaire de WETH inchangé", async () => {
  const zero = "0x" + "0".repeat(40);
  const r = await new EvmConnector("ethereum", routescan({
    txlist: [row(10, 1, ME, WETH, 3n * E18), row(20, 2, ME, WETH, 0n), row(30, 3, ME, WETH, 0n)],
    tokentx: [row(10, 1, zero, ME, 3n * E18, weth), row(20, 2, ME, WETH, E18, weth), row(30, 3, ME, BOB, E18, weth)],
    txlistinternal: [row(20, 2, WETH, ME, E18)],
  }) as never).sync(ctx());
  assert.deepEqual(sigs(r), ["SWAP:eth:3>weth:3", "SWAP:weth:1>eth:1", "TRANSFER_OUT:weth:1"]);
});
test("ETH ↔ WETH depuis un compte intelligent (EIP-7702) : conversion lue dans l'appel interne", async () => {
  const r = await new EvmConnector("ethereum", routescan({ txlistinternal: [row(10, 1, ME, WETH, 2n * E18)] }) as never).sync(ctx());
  assert.deepEqual(sigs(r), ["SWAP:eth:2>weth:2"]);
});

test("transaction échouée : un mouvement interne affiché comme réussi ne compte pas", async () => {
  const r = await new EvmConnector("ethereum", routescan({ txlist: [row(10, 1, ME, BOB, 0n, { isError: "1" })], txlistinternal: [row(10, 1, BOB, ME, E18)] }) as never).sync(ctx());
  assert.deepEqual(sigs(r), ["FEE:eth:0.000021"]);
});
test("indexeur en retard : la dernière demi-heure est relue, l'opération vue à moitié est remplacée sans doublon", async () => {
  const at = (min: number) => ({ timeStamp: String(Math.floor(Date.now() / 1000) - min * 60) });
  const rows: Record<string, any[]> = { txlist: [row(10, 1, BOB, ME, 2n * E18), row(90, 2, ME, BOB, E18, at(5)), row(91, 3, ME, BOB, 0n, at(4))] };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: routescan(rows) as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Ledger", network: "ethereum", address: ME });
  const sync = async () => { await app.syncWallet(w.id); return sigs({ transactions: (await app.repos.transactions.all()).filter((t) => t.source === "sync:ethereum") }); };
  assert.deepEqual(await sync(), ["FEE:eth:0.000021", "TRANSFER_IN:eth:2", "TRANSFER_OUT:eth:1"]);
  assert.equal((await app.repos.wallets.get(w.id))!.syncCursor, "89", "le curseur reste avant la partie récente");
  // les tokens reçus et l'ETH rendu arrivent après coup dans l'indexeur
  rows.tokentx = [row(90, 2, BOB, ME, 5_000_000n, { ...usdc, ...at(5) }), row(91, 3, ME, BOB, 2_000_000n, { ...usdc, ...at(4) })];
  rows.txlistinternal = [row(91, 3, BOB, ME, E18 / 2n, at(4))];
  const done = ["SWAP:eth:1>usdc:5", "SWAP:usdc:2>eth:0.5", "TRANSFER_IN:eth:2"];
  assert.deepEqual(await sync(), done);
  assert.deepEqual(await sync(), done, "relu une troisième fois : rien ne change");
});

test("token reçu puis renvoyé : son vrai nom, jamais l'identifiant interne", async () => {
  const mame = { contractAddress: "0x" + "c".repeat(40), tokenSymbol: "MAME", tokenName: "Mame", tokenDecimal: "18" };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: routescan({ tokentx: [row(10, 1, BOB, ME, E18, mame), row(12, 2, ME, BOB, E18, mame)] }) as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Ledger", network: "ethereum", address: ME }); await app.syncWallet(w.id);
  const a = (await app.repos.assets.all()).find((x) => x.id === "erc20:mame:cccccc")!;
  assert.equal(a.symbol, "MAME"); assert.equal(a.name, "Mame");
  assert.equal(simplifyTokenName({ id: "erc20:mame:cccccc", symbol: "ERC20:MAME:CCCCCC", name: "ERC20:MAME:CCCCCC" }).symbol, "MAME", "fiche déjà enregistrée par une ancienne version");
});

test("échange récent déjà relié à son arrivée sur un autre réseau : la relecture ne défait rien", async () => {
  const at = { timeStamp: String(Math.floor(Date.now() / 1000) - 300) };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: routescan({ txlist: [row(90, 2, ME, BOB, E18, at)] }) as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Ledger", network: "ethereum", address: ME }); await app.syncWallet(w.id);
  const o = (await app.repos.transactions.all()).find((t) => t.asset === "eth")!;
  await app.repos.transactions.update({ ...o, type: "SWAP", counterAsset: "atom", counterQuantity: "1000", counterWalletId: null });
  await app.syncWallet(w.id);
  const t = (await app.repos.transactions.all()).find((x) => x.id === o.id)!;
  assert.deepEqual([t.type, t.counterAsset, t.counterQuantity], ["SWAP", "atom", "1000"]);
});
test("tokens suspects masqués : plus signalés, plus comptés", async () => {
  const junk = { contractAddress: "0x" + "d".repeat(40), tokenSymbol: "JUNK", tokenName: "Junk", tokenDecimal: "18" };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: routescan({ tokentx: [row(10, 1, BOB, ME, E18, junk)] }) as never, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Ledger", network: "ethereum", address: ME }); await app.syncWallet(w.id);
  await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "erc20:junk:dddddd", liquid: "1", staked: "0", unbonding: "0", pending_rewards: "0" }] as never); (app as any).changed();
  const spam = await app.suspectedSpam((await app.dashboard()).report); assert.deepEqual(spam, ["erc20:junk:dddddd"]);
  await app.setAssetsHidden(spam, true);
  assert.deepEqual(await app.suspectedSpam((await app.dashboard()).report), []);
});
