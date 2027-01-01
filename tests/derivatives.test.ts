import { FISCAL } from "./helpers/fiscal";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/services/import/importer";
import { detectDerivatives, parseDerivatives, settlementOf, ORDERS_ONLY } from "../src/services/import/derivatives";
import { parseBinance, normalizeBinanceStatement } from "../src/services/import/binance";
import { adaptExport } from "../src/services/import/adapters";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

// Exports INVENTÉS, au format des plateformes
const BYBIT_CLOSED = `Contracts,Closing Direction,Qty,Entry Price,Exit Price,Closed P&L,Exit Type,Create Time,Trade Time(UTC+0)
BTCUSDT,Close Long,0.01,60000,61000,9.85,Trade,2025-03-01 09:00:00,2025-03-01 15:00:00
ETHUSDT,Close Short,0.5,3000,3050,-25.40,Trade,2025-03-01 10:00:00,2025-03-01 18:30:00
SOLUSDT,Close Long,10,150,120,-301.20,Liquidation,2025-03-02 08:00:00,2025-03-03 02:00:00
BTCUSD,Close Long,1000,60000,62000,0.00053,Trade,2025-03-04 08:00:00,2025-03-04 12:00:00
`;
const BINANCE_TRADES = `Date(UTC),Symbol,Side,Price,Quantity,Amount,Fee,Realized Profit
2025-03-01 15:00:00,BTCUSDT,SELL,61000,0.01,610,0.244 USDT,10.0000 USDT
2025-03-01 18:30:00,ETHUSDT,BUY,3050,0.5,1525,0.61 USDT,-25.0000 USDT
2025-03-01 09:00:00,BTCUSDT,BUY,60000,0.01,600,0.24 USDT,0 USDT
`;
const BINANCE_FUT_TX = `Time,Type,Amount,Asset,Symbol
2025-03-01 08:00:00,TRANSFER,500,USDT,
2025-03-01 15:00:00,REALIZED_PNL,10,USDT,BTCUSDT
2025-03-01 15:00:00,COMMISSION,-0.244,USDT,BTCUSDT
2025-03-01 16:00:00,FUNDING_FEE,-0.12,USDT,BTCUSDT
2025-03-02 00:00:00,FUNDING_FEE,0.05,USDT,BTCUSDT
2025-03-05 08:00:00,TRANSFER,-200,USDT,
`;
const OKX_POS = `Instrument,Margin mode,Leverage,Direction,PnL,Fee,Funding fee,Realized PnL,Close time
BTC-USDT-SWAP,Cross,10,Long,12.5,-0.5,-0.2,11.8,2025-03-01 15:00:00
BTC-USD-SWAP,Isolated,5,Short,-0.001,-0.00002,0,-0.00102,2025-03-02 15:00:00
`;
const BYBIT_ORDERS = `Contracts,Trade Type,Qty,Filled Price,Leverage,Order Type,Fee,Transaction Time
BTCUSDT,Buy,0.01,60000,10,Market,0.33,2025-03-01 09:00:00
`;

const opts = { walletId: "w", currency: "EUR" as const, batchId: "b" };
const sum = (r: NonNullable<ReturnType<typeof parseDerivatives>>, coin: string) => r.byCoin.find((c) => c.coin === coin)!.net.toString();
const signed = (t: { type: string; quantity: string }) => (t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity));

describe("Futures et perpétuels importés", () => {
  test("Bybit « Closed P&L » : résultat net par jour, contrat inverse réglé en BTC, liquidation comprise", () => {
    const r = parseDerivatives(parseCsv(BYBIT_CLOSED), opts)!;
    assert.equal(r.platform, "Bybit");
    assert.equal(sum(r, "USDT"), (9.85 - 25.4 - 301.2).toFixed(2));
    assert.equal(sum(r, "BTC"), "0.00053");
    // 01/03 : +9,85 − 25,40 = −15,55 (un seul résultat ce jour-là) ; 03/03 : liquidation −301,20 ; 04/03 : +0,00053 BTC
    assert.deepEqual(r.transactions.map((t) => `${t.timestamp.slice(0, 10)} ${t.type} ${t.quantity} ${t.asset}`), [
      "2025-03-01 SELL 15.55 usdt", "2025-03-03 SELL 301.2 usdt", "2025-03-04 TRANSFER_IN 0.00053 btc",
    ]);
    assert.ok(r.transactions.every((t) => t.source === "perp:Bybit"));
    assert.ok(r.transactions.filter((t) => t.type === "SELL").every((t) => t.fiatValue === "0"));
  });

  test("Binance « Realized Profit » : frais déduits (montants suivis de leur unité)", () => {
    const r = parseDerivatives(parseCsv(BINANCE_TRADES), opts)!;
    assert.equal(r.platform, "Binance");
    assert.equal(sum(r, "USDT"), (10 - 0.244 - 25 - 0.61 - 0.24).toFixed(3));
  });

  test("Binance Futures « historique des transactions » : P&L, commissions, financement ; transferts ignorés", () => {
    const r = parseDerivatives(parseCsv(BINANCE_FUT_TX), opts)!;
    assert.equal(sum(r, "USDT"), (10 - 0.244 - 0.12 + 0.05).toFixed(3));
    assert.equal(r.days, 2);
  });

  test("OKX positions : « Realized PnL » déjà net (à côté de « PnL ») ; BTC-USD-SWAP réglé en BTC", () => {
    const r = parseDerivatives(parseCsv(OKX_POS), { ...opts, fileName: "okx-positions.csv" })!;
    assert.equal(r.platform, "OKX");
    assert.equal(sum(r, "USDT"), "11.8");
    assert.equal(sum(r, "BTC"), "-0.00102");
  });

  test("monnaie de règlement d'un contrat", () => {
    assert.equal(settlementOf("BTCUSDT"), "USDT");
    assert.equal(settlementOf("ETH-USDC-SWAP"), "USDC");
    assert.equal(settlementOf("BTCUSD"), "BTC");
    assert.equal(settlementOf("ETHUSD250328"), "ETH");
    assert.equal(settlementOf("BTCUSDT_UMCBL"), "USDT");
    assert.equal(settlementOf("BTC-PERP"), null);
  });

  test("ordres de futures sans résultat : refusés avec une explication, jamais lus comme du spot", () => {
    assert.equal(detectDerivatives(parseCsv(BYBIT_ORDERS))?.kind, "orders");
    assert.throws(() => parseDerivatives(parseCsv(BYBIT_ORDERS), opts), (e: Error) => e.message === ORDERS_ONLY);
  });

  test("un export spot n'est pas pris pour des futures", () => {
    for (const csv of [
      "Spot Pairs,Order Type,Direction,Filled Value,Filled Price,Filled Quantity,Fees,Transaction ID,Order No.,Timestamp (UTC)\nBTCUSDT,LIMIT,BUY,600,60000,0.01,0.00001,t1,o1,2025-03-01 10:00:00\n",
      "Order ID,Trade ID,Trade Time,Instrument,Side,Filled Price,Filled Amount,Filled Total,Fee,Fee Currency\no1,t1,2025-03-01 10:00:00,BTC-USDT,buy,60000,0.01,600,-0.00001,BTC\n",
      "Date,Token,Quantité,Prix,Total\n2025-03-01,BTC,0.01,60000,600\n",
    ]) {
      assert.equal(detectDerivatives(parseCsv(csv)), null, csv.slice(0, 40));
      assert.ok(adaptExport(parseCsv(csv)) || csv.startsWith("Date,Token"));
    }
  });

  test("relevé Binance : lignes des comptes Futures rangées à part, transferts Spot ↔ Futures internes", () => {
    const csv = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"
"1","2025-03-01 08:00:00","Spot","Transfer Between Main and Futures","USDT","-500",""
"1","2025-03-01 08:00:00","USDT-Futures","Transfer Between Main and Futures","USDT","500",""
"1","2025-03-01 15:00:00","USDT-Futures","Realized Profit and Loss","USDT","10",""
"1","2025-03-01 15:00:00","USDT-Futures","Fee","USDT","-0.244",""
"1","2025-03-01 16:00:00","USDT-Futures","Funding Fee","USDT","-0.12",""
"1","2025-03-02 10:00:00","Spot","Transaction Spend","USDT","-100",""
"1","2025-03-02 10:00:00","Spot","Transaction Buy","BTC","0.001",""
`;
    const p = parseBinance(parseCsv(csv), { walletId: "bn", currency: "EUR", batchId: "b" });
    const perps = p.transactions.filter((t) => t.source === "perp:Binance");
    assert.equal(Dec.sum(perps.map(signed)).toString(), (10 - 0.244 - 0.12).toFixed(3));
    assert.equal(p.derivatives.days, 1);
    assert.equal(p.transactions.filter((t) => t.source !== "perp:Binance").map((t) => `${t.type} ${t.asset}`).join(","), "SWAP usdt");
    assert.equal(p.unknownOperations.length, 0);
  });
});

test("relevé Binance complet reconnu par son contenu : comptes « USDT-Futures » lus comme tels (pas en « Spot »)", () => {
  const csv = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"
"1","2025-01-15 10:00:00","Spot","Deposit","EUR","3000",""
"1","2025-01-20 10:00:00","Spot","Transaction Spend","EUR","-800",""
"1","2025-01-20 10:00:00","Spot","Transaction Buy","ATOM","100",""
"1","2025-03-05 09:00:00","Spot","Transfer Between Main and Futures","USDT","-500",""
"1","2025-03-05 09:00:00","USDT-Futures","Transfer Between Main and Futures","USDT","500",""
"1","2025-03-10 15:00:00","USDT-Futures","Realized Profit and Loss","USDT","120",""
"1","2025-03-10 15:00:00","USDT-Futures","Fee","USDT","-4",""
"1","2025-03-11 15:00:00","Coin-Futures","Realized Profit and Loss","BTC","-0.001",""
"1","2025-03-12 15:00:00","USDⓈ-M Futures","Funding Fee","USDT","-1.5",""
`;
  const n = normalizeBinanceStatement(parseCsv(csv))!;
  assert.ok(n, "relevé reconnu");
  assert.deepEqual(n.grid.slice(1).map((r) => r[2]), ["Spot", "Spot", "Spot", "Spot", "USDT-Futures", "USDT-Futures", "USDT-Futures", "Coin-Futures", "USDⓈ-M Futures"]);
  assert.ok(n.grid.slice(1).every((r) => r[6] === ""), "la remarque n'est pas l'identifiant utilisateur");
  const p = parseBinance(n.grid, { walletId: "bn", currency: "EUR", batchId: "b" });
  assert.equal(p.unknownOperations.length, 0);
  assert.equal(p.derivatives.byCoin.find((c) => c.coin === "USDT")!.net.toString(), "114.5");
  assert.equal(p.derivatives.byCoin.find((c) => c.coin === "BTC")!.net.toString(), "-0.001");
});

describe("Futures : les maths restent cohérentes", () => {
  const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from("0.9"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
  test("gain compté une seule fois : « Tokens détenus » 0, « Futures » = le résultat ; jamais rapproché d'un transfert", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    const ex = await app.addWallet({ name: "Bybit", network: "manual", address: "" });
    await app.repos.settings.set(`exchange_active:${ex.id}`, "1");
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "usdt", "1000", { timestamp: "2025-01-01T00:00:00.000Z", fiatValue: "900", walletId: ex.id }), source: "manual", externalId: "b" },
      // gain du jour (cours du jour rempli par la valorisation) puis perte
      { ...tx("TRANSFER_IN", "usdt", "100", { timestamp: "2025-02-01T00:00:00.000Z", costBasisOverride: "0", fiatValue: "90", walletId: ex.id }), source: "perp:Bybit", externalId: "g" },
      { ...tx("SELL", "usdt", "30", { timestamp: "2025-02-02T00:00:00.000Z", fiatValue: "0", walletId: ex.id }), source: "perp:Bybit", externalId: "l" },
    ]);
    await app.repos.prices.save([{ asset_id: "usdt", currency: "EUR", timestamp: "2025-02-01T00:00:00.000Z", price: "0.9", source: "t" }, { asset_id: "usdt", currency: "EUR", timestamp: "2025-02-02T00:00:00.000Z", price: "0.9", source: "t" }] as never);
    (app as unknown as { changed(): void }).changed();
    const d = await app.dashboard();
    assert.equal(d.global.result.toFixed(2), "63.00", "1 070 USDT × 0,90 − 900 € versés");
    const sp = await app.resultSplit();
    assert.equal(sp.perps.toFixed(2), "63.00", "(+100 − 30) × 0,90");
    assert.equal(sp.current.toFixed(2), "0.00", "les USDT gagnés ne sont pas comptés une 2e fois comme plus-value latente");
    assert.equal(sp.rest.toFixed(2), "0.00");
    assert.equal(sp.current.add(sp.perps).add(sp.rest).toFixed(2), d.global.result.toFixed(2));
  });

  test("import de bout en bout : compte Bybit créé, résultats rangés à part, fiscalité hors 2086", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    const r = await app.importDerivatives("bybit-closed-pnl.csv", parseCsv(BYBIT_CLOSED));
    assert.equal(r.platform, "Bybit");
    assert.equal(r.inserted, 3);
    assert.ok((await app.repos.wallets.all()).some((w) => w.name === "Bybit" && !w.address));
    const again = await app.importDerivatives("bybit-closed-pnl.csv", parseCsv(BYBIT_CLOSED));
    assert.equal(again.inserted, 0, "même fichier importé deux fois : rien de compté deux fois");
    if (!FISCAL) return;
    const t = await app.taxReport(2025);
    assert.equal(t.derivatives.byPlatform.find((p) => p.asset === "USDT")!.net.toFixed(2), (9.85 - 25.4 - 301.2).toFixed(2));
    assert.equal(t.derivatives.net.toFixed(2), (9.85 - 25.4 - 301.2).toFixed(2), "le total en dollars n'additionne pas les BTC");
    assert.equal(t.lines.length, 0, "aucune cession dans l'annexe 2086");
  });
});
