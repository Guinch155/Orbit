import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { computeFrenchTax } from "../src/core/tax/france";
import { ratesFor } from "../src/core/tax/rates";
import { Dec } from "../src/core/index";
import { eqDec } from "./helpers";

const c = (date: string, price: number, vgp: number | null, fees = 0) => ({ txId: date, date, asset: "btc", quantity: Dec.ONE, price: Dec.from(price), fees: Dec.from(fees), portfolioValue: vgp === null ? null : Dec.from(vgp), portfolioValueSource: "calculée" as const });

describe("Fiscalité française (art. 150 VH bis)", () => {
  test("exemple de la méthode du portefeuille global, deux cessions successives", () => {
    // 10 000 € investis ; vente de 15 000 € quand le portefeuille vaut 30 000 €
    // fraction d'acquisition = 10 000 × 15 000 / 30 000 = 5 000 → PV 10 000 €
    const acq = [{ date: "2026-01-10T00:00:00.000Z", amount: Dec.from(10000) }];
    const r = computeFrenchTax(acq, [c("2026-03-01T00:00:00.000Z", 15000, 30000), c("2026-06-01T00:00:00.000Z", 5000, 10000)], 2026);
    eqDec(r.lines[0]!.l224!, 10000);
    eqDec(r.lines[1]!.l221, 5000, "fractions déjà imputées");
    eqDec(r.lines[1]!.l223, 5000, "prix total d'acquisition net");
    eqDec(r.lines[1]!.l224!, 2500, "5 000 − 5 000 × 5 000 / 10 000");
    eqDec(r.net, 12500);
    eqDec(r.pfu, "3925", "31,4 %");
  });

  test("seuil de 305 € : exonéré", () => {
    const r = computeFrenchTax([{ date: "2026-01-01T00:00:00.000Z", amount: Dec.from(100) }], [c("2026-02-01T00:00:00.000Z", 300, 1000)], 2026);
    assert.equal(r.exempt, true);
    eqDec(r.pfu, 0);
  });

  test("frais de cession déduits ; moins-value de l'année non imposée", () => {
    const r = computeFrenchTax([{ date: "2026-01-01T00:00:00.000Z", amount: Dec.from(10000) }], [c("2026-05-01T00:00:00.000Z", 2000, 5000, 20)], 2026);
    eqDec(r.lines[0]!.l224!, Dec.from(1980).sub(4000).toString(), "1 980 − 10 000 × 2 000 / 5 000");
    assert.ok(r.net.isNeg());
    eqDec(r.pfu, 0);
  });

  test("valeur du portefeuille inconnue : calcul signalé incomplet", () => {
    const r = computeFrenchTax([{ date: "2026-01-01T00:00:00.000Z", amount: Dec.from(100) }], [c("2026-02-01T00:00:00.000Z", 1000, null)], 2026);
    assert.equal(r.complete, false);
    assert.equal(r.lines[0]!.l224, null);
  });

  test("taux : 31,4 % pour les plus-values déclarées à partir de 2026, 30 % avant", () => {
    eqDec(ratesFor(2026).total, "0.314");
    eqDec(ratesFor(2025).total, "0.314");
    eqDec(ratesFor(2024).total, "0.3");
  });

  test("option barème : tranche à 11 % + prélèvements sociaux", () => {
    const r = computeFrenchTax([{ date: "2026-01-01T00:00:00.000Z", amount: Dec.from(1000) }], [c("2026-02-01T00:00:00.000Z", 2000, 2000)], 2026);
    eqDec(r.net, 1000);
    eqDec(r.bareme(11), "296", "1 000 × (11 % + 18,6 %)");
    eqDec(r.pfu, "314");
  });
});

import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

describe("Rapport fiscal dans l'app", () => {
  test("vente contre des euros : valeur du portefeuille calculée depuis l'historique ; swaps ignorés ; Binance à déclarer", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const bnb = await app.binanceWallet();
    await app.setTaxAccount(bnb, { status: "foreign", opened: "2024-01-01", closed: "" });
    await app.repos.prices.save([
      { asset_id: "atom", timestamp: "2026-03-01T00:00:00.000Z", price: "8", currency: "EUR", source: "test" },
      { asset_id: "osmo", timestamp: "2026-03-01T00:00:00.000Z", price: "1", currency: "EUR", source: "test" },
    ]);
    await app.addTransaction({ walletId: bnb, timestamp: "2026-01-05T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "1000", fiatValue: "5000", currency: "EUR" });
    await app.addTransaction({ walletId: bnb, timestamp: "2026-02-01T00:00:00.000Z", type: "SWAP", asset: "atom", quantity: "100", counterAsset: "osmo", counterQuantity: "800", currency: "EUR" });
    await app.addTransaction({ walletId: bnb, timestamp: "2026-03-02T00:00:00.000Z", type: "SELL", asset: "atom", quantity: "100", fiatValue: "800", feeAsset: "EUR", feeAmount: "8", currency: "EUR" });
    const r = await app.taxReport(2026);
    assert.equal(r.lines.length, 1, "seule la vente en euros est imposable (pas le swap)");
    eqDec(r.lines[0]!.l212!, 900 * 8 + 800 * 1, "900 ATOM × 8 € + 800 OSMO × 1 €");
    eqDec(r.lines[0]!.l224!, Dec.from(792).sub(Dec.from(5000).mul(800).div(8000)).toString(), "792 − 5 000 × 800 / 8 000 = 292");
    assert.deepEqual(r.exchanges.map((e) => e.name), ["Binance"]);
    assert.match(await app.exportForm2086Csv(2026), /224 Plus-values et moins-values/);
  });

  test("ton cas : aucune vente contre des euros → rien à déclarer en plus-value", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const bnb = await app.binanceWallet();
    await app.setTaxAccount(bnb, { status: "foreign", opened: "2024-01-01", closed: "" });
    await app.addTransaction({ walletId: bnb, timestamp: "2026-03-18T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "500", currency: "EUR" });
    const r = await app.taxReport(2026);
    assert.equal(r.lines.length, 0);
    eqDec(r.pfu, 0);
    assert.equal(r.exchanges.length, 1, "le compte Binance reste à déclarer (3916-bis)");
  });
});

test("une valorisation manquante bloque les années dépendantes uniquement", () => {
  const acq = [{ date: "2025-01-05T10:00:00Z", amount: Dec.from(1000) }];
  const sales = [c("2025-06-01T10:00:00Z", 500, null), c("2026-06-01T10:00:00Z", 500, 2000)];
  assert.equal(computeFrenchTax(acq, sales, 2024).complete, true);
  const report = computeFrenchTax(acq, sales, 2026);
  assert.equal(report.firstMissingYear, 2025);
  assert.equal(report.complete, false);
  assert.equal(report.lines[0]!.l224, null);
  assert.equal(report.lines[0]!.l212!.toNumber(), 2000);
  sales[0] = c("2025-06-01T10:00:00Z", 500, 2000);
  const corrected = computeFrenchTax(acq, sales, 2026);
  assert.ok(corrected.complete);
  eqDec(corrected.net, "312.5");
});
