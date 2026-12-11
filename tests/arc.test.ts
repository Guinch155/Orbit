import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { EvmConnector, EVM_CHAINS } from "../src/blockchain/evm/connector";
import { NETWORKS } from "../src/blockchain";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

// Arc : pas d'indexeur public → historique reconstruit par eth_getLogs (tranches de 10 000 blocs).
// Données réelles du 07/12/2026 : 104,304123 USDC reçus puis renvoyés 6 s plus tard (relais).
const ME = "0xfb7b5655d8d09940a1dc5211bd27359fea169251";
const SRC = "0xfd4d6a9e4801f3cb9d66750783e66cd09bf955cd", DST = "0x580d5468df7eee199f6645ce706affb3c2943e1c", RELAY = "0x699dde24eeff8773ae99575b773b7dfe49458728";
const EMIT = "0xfffffffffffffffffffffffffffffffffffffffe", USDC = "0x3600000000000000000000000000000000000000", EURC = "0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1";
const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
const LATEST = 35_200_000;
const log = (block: number, addr: string, hash: string, from: string, to: string, v: bigint, i: number) => ({ address: addr, topics: [T, pad(from), pad(to)], data: word(v), blockNumber: "0x" + block.toString(16), transactionHash: hash, logIndex: "0x" + i.toString(16) });
const H_IN = "0x06043bcb8df500988783ce97a851122e4fce305f74f7f5b45fc5cb1b15bca287", H_OUT = "0x9683ed8455a077f31cf84e0656cf963314b2275c4ac5886f0a1fc338d9037473", H_EUR = "0x" + "e".repeat(64), H_NEW = "0x" + "a".repeat(64);
let LOGS = [
  log(35_186_656, EMIT, H_IN, SRC, ME, 104_304_123n * 10n ** 12n, 1),
  log(35_186_656, USDC, H_IN, SRC, ME, 104_304_123n, 2), // doublon ERC-20 du même mouvement
  log(35_186_668, EMIT, H_OUT, ME, DST, 104_304_123n * 10n ** 12n, 3),
  log(35_186_668, USDC, H_OUT, ME, DST, 104_304_123n, 4),
  log(22_000_000, EURC, H_EUR, SRC, ME, 50_000_000n, 1), // ancien : EURC reçus en septembre
  log(22_000_001, "0x" + "7".repeat(40), "0x" + "7".repeat(64), ME, DST, 0n, 1), // empoisonnement (0)
];
let calls = 0, limited = 0, latest = LATEST;
const fetchFn = async (_url: string, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body));
  // lot d'appels (soldes des tokens connus, balanceOf)
  if (Array.isArray(body)) return new Response(JSON.stringify(body.map((b: any) => ({ jsonrpc: "2.0", id: b.id, result: b.params[0].to === EURC ? word(25_000_000n) : "0x" + "0".repeat(64) }))));
  const { method, params } = body as { method: string; params: any[] };
  const j = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  calls++;
  if (calls % 97 === 0) { limited++; return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "rate limit exceeded" } })); }
  if (method === "eth_getBalance") return j("0x0");
  if (method === "eth_call") return j(params[0].to === EURC ? word(25_000_000n) : "0x" + "0".repeat(64));
  if (method === "eth_getBlockByNumber") { const n = params[0] === "latest" ? latest : parseInt(params[0], 16); return j({ number: "0x" + n.toString(16), timestamp: "0x" + (1796688504 - Math.round((LATEST - n) * 0.51)).toString(16) }); }
  if (method === "eth_getLogs") {
    const { fromBlock, toBlock, topics } = params[0];
    assert.ok(parseInt(toBlock, 16) - parseInt(fromBlock, 16) < 10_000, "tranche ≤ 10 000 blocs");
    const lo = parseInt(fromBlock, 16), hi = parseInt(toBlock, 16);
    return j(LOGS.filter((l) => { const b = parseInt(l.blockNumber, 16); return b >= lo && b <= hi && l.topics[0] === topics[0] && (!topics[1] || l.topics[1] === topics[1]) && (!topics[2] || l.topics[2] === topics[2]); }));
  }
  if (method === "eth_getTransactionReceipt") return j({ from: params[0] === H_NEW ? ME : RELAY, gasUsed: "0x5208", effectiveGasPrice: "0x" + (20n * 10n ** 9n).toString(16), status: "0x1" });
  return new Response("", { status: 500 });
};

describe("Arc (Circle) : soldes et historique par les journaux du RPC", () => {
  test("réseau proposé, avec historique, USDC natif", () => {
    assert.equal(EVM_CHAINS.arc!.chainId, 5042);
    assert.equal(EVM_CHAINS.arc!.native, "usdc");
    assert.ok(NETWORKS.find((n) => n.id === "arc")?.historySupported);
  });

  test("première synchro : tout l'historique, USDC compté une fois, EURC ancien retrouvé, spam ignoré", async () => {
    const c = new EvmConnector("arc", fetchFn);
    const r = await c.sync({ walletId: "w", address: "0xFB7b5655d8d09940a1Dc5211BD27359fEA169251", cursor: null, ownedAddresses: new Map(), currency: "EUR", deepBudgetMs: 600_000 });
    assert.equal(r.historyError, undefined);
    const usdc = r.transactions.filter((t) => t.asset === "usdc");
    assert.deepEqual(usdc.map((t) => [t.type, t.quantity]).sort(), [["TRANSFER_IN", "104.304123"], ["TRANSFER_OUT", "104.304123"]]);
    const out = usdc.find((t) => t.type === "TRANSFER_OUT")!;
    assert.equal(out.feeAmount ?? null, null, "payée par un relais : pas de frais pour toi");
    assert.match(out.notes ?? "", /Vers 0x580d/);
    assert.equal(out.timestamp.slice(0, 10), "2026-12-07");
    assert.deepEqual(r.transactions.filter((t) => t.asset === "eurc").map((t) => [t.type, t.quantity]), [["TRANSFER_IN", "50"]]);
    assert.equal(r.transactions.length, 3);
    assert.equal(r.cursor, String(LATEST));
    assert.equal(r.deepFrom, null, "remonté jusqu'à l'ouverture du réseau");
    assert.ok(limited > 0, "refus « trop de requêtes » réessayés");
    assert.deepEqual(r.balances.map((b) => [b.assetId, b.liquid]).sort(), [["eurc", "25"], ["usdc", "0"]]);
  });

  test("temps limité : reprend le passé à la synchro suivante ; nouveaux blocs seulement ensuite", async () => {
    const c = new EvmConnector("arc", fetchFn);
    const ctx = { walletId: "w", address: ME, ownedAddresses: new Map(), currency: "EUR" as const };
    const a = await c.sync({ ...ctx, cursor: null, deepBudgetMs: 0 });
    assert.equal(a.cursor, String(LATEST));
    assert.equal(a.deepFrom, LATEST, "rien lu : tout le passé reste à lire");
    const b = await c.sync({ ...ctx, cursor: a.cursor, deepFrom: a.deepFrom!, deepBudgetMs: 600_000 });
    assert.equal(b.transactions.length, 3);
    assert.equal(b.deepFrom, null);
    // nouvel envoi signé par toi : frais payés en USDC (gaz 21 000 × 20 gwei)
    latest = LATEST + 25_000;
    LOGS = [...LOGS, log(LATEST + 24_000, EMIT, H_NEW, ME, DST, 10n ** 18n, 1)];
    const before = calls;
    const n = await c.sync({ ...ctx, cursor: b.cursor, deepBudgetMs: 600_000 });
    assert.deepEqual(n.transactions.map((t) => [t.type, t.quantity, t.feeAsset, t.feeAmount]), [["TRANSFER_OUT", "1", "usdc", "0.00042"]]);
    assert.equal(n.cursor, String(LATEST + 25_000));
    assert.ok(calls - before < 20, "seulement les nouveaux blocs");
  });

  test("dans Orbit : wallet Arc synchronisé, passé lu en entier, rien en double à la synchro suivante", async () => {
    latest = LATEST;
    LOGS = LOGS.filter((l) => l.transactionHash !== H_NEW);
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Arc", network: "arc", address: "0xFB7b5655d8d09940a1Dc5211BD27359fEA169251" });
    await app.syncWallet(w.id);
    const got = (await app.transactions()).filter((t) => t.walletId === w.id && t.source === "sync:arc");
    assert.deepEqual(got.map((t) => `${t.type}:${t.asset}:${t.quantity}`).sort(), ["TRANSFER_IN:eurc:50", "TRANSFER_IN:usdc:104.304123", "TRANSFER_OUT:usdc:104.304123"]);
    assert.equal((await app.settings())[`deep_from:${w.id}`] ?? "", "", "tout le passé lu");
    await app.syncWallet(w.id);
    assert.equal((await app.transactions()).filter((t) => t.walletId === w.id && t.source === "sync:arc").length, 3);
  });
});
