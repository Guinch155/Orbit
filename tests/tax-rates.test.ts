/** Taux d'impôt : liste publiée = liste d'Orbit ; un nouveau taux s'applique sans mise à jour, une liste douteuse jamais (données inventées). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Dec } from "../src/core/decimal/decimal";
import { BUILT_IN_RATES, parseTaxRates, ratesFor, ratesToJson } from "../src/core/tax/rates";
import { createMemoryRepositories } from "../src/database/memory";
import type { Transaction } from "../src/domain/types";
import { PortfolioApp } from "../src/services/app";
import { RATES_URL, refreshTaxRates } from "../src/services/platform-update";

type J = { format: number; checked: string; confirmed: number; rates: Record<string, unknown>[] };
const next = (f: (j: J) => void = () => {}, checked = "2028-01-10") => { const j = JSON.parse(JSON.stringify(ratesToJson())) as J; j.checked = checked; f(j); return JSON.stringify(j); };
const at = (y: number, raw?: string) => { const r = ratesFor(y, raw); return `${r.ir} + ${r.ps} = ${r.total}${r.provisional ? " ?" : ""}`; };

test("fichier publié = taux d'Orbit ; taux connus inchangés, année non confirmée dite provisoire", () => {
  const raw = readFileSync("data/fiscalite.json", "utf8"); assert.deepEqual(JSON.parse(raw), JSON.parse(JSON.stringify(ratesToJson()))); assert.deepEqual(parseTaxRates(raw), BUILT_IN_RATES);
  assert.equal(at(2023), "0.128 + 0.172 = 0.3"); assert.equal(at(2026), "0.128 + 0.186 = 0.314"); assert.equal(at(2027), "0.128 + 0.186 = 0.314 ?"); assert.equal(at(2028), "0.128 + 0.186 = 0.314 ?");
});
test("liste douteuse : refusée en entier, les taux d'Orbit restent", () => {
  const bad: [string, string][] = [["page web", "<html>"], ["plus ancienne", next(() => {}, "2026-06-01")], ["format inconnu", next((j) => { j.format = 2; })], ["vide", next((j) => { j.rates = []; })], ["taux énorme", next((j) => { j.rates[1]!.ps = "0.9"; })], ["pourcentage au lieu d'une fraction", next((j) => { j.rates[1]!.ps = "18.6"; })], ["nombre au lieu d'un texte", next((j) => { j.rates[1]!.ps = 0.186; })],
    ["années en désordre", next((j) => { j.rates.reverse(); })], ["années passées retirées", next((j) => { j.rates.shift(); })], ["année trop lointaine", next((j) => { j.rates.push({ from: 2035, ir: "0.128", ps: "0.2" }); })], ["année future dite certaine", next((j) => { j.confirmed = 2030; })], ["confirmation retirée", next((j) => { j.confirmed = 2025; })]];
  for (const [why, raw] of bad) { assert.equal(parseTaxRates(raw), null, why); assert.equal(at(2026, raw), "0.128 + 0.186 = 0.314", why); }
});
test("nouveau taux voté : lu une fois par jour et appliqué à la bonne année, sans toucher aux autres", async () => {
  const repos = createMemoryRepositories(), NOW = Date.parse("2028-01-12T10:00:00Z"), app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }), now: () => NOW } as never);
  await repos.wallets.insert({ id: "w", name: "Test", network: "manual", address: null, isOwned: true, createdAt: "2026-01-01T00:00:00Z", lastSync: null, syncCursor: null } as never); await repos.assets.ensure("atom");
  const tx = (id: string, day: string, type: string, quantity: string, fiatValue: string) => ({ id, externalId: id, walletId: "w", type, asset: "atom", quantity, fiatValue, currency: "EUR", status: "OK", source: "manual", timestamp: day + "T10:00:00.000Z" }) as unknown as Transaction;
  await repos.transactions.insertMany([tx("a", "2026-01-05", "BUY", "100", "1000"), tx("v1", "2026-06-05", "SELL", "50", "1000"), tx("v2", "2027-06-05", "SELL", "50", "1000")]);
  await repos.prices.save(["2026-06-05", "2027-06-05"].map((d) => ({ asset_id: "atom", timestamp: d + "T09:59:00Z", price: "20", currency: "EUR", source: "mock" })) as never);
  const before = [await app.taxReport(2026), await app.taxReport(2027)]; for (const r of before) { assert.ok(r.net.isPos() && r.complete); assert.equal(r.pfu.toString(), r.net.mul(Dec.from("0.314")).round(2).toString()); } assert.equal(before[1]!.rates.provisional, true);
  let calls = 0; const body = next((j) => { j.confirmed = 2027; j.rates.push({ from: 2027, ir: "0.128", ps: "0.2" }); }), f = async (u: string) => { assert.equal(u, RATES_URL); calls++; return new Response(body); };
  assert.equal(await refreshTaxRates(app, f, NOW), "new"); assert.equal(await refreshTaxRates(app, f, NOW + 3600_000), "skipped"); assert.equal(calls, 1);
  const after = [await app.taxReport(2026), await app.taxReport(2027)]; assert.equal(after[0]!.pfu.toString(), before[0]!.pfu.toString(), "2026 inchangé");
  assert.equal(after[1]!.pfu.toString(), after[1]!.net.mul(Dec.from("0.328")).round(2).toString()); assert.equal(after[1]!.rates.provisional, false); assert.equal(after[1]!.net.toString(), before[1]!.net.toString(), "seul le taux change");
});
