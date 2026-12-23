import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { buildTaxDossier } from "../src/services/tax-dossier";
import { tx } from "./helpers";

// Exemple inventé : 1 000 € d'ATOM et 100 € d'un token disparu ; vente d'ATOM pour 500 €.
async function make() {
  const repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  const w = await app.addWallet({ name: "Compte fictif", network: "manual", address: "" });
  const T = (type: "BUY" | "SELL", asset: string, q: string, fiatValue: string | null, timestamp: string, id: string) => ({ ...tx(type, asset, q, { walletId: w.id, fiatValue, timestamp }), source: "import:okx", externalId: id });
  await repos.transactions.insertMany([
    T("BUY", "atom", "100", "1000", "2025-01-10T10:00:00.000Z", "1"),
    T("BUY", "mort", "10", "100", "2025-01-11T10:00:00.000Z", "2"),
    T("SELL", "atom", "40", "500", "2025-06-01T10:00:00.000Z", "3"),
  ]);
  const P = (asset_id: string, price: string, timestamp: string) => ({ asset_id, currency: "EUR", price, timestamp, source: "test" });
  await repos.prices.save([P("atom", "12", "2025-06-01T09:00:00.000Z"), P("mort", "10", "2025-02-01T09:00:00.000Z")]);
  return app;
}

test("token disparu : dernier cours connu, valeur nulle ou prix saisi ; annulable ; noté dans le dossier", async () => {
  const app = await make();
  let r = await app.taxReport(2025);
  assert.equal(r.complete, false, "jamais inventé sans réponse");
  const m = r.missingValuations[0]!.prices[0]!;
  assert.equal(m.asset, "mort"); assert.equal(m.last!.price.toString(), "10"); assert.match(m.last!.date, /^2025-02-01/);

  await app.setTaxPrice("mort", { kind: "last" });
  r = await app.taxReport(2025);
  assert.equal(r.complete, true);
  assert.equal(r.lines[0]!.l212!.toString(), "1300"); // 100 × 12 + 10 × 10
  assert.equal(r.lines[0]!.portfolioValueSource, "estimée");
  assert.equal(r.estimates[0]!.how, "last");
  const pdf = new TextDecoder("latin1").decode((await buildTaxDossier(app, 2025)).pdf);
  assert.match(pdf, /dernier cours connu \\\(01\/02\/2025/);

  await app.setTaxPrice("mort", { kind: "zero" });
  r = await app.taxReport(2025);
  assert.equal(r.lines[0]!.l212!.toString(), "1200");

  await app.setTaxPrice("mort", { kind: "value", price: "3" }, r.lines[0]!.txId);
  r = await app.taxReport(2025);
  assert.equal(r.lines[0]!.l212!.toString(), "1230", "le prix saisi pour une vente passe avant la réponse générale");

  for (const e of r.estimates) await app.setSetting(e.key, "");
  await app.setTaxPrice("mort", null);
  assert.equal((await app.taxReport(2025)).complete, false, "annulé : de nouveau demandé");
});

test("un cours connu n'est jamais remplacé par une réponse", async () => {
  const app = await make();
  await app.setTaxPrice("atom", { kind: "zero" });
  await app.setTaxPrice("mort", { kind: "zero" });
  assert.equal((await app.taxReport(2025)).lines[0]!.l212!.toString(), "1200");
});

test("achat sans prix : 0 € accepté ; vente sans prix : cours du jour accepté", async () => {
  const repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  const w = await app.addWallet({ name: "Compte fictif", network: "manual", address: "" });
  await repos.transactions.insertMany([
    { ...tx("BUY", "atom", "100", { walletId: w.id, fiatValue: null, timestamp: "2025-01-10T10:00:00.000Z" }), source: "import:okx", externalId: "1" },
    { ...tx("SELL", "atom", "40", { walletId: w.id, fiatValue: null, timestamp: "2025-06-01T10:00:00.000Z" }), source: "import:okx", externalId: "2" },
  ]);
  await repos.prices.save([{ asset_id: "atom", currency: "EUR", price: "12", timestamp: "2025-06-01T09:00:00.000Z", source: "test" }]);
  let r = await app.taxReport(2025);
  assert.equal(r.complete, false);
  const [buy, sell] = r.inputIssues.map((i) => i.txId);
  assert.equal(r.issueChoices.get(buy!)!.value, "zero");
  assert.equal(r.issueChoices.get(sell!)!.amount.toString(), "480");
  await app.setTaxEstimate(buy!, "zero"); await app.setTaxEstimate(sell!, "market");
  r = await app.taxReport(2025);
  assert.equal(r.complete, true);
  assert.equal(r.net.toString(), "480", "sans prix d'achat, toute la vente est une plus-value : jamais trop peu");
  assert.deepEqual(r.estimates.map((e) => e.how).sort(), ["purchase-zero", "sale-market"]);
});
