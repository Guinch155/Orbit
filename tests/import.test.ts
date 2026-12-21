import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  parseCsv,
  parseNumber,
  parseDate,
  findHeaderRow,
  suggestMapping,
  buildPreview,
  transactionsToImport,
  fingerprint,
} from "../src/services/import/importer";
import { computePortfolio } from "../src/core/index";
import { eqDec, prices } from "./helpers";

// Fichier perso typique : titre, colonnes calculées, ligne de total, format FR.
const CSV = `\uFEFFSuivi crypto 2026;;;;;;;;
;;;;;;;;
Date;Token;Opération;Prix d'achat;Nombre de tokens;Montant investi;Prix moyen;Valeur actuelle;Plus-value
15/01/2026;ATOM;Achat;5,00;2 000;10 000,00 €;5,00;7 640,00;-2 360,00
02/03/2026;ATOM;Achat;5,00;2 000;10 000,00 €;5,00;7 640,00;-2 360,00
10/04/2026;BTC;Achat;61 250,50;0,1;6 125,05 €;;;
01/05/2026;ATOM;Staking;4,00;300;1 200,00 €;;;
12/06/2026;ATOM;Vente;6,00;100;600,00 €;;;
20/06/2026;ATOM;Achat;abc;10;;;;
;;;;;;;;
TOTAL;;;;;27 325,05 €;;;
`;

describe("Lecture des formats", () => {
  test("nombres FR / EN", () => {
    assert.equal(parseNumber("10 000,00 €", ",")!.toString(), "10000");
    assert.equal(parseNumber("1.234,56", ",")!.toString(), "1234.56");
    assert.equal(parseNumber("1,234.56", ".")!.toString(), "1234.56");
    assert.equal(parseNumber("(12,5)", ",")!.toString(), "-12.5");
    assert.equal(parseNumber(0.1, ".")!.toString(), "0.1");
    assert.equal(parseNumber("abc", ","), null);
  });
  test("dates FR, ISO, série Excel", () => {
    assert.equal(parseDate("15/01/2026"), "2026-01-15T12:00:00.000Z");
    assert.equal(parseDate("15/01/2026 09:30"), "2026-01-15T09:30:00.000Z");
    assert.equal(parseDate("2026-01-15"), "2026-01-15T12:00:00.000Z");
    assert.equal(parseDate(46037), "2026-01-15T00:00:00.000Z");
    assert.equal(parseDate("31/02/2026"), null, "date impossible rejetée");
  });
});

describe("Import d'un tableur personnel", () => {
  const grid = parseCsv(CSV);
  const header = findHeaderRow(grid);
  const { mapping, ignored } = suggestMapping(grid[header]!);

  test("en-tête trouvé malgré le titre, colonnes calculées ignorées", () => {
    assert.equal(header, 2);
    assert.deepEqual(mapping, { date: 0, asset: 1, type: 2, price: 3, quantity: 4, total: 5 });
    assert.deepEqual(ignored, [6, 7, 8]);
  });

  const preview = buildPreview(grid, mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, header, new Set(), "b1");

  test("aperçu : lignes valides, erreurs, lignes ignorées", () => {
    assert.equal(preview.decimalSeparator, ",");
    assert.equal(preview.stats.valid, 5);
    assert.equal(preview.stats.errors, 1);
    const bad = preview.rows.find((r) => r.line === 9)!; // numéro de ligne = celui d'Excel
    assert.deepEqual(bad.errors, ["Prix illisible : « abc »"]);
    assert.equal(preview.stats.skipped, 2, "ligne vide + ligne TOTAL");
  });

  test("les données importées produisent le bon portefeuille", () => {
    const txs = transactionsToImport(preview);
    assert.deepEqual(txs.map((t) => t.type), ["BUY", "BUY", "BUY", "STAKING_REWARD", "SELL"]);
    const r = computePortfolio(txs, prices({ atom: 3.82, btc: 60000 }));
    const atom = r.positions.find((p) => p.asset === "atom")!;
    eqDec(atom.quantity, 4200);
    // 20 000 / 4 300 avant la vente ; la vente ne change pas le prix moyen
    assert.equal(atom.averageCost!.toFixed(4), "4.6512");
    eqDec(r.summary.staking.totalValueAtReceipt, 1200);
    eqDec(r.positions.find((p) => p.asset === "btc")!.costBasis, "6125.05");
  });

  test("ré-import du même fichier : tout est détecté comme doublon", () => {
    const existing = new Set(transactionsToImport(preview).map(fingerprint));
    const again = buildPreview(grid, mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, header, existing, "b2");
    assert.equal(again.stats.valid, 0);
    assert.equal(again.stats.duplicates, 5);
  });

  test("incohérence prix × quantité ≠ montant signalée", () => {
    const g = parseCsv("Date,Token,Prix,Quantité,Total\n2026-01-01,ATOM,5,100,450\n");
    const m = suggestMapping(g[0]!).mapping;
    const p = buildPreview(g, m, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, 0);
    assert.match(p.rows[0]!.warnings.join(), /Incohérence/);
    assert.equal(p.rows[0]!.tx!.fiatValue, "450");
  });
});

import { detectBinancePartialExport, suggestMapping } from "../src/services/import/importer";
describe("Import plus intelligent", () => {
  test("« ID de transaction » n'est plus pris pour le type (le mot « action » n'y est pas)", () => {
    const { mapping } = suggestMapping(["Heure", "Jeton", "Réseau", "Montant", "Adresse", "ID de transaction", "Statut"]);
    assert.equal(mapping.date, 0, "« Heure » reconnue comme date");
    assert.equal(mapping.asset, 1);
    assert.equal(mapping.txHash, 5);
    assert.equal(mapping.type, undefined);
  });
  test("exports partiels Binance reconnus (dépôts, retraits, trades)", () => {
    assert.deepEqual(detectBinancePartialExport(["Heure", "Jeton", "Réseau", "Montant", "Adresse", "ID de transaction", "Statut"], "Binance-Historique-de-depots.csv"), { kind: "dépôts" });
    assert.deepEqual(detectBinancePartialExport(["Date(UTC)", "Coin", "Network", "Amount", "Address", "TXID", "Status"], "Binance-Withdrawal-History.csv"), { kind: "retraits" });
    assert.deepEqual(detectBinancePartialExport(["Date(UTC)", "Pair", "Side", "Price", "Executed", "Amount", "Fee"], "trades.csv"), { kind: "trades (Spot)" });
    assert.equal(detectBinancePartialExport(["Date", "Type", "Asset", "Quantity"], "kraken.csv"), null);
  });
});

test("import générique : distinguer heures, comptes, montants, frais et identifiants", () => {
  const head = ["Date", "Token", "Quantité", "Montant", "ID", "Frais"];
  const row = ["2026-03-01T08:00:00Z", "ATOM", "10", "40", "demo-A", "1"];
  const grid = [head, row, row, ...["2026-03-01T16:00:00Z", "ATOM", "10.000000001", "41", "demo-B", "2"]
    .flatMap((v, i) => i === 1 ? [] : [row.map((x, j) => i === j ? v : x)])];
  const map = { date: 0, asset: 1, quantity: 2, total: 3, txHash: 4, fee: 5 };
  const opts = { currency: "USD", defaultType: "BUY", defaultWalletId: "w1", decimalSeparator: "." } as const;
  const rows = transactionsToImport(buildPreview(grid, map, opts, 0));
  assert.equal(rows.length, 6);
  const known = new Set(rows.map(t => fingerprint({ ...t, currency: "EUR", fiatValue: "35" })));
  assert.equal(buildPreview(grid, map, opts, 0, known).stats.valid, 0);
  assert.equal(buildPreview(grid, map, { ...opts, defaultWalletId: "w2" }, 0, known).stats.valid, 6);
});
