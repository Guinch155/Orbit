/** Achat simulé dans la projection d'un token : tout est INVENTÉ. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Dec } from "../src/core/decimal/decimal";
import { costSplit } from "../src/core/cost";
import { parseAmount, projectCost, projectTokens } from "../src/core/projection";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";
const D = (x: string | number) => Dec.from(String(x));

test("achat sous le prix de revient : il baisse ; au-dessus : il monte ; au même prix : il ne bouge pas", () => {
  const o = { costBasis: D(300), known: D(100) }; // revient 3
  assert.equal(projectCost(o)!.toString(), "3");
  assert.equal(projectCost({ ...o, spent: D(200), bought: D(100) })!.toString(), "2.5"); // acheté à 2
  assert.equal(projectCost({ ...o, spent: D(500), bought: D(100) })!.toString(), "4"); // acheté à 5
  assert.equal(projectCost({ ...o, spent: D(300), bought: D(100) })!.toString(), "3");
});
test("achat puis staking : les deux effets s'ajoutent, les rewards des tokens achetés comptent", () => {
  const q = projectTokens({ quantity: D(200), staked: D(200), apr: 0.1, compound: false, years: 1 }), gain = q.sub(D(200));
  assert.equal(gain.toString(), "20");
  assert.equal(projectCost({ costBasis: D(300), known: D(100), spent: D(200), bought: D(100), rewards: gain })!.toFixed(6), (500 / 220).toFixed(6));
});
test("tokens gratuits seulement : un achat donne un prix de revient ; rien de détenu à coût connu : pas de chiffre inventé", () => {
  assert.equal(projectCost({ costBasis: Dec.ZERO, known: D(50), spent: D(100), bought: D(50) })!.toString(), "1");
  assert.equal(projectCost({ costBasis: Dec.ZERO, known: Dec.ZERO }), null);
});
test("montants tapés au téléphone", () => {
  for (const [v, r] of [["500", "500"], ["1 500,50", "1500.5"], ["1500.5", "1500.5"], ["500 €", "500"], ["0,00012", "0.00012"]] as const) assert.equal(parseAmount(v)?.toString(), r, v);
  for (const v of ["", "0", "-5", "abc", "1,2,3", "1e9", "9".repeat(30)]) assert.equal(parseAmount(v), null, v);
});
test("application : point de départ identique à la liste des tokens, et la simulation redonne un vrai achat", async () => {
  const repos = createMemoryRepositories(), provider = { id: "p", async current(ids: string[]) { return new Map(ids.map((i) => [i, { price: D(2), change24h: null, marketCap: null }])); }, async range() { return []; } };
  const app = new PortfolioApp({ repos, priceProviders: () => [provider], fetchFn: async () => new Response("", { status: 503 }) } as never) as any;
  const w = await app.addWallet({ name: "X", network: "manual", address: "" });
  const tx = (id: string, type: string, quantity: string, fiatValue: string | null, day: number, x = {}) => ({ id, walletId: w.id, timestamp: `2025-01-0${day}T12:00:00.000Z`, type, asset: "atom", quantity, currency: "EUR", fiatValue, source: "manual", status: "OK", ...x });
  await repos.transactions.insertMany([tx("a", "BUY", "100", "300", 1), tx("m", "TRANSFER_IN", "50", null, 2, { costBasisOverride: "0", notes: "[coût manquant] exemple" })] as never); app.changed();
  const before = await app.projectionInputs("atom"), pos = (await app.dashboard()).report.positions.find((p: any) => p.asset === "atom");
  assert.equal(before.averageCost.toString(), "3"); assert.equal(costSplit(pos, (await app.missingCost()).get("atom")).revient!.toString(), "3"); // pas 2 : les 50 ne sont pas gratuits
  const sim = projectCost({ costBasis: before.costBasis, known: before.known, spent: D(200), bought: D(100) })!;
  await repos.transactions.insertMany([tx("b", "BUY", "100", "200", 3)] as never); app.changed();
  assert.equal((await app.projectionInputs("atom")).averageCost.toString(), sim.toString()); assert.equal(sim.toString(), "2.5");
});
