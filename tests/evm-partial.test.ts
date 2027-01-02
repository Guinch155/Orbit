import { test } from "node:test";
import assert from "node:assert/strict";
import { EvmConnector } from "../src/blockchain/evm/connector";
import { resetCircuitBreaker, setRetryDelayScale } from "../src/blockchain/common/connector";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";

const ME = "0x5a4f17291f5ec57ecdb6033ab595c60614520e41";
const ctx = { walletId: "w", address: ME, cursor: "5", ownedAddresses: new Map(), currency: "EUR" as const };
const fake = (down: RegExp) => async (url: string) => {
  if (down.test(url)) return new Response("<html>Just a moment...</html>", { status: 403 });
  if (/token-balances/.test(url)) return new Response("[]");
  if (/blockscout/.test(url)) return new Response(JSON.stringify({ items: [], next_page_params: null }));
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x0" }));
};

test("L2 : liste des tokens refusée = lecture partielle signalée, jamais des soldes à zéro", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  for (const net of ["arbitrum", "base", "ethereum"]) {
    const r = await new EvmConnector(net, fake(/token-balances/)).sync(ctx);
    assert.equal(r.balancesIncomplete, true, net); assert.match(r.partialError!, /liste des tokens illisible/);
    const ok = await new EvmConnector(net, fake(/rien/)).sync(ctx);
    assert.equal(ok.balancesIncomplete, undefined); assert.equal(ok.partialError, undefined);
  }
});

test("mouvements internes illisibles : l'historique est relu plus tard, le curseur n'avance pas", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  const r = await new EvmConnector("base", fake(/internal-transactions/)).sync(ctx);
  assert.match(r.historyError!, /historique indisponible/); assert.equal(r.cursor, "5");
});

test("liste des tokens illisible : l'ETH et les tokens connus sont relus, jamais laissés sur leur ancien solde", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  const TOK = "0x" + "ab".repeat(20), GONE = "0x" + "cd".repeat(20), MUTE = "0x" + "ef".repeat(20), word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
  const answer = (q: { id: number; method: string; params: [{ to: string }] }) => {
    if (q.method === "eth_getBalance") return { id: q.id, result: "0x" + (3n * 10n ** 18n).toString(16) };
    const to = q.params[0].to.toLowerCase();
    return to === MUTE ? { id: q.id, error: { message: "limite" } } : { id: q.id, result: word(to === TOK ? 7_000_000n : 0n) };
  };
  const fetchFn = async (url: string, init?: { body?: string }) => {
    if (!init?.body || !String(init.body).includes("jsonrpc") || /alchemy/.test(url)) return new Response("refus", { status: 403 });
    const b = JSON.parse(String(init.body));
    return new Response(JSON.stringify(Array.isArray(b) ? b.map(answer) : answer(b)));
  };
  const repos = createRepositories(memoryDb());
  const app = new PortfolioApp({ repos, fetchFn: fetchFn as never, priceProviders: () => [] });
  const id = (await app.addWallet({ name: "Mon coffre", network: "ethereum", address: ME })).id;
  for (const [a, c] of [["abc", TOK], ["old", GONE], ["mut", MUTE]] as const) await repos.assets.upsert({ id: a, symbol: a, name: a, network: "ethereum", contractAddress: c, coingeckoId: null, decimals: 6 });
  const row = (asset_id: string, liquid: string) => ({ asset_id, liquid, staked: "0", unbonding: "0", pending_rewards: "0" });
  await repos.balances.replaceForWallet(id, [row("eth", "0.2"), row("abc", "1"), row("old", "500"), row("mut", "9")] as never);
  const r = await app.syncWallet(id);
  assert.match(r.partialError!, /liste des tokens illisible/);
  const now = Object.fromEntries((await repos.balances.all()).filter((b) => b.wallet_id === id).map((b) => [b.asset_id, Number(b.liquid)]));
  assert.deepEqual(now, { eth: 3, abc: 7, mut: 9 }, "ETH et token relus, token vendu retiré, token muet gardé");
});
