import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { costSplit } from "../src/core/cost";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from(i === "theta-token" ? "0.168" : "1"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };

describe("Mode « report du coût » par défaut", () => {
  test("THETA obtenu avec un airdrop gratuit (DYM) : coûte 0 €, pas le cours du jour de l'échange", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "theta", "568", { fiatValue: "412.89", timestamp: "2023-01-27T00:00:00.000Z" }), source: "manual" },
      { ...tx("AIRDROP", "dym", "212.3", { timestamp: "2024-02-06T00:00:00.000Z" }), source: "manual" },
      // échangé au cours du jour : 212,3 DYM valaient ~1 000 € (≈ 2,50 € le THETA)
      { ...tx("SWAP", "dym", "212.3", { counterAsset: "theta", counterQuantity: "331.94", fiatValue: "1000", timestamp: "2024-03-31T00:00:00.000Z" }), source: "manual" },
    ]);
    assert.equal(await app.applyCostCarryoverDefault(), true, "bascule au premier lancement");
    assert.equal(await app.applyCostCarryoverDefault(), false, "une seule fois");
    const p = (await app.dashboard()).report.positions.find((x) => x.asset === "theta")!;
    assert.equal(p.costBasis.toFixed(2), "412.89", "seuls les euros réellement payés : le THETA issu du DYM gratuit coûte 0 €");
    assert.ok(costSplit(p).revient!.lt("0.62"), `prix de revient ≈ 0,60 €, pas 1,67 € (${costSplit(p).revient!.toFixed(3)})`);
    // retour possible au mode marché
    // Méthode unique (décision 5) : un ancien réglage « valeur de marché » n'a plus d'effet
    await app.setSetting("swap_mode", "market");
    const m = (await app.dashboard()).report.positions.find((x) => x.asset === "theta")!;
    assert.equal(m.costBasis.toFixed(2), "412.89", "le PRU ne dépend d'aucun réglage");
  });
});
