import { test } from "node:test";
import assert from "node:assert/strict";
import { adaptExport } from "../src/services/import/adapters";
import { buildPreview, parseCsv, suggestMapping, transactionsToImport } from "../src/services/import/importer";
import { parseSwissborg } from "../src/services/import/exchanges";
import { parseKraken } from "../src/services/import/kraken";
import { PortfolioApp } from "../src/services/app";
import { createRepositories } from "../src/database/repositories";
import { memoryDb } from "./sqlite-driver";
import { computePortfolio, Dec } from "../src/core/index";
import type { Transaction } from "../src/domain/types";
import { prices } from "./helpers";

// Relevés INVENTÉS, au format des plateformes
const held = (txs: Transaction[]) => Object.fromEntries(computePortfolio(txs, prices({})).positions.map((p) => [p.asset, p.quantity.toString()]));

test("Coinbase : frais une seule fois, staking interne, envoi vers Exchange = sortie, soldes conservés", () => {
  const a = adaptExport(parseCsv(`ID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes
c1,2025-01-03 10:00:00 UTC,Buy,BTC,0.001,EUR,€50000.00,€50.00,€51.49,€1.49,Bought 0.001 BTC
c0,2025-01-03 11:00:00 UTC,Receive,ETH,0.6,EUR,€3000.00,€1800.00,€1800.00,€0.00,
c2,2025-01-04 10:00:00 UTC,Advanced Trade Sell,BTC,-0.0004,EUR,€60000.00,€24.00,€23.90,€0.10,Sold
c3,2025-01-05 10:00:00 UTC,Retail Staking Transfer,ETH,-0.5,EUR,€3000.00,€1500.00,€1500.00,€0.00,
c4,2025-01-05 10:00:00 UTC,Retail Staking Transfer,ETH2,0.5,EUR,€3000.00,€1500.00,€1500.00,€0.00,
c5,2025-01-06 10:00:00 UTC,Staking Income,ETH2,0.001,EUR,€3000.00,€3.00,€3.00,€0.00,
c6,2025-01-07 10:00:00 UTC,Exchange Deposit,BTC,-0.0002,EUR,€60000.00,€12.00,€12.00,€0.00,`))!;
  assert.equal(a.skipped, 2);
  const txs = transactionsToImport(buildPreview(a.grid, suggestMapping(a.grid[0]!).mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: "cb" }, 0), true);
  assert.equal(computePortfolio(txs.slice(0, 1), prices({})).positions[0]!.costBasis!.toString(), "51.49", "coût = ce qui a été payé, frais compris une fois");
  assert.deepEqual(held(txs), { btc: "0.0004", eth: "0.601" });
  assert.equal(txs.filter((t) => t.type === "STAKING_REWARD").length, 1);
});

test("SwissBorg : achat écrit avant la vente, rendements, ligne incomprise signalée", () => {
  const H = "Local time,Time in UTC,Type,Currency,Gross amount,Gross amount (EUR),Fee,Fee (EUR),Net amount,Net amount (EUR),Note\n";
  const L = ["x,2025-01-03 10:00:00,Deposit,EUR,100,100,0.5,0.5,99.5,99.5,", "x,2025-01-03 11:00:00,Buy,BTC,0.001,50,0,0,0.001,50,", "x,2025-01-03 11:00:00,Sell,EUR,50,50,0,0,50,50,",
    "x,2025-01-04 11:00:00,Payouts,BTC,0.00001,0.5,0,0,0.00001,0.5,", "x,2025-01-05 11:00:00,Mystery,BTC,0.0005,25,0,0,0.0005,25,"];
  for (const rows of [L, [...L].reverse()]) {
    const p = parseSwissborg(parseCsv(H + rows.join("\n")), { walletId: "sb", currency: "EUR", batchId: "b" })!;
    assert.deepEqual(p.transactions.map((t) => [t.type, t.quantity, t.fiatValue, t.feeAmount ?? null]), [["BUY", "0.001", "50", "0.5"], ["STAKING_REWARD", "0.00001", "0.5", null]]);
    assert.deepEqual(p.unread, [{ type: "mystery BTC", count: 1 }]);
  }
});

const KR = `"txid","refid","time","type","subtype","aclass","subclass","asset","wallet","amount","fee","balance","amountusd","feeusd","balanceusd","feecurrency"
"L1","T1","2025-01-10 09:05:00","trade","tradespot","currency","","USD","spot / main",-400.00,1.00,99.00,-400.00,1.00,99.00,"USD"
"L2","T1","2025-01-10 09:05:00","trade","tradespot","currency","","BTC","spot / main",0.0050000000,0,0.0050000000,400.00,0,400.00,"BTC"
"L3","T2","2025-01-11 09:05:00","trade","tradespot","currency","","CHF","spot / main",-90.00,0,0,-100.00,0,0,"CHF"
"L4","T2","2025-01-11 09:05:00","trade","tradespot","currency","","ATOM","spot / main",20.0000000000,0,20.0000000000,100.00,0,100.00,"ATOM"
`;
test("Kraken : un achat en dollars est converti au cours du jour, jamais lu comme des euros ; francs suisses : coût inconnu", async () => {
  const p = parseKraken(parseCsv(KR), { walletId: "k", currency: "EUR", batchId: "b" })!;
  assert.deepEqual(p.transactions.map((t) => [t.asset, t.currency, t.fiatValue, t.feeAsset]), [["btc", "USD", "400", "USD"], ["atom", "EUR", null, null]]);
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), now: () => Date.parse("2025-02-01T00:00:00Z"),
    priceProviders: () => [{ id: "faux", async current() { return new Map(); }, async range(_i, _c, from, to) { const o = []; for (let t = from - (from % 3600000); t <= to; t += 3600000) o.push({ ms: t, price: Dec.from("0.9") }); return o; } }] });
  await app.importKraken("k.csv", parseCsv(KR));
  const btc = (await app.activeTransactions()).find((t) => t.asset === "btc")!;
  assert.deepEqual([btc.currency, btc.fiatValue, btc.feeAsset, btc.feeAmount], ["EUR", "360", "EUR", "0.9"]);
});

test("Import annulé puis refait : les valeurs du nouveau passage remplacent les anciennes", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const eur = KR.replaceAll('"USD","spot', '"EUR","spot').replace(',"USD"\n', ',"EUR"\n');
  const first = await app.importKraken("a.csv", parseCsv(eur));
  await app.undoImport(first.batchId);
  await app.importKraken("a.csv", parseCsv(eur.replace("-400.00,1.00,99.00", "-390.00,1.00,99.00")));
  const btc = (await app.activeTransactions()).filter((t) => t.asset === "btc");
  assert.deepEqual(btc.map((t) => t.fiatValue), ["390"]);
});
