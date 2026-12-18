import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (i === "cosmos") m.set(i, { price: Dec.from("5"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
  const hub = await app.addWallet({ name: "Keplr", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
  const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
  await app.repos.transactions.insertMany([
    { ...tx("BUY", "atom", "100", { walletId: hub.id, fiatValue: "300", timestamp: "2025-01-01T10:00:00.000Z" }), source: "manual", externalId: "a" },
    // envoi de mon adresse vers mon compte OKX : un transfert entre mes comptes, pas une vente
    { ...tx("INTERNAL_TRANSFER", "atom", "40", { walletId: hub.id, counterWalletId: okx.id, timestamp: "2026-11-08T10:00:00.000Z" }), source: "manual", externalId: "b" },
    // achat sur OKX avec 200 € versés
    { ...tx("BUY", "atom", "20", { walletId: okx.id, fiatValue: "200", timestamp: "2026-11-09T10:00:00.000Z" }), source: "manual", externalId: "c" },
  ]);
  await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "60", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.wallets.markSynced(hub.id, "1");
  (app as unknown as { changed(): void }).changed();
  return { app, hub, okx };
}

describe("Comptes d'exchange actifs", () => {
  test("compte inactif (comportement d'avant) : ses avoirs ne comptent pas dans la valeur", async () => {
    const { app } = await setup();
    const d = await app.dashboard();
    assert.equal(d.global.value.toFixed(2), "300.00", "seulement les 60 ATOM de l'adresse × 5 €");
  });

  test("compte actif : ses avoirs calculés comptent ; l'envoi vers OKX garde son prix de revient", async () => {
    const { app, okx } = await setup();
    await app.setExchangeActive(okx.id, true);
    const d = await app.dashboard();
    assert.equal(d.global.value.toFixed(2), "600.00", "60 sur l'adresse + 60 sur OKX = 120 ATOM × 5 €");
    assert.equal(d.global.versed.toFixed(2), "500.00", "300 € + 200 € versés");
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    assert.equal(atom.quantity.toFixed(0), "120");
    assert.equal(atom.costBasis.toFixed(2), "500.00", "le transfert ne change pas le coût : ni vente ni perte");
    assert.equal(d.adjustments.length, 0, "aucune correction : l'historique explique le solde de l'adresse");
  });

  test("avoirs calculés du compte, et contrôle avec le solde affiché par l'exchange", async () => {
    const { app, okx } = await setup();
    await app.setExchangeActive(okx.id, true);
    let acc = (await app.exchangeAccounts()).find((a) => a.id === okx.id)!;
    assert.equal(acc.active, true);
    assert.equal(acc.rows[0]!.quantity.toFixed(0), "60", "40 reçus + 20 achetés");
    assert.equal(acc.value.toFixed(2), "300.00");
    assert.equal(acc.rows[0]!.gap, null, "pas de contrôle saisi");
    await app.setDeclaredBalance(okx.id, "atom", "55,5");
    acc = (await app.exchangeAccounts()).find((a) => a.id === okx.id)!;
    assert.equal(acc.rows[0]!.gap!.toFixed(1), "4.5", "Orbit calcule 60, OKX affiche 55,5 : il manque un mouvement de 4,5");
    await app.setDeclaredBalance(okx.id, "atom", null);
    assert.equal((await app.exchangeAccounts()).find((a) => a.id === okx.id)!.rows[0]!.gap, null);
  });
});

describe("Comprendre l'écart d'un compte d'exchange", () => {
  test("chaque mouvement du compte, son origine, le total au fil du temps et les doublons probables", async () => {
    const { app, okx } = await setup();
    // le même dépôt, aussi présent dans un relevé importé (exemple inventé) : compté deux fois
    await app.repos.transactions.insertMany([
      { ...tx("TRANSFER_IN", "atom", "40", { walletId: okx.id, timestamp: "2026-11-08T14:00:00.000Z", notes: "Dépôt sur l'exchange" }), source: "import:test", externalId: "d" },
    ]);
    (app as unknown as { changed(): void }).changed();
    await app.setExchangeActive(okx.id, true);
    const m = await app.exchangeMovements(okx.id, "atom");
    assert.deepEqual(m.rows.map((r) => [r.origin, r.delta.toFixed(0), r.total.toFixed(0)]), [
      ["linked", "40", "40"], // envoi de l'adresse Keplr rapproché
      ["import", "40", "80"], // dépôt du relevé
      ["manual", "20", "100"],
    ]);
    assert.equal(m.rows[0]!.detail, "Keplr");
    assert.deepEqual(m.rows.map((r) => r.duplicate), [true, true, false], "même quantité entrée deux fois le même jour : signalé");
    const acc = (await app.exchangeAccounts()).find((a) => a.id === okx.id)!;
    assert.equal(m.total.toFixed(0), acc.rows[0]!.quantity.toFixed(0), "même total que le calcul du compte");
  });
});
