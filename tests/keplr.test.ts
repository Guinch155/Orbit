import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { bech32Encode, convertPrefix } from "../src/blockchain/cosmos/bech32";
import { parseCosmosTx } from "../src/blockchain/cosmos/tx-parser";
import { BASE_DENOMS } from "../src/blockchain/cosmos/chains";
import { matchCrossChainSwaps } from "../src/services/reconcile";
import { PortfolioApp, detectNetwork } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { computePortfolio } from "../src/core/index";
import { tx, eqDec, prices } from "./helpers";

const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 31));
const ME_OSMO = convertPrefix(ME, "osmo")!;
const SKIP = bech32Encode("osmo", Uint8Array.from({ length: 32 }, (_, i) => (i * 7) & 0xff)); // contrat (32 octets)
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });

describe("Swaps lancés depuis Keplr", () => {
  test("un envoi IBC vers un contrat de routage est repéré comme début de swap", () => {
    const t = {
      height: "10",
      txhash: "SWAP1",
      code: 0,
      timestamp: "2024-03-01T10:00:00Z",
      tx: { body: { messages: [{ "@type": "/ibc.applications.transfer.v1.MsgTransfer", sender: ME, receiver: SKIP, token: { denom: "uatom", amount: "100000000" }, memo: '{"wasm":{"contract":"osmo1…","msg":{"swap_and_action":{}}}}' }] } },
      events: [ev("coin_spent", { spender: ME, amount: "100000000uatom" })],
    };
    const [x] = parseCosmosTx(t, { network: "cosmoshub", walletId: "hub", address: ME, currency: "EUR", resolveDenom: (d) => BASE_DENOMS[d] ?? null, ownedAccounts: new Map([[ME, "hub"]]) }).transactions;
    assert.equal(x!.type, "TRANSFER_OUT");
    assert.match(x!.notes!, /\[swap-ibc\]/);
    assert.match(x!.reviewReason!, /Keplr/);
  });

  test("départ ATOM + arrivée OSMO 4 min plus tard = swap ATOM → OSMO", () => {
    const out = tx("TRANSFER_OUT", "atom", "100", { walletId: "hub", timestamp: "2024-03-01T10:00:00.000Z", notes: "[swap-ibc] Vers osmo1…", status: "NEEDS_REVIEW" });
    const inn = tx("TRANSFER_IN", "osmo", "1200", { walletId: "osmo", timestamp: "2024-03-01T10:04:00.000Z", status: "NEEDS_REVIEW" });
    const late = tx("TRANSFER_IN", "tia", "5", { walletId: "osmo", timestamp: "2024-03-01T15:00:00.000Z", status: "NEEDS_REVIEW" });
    const same = tx("TRANSFER_IN", "atom", "99", { walletId: "osmo", timestamp: "2024-03-01T10:01:00.000Z", status: "NEEDS_REVIEW" });
    const m = matchCrossChainSwaps([out, late, same, inn]);
    assert.equal(m.length, 1);
    assert.equal(m[0]!.in.id, inn.id, "ni le même token, ni une arrivée trop tardive");
  });

  test("bout en bout : le swap Keplr reporte le coût des ATOM sur les OSMO", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    const osmo = await app.addWallet({ name: "Osmo", network: "osmosis", address: ME_OSMO });
    await app.setSetting("swap_mode", "carryover");
    await app.addTransaction({ walletId: hub.id, timestamp: "2024-02-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "1000", currency: "EUR" });
    await app.repos.transactions.insertMany([
      { ...tx("TRANSFER_OUT", "atom", "100", { walletId: hub.id, timestamp: "2024-03-01T10:00:00.000Z", notes: "[swap-ibc] Vers osmo1…", status: "NEEDS_REVIEW" }), source: "sync:cosmoshub", externalId: "A" },
      { ...tx("TRANSFER_IN", "osmo", "1200", { walletId: osmo.id, timestamp: "2024-03-01T10:04:00.000Z", status: "NEEDS_REVIEW" }), source: "sync:osmosis", externalId: "B" },
    ]);
    assert.equal(await app.reconcileTransfers(), 1);
    const s = (await app.activeTransactions()).find((t) => t.type === "SWAP")!;
    assert.deepEqual([s.asset, s.counterAsset, s.counterQuantity, s.counterWalletId], ["atom", "osmo", "1200", osmo.id]);
    const r = computePortfolio(await app.activeTransactions(), prices({ osmo: 1 }), { swapMode: "carryover" });
    eqDec(r.positions.find((p) => p.asset === "osmo")!.costBasis, 1000, "les 1 000 € des ATOM passent aux OSMO");
    eqDec(r.summary.capitalIn, 1000, "aucun capital créé");
  });

  test("adresses Keplr déduites de cosmos1… (sauf Dymension, clé différente)", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    const list = await app.keplrAddresses(ME);
    const by = Object.fromEntries(list.map((c) => [c.network, c.address]));
    assert.equal(by.osmosis, ME_OSMO);
    assert.ok(by.celestia!.startsWith("celestia1") && by.akash!.startsWith("akash1") && by.dydx!.startsWith("dydx1") && by.atomone!.startsWith("atone1"));
    assert.equal(by.dymension, undefined);
    assert.equal(list.find((c) => c.network === "cosmoshub")!.already, true);
  });
});

describe("Plusieurs wallets Cosmos", () => {
  const ME2 = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 90));
  const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });

  test("deux comptes Keplr : chacun a ses propres adresses de chaînes", async () => {
    const app = mk();
    await app.addWallet({ name: "Keplr 1", network: "cosmoshub", address: ME });
    await app.addWallet({ name: "Keplr 2", network: "cosmoshub", address: ME2 });
    const a = Object.fromEntries((await app.keplrAddresses(ME)).map((c) => [c.network, c.address]));
    const b = Object.fromEntries((await app.keplrAddresses(ME2)).map((c) => [c.network, c.address]));
    assert.notEqual(a.osmosis, b.osmosis);
    assert.equal(b.osmosis, convertPrefix(ME2, "osmo"));
  });

  test("une adresse archivée puis ré-ajoutée est réactivée (SQLite : plus d'erreur de contrainte)", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "Ancien", network: "cosmoshub", address: ME2 });
    await app.archiveWallet(w.id);
    const again = await app.addWallet({ name: "Keplr 2", network: "cosmoshub", address: ME2 });
    assert.equal(again.id, w.id, "même wallet, historique conservé");
    assert.equal((await app.repos.wallets.all()).find((x) => x.id === w.id)?.name, "Keplr 2");
    await assert.rejects(app.addWallet({ name: "x", network: "cosmoshub", address: ME2 }), /déjà enregistrée sous le nom « Keplr 2 »/);
  });

  test("adresse d'une autre chaîne : message clair avec le bon réseau", async () => {
    const app = mk();
    await assert.rejects(app.addWallet({ name: "x", network: "cosmoshub", address: ME_OSMO }), /réseau Osmosis, pas Cosmos Hub/);
  });
});
