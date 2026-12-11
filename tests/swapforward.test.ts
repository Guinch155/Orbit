import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseCosmosTx } from "../src/blockchain/cosmos/tx-parser";
import { bech32Encode, convertPrefix } from "../src/blockchain/cosmos/bech32";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const KEY = Uint8Array.from({ length: 20 }, (_, i) => i + 91);
const OSMO = bech32Encode("osmo", KEY);
const AKASH = convertPrefix(OSMO, "akash")!;
const ROUTER = "osmo1" + "q".repeat(58); // contrat (adresse longue)
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });

const swapTx = {
  height: "100", txhash: "670624167A", code: 0, timestamp: "2026-10-12T09:00:00Z",
  tx: { body: { messages: [{ "@type": "/cosmwasm.wasm.v1.MsgExecuteContract", sender: OSMO, contract: ROUTER, msg: { swap_and_action: {} }, funds: [{ denom: "uosmo", amount: "224790200" }] }] }, auth_info: { fee: { amount: [{ denom: "uosmo", amount: "60431" }] } } },
  events: [
    ev("coin_spent", { spender: OSMO, amount: "224850462uosmo" }),
    ev("token_swapped", { module: "gamm", tokens_in: "224790200uosmo", tokens_out: "10425900ibc/1480B8FD20AD5FCAE81EA87584D269547DD4D436843C1D20F15E00EB64743EF4" }),
    ev("send_packet", { packet_data: JSON.stringify({ amount: "10425900", denom: "transfer/channel-1/uakt", receiver: AKASH, sender: ROUTER }) }),
  ],
};

describe("Swaps dont le token part vers une autre blockchain", () => {
  test("« Envoi −224,79 OSMO » devient Swap OSMO → 10,4259 AKT livrés sur ton adresse Akash", () => {
    const r = parseCosmosTx(swapTx as never, {
      network: "osmosis", walletId: "osmo", address: OSMO, currency: "EUR",
      resolveDenom: (d) => (d === "uosmo" ? { assetId: "osmo", exponent: 6, symbol: "OSMO" } : null) as never,
      ownedAccounts: new Map([[OSMO, "osmo"], [AKASH, "akash"]]),
    });
    const s = r.transactions.find((t) => t.type === "SWAP");
    assert.ok(s, `swap reconnu (types : ${r.transactions.map((t) => t.type).join(",")})`);
    assert.equal(s!.asset, "osmo");
    assert.equal(s!.counterAsset, "akt");
    assert.equal(s!.counterQuantity, "10.4259");
    assert.equal(s!.counterWalletId, "akash");
    assert.ok(!r.transactions.some((t) => t.type === "TRANSFER_OUT"), "plus de simple « Envoi »");
  });

  test("l'arrivée des AKT est reliée au swap : pas comptée deux fois", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const o = await app.addWallet({ name: "Osmosis", network: "osmosis", address: OSMO });
    const a = await app.addWallet({ name: "Akash", network: "akash", address: AKASH });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "osmo", "300", { walletId: o.id, fiatValue: "90", timestamp: "2026-10-01T00:00:00.000Z" }), source: "manual" },
      { ...tx("SWAP", "osmo", "224.7902", { walletId: o.id, timestamp: "2026-10-12T09:00:00.000Z", counterAsset: "akt", counterQuantity: "10.4259", counterWalletId: a.id, notes: "[swap-ibc:exact] Swap" }), source: "sync:osmosis", externalId: "670624167A" },
      { ...tx("TRANSFER_IN", "akt", "10.4259", { walletId: a.id, timestamp: "2026-10-12T09:01:10.000Z", notes: "[swap-arrival] Arrivée d'un swap" }), source: "sync:akash", externalId: "4B019F2201" },
    ]);
    (app as unknown as { changed(): void }).changed();
    await app.reconcileTransfers();
    const act = await app.activeTransactions();
    assert.ok(!act.some((t) => t.externalId === "4B019F2201"), "réception absorbée par le swap");
    const d = await app.dashboard();
    const akt = d.report.positions.find((p) => p.asset === "akt")!;
    assert.equal(akt.quantity.toFixed(4), "10.4259");
    assert.ok(akt.costBasis.gt(60), `les AKT portent le coût des OSMO échangés (${akt.costBasis.toFixed(2)} €)`);
  });

  test("solde d'ouverture annulé : plus aucune transaction « hors calcul »", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    await app.repos.settings.set("history_start", "2026-10-04T00:00:00.000Z");
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "akt", "10.4259", { timestamp: "2026-10-01T00:00:00.000Z", notes: "Hors calcul : antérieure au solde d'ouverture du 04/10/2026" }), excluded: true, source: "sync:akash", externalId: "X" }]);
    assert.equal(await app.repairOpeningCutoff(), 1);
    const t = (await app.transactions()).find((x) => x.externalId === "X")!;
    assert.equal(t.excluded, false);
    assert.equal((await app.settings()).history_start, "");
  });
});
