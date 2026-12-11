import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { skipRoute } from "../src/blockchain/skip";
import { tx } from "./helpers";

const OUT = "015C507578C53B0034F0D7F01A4FB3EC235E0CDF88AF036674078CDD6D442537";
const IN = "0A2CAF2EB2F08A663E68DADC4C2D5273B94D567FB5B9AEE5E236CDBAF42A1D26";
let calls: string[] = [];
let tracked = false;
const fetchFn = async (url: string, init?: RequestInit) => {
  const u = new URL(url);
  if (u.host === "api.skip.build") {
    calls.push(`${init?.method ?? "GET"} ${u.pathname}`);
    if (u.pathname === "/v2/tx/track") { tracked = true; return new Response(JSON.stringify({ tx_hash: OUT })); }
    if (u.pathname === "/v2/tx/status") {
      if (u.searchParams.get("tx_hash") !== OUT) return new Response("{}", { status: 404 });
      if (!tracked) return new Response(JSON.stringify({ code: 5, message: "not found" }), { status: 404 }); // inconnue avant suivi
      return new Response(JSON.stringify({
        state: "STATE_COMPLETED_SUCCESS",
        transfers: [{ state: "STATE_COMPLETED_SUCCESS", transfer_sequence: [{ ibc_transfer: { from_chain_id: "osmosis-1", to_chain_id: "cosmoshub-4", state: "TRANSFER_SUCCESS", packet_txs: { send_tx: { chain_id: "osmosis-1", tx_hash: OUT }, receive_tx: { chain_id: "cosmoshub-4", tx_hash: IN } } } }], transfer_asset_release: { chain_id: "cosmoshub-4", denom: "uatom", released: true } }],
      }));
    }
  }
  return new Response("", { status: 503 });
};

describe("Échanges entre chaînes via Skip:Go", () => {
  test("lecture du trajet : suivi demandé si inconnue, puis transaction d'arrivée", async () => {
    calls = []; tracked = false;
    const r = await skipRoute(fetchFn as never, "osmosis-1", OUT);
    assert.deepEqual(r?.receiveTxHashes, [IN]);
    assert.equal(r?.destChainId, "cosmoshub-4");
    assert.deepEqual(calls, ["GET /v2/tx/status", "POST /v2/tx/track", "GET /v2/tx/status"]);
  });

  test("OSMO envoyé, ATOM arrivé 45 min après sans prix connus : apparié exactement grâce à Skip", async () => {
    calls = []; tracked = false;
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const osmo = await app.addWallet({ name: "Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp" });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "osmo", "224.79", { walletId: osmo.id, fiatValue: "67.44", timestamp: "2025-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      { ...tx("TRANSFER_OUT", "osmo", "224.79", { walletId: osmo.id, timestamp: "2025-12-20T15:02:10.000Z" }), source: "sync:osmosis", externalId: "o", txHash: OUT },
      { ...tx("TRANSFER_IN", "atom", "5.65", { walletId: hub.id, timestamp: "2025-12-20T15:47:05.000Z" }), source: "sync:cosmoshub", externalId: "i", txHash: IN },
    ]);
    (app as unknown as { changed(): void }).changed();
    assert.equal(await app.resolveSkipRoutes(), 1);
    await app.rebuildReconciliation();
    const act = await app.activeTransactions();
    const swap = act.find((t) => t.type === "SWAP" && t.asset === "osmo");
    assert.ok(swap && swap.counterAsset === "atom" && swap.counterQuantity === "5.65", act.map((t) => `${t.type} ${t.asset}`).join(", "));
    assert.ok(!act.some((t) => t.type === "TRANSFER_IN" && t.asset === "atom"), "l'arrivée fait partie de l'échange");
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === "atom")!.costBasis.toFixed(2), "67.44", "le coût de l'OSMO passe à l'ATOM");
    // déjà demandé : Skip n'est plus interrogé
    const n = calls.length;
    assert.equal(await app.resolveSkipRoutes(), 0);
    assert.equal(calls.length, n);
  });
});

describe("Échange vers Ethereum échoué à l'arrivée ", () => {
  const SEND = "61E498146A0E5F1FB7D09B468DC1626983768F463E5A6FB7780D82F5E19D2919";
  const EXEC = "0xf581f739ad47d4b5284e849fb2470d785a7594dc1a90ad9b75f7ebe3c9800c8e";
  const KEPLR_ETH = "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b";
  const ROUTER = "0xb886c6F76e6246135AC7Cb0023a365bed4D83d95";
  const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
  let state = "STATE_PENDING";
  const fetch2 = async (url: string) => {
    const u = new URL(url);
    if (u.host === "api.skip.build" && u.pathname === "/v2/tx/status") {
      if (state === "STATE_PENDING") return new Response(JSON.stringify({ state, transfers: [] }));
      return new Response(JSON.stringify({
        state, transfers: [{ state, transfer_sequence: [
          { ibc_transfer: { state: "TRANSFER_SUCCESS", packet_txs: { send_tx: { chain_id: "cosmoshub-4", tx_hash: SEND }, receive_tx: { chain_id: "osmosis-1", tx_hash: "07FE4C982BEAEB0651C50861CA82E9D746C6E548D38930C564468B831D14F3D6" } } } },
          { axelar_transfer: { state: "AXELAR_TRANSFER_FAILURE", txs: { contract_call_with_token_txs: { execute_tx: { chain_id: "1", tx_hash: EXEC }, error: { message: "swap at destination failed" } } } } },
        ], transfer_asset_release: { chain_id: "1", denom: USDC, amount: "4127730", released: true } }],
        transfer_asset_release: { chain_id: "1", denom: USDC, amount: "4127730", released: true },
      }));
    }
    if (u.host === "eth.blockscout.com" && u.pathname === `/api/v2/transactions/${EXEC}/token-transfers`) {
      return new Response(JSON.stringify({ items: [
        { from: { hash: "0x4F4495243837681061C4743b74B3eEdf548D56A5" }, to: { hash: ROUTER }, token: { address_hash: USDC, symbol: "USDC", decimals: "6" }, total: { value: "4127730", decimals: "6" } },
        { from: { hash: ROUTER }, to: { hash: KEPLR_ETH }, token: { address_hash: USDC, symbol: "USDC", decimals: "6" }, total: { value: "4127730", decimals: "6" } },
      ] }));
    }
    return new Response("", { status: 503 });
  };

  test("trajet en cours redemandé ; échec : USDC reçus sur une adresse non suivie → échange ATOM → USDC, coût reporté, ajout proposé", async () => {
    let now = Date.parse("2026-11-27T14:05:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetch2 as never, priceProviders: () => [], now: () => now });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "10", { walletId: hub.id, fiatValue: "25", timestamp: "2025-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      { ...tx("TRANSFER_OUT", "atom", "4.213377", { walletId: hub.id, timestamp: "2026-11-26T08:14:05.000Z" }), source: "sync:cosmoshub", externalId: "o", txHash: SEND },
    ]);
    (app as unknown as { changed(): void }).changed();
    // trajet encore en cours : rien d'enregistré pour de bon, redemandé 20 min plus tard
    assert.equal(await app.resolveSkipRoutes(), 0);
    assert.match((await app.settings())[`skip_route:${SEND}`] ?? "", /^pending\|/);
    state = "STATE_COMPLETED_ERROR";
    assert.equal(await app.resolveSkipRoutes(), 0, "trop tôt pour redemander");
    now += 25 * 60_000;
    assert.equal(await app.resolveSkipRoutes(), 1);
    await app.rebuildReconciliation();
    const swap = (await app.activeTransactions()).find((t) => t.type === "SWAP" && t.asset === "atom");
    assert.ok(swap, "l'envoi devient un échange");
    assert.equal(swap!.counterAsset, "usdc");
    assert.equal(swap!.counterQuantity, "4.12773");
    assert.match(swap!.notes ?? "", /échoué à l'arrivée/);
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === "usdc")!.costBasis.toFixed(4), "10.5334", "le coût des ATOM échangés passe aux USDC");
    const dests = await app.untrackedOwnDestinations();
    assert.deepEqual(dests.map((x) => [x.network, x.address]), [["ethereum", KEPLR_ETH]]);
  });
});
