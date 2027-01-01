import { FISCAL } from "./helpers/fiscal";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

// Exemple inventé : un wallet dédié aux tips reçoit 2 ATOM (valant 9 € chacun ce jour-là)
const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (i === "cosmos") m.set(i, { price: Dec.from("10"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;
const TIPS = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
  const w = await app.addWallet({ name: "Tips", network: "cosmoshub", address: TIPS });
  await app.repos.transactions.insertMany([
    { ...tx("TRANSFER_IN", "atom", "2", { walletId: w.id, timestamp: "2027-02-03T14:00:00.000Z", fiatValue: "18", notes: "Depuis cosmos1quelquun" }), source: "sync:cosmoshub", externalId: "t1", txHash: "T1" },
    { ...tx("TRANSFER_IN", "atom", "1", { walletId: w.id, timestamp: "2028-05-06T09:00:00.000Z", fiatValue: "11", notes: "Depuis cosmos1autre" }), source: "sync:cosmoshub", externalId: "t2", txHash: "T2" },
  ]);
  await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "atom", liquid: "3", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.wallets.markSynced(w.id, "1");
  (app as unknown as { changed(): void }).changed();
  return { app, w };
}

describe("Wallet de tips (dons reçus)", () => {
  test("sans l'option : réceptions ordinaires (comptées dans « Tu as versé »)", async () => {
    const { app } = await setup();
    const d = await app.dashboard();
    assert.equal(d.report.summary.capitalIn.toFixed(2), "29.00");
    assert.equal((await app.tipsReceived()).length, 0);
  });

  test("avec l'option : revenu au cours du jour, aucun argent versé, prix de revient = valeur à réception", async () => {
    const { app, w } = await setup();
    await app.setTipWallet(w.id, true);
    const d = await app.dashboard();
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    assert.equal(d.report.summary.capitalIn.toFixed(2), "0.00", "un tip n'est pas de l'argent versé");
    assert.equal(atom.costBasis.toFixed(2), "29.00", "prix de revient = valeur le jour de la réception (pas 0 €)");
    assert.equal((await app.missingCost()).has("atom"), false, "jamais « coût manquant »");
    // résultat = valeur − versé : les tips sont un gain
    eqApprox(d.report.summary.currentValue.sub(d.report.summary.netInvested), d.report.summary.totalPnl);
    const tips = await app.tipsReceived();
    assert.deepEqual(tips.map((y) => [y.year, y.total.toFixed(2), y.rows.length]), [["2028", "11.00", 1], ["2027", "18.00", 1]]);
    const shown = (await app.transactions()).filter((t) => (t.notes ?? "").includes("[tip]"));
    assert.equal(shown.length, 2, "les réceptions s'affichent comme des tips");
  });

  test("option retirée : tout redevient comme avant", async () => {
    const { app, w } = await setup();
    await app.setTipWallet(w.id, true);
    await app.setTipWallet(w.id, false);
    assert.equal((await app.dashboard()).report.summary.capitalIn.toFixed(2), "29.00");
    assert.equal((await app.tipsReceived()).length, 0);
  });
});

describe("Tips reçus et annexe 2086", () => {
  test("la valeur à réception des tips entre dans le prix total d'acquisition (ligne 220)", { skip: !FISCAL }, async () => {
    const { app, w } = await setup();
    await app.setTipWallet(w.id, true);
    // vente de 1 ATOM contre 12 € en 2028, après les deux tips (18 € en 2027, 11 € en 2028)
    await app.repos.transactions.insertMany([{ ...tx("SELL", "atom", "1", { walletId: w.id, timestamp: "2028-07-01T10:00:00.000Z", fiatValue: "12" }), source: "manual", externalId: "v" }]);
    (app as unknown as { changed(): void }).changed();
    const r = await app.taxReport(2028);
    assert.equal(r.lines.length, 1);
    assert.equal(r.lines[0]!.l220.toFixed(2), "29.00", "18 + 11 € de tips");
  });
  test("sans l'option : réceptions hors prix d'acquisition (comme avant)", { skip: !FISCAL }, async () => {
    const { app, w } = await setup();
    await app.repos.transactions.insertMany([{ ...tx("SELL", "atom", "1", { walletId: w.id, timestamp: "2028-07-01T10:00:00.000Z", fiatValue: "12" }), source: "manual", externalId: "v" }]);
    (app as unknown as { changed(): void }).changed();
    const r = await app.taxReport(2028);
    assert.equal(r.lines[0]!.l220.toFixed(2), "0.00");
  });
});

function eqApprox(a: Dec, b: Dec) { assert.equal(a.toFixed(2), b.toFixed(2)); }
