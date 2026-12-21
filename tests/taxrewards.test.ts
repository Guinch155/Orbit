import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

// Exemple inventé : 10 ATOM achetés 100 €, 2 rewards (6 € puis 4 € à la réception), vente de 5 ATOM pour 80 €
const prov = { id: "p", async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
const ADDR = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";
async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
  const w = await app.addWallet({ name: "W", network: "cosmoshub", address: ADDR });
  await app.repos.transactions.insertMany([
    { ...tx("BUY", "atom", "10", { walletId: w.id, timestamp: "2027-01-10T10:00:00.000Z", fiatValue: "100" }), source: "manual", externalId: "b" },
    { ...tx("STAKING_REWARD", "atom", "0.6", { walletId: w.id, timestamp: "2027-03-01T10:00:00.000Z", fiatValue: "6" }), source: "manual", externalId: "r1" },
    { ...tx("STAKING_REWARD", "atom", "0.4", { walletId: w.id, timestamp: "2027-04-01T10:00:00.000Z", fiatValue: "4" }), source: "manual", externalId: "r2" },
    { ...tx("STAKING_REWARD", "atom", "0.1", { walletId: w.id, timestamp: "2027-04-15T10:00:00.000Z" }), source: "manual", externalId: "r3" },
    { ...tx("SELL", "atom", "5", { walletId: w.id, timestamp: "2027-06-01T10:00:00.000Z", fiatValue: "80" }), source: "manual", externalId: "s" },
  ]);
  await app.setTaxPortfolioValue((await app.repos.transactions.all()).find((t) => t.type === "SELL")!.id, "160");
  return app;
}

describe("Fiscalité : rewards de staking à 0 € ou en revenus", () => {
  test("par défaut (0 €) : les rewards n'entrent pas dans le prix d'acquisition", async () => {
    const app = await setup();
    const r = await app.taxReport(2027);
    assert.equal(r.income.mode, "zero");
    assert.equal(r.lines[0]!.l220.toFixed(2), "100.00");
    assert.equal(r.net.toFixed(2), "30.00", "80 − 100 × 80/160");
  });
  test("en revenus : valeur à réception ajoutée au prix d'acquisition, base BNC après 34 %", async () => {
    const app = await setup();
    await app.setSetting("tax_rewards_mode", "income");
    const r = await app.taxReport(2027);
    assert.equal(r.income.mode, "income");
    assert.equal(r.lines[0]!.l220.toFixed(2), "110.00", "100 € + 6 € + 4 € de rewards");
    assert.equal(r.net.toFixed(2), "25.00", "80 − 110 × 80/160");
    assert.equal(r.income.value.toFixed(2), "10.00");
    assert.equal(r.income.taxableBase.toFixed(2), "0.00", "10 € − abattement minimum de 305 €"); // micro-BNC : abattement de 34 % mais au moins 305 € (art. 102 ter) → 10 € de rewards, base 0
    assert.equal(r.income.unpriced, 1, "un reward sans cours est signalé");
    assert.deepEqual(r.income.byMonth.map((m) => [m.key, m.count]), [["2027-03", 1], ["2027-04", 2]]);
  });
  test("comparaison : on peut calculer l'autre mode sans changer le réglage", async () => {
    const app = await setup();
    const other = await app.taxReport(2027, { rewardsMode: "income" });
    assert.equal(other.net.toFixed(2), "25.00");
    assert.equal((await app.taxReport(2027)).net.toFixed(2), "30.00");
  });
});
