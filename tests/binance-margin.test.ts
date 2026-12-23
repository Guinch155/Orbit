import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBinance, normalizeBinanceStatement } from "../src/services/import/binance";
import { detectClockShift, withoutSettledLoans } from "../src/services/reconcile";
import { computePortfolio } from "../src/core/index";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { eqDec, tx } from "./helpers";

const HEAD = ["User_ID", "UTC_Time", "Account", "Operation", "Coin", "Change", "Remark"];
const row = (t: string, op: string, coin: string, q: string) => ["1", t, "Isolated Margin", op, coin, q, ""];
// exemple inventé : 100 ATOM achetés 500 €, 1 000 USDC empruntés → 200 ATOM ; revente de 110 ATOM et remboursement à la même seconde
const G = [HEAD,
  row("2024-01-01 10:00:00", "Transaction Buy", "ATOM", "100"), row("2024-01-01 10:00:00", "Transaction Spend", "EUR", "-500"),
  row("2024-01-02 10:00:00", "Isolated Margin Loan", "USDC", "1000"),
  row("2024-01-02 10:00:05", "Transaction Buy", "ATOM", "200"), row("2024-01-02 10:00:05", "Transaction Spend", "USDC", "-1000"),
  row("2024-01-03 10:00:00", "Transaction Sold", "ATOM", "-110"), row("2024-01-03 10:00:00", "Transaction Revenue", "USDC", "1100"),
  row("2024-01-03 10:00:00", "Isolated Margin Repayment", "USDC", "-1000")];

test("vente et remboursement à la même seconde : échange entier, remboursement à part et juste après", () => {
  const t = parseBinance(G, { walletId: "w", currency: "EUR" }).transactions;
  const sale = t.find((x) => x.type === "SWAP" && x.asset === "atom")!, repay = t.find((x) => x.notes?.includes("[remboursement"))!;
  assert.equal(sale.quantity, "110"); assert.equal(sale.counterQuantity, "1100");
  assert.equal(repay.quantity, "1000"); assert.ok(repay.timestamp > sale.timestamp);
});

test("prêt remboursé : tes euros restent sur tes tokens, ni plus ni moins", () => {
  const all = withoutSettledLoans(parseBinance(G, { walletId: "w", currency: "EUR" }).transactions);
  assert.ok(!all.some((x) => /emprunt|remboursement/.test(x.notes ?? "")));
  const r = computePortfolio(all, new Map());
  const by = Object.fromEntries(r.positions.map((p) => [p.asset, p]));
  eqDec(by.atom!.quantity, 190); eqDec(by.usdc!.quantity, 100);
  eqDec(by.atom!.costBasis.add(by.usdc!.costBasis).round(6), 500, "500 € investis, 500 € de coût");
});

test("prêt en partie dû : seule la part restante compte", () => {
  const L = (type: "TRANSFER_IN" | "TRANSFER_OUT", q: string, d: string, n: string) => ({ ...tx(type, "usdc", q, { walletId: "w", timestamp: d }), notes: n });
  const left = withoutSettledLoans([L("TRANSFER_IN", "300", "2024-01-01T00:00:00.000Z", "[emprunt Binance]"), L("TRANSFER_IN", "200", "2024-01-02T00:00:00.000Z", "[emprunt Binance]"), L("TRANSFER_OUT", "350", "2024-01-03T00:00:00.000Z", "[remboursement Binance]")]);
  assert.deepEqual(left.map((x) => [x.type, x.quantity]), [["TRANSFER_IN", "150"]]);
});

test("titres inconnus : colonnes reconnues à leur contenu, seulement avec des opérations Binance", () => {
  const odd = [["ID utilisateur", "Instant", "Compte", "Opération", "Jeton", "Écart de solde", "Remarque"], ...G.slice(1).map((r) => ["123456789", ...r.slice(1)])];
  const n = normalizeBinanceStatement(odd)!;
  assert.equal(parseBinance(n.grid, { walletId: "w", currency: "EUR" }).transactions.length, parseBinance(G, { walletId: "w", currency: "EUR" }).transactions.length);
  const other = odd.map((r, i) => (i ? r.map((c, k) => (k === 3 ? "Achat perso" : c)) : r));
  assert.equal(normalizeBinanceStatement(other), null, "autre journal : jamais deviné");
  assert.equal(normalizeBinanceStatement(odd.map((r, i) => [...r, i ? "42" : "Autre"])), null, "deux colonnes possibles : jamais deviné");
});

const day = (d: number, h: string) => `2024-02-${String(d).padStart(2, "0")}T${h}:00.000Z`;
const pair = (d: number, shift: number) => [
  { ...tx("TRANSFER_OUT", "atom", String(10 + d), { timestamp: day(d, `${10 + shift}:00`) }), source: "import:binance", externalId: `binance:${day(d, `${10 + shift}:00`)}:atom:TRANSFER_OUT:${10 + d}` },
  { ...tx("TRANSFER_IN", "atom", String(10 + d), { timestamp: day(d, "10:06") }), source: "sync:cosmoshub", externalId: `c${d}` }];

test("titre « Durée » (traduction de Binance) et heures locales : heures corrigées à l'import, sans doublon", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  const days = [1, 2, 3, 4, 5];
  await app.repos.transactions.insertMany(days.flatMap((d) => pair(d, 2)).filter((t) => t.source !== "import:binance"));
  const file = [["Identifiant utilisateur", "Durée", "Compte", "Opération", "Jeton", "Change", "Remarque"], ...days.map((d) => ["123456789", `2024-02-0${d} 12:00:00`, "Spot", "Withdraw", "ATOM", `-${10 + d}`, ""])];
  // ancien import du même fichier, à la mauvaise heure et toujours actif
  await app.repos.transactions.insertMany(parseBinance(normalizeBinanceStatement(file)!.grid, { walletId: "w", currency: "EUR", batchId: "old" }).transactions);
  const r = await app.importBinance("releve.csv", file);
  const b = (await app.transactions()).filter((t) => t.source === "import:binance");
  assert.equal(r.inserted, 0); assert.equal(b.length, 5); assert.ok(b.every((t) => t.timestamp.includes("T10:00")));
});

test("décalage d'horloge : prouvé par au moins cinq mouvements concordants, sinon rien", () => {
  const five = [1, 2, 3, 4, 5].flatMap((d) => pair(d, 2)), bin = (l: typeof five) => l.filter((t) => t.source === "import:binance");
  assert.deepEqual(detectClockShift(bin(five), five), { hours: 2, matched: 5 });
  assert.equal(detectClockShift(bin(five.slice(0, 8)), five.slice(0, 8)), null, "quatre : pas assez");
  const ok = [1, 2, 3, 4, 5].flatMap((d) => pair(d, 0)); assert.equal(detectClockShift(bin(ok), ok), null, "déjà à l'heure");
  const mixed = [...[1, 2, 3, 4, 5].flatMap((d) => pair(d, 2)), ...[6, 7, 8].flatMap((d) => pair(d, 5))]; assert.equal(detectClockShift(bin(mixed), mixed), null, "décalages différents");
});

test("correction des heures sur place : une seule fois, sans toucher aux montants", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  await app.repos.transactions.insertMany([1, 2, 3, 4, 5].flatMap((d) => pair(d, 2)));
  assert.equal(await app.fixBinanceClock(), 5);
  const b = (await app.transactions()).filter((t) => t.source === "import:binance");
  assert.ok(b.every((t) => t.timestamp.includes("T10:00") && t.externalId!.includes("T10:00")));
  assert.equal(await app.binanceClockShift(), null); assert.equal(await app.fixBinanceClock(), 0);
});
