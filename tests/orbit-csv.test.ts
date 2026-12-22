import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createRepositories } from "../src/database/repositories";
import { createMemoryRepositories } from "../src/database/memory";
import { memoryDb } from "./sqlite-driver";
import { parseCsv } from "../src/services/import/importer";
import { tx } from "./helpers";

const make = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });

test("CSV FR/EN : séparateur, décimales, UTF-8 et réimport exact sans doublon", async () => {
  const app = make();
  const t = tx("SWAP", "atom", "1.234567890123456789", { id: "fictif-swap", walletId: null, counterAsset: "usdc", counterQuantity: "2.345", feeAsset: "btc", feeAmount: "0.0001", feeValue: "0.4", feeKind: "NETWORK", fiatValue: "4.5", currency: "USD", notes: '=note "inventée"\r\nsecond;ligne', status: "NEEDS_REVIEW", reviewReason: "Exemple", source: "manual", externalId: "fictif" });
  await app.repos.transactions.insertMany([t]);
  const fr = await app.exportCsv(undefined, "fr");
  const en = await app.exportCsv(undefined, "en");
  assert.ok(fr.startsWith("\uFEFFDate;"));
  assert.ok(en.startsWith("\uFEFFDate,"));
  assert.match(fr, /1,234567890123456789/);
  assert.match(en, /1\.234567890123456789/);
  assert.equal(parseCsv(fr)[0]!.length, parseCsv(fr)[1]!.length);
  assert.equal(parseCsv(en)[0]!.length, parseCsv(en)[1]!.length);
  const target = make();
  for (const [i, csv] of [fr, en].entries()) {
    const r = await target.importOrbitCsv("fictif.csv", parseCsv(csv));
    assert.equal(r.inserted, i === 0 ? 1 : 0);
  }
  const [restored] = await target.repos.transactions.all();
  const [original] = await app.repos.transactions.all();
  assert.deepEqual({ ...restored, importBatchId: null }, { ...original, importBatchId: null });
});

test("CSV Orbit invalide : pas de ligne partiellement importée", async () => {
  const app = make();
  await app.repos.transactions.insertMany([tx("BUY", "atom", "1", { walletId: null })]);
  const grid = parseCsv(await app.exportCsv(undefined, "en"));
  grid.push([...grid[1]!]);
  grid[2]![grid[0]!.length - 1] = "incorrect";
  const target = make();
  await assert.rejects(target.importOrbitCsv("fictif.csv", grid), /CSV Orbit invalide/);
  assert.equal((await target.repos.transactions.all()).length, 0);
});

test("transfert entre wallets : pas de wallet implicitement créé, annulation et réimport exacts", async () => {
  const app = make();
  const a = await app.addWallet({ name: "Compte fictif A", network: "manual", address: "" });
  const b = await app.addWallet({ name: "Compte fictif B", network: "manual", address: "" });
  await app.repos.transactions.insertMany([tx("INTERNAL_TRANSFER", "atom", "5.123", {
    id: "fictif-transfert", walletId: a.id, counterWalletId: b.id, source: "manual", externalId: null,
  })]);
  const grid = parseCsv(await app.exportCsv(a.id, "fr"));
  const target = make();
  await assert.rejects(target.importOrbitCsv("fictif.csv", grid), /wallets.*absents/);
  assert.equal((await target.repos.transactions.all()).length, 0);
  await target.repos.wallets.insert(a);
  await target.repos.wallets.insert(b);
  const r = await target.importOrbitCsv("fictif.csv", grid);
  assert.equal(r.inserted, 1);
  assert.equal((await target.repos.transactions.all())[0]!.counterWalletId, b.id);
  assert.equal(await target.undoImport(r.batchId), 1);
  assert.equal((await target.importOrbitCsv("fictif.csv", grid)).inserted, 1);
  assert.equal((await target.importOrbitCsv("fictif.csv", grid)).inserted, 0);
});

test("stockage mobile/web : le CSV annulé se réimporte une seule fois", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const original = tx("BUY", "atom", "5.123", { walletId: null, source: "manual", externalId: null });
  const source = make();
  await source.repos.transactions.insertMany([original]);
  const grid = parseCsv(await source.exportCsv(undefined, "fr"));
  const r = await app.importOrbitCsv("fictif.csv", grid);
  assert.equal(r.inserted, 1);
  assert.equal(await app.undoImport(r.batchId), 1);
  assert.equal((await app.importOrbitCsv("fictif.csv", grid)).inserted, 1);
  assert.equal((await app.importOrbitCsv("fictif.csv", grid)).inserted, 0);
});
