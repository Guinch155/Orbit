import test from "node:test";
import assert from "node:assert/strict";
import { buildPreview, detectFileCurrency, detectUsDates, findHeaderRow, parseCsv, parseDate, parseType, suggestMapping } from "../src/services/import/importer";

// Export de portfolio façon CoinMarketCap — données INVENTÉES
const CSV = `Date (UTC),Coin Symbol,Transaction Type,Amount,Price Per Coin (USD),Total Value (USD),Fee (USD),Exchange,Notes
03/25/2025 14:05,ATOM,Buy,120,5.10,612.00,1.20,Coinbase,ex. achat
04/02/2025 09:30,ATOM,Transfer Out,50,,,,Coinbase,
04/02/2025 09:45,ATOM,Transfer In,50,,,,Keplr,
05/14/2025 18:00,BTC,Sell,0.01,64000,640,0.5,Bybit,
`;

test("CoinMarketCap : colonnes, types, dates américaines et dollars reconnus", () => {
  const grid = parseCsv(CSV);
  const h = findHeaderRow(grid);
  const { mapping } = suggestMapping(grid[h]!);
  assert.equal(mapping.date, 0);
  assert.equal(mapping.asset, 1);
  assert.equal(mapping.type, 2);
  assert.equal(mapping.quantity, 3);
  assert.equal(mapping.price, 4);
  assert.equal(mapping.total, 5);
  assert.equal(mapping.fee, 6);
  assert.equal(mapping.wallet, 7);
  assert.equal(detectFileCurrency(grid[h]!, grid.slice(h + 1)), "USD");
  assert.equal(detectUsDates(grid.slice(1).map((r) => r[0])), true);
  const p = buildPreview(grid, mapping, { currency: "USD", defaultType: "BUY", defaultWalletId: null }, h);
  assert.equal(p.stats.errors, 0);
  const txs = p.rows.filter((r) => r.tx).map((r) => r.tx!);
  assert.deepEqual(txs.map((t) => t.type), ["BUY", "TRANSFER_OUT", "TRANSFER_IN", "SELL"]);
  assert.equal(txs[0]!.timestamp.slice(0, 10), "2025-03-25");
  assert.equal(txs[0]!.currency, "USD");
  assert.equal(txs[0]!.fiatValue, "612");
});

test("Dates : JJ/MM par défaut, formats anglais lisibles", () => {
  assert.equal(detectUsDates(["05/03/2025", "25/03/2025"]), false);
  assert.equal(parseDate("05/03/2025")!.slice(0, 10), "2025-03-05");
  assert.equal(parseDate("05/03/2025", true)!.slice(0, 10), "2025-05-03");
  assert.equal(parseDate("Mar 5, 2025 10:20 PM"), "2025-03-05T22:20:00.000Z");
  assert.equal(parseDate("5 Mar 2025")!.slice(0, 10), "2025-03-05");
  assert.equal(parseType("Transfer In", "BUY"), "TRANSFER_IN");
  assert.equal(parseType("Transfer Out", "BUY"), "TRANSFER_OUT");
  assert.equal(detectFileCurrency(["Date", "Coin", "Prix (€)"]), "EUR");
});

test("Export CoinMarketCap réel : lignes entières entre guillemets, fuseau dans l'en-tête, « -- » pour les frais", () => {
  // format exact de l'export (valeurs INVENTÉES)
  const csv = [
    "Date (UTC+1:00),Token,Type,Price (USD),Amount,Total value (USD),Fee,Fee Currency,Notes",
    '"2025-03-04 08:10:00,""ETH"",""buy"",""2,105.50"",""0.0500"",""105.28"",""--"","""","""""',
    '"2025-01-01 00:30:00,""ATOM"",""sell"",""6.20"",""10"",""62.00"",""0.1"",""ATOM"",""ex. vente"""',
  ].join("\n") + "\n";
  const grid = parseCsv(csv);
  assert.equal(grid[1]!.length, 9, "la ligne entre guillemets est redécoupée en colonnes");
  const h = findHeaderRow(grid);
  const { mapping } = suggestMapping(grid[h]!);
  assert.equal(detectFileCurrency(grid[h]!, grid.slice(h + 1)), "USD");
  const p = buildPreview(grid, mapping, { currency: "USD", defaultType: "BUY", defaultWalletId: null }, h);
  assert.equal(p.stats.errors, 0, JSON.stringify(p.rows.map((r) => r.errors)));
  const [a, b] = p.rows.map((r) => r.tx!);
  assert.equal(a!.timestamp, "2025-03-04T07:10:00.000Z", "UTC+1 → UTC");
  assert.equal(b!.timestamp, "2024-12-31T23:30:00.000Z", "le changement d'année suit le fuseau");
  assert.equal(a!.priceAtTransaction, "2105.5");
  assert.equal(a!.feeAmount ?? null, null, "« -- » = pas de frais");
  assert.equal(b!.type, "SELL");
  assert.equal(b!.feeAmount, "0.1");
});

test("valeur absurde signalée avant l'import, et rapport anonyme sans montant exact ni date (exemple inventé)", async () => {
  const { buildPreview, findHeaderRow, parseCsv, suggestMapping, anonymousImportReport } = await import("../src/services/import/importer");
  const CSV = `Date,Token,Type,Price (EUR),Amount,Total value (EUR)
2024-03-01 10:00:00,ATOM,buy,7.31,12.5,91.38
2024-03-02 10:00:00,ETH,buy,2950.12,1000,2950120.00
2024-03-03 10:00:00,,buy,1,1,1
`;
  const g = parseCsv(CSV); const h = findHeaderRow(g); const { mapping } = suggestMapping(g[h]!);
  const p = buildPreview(g, mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, h);
  const eth = p.rows.find((r) => r.tx?.asset === "eth")!;
  assert.ok(eth.warnings.some((w) => /Montant très élevé/.test(w)), "achat à ~3 millions signalé");
  const rep = anonymousImportReport(p, g[h]!, { currency: "EUR" });
  assert.match(rep, /ETH · ~3 million/);
  assert.doesNotMatch(rep, /2950|91[.,]38|12[.,]5|2024-03/, "ni montant exact ni date");
  assert.match(rep, /Colonnes : Date \| Token/);
});
