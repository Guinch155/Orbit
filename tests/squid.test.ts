import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { payloadAddresses } from "../src/blockchain/squid";
import { tx } from "./helpers";

// exemple : ATOM → ETH via Squid (Osmosis, Axelar), arrivé sur l'adresse Ethereum Keplr
const HUB = "719D6BC6020BE225F8B330F9A1CEB6D3A2EF0BBDBB7FA11BF4A01DF83EEB8391";
const OSMO = "6531DBE8C8290CD37839F70B0573DA36E41BCF9703B0C013DA7886910ADB2920";
const EXEC = "0x129272a168b34f9ae5b6fab5dc578919cd494f5e3c6af59792a473d43d9342f6";
const KEPLR_ETH = "0xD8B12b5E1407Bac1c81A6ACCB58B440b4721C18b";
const addrWord = (a: string) => [...Array(12).fill(0), ...a.slice(2).match(/../g)!.map((h) => parseInt(h, 16))];
const payload = [...Array(31).fill(0), 64, ...addrWord(KEPLR_ETH), ...Array(31).fill(0), 3];
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
const fwd = (amount: string, chain: string, fee: string, pl: number[]) => ev("send_packet", { packet_data: JSON.stringify({ denom: "transfer/channel-208/weth-wei", amount, memo: JSON.stringify({ destination_chain: chain, fee: { amount: fee }, payload: pl }) }) });

const fetchFn = async (url: string) => {
  const u = new URL(url);
  if (u.host === "api.skip.build") return new Response(JSON.stringify({ code: 5, message: "tx not found" }), { status: 404 });
  if (u.pathname.endsWith(`/cosmos/tx/v1beta1/txs/${HUB}`)) return new Response(JSON.stringify({ tx_response: { events: [ev("send_packet", { packet_sequence: "4127703", packet_src_channel: "channel-141", packet_dst_channel: "channel-0", packet_data: JSON.stringify({ denom: "uatom", amount: "9000000", receiver: "osmo1n6ney9tsf55etz9nrmzyd8wa7e64qd3s06a74fqs30ka8pps6cvqtsycr6", memo: JSON.stringify({ wasm: { squid_request_id: "01cb" } }) }) })] } }));
  if (u.pathname.endsWith("/cosmos/tx/v1beta1/txs") && (u.searchParams.get("query") ?? "").includes("4127703")) return new Response(JSON.stringify({ tx_responses: [{ txhash: OSMO }] }));
  if (u.pathname.endsWith(`/cosmos/tx/v1beta1/txs/${OSMO}`)) return new Response(JSON.stringify({ tx_response: { events: [
    ev("recv_packet", { packet_sequence: "4127703" }), fwd("4837975959811888", "ethereum", "124076249987477", payload),
    ev("recv_packet", { packet_sequence: "4127704" }), fwd("123188827", "binance", "39154", []), // autre utilisateur, même transaction
  ] } }));
  if (u.host === "api.axelarscan.io") return new Response(JSON.stringify({ data: [
    { status: "executed", call: { returnValues: { amount: "123149673", destinationChain: "binance" } }, executed: { transactionHash: "0xautre" } },
    { status: "executed", call: { returnValues: { amount: "4713899709824411", destinationChain: "Ethereum" } }, executed: { transactionHash: EXEC } },
  ] }));
  if (u.host === "eth.blockscout.com" && u.pathname === `/api/v2/transactions/${EXEC}/token-transfers`) return new Response(JSON.stringify({ items: [] }));
  if (u.host === "eth.blockscout.com" && u.pathname === `/api/v2/transactions/${EXEC}/internal-transactions`) return new Response(JSON.stringify({ items: [{ to: { hash: KEPLR_ETH }, value: "4680000000000000", success: true }] }));
  return new Response("", { status: 503 });
};

describe("Échange via Squid, suivi sans clé d'API", () => {
  test("adresses du payload Axelar", () => {
    assert.deepEqual(payloadAddresses(payload), [KEPLR_ETH.toLowerCase()]);
  });
  test("ATOM → ETH : trajet reconstitué (paquet regroupé avec un autre utilisateur), ETH reçus sur l'adresse Keplr non suivie", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [], now: () => Date.parse("2026-11-28T15:00:00Z") });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "20", { walletId: hub.id, fiatValue: "50", timestamp: "2025-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      { ...tx("TRANSFER_OUT", "atom", "7", { walletId: hub.id, timestamp: "2026-11-28T14:05:41.000Z" }), source: "sync:cosmoshub", externalId: "o", txHash: HUB },
    ]);
    (app as unknown as { changed(): void }).changed();
    assert.equal(await app.resolveSkipRoutes(), 1);
    await app.rebuildReconciliation();
    const swap = (await app.activeTransactions()).find((t) => t.type === "SWAP" && t.asset === "atom");
    assert.ok(swap, "l'envoi devient un échange");
    assert.equal(swap!.counterAsset, "eth");
    assert.equal(swap!.counterQuantity, "0.00468");
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === "eth")!.costBasis.toFixed(2), "17.50", "le coût des 7 ATOM passe à l'ETH");
    assert.deepEqual((await app.untrackedOwnDestinations()).map((x) => x.address), [KEPLR_ETH]);
  });
});

describe("Échange Squid vers un wallet suivi", () => {
  test("adresse d'arrivée suivie : échange jusqu'au wallet Ethereum, sa réception en fait partie (pas de WETH intermédiaire)", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [], now: () => Date.parse("2026-12-01T08:00:00Z") });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const eth = await app.addWallet({ name: "Keplr · Ethereum", network: "ethereum", address: KEPLR_ETH });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "20", { walletId: hub.id, fiatValue: "50", timestamp: "2025-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      // intention lue dans le mémo : WETH sur Osmosis, renvoyé vers Axelar
      { ...tx("TRANSFER_OUT", "atom", "7", { walletId: hub.id, timestamp: "2026-11-28T14:05:41.000Z", notes: "[swap-ibc] [swap-out:ibc/EA1D43981D5C9A1C4AAEA9C23BB1D4FA126BA9BC7020A25E0AE4AA841EA25DC5:4670000000000000:axelar1dv4u5k73pzqrxlzujxg3qp8kvc3pje7jtdvu72npnt5zhq05ejcsn5qme5] " }), source: "sync:cosmoshub", externalId: "o", txHash: HUB },
      // ETH reçu sur le wallet Ethereum (transaction interne, hash différent)
      { ...tx("TRANSFER_IN", "eth", "0.00468", { walletId: eth.id, timestamp: "2026-11-28T14:27:00.000Z" }), source: "sync:ethereum", externalId: "i", txHash: "0xautre-hash" },
    ]);
    (app as unknown as { changed(): void }).changed();
    await app.resolveSkipRoutes();
    await app.rebuildReconciliation();
    const act = await app.activeTransactions();
    const swap = act.find((t) => t.type === "SWAP" && t.asset === "atom");
    assert.equal(swap?.counterAsset, "eth", act.map((t) => `${t.type} ${t.asset}→${t.counterAsset}`).join(", "));
    assert.equal(swap?.counterWalletId, eth.id);
    assert.ok(!act.some((t) => t.type === "TRANSFER_IN" && t.asset === "eth"), "la réception fait partie de l'échange");
    assert.ok(!act.some((t) => t.counterAsset === "weth" || t.asset === "weth"), "aucun WETH intermédiaire");
    assert.deepEqual(await app.untrackedOwnDestinations(), []);
  });
});
