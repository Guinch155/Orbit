import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { computePortfolio, Dec } from "../src/core/index";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";
import { detectSnapshot, type Cell } from "../src/services/import/importer";
import { tx, eqDec, prices } from "./helpers";

describe("Capital réellement versé ≠ cost basis", () => {
  test("solde d'ouverture acheté avec des plus-values réinjectées", () => {
    // 4 000 ATOM qui ont coûté 20 000 €, mais seuls 5 000 € sont sortis de la banque
    const t = tx("DEPOSIT", "atom", 4000, { costBasisOverride: "20000", investedOverride: "5000" });
    const r = computePortfolio([t], prices({ atom: 2 }));
    const s = r.summary;
    eqDec(s.costBasis, 20000);
    eqDec(s.capitalIn, 5000);
    eqDec(s.unrealizedPnl, -12000, "par rapport au coût des positions");
    eqDec(s.historicalPnl, 15000, "plus-values passées réinjectées");
    eqDec(s.totalPnl, 3000, "par rapport au capital versé : en positif");
    eqDec(s.currentValue.sub(s.netInvested), s.totalPnl.toString(), "identité comptable respectée");
  });

  test("répartition du capital déclaré sur les soldes d'ouverture, puis retour arrière", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const grid: Cell[][] = [["Nom de la crypto", "Nombre d'actifs", "Prix unitaire moyen (€)"], ["ATOM", 15068, 4.59], ["stETH", 3.1638, 2314.7], ["LINK", 44.22, 22.59]];
    await app.commitSnapshot("t.ods", grid, 0, detectSnapshot(grid[0]!)!, { date: "2025-11-02T23:59:59.000Z", currency: "EUR", walletId: null });
    const { count, totalCost } = await app.setHistoricalCapital("25000");
    assert.equal(count, 3);
    const ob = await app.openingBalances();
    eqDec(Dec.sum(ob.map((t) => Dec.from(t.investedOverride!))), 25000, "somme exacte");
    const s = computePortfolio(await app.transactions(), prices({ atom: "1.56", steth: 2398, link: "12.57" })).summary;
    eqDec(s.capitalIn, 25000);
    eqDec(s.historicalPnl, totalCost.sub(25000).toString());
    eqDec(s.totalPnl, s.currentValue.sub(25000).toString());
    await app.setHistoricalCapital(null);
    eqDec(computePortfolio(await app.transactions(), prices({ atom: 2 })).summary.capitalIn, totalCost.toString());
  });
});
