import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories, type MemoryState } from "../src/database/memory";
import { exportBackup, parseBackupJson } from "../src/database/browser-store";
import { eqDec } from "./helpers";
import { PLATFORMS_3916, platform3916 } from "../src/core/tax/platforms";
import { buildTaxDossier } from "../src/services/tax-dossier";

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

test("3916-bis : comptes connus classés d'office, question seulement en cas de doute, réponse de l'utilisateur prioritaire", async () => {
  const app = make(), add = (name: string) => app.addWallet({ name, network: "manual", address: "" });
  const okx = await add("OKX"), led = await add("Ledger Nano"), sb = await add("SwissBorg"), bin = await add("Binance"), fr = await add("Coinhouse"), x = await add("Plateforme inventée");
  await app.addTransaction({ type: "BUY", asset: "atom", quantity: "1", fiatValue: "10", currency: "EUR", walletId: okx.id, timestamp: "2025-03-04T10:00:00Z" });
  const st = async (y: number) => { const r = await app.taxReport(y); return { r, of: (w: { id: string }) => r.accountCandidates.find(a => a.id === w.id)!, ex: r.exchanges.map(e => e.name).sort(), ask: r.unclassifiedAccounts.map(e => e.name).sort() }; };
  let y = await st(2026);
  assert.deepEqual(y.ex, ["OKX", "SwissBorg"]); assert.deepEqual(y.ask, ["Binance", "Plateforme inventée"]);
  assert.equal(y.of(led).status, "other"); assert.equal(y.of(fr).status, "other"); assert.equal(y.of(okx).auto, true); assert.equal(y.of(okx).platform!.country, "Malte");
  // SwissBorg : estonien jusqu'au 22 juin 2026, français ensuite
  assert.equal(y.of(sb).platform!.country, "Estonie"); y = await st(2027); assert.deepEqual(y.ex, ["OKX"]); assert.equal(y.of(sb).platform!.country, "France");
  assert.ok(!(await st(2024)).ex.includes("OKX"), "pas avant sa première opération");
  // clôturé dans Orbit : déclaré l'année de la clôture, plus après
  await app.setWalletClosed(okx.id, "2025-11-30"); y = await st(2025); assert.equal(y.r.exchanges.find(e => e.id === okx.id)!.closed, "2025-11-30"); assert.ok(!(await st(2026)).ex.includes("OKX"));
  // la réponse de l'utilisateur passe avant, et peut être retirée
  await app.setTaxAccount(sb.id, { status: "other", opened: "", closed: "" }); await app.setTaxAccount(bin.id, { status: "foreign", opened: "", closed: "" });
  y = await st(2026); assert.deepEqual(y.ex, ["Binance"]); assert.equal(y.of(sb).auto, false); assert.deepEqual(y.ask, ["Plateforme inventée"]);
  await app.setTaxAccount(sb.id, { status: "unknown", opened: "", closed: "" }); assert.deepEqual((await st(2026)).ex, ["Binance", "SwissBorg"]); void x;
});

test("3916-bis : chaque plateforme étrangère a de quoi remplir le formulaire", () => {
  const codes = new Set<string>(), manque: string[] = [];
  for (const p of PLATFORMS_3916) {
    if (p.listed) { assert.match(p.listed.code, /^0(0[1-9]|[12]\d|30)$/); assert.ok(!codes.has(p.listed.code), p.brand); codes.add(p.listed.code); }
    if (p.declare !== "no" && !p.listed && !(p.entity && p.address && p.country)) manque.push(p.brand);
    assert.equal(platform3916(p.brand)?.brand, p.brand, `${p.brand} reconnue par son nom`); assert.ok(p.url);
  }
  assert.equal(codes.size, 29, "liste officielle (014 FORIS DAX MT = Crypto.com)"); assert.deepEqual(manque, ["Bitget", "Nexo", "BitMEX"], "adresses introuvables, dites comme telles");
});
test("3916-bis : numéro de compte gardé, sauvegardé, absent du dossier aux adresses masquées", async () => {
  const repos = createMemoryRepositories(), app = make(repos), w = await app.addWallet({ name: "Bitvavo", network: "manual", address: "" });
  await app.setTaxAccount(w.id, { status: "foreign", opened: "2024-01-02", closed: "", ref: "exemple@test.fr" });
  const e = (await app.taxReport(2025)).exchanges[0]!; assert.equal(e.ref, "exemple@test.fr"); assert.equal(e.platform!.address, "Keizersgracht 281, 1016 ED Amsterdam");
  const text = async (anonymize: boolean) => new TextDecoder().decode((await buildTaxDossier(app, 2025, { anonymize })).zip);
  assert.ok(!(await text(true)).includes("exemple@test.fr")); assert.ok((await text(false)).includes("exemple@test.fr"));
  const old = createMemoryRepositories(); old.load(parseBackupJson(await exportBackup(repos)) as MemoryState); assert.equal((await make(old).taxReport(2025)).exchanges[0]!.ref, "exemple@test.fr");
});

test("compte clôturé dans Wallets : encore demandé l'année de la clôture, plus jamais ensuite", async () => {
  const app = make();
  const b = await app.addWallet({ name: "Binance", network: "manual", address: "" });
  await app.setWalletClosed(b.id, "2025-11-10");
  const y = await app.taxReport(2025);
  assert.deepEqual(y.unclassifiedAccounts.map((e) => [e.id, e.closed]), [[b.id, "2025-11-10"]]);
  assert.equal((await app.taxReport(2026)).unclassifiedAccounts.length, 0);
  await app.setTaxAccount(b.id, { status: "foreign", opened: "2022-01-01", closed: "" });
  assert.deepEqual((await app.taxReport(2025)).exchanges.map((e) => e.closed), ["2025-11-10"]);
  assert.equal((await app.taxReport(2026)).exchanges.length, 0);
});
