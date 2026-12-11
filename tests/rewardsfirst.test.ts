import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { computePortfolio, Dec } from "../src/core/index";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const TXS = [
  tx("BUY", "atom", "1000", { fiatValue: "3000", timestamp: "2025-01-01T00:00:00Z" }),
  tx("STAKING_REWARD", "atom", "200", { timestamp: "2025-06-01T00:00:00Z" }),
  tx("SWAP", "atom", "100", { counterAsset: "inj", counterQuantity: "40", timestamp: "2025-09-01T00:00:00Z" }),
];

describe("« Payé avec mes rewards »", () => {
  for (const method of ["AVERAGE_COST", "FIFO", "LIFO"] as const) {
    test(`${method} : 100 ATOM échangés pris dans les 200 ATOM gratuits → l'INJ coûte 0 €`, () => {
      const off = computePortfolio(TXS as never, new Map(), { method, swapMode: "carryover" });
      const on = computePortfolio(TXS as never, new Map(), { method, swapMode: "carryover", rewardsFirst: new Set(["atom"]) });
      const p = (r: typeof on, a: string) => r.positions.find((x) => x.asset === a)!;
      if (method === "AVERAGE_COST") assert.equal(p(off, "inj").costBasis.toFixed(2), "250.00", "sans la règle : 100 × 2,50 € (coût moyen)");
      assert.equal(p(on, "inj").costBasis.toFixed(2), "0.00", "avec la règle : gratuit");
      assert.equal(p(on, "atom").costBasis.toFixed(2), "3000.00", "les 3 000 € restent sur les ATOM achetés");
      assert.equal(p(on, "atom").quantity.toFixed(0), "1100");
      assert.equal(p(on, "atom").staking.heldQuantity.toFixed(0), "100", "il reste 100 ATOM de rewards");
      // le total ne change jamais
      const total = (r: typeof on) => Dec.sum(r.positions.map((x) => x.costBasis)).toFixed(2);
      assert.equal(total(on), total(off));
    });
  }

  test("plus d'ATOM échangés que de rewards : le reste au coût des ATOM achetés", () => {
    const txs = [...TXS.slice(0, 2), tx("SWAP", "atom", "300", { counterAsset: "inj", counterQuantity: "120", timestamp: "2025-09-01T00:00:00Z" })];
    const r = computePortfolio(txs as never, new Map(), { method: "AVERAGE_COST", swapMode: "carryover", rewardsFirst: new Set(["atom"]) });
    const inj = r.positions.find((x) => x.asset === "inj")!;
    assert.equal(inj.costBasis.toFixed(2), "300.00", "200 gratuits + 100 achetés à 3 €");
  });

  test("aperçu avant activation, puis activation token par token", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    // ces tests partent de l'ancien comportement (règle « rewards d'abord » token par token) : désactivée par défaut ici
    await app.repos.settings.set("rewards_first_all", "0");
    await app.repos.transactions.insertMany(TXS.map((t, i) => ({ ...t, source: "manual", externalId: "r" + i })));
    const pv = await app.rewardsFirstPreview("atom");
    assert.equal(pv.on, false);
    const inj = pv.changes.find((c) => c.asset === "inj")!;
    assert.equal(inj.before!.toFixed(2), "6.25", "250 € ÷ 40 INJ");
    assert.equal(inj.after!.toFixed(2), "0.00");
    const atom = pv.changes.find((c) => c.asset === "atom")!;
    assert.equal(atom.after!.toFixed(4), (3000 / 1100).toFixed(4), "ATOM restants : 3 000 € ÷ 1 100");
    await app.setRewardsFirst("atom", true);
    assert.deepEqual([...app.engineOpts(await app.settings()).rewardsFirst], ["atom"]);
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((x) => x.asset === "inj")!.costBasis.toFixed(2), "0.00", "appliqué partout");
    await app.setRewardsFirst("atom", false);
    assert.equal((await app.dashboard()).report.positions.find((x) => x.asset === "inj")!.costBasis.toFixed(2), "250.00", "retiré : tout revient comme avant");
  });
});

describe("« Rewards d'abord » par défaut", () => {
  test("actif sur tous les tokens sans réglage ; un token peut en être retiré", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const eo = () => app.settings().then((s) => app.engineOpts(s).rewardsFirst);
    assert.equal((await eo()).has("atom"), true);
    assert.equal((await eo()).has("steth"), true);
    await app.setRewardsFirst("steth", false);
    assert.equal((await eo()).has("steth"), false);
    assert.equal((await eo()).has("atom"), true);
    await app.setRewardsFirst("steth", true);
    assert.equal((await eo()).has("steth"), true);
  });
});
