import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories, type MemoryState } from "../src/database/memory";
import { exportBackup, parseBackupJson } from "../src/database/browser-store";
import { eqDec } from "./helpers";

const make = (repos = createMemoryRepositories()) => new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });

test("3916-bis : comptes sans mouvement, archivés, dates de clôture inclusives et anciens comptes non qualifiés", async () => {
  const app = make();
  const a = await app.addWallet({ name: "Compte fictif A", network: "manual", address: "" });
  const b = await app.addWallet({ name: "Compte fictif B", network: "manual", address: "" });
  const c = await app.addWallet({ name: "Compte fictif C", network: "manual", address: "" });
  await app.setTaxAccount(a.id, { status: "foreign", opened: "2023-06-01", closed: "2025-01-01" });
  await app.setTaxAccount(b.id, { status: "other", opened: "", closed: "" });
  await app.archiveWallet(a.id);
  assert.deepEqual((await app.taxReport(2024)).exchanges.map(e => e.id), [a.id]);
  assert.equal((await app.taxReport(2024)).exchanges[0]!.closed, "");
  const r = await app.taxReport(2025);
  assert.equal(r.exchanges[0]!.closed, "2025-01-01");
  assert.deepEqual(r.unclassifiedAccounts.map(e => e.id), [c.id]);
  assert.equal((await app.taxReport(2026)).exchanges.length, 0);
  assert.equal((await app.taxReport(2022)).exchanges.length, 0);
  await assert.rejects(app.setTaxAccount(a.id, { status: "foreign", opened: "2025-02-30", closed: "" }));
});

test("dons et paiement explicites sur plusieurs années, transfert ordinaire ignoré, sauvegardes", async () => {
  const repos = createMemoryRepositories();
  const app = make(repos);
  const w = await app.addWallet({ name: "Wallet fictif", network: "manual", address: "" });
  const tx = (type: "BUY" | "TRANSFER_IN" | "TRANSFER_OUT" | "SELL", day: string, quantity: string, fiatValue?: string) =>
    app.addTransaction({ type, asset: "atom", quantity, currency: "EUR", timestamp: day + "T12:00:00Z", walletId: w.id, fiatValue: fiatValue ?? null });
  await tx("BUY", "2024-01-01", "100", "1000");
  const received = await tx("TRANSFER_IN", "2024-02-01", "50");
  const sent = await tx("TRANSFER_OUT", "2024-03-01", "30");
  const pay = await tx("TRANSFER_OUT", "2025-01-01", "40");
  await tx("TRANSFER_OUT", "2025-01-02", "1", "99");
  // sauvegarde ancienne : aucune qualification ne peut être déduite d'un envoi
  const old = createMemoryRepositories();
  old.load(parseBackupJson(await exportBackup(repos)) as MemoryState);
  assert.equal((await make(old).taxReport(2025)).lines.length, 0);
  await app.setTaxOperation(received.id, { kind: "gift_received", valueEur: "500" });
  await app.setTaxOperation(sent.id, { kind: "gift_sent", valueEur: "600" });
  await app.setTaxOperation(pay.id, { kind: "payment", valueEur: "800" });
  await app.setTaxPortfolioValue(sent.id, "3000");
  assert.equal((await app.taxReport(2025)).complete, false);
  await app.setTaxPortfolioValue(pay.id, "2400");
  await app.setTaxAccount(w.id, { status: "foreign", opened: "2024-01-01", closed: "" });
  const r24 = await app.taxReport(2024);
  eqDec(r24.acquisitionTotal, 1500);
  eqDec(r24.giftsOut[0]!.fraction!, 300);
  eqDec(r24.totalCessions, 0);
  assert.equal(r24.lines.length, 0);
  const r = await app.taxReport(2025);
  assert.ok(r.complete);
  assert.equal(r.lines.length, 1);
  assert.equal(r.lines[0]!.kind, "payment");
  eqDec(r.lines[0]!.l221, 300);
  eqDec(r.lines[0]!.l224!, 400);
  eqDec(r.totalCessions, 800);
  const restored = createMemoryRepositories();
  restored.load(parseBackupJson(await exportBackup(repos)) as MemoryState);
  const later = await make(restored).taxReport(2025);
  eqDec(later.net, 400);
  assert.equal(later.exchanges[0]!.id, w.id);
  await app.updateTransaction({ ...pay, excluded: true });
  assert.equal((await app.taxReport(2025)).complete, false, "une qualification hors calcul doit être signalée");
  await app.updateTransaction({ ...pay, excluded: false });
  await app.setTaxOperation(received.id, { kind: "gift_received", valueEur: null });
  assert.equal((await app.taxReport(2025)).complete, false);
  await assert.rejects(app.setTaxOperation(sent.id, { kind: "gift_received", valueEur: "500" }));
  await app.setTaxOperation(pay.id, null);
  assert.equal((await app.taxReport(2025)).lines.length, 0);
});

test("don reçu avec ancien coût renseigné : une seule acquisition ; don fait exclu du seuil", async () => {
  const app = make();
  const w = await app.addWallet({ name: "Compte fictif D", network: "manual", address: "" });
  const a = await app.addTransaction({ type: "DEPOSIT", asset: "atom", quantity: "100", fiatValue: "1000", costBasisOverride: "1000", currency: "EUR", walletId: w.id, timestamp: "2025-01-01T10:00:00Z" });
  const g = await app.addTransaction({ type: "WITHDRAWAL", asset: "atom", quantity: "10", currency: "EUR", walletId: w.id, timestamp: "2025-02-01T10:00:00Z" });
  const p = await app.addTransaction({ type: "WITHDRAWAL", asset: "atom", quantity: "5", currency: "EUR", walletId: w.id, timestamp: "2025-03-01T10:00:00Z" });
  await app.setTaxOperation(a.id, { kind: "gift_received", valueEur: "900" });
  await app.setTaxOperation(g.id, { kind: "gift_sent", valueEur: "400" });
  await app.setTaxOperation(p.id, { kind: "payment", valueEur: "200" });
  await app.setTaxPortfolioValue(g.id, "2000");
  await app.setTaxPortfolioValue(p.id, "1600");
  const r = await app.taxReport(2025);
  assert.ok(r.complete);
  eqDec(r.acquisitionTotal, 900);
  eqDec(r.giftsOut[0]!.fraction!, 180);
  eqDec(r.totalCessions, 200);
  assert.equal(r.exempt, true);
  eqDec(r.pfu, 0);
});

test("3916-bis : nom et première opération proposent, seul l'utilisateur décide ; ouverture inconnue acceptée", async () => {
  const app = make();
  const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" }), led = await app.addWallet({ name: "Ledger Nano", network: "manual", address: "" });
  await app.addTransaction({ type: "BUY", asset: "atom", quantity: "1", fiatValue: "10", currency: "EUR", walletId: okx.id, timestamp: "2025-03-04T10:00:00Z" });
  let r = await app.taxReport(2025);
  assert.equal(r.exchanges.length, 0); assert.equal(r.unclassifiedAccounts.length, 2);
  const c = r.accountCandidates.find(a => a.id === okx.id)!;
  assert.equal(c.platform!.country, "Malte"); assert.equal(c.firstOperation, "2025-03-04T10:00:00Z"); assert.equal(c.status, "unknown");
  assert.equal(r.accountCandidates.find(a => a.id === led.id)!.selfCustody, true);
  await app.setTaxAccount(okx.id, { status: "foreign", opened: "", closed: "" });
  r = await app.taxReport(2025); assert.deepEqual(r.exchanges.map(e => [e.id, e.opened]), [[okx.id, ""]]);
});
