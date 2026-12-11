import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { swapIntent, intentTag } from "../src/blockchain/cosmos/tx-parser";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode, convertPrefix } from "../src/blockchain/cosmos/bech32";
import { tx } from "./helpers";

const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 81));
const MY_OSMO = convertPrefix(ME, "osmo")!;
const SKIP_MEMO = JSON.stringify({ wasm: { contract: "osmo10a3k4hvk37cc4hnxctw4p95fhscd2z6h2rmx0aukc6rm8u9qqx9smfsh7u", msg: { swap_and_action: { user_swap: { swap_exact_asset_in: { swap_venue_name: "osmosis-poolmanager", operations: [{ pool: "1", denom_in: "ibc/27394FB…", denom_out: "uosmo" }] } }, min_asset: { native: { denom: "uosmo", amount: "248123456" } }, post_swap_action: { transfer: { to_address: MY_OSMO } } } } } });

describe("Swaps faits depuis Keplr", () => {
  test("mémo Skip lu : token visé, minimum garanti, destination", () => {
    assert.deepEqual(swapIntent([{ memo: SKIP_MEMO }]), { denomOut: "uosmo", minAmount: "248123456", to: MY_OSMO });
    assert.deepEqual(swapIntent([{ memo: JSON.stringify({ wasm: { contract: "osmo1x", msg: { osmosis_swap: { output_denom: "uosmo", slippage: { twap: {} }, receiver: MY_OSMO } } } }) }]), { denomOut: "uosmo", minAmount: null, to: MY_OSMO });
    assert.equal(swapIntent([{ memo: "hello" }]), null);
  });

  const mk = (now: number) => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => now });

  test("arrivée non visible : enregistré comme swap ATOM → OSMO (quantité minimale), puis quantité réelle", async () => {
    const t0 = Date.parse("2026-10-07T10:00:00Z");
    const app = mk(t0 + 3 * 3600_000);
    const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_OUT", "atom", "4.4648", { walletId: hub.id, timestamp: new Date(t0).toISOString(), notes: `[swap-ibc] ${intentTag(swapIntent([{ memo: SKIP_MEMO }]))}Vers osmo10a3k…`, feeAsset: "atom", feeAmount: "0.001068" }), source: "sync:cosmoshub", externalId: "9F0161FAEA" }]);
    (app as unknown as { changed(): void }).changed();
    await app.reconcileTransfers();
    let s = (await app.activeTransactions()).find((t) => t.externalId === "9F0161FAEA")!;
    assert.equal(s.type, "SWAP", "plus un simple « Envoi »");
    assert.equal(s.counterAsset, "osmo");
    assert.equal(s.counterQuantity, "248.123456");
    assert.match(s.notes!, /au moins 248.123456 OSMO/);
    // l'adresse Osmosis est ajoutée : la vraie réception apparaît → quantité réelle
    const osmo = await app.addWallet({ name: "Osmo", network: "osmosis", address: MY_OSMO });
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "osmo", "251.9", { walletId: osmo.id, timestamp: new Date(t0 + 90_000).toISOString(), status: "OK" }), source: "sync:osmosis", externalId: "RECV" }]);
    (app as unknown as { changed(): void }).changed();
    await app.reconcileTransfers();
    s = (await app.activeTransactions()).find((t) => t.externalId === "9F0161FAEA")!;
    assert.equal(s.counterQuantity, "251.9", "quantité réelle");
    assert.equal(s.counterWalletId, osmo.id);
    assert.ok(!(await app.activeTransactions()).some((t) => t.externalId === "RECV"), "pas compté deux fois");
  });

  test("envoi vers ta propre adresse Osmosis non suivie : signalé avec ajout en un clic", async () => {
    const app = mk(Date.parse("2026-10-07T12:00:00Z"));
    const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_OUT", "atom", "5", { walletId: hub.id, timestamp: "2026-10-07T08:00:00.000Z", notes: `Vers ${MY_OSMO}` }), source: "sync:cosmoshub", externalId: "X" }]);
    (app as unknown as { changed(): void }).changed();
    const d = await app.untrackedOwnDestinations();
    assert.deepEqual(d.map((x) => [x.network, x.address, x.count]), [["osmosis", MY_OSMO, 1]]);
  });
});
