import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const DEPOSIT = "cosmos1okxdeposit9x8w7v6u5t4s3r2q1p0n9m8l7k6";
const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (i === "cosmos") m.set(i, { price: Dec.from("5"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
  const hub = await app.addWallet({ name: "Keplr", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
  const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
  await app.setExchangeActive(okx.id, true);
  await app.repos.transactions.insertMany([
    { ...tx("BUY", "atom", "100", { walletId: hub.id, fiatValue: "300", timestamp: "2025-01-01T10:00:00.000Z" }), source: "manual", externalId: "a" },
    // envois lus sur la chaîne vers l'adresse de dépôt OKX (destinataire inconnu d'Orbit)
    { ...tx("TRANSFER_OUT", "atom", "30", { walletId: hub.id, timestamp: "2026-11-08T10:00:00.000Z", notes: `Vers ${DEPOSIT}` }), source: "sync:cosmoshub", externalId: "s1", txHash: "S1" },
    { ...tx("TRANSFER_OUT", "atom", "10", { walletId: hub.id, timestamp: "2026-11-09T10:00:00.000Z", notes: `Vers ${DEPOSIT}` }), source: "sync:cosmoshub", externalId: "s2", txHash: "S2" },
  ]);
  await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "60", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.wallets.markSynced(hub.id, "1");
  (app as unknown as { changed(): void }).changed();
  await app.rebuildReconciliation();
  return { app, okx };
}
const value = async (app: PortfolioApp) => (await app.dashboard()).global.value.toFixed(2);

describe("Envois vers mon compte d'exchange", () => {
  test("sans rien déclarer : les 40 ATOM envoyés sortent de la valeur (comportement d'avant)", async () => {
    const { app } = await setup();
    assert.equal(await value(app), "300.00");
  });

  test("un envoi associé avec mémorisation : celui-ci ET le suivant vers la même adresse deviennent internes", async () => {
    const { app, okx } = await setup();
    const s1 = (await app.activeTransactions()).find((t) => t.externalId === "s1")!;
    const r = await app.markSentToOwnAccount(s1.id, okx.id, true);
    assert.equal(r.address, DEPOSIT);
    const act = await app.activeTransactions();
    assert.equal(act.filter((t) => t.type === "INTERNAL_TRANSFER" && t.counterWalletId === okx.id).length, 2, "le second envoi est reconnu par l'adresse");
    assert.equal(await value(app), "500.00", "100 ATOM toujours à moi (60 adresse + 40 OKX) × 5 €");
    assert.deepEqual(await app.depositAddresses(okx.id), [DEPOSIT]);
    const atom = (await app.dashboard()).report.positions.find((p) => p.asset === "atom")!;
    assert.equal(atom.costBasis.toFixed(2), "300.00", "prix de revient intact : ni vente ni perte");
  });

  test("adresse de dépôt enregistrée AVANT : les envois sont reconnus sans rien cocher", async () => {
    const { app, okx } = await setup();
    await app.addDepositAddress(okx.id, DEPOSIT.toUpperCase());
    assert.equal(await value(app), "500.00");
  });

  test("annulation : tout redevient comme avant", async () => {
    const { app, okx } = await setup();
    const s1 = (await app.activeTransactions()).find((t) => t.externalId === "s1")!;
    await app.markSentToOwnAccount(s1.id, okx.id, true);
    await app.unmarkSentToOwnAccount(s1.id, true);
    assert.equal(await value(app), "300.00");
    assert.deepEqual(await app.depositAddresses(okx.id), []);
  });

  test("adresse invalide refusée", async () => {
    const { app, okx } = await setup();
    await assert.rejects(app.addDepositAddress(okx.id, "pas une adresse"));
  });
});
