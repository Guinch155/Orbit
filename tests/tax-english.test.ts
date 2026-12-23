import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { buildTaxDossier } from "../src/services/tax-dossier";
import { missingTaxText, taxDoc } from "../src/services/tax-lang";
import { EN_TAX } from "../src/services/tax-lang-en";
import { Dec } from "../src/core/decimal/decimal";
import { tx } from "./helpers";

const marks = (s: string) => [...new Set(s.match(/\{\d+\}/g) ?? [])].sort().join();

test("dictionnaire fiscal : aucune valeur ajoutée ni perdue dans la traduction", () => {
  const plural = "{0} cession{1} imposable{2} (vente contre des euros ou paiement d'un bien/service). Résultat net :"; // pluriel français du second mot
  for (const [fr, en] of Object.entries(EN_TAX)) if (fr !== plural) assert.equal(marks(en), marks(fr), fr);
});

test("dossier fiscal en anglais : tout est traduit, mêmes montants, français par défaut", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  const w = await app.addWallet({ name: "OKX", network: "manual", address: "" });
  await app.setTaxAccount(w.id, { status: "foreign", opened: "2024-05-01", closed: "" });
  const T = (type: "BUY" | "SELL" | "SWAP" | "STAKING_REWARD", q: string, o: object, id: string) => ({ ...tx(type, "atom", q, { walletId: w.id, ...o }), source: "import:okx", externalId: id });
  await app.repos.transactions.insertMany([
    T("BUY", "100", { fiatValue: "1000", timestamp: "2025-01-10T10:00:00.000Z" }, "1"),
    T("SWAP", "5", { counterAsset: "usdc", counterQuantity: "50", fiatValue: "45", timestamp: "2025-02-10T10:00:00.000Z" }, "2"),
    T("STAKING_REWARD", "1", { fiatValue: "10", timestamp: "2025-03-10T10:00:00.000Z" }, "3"),
    T("SELL", "40", { fiatValue: "600.5", timestamp: "2025-06-01T10:00:00.000Z" }, "4"),
  ]);
  await app.setTaxPortfolioValue((await app.transactions()).find((t) => t.type === "SELL")!.id, "2000");
  missingTaxText.clear();
  const en = await buildTaxDossier(app, 2025, { lang: "en" });
  assert.deepEqual([...missingTaxText], []);
  assert.equal(en.files[0], "Orbit-tax-report-2025.pdf");
  const text = new TextDecoder().decode(en.zip);
  assert.match(text, /"213 Sale price \(Prix de cession\)","601"/);
  assert.match(text, /"213 exact","600\.50"/);
  assert.match(text, /"211 Disposal date \(Date de la cession\)","Jun 1, 2025"/);
  const fr = await buildTaxDossier(app, 2025);
  assert.match(new TextDecoder().decode(fr.zip), /"213 exacte";"600,50"/);
  assert.equal(en.files.length, fr.files.length);
});

test("montants : format de chaque langue, signe compris", () => {
  const d = Dec.from("-1234567.8");
  assert.equal(taxDoc("fr").eur(d), "-1 234 567,80 €"); assert.equal(taxDoc("en").eur(d), "-€1,234,567.80");
});
