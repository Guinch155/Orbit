import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseBinance, isBinanceStatement } from "../src/services/import/binance";
import { matchTransfers } from "../src/services/reconcile";
import { parseCsv } from "../src/services/import/importer";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { computePortfolio, Dec, type PriceProvider } from "../src/core/index";
import { eqDec, prices, tx } from "./helpers";

// Relevé fictif au format « Transaction History » de Binance
const CSV = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"
"1","2022-05-14 10:00:00","Spot","Deposit","EUR","10000",""
"1","2022-05-14 10:05:00","Spot","Transaction Spend","EUR","-5000",""
"1","2022-05-14 10:05:00","Spot","Transaction Buy","ATOM","500",""
"1","2022-05-14 10:05:00","Spot","Transaction Fee","ATOM","-0.5",""
"1","2022-06-01 09:00:00","Spot","Transaction Spend","EUR","-1000",""
"1","2022-06-01 09:00:00","Spot","Transaction Buy","TIA","200",""
"1","2022-06-01 09:00:00","Spot","Transaction Fee","EUR","-1",""
"1","2022-07-01 12:00:00","Spot","Simple Earn Flexible Subscription","ATOM","-499.5",""
"1","2022-07-01 12:00:00","Earn","Simple Earn Flexible Subscription","ATOM","499.5",""
"1","2022-08-01 00:00:00","Earn","Simple Earn Flexible Interest","ATOM","2.5",""
"1","2023-03-10 15:30:00","Spot","Transaction Sold","TIA","-200",""
"1","2023-03-10 15:30:00","Spot","Transaction Revenue","ATOM","100",""
"1","2023-03-10 15:30:00","Spot","Transaction Fee","ATOM","-0.1",""
"1","2023-04-01 08:00:00","Spot","Small Assets Exchange BNB","DOGE","-3",""
"1","2023-04-01 08:00:00","Spot","Small Assets Exchange BNB","SHIB","-1000",""
"1","2023-04-01 08:00:00","Spot","Small Assets Exchange BNB","BNB","0.002",""
"1","2023-05-01 10:00:00","Isolated Margin","Isolated Margin Loan","USDC","500",""
"1","2023-06-01 10:00:00","Spot","Withdraw","ATOM","-600",""
"1","2023-07-01 10:00:00","Spot","Weird New Operation","ATOM","1",""
"1","2024-11-16 10:36:35","Spot","Buy Crypto With Fiat","ATOM","50",""
"1","2024-11-16 10:36:41","Spot","Buy Crypto With Fiat","EUR","-250",""
"1","2024-12-20 12:35:23","Spot","Inter-Wallet Transfer","USDC","-100",""
"1","2024-12-20 12:35:23","Isolated Margin","Inter-Wallet Transfer","USDC","100",""
`;

describe("Relevé Binance", () => {
  const grid = parseCsv(CSV);
  test("format reconnu, opérations classées", () => {
    assert.ok(isBinanceStatement(grid[0]!));
    const r = parseBinance(grid, { walletId: "bnb", currency: "EUR" });
    const t = r.transactions.map((x) => `${x.type} ${x.asset} ${x.quantity}${x.counterAsset ? ` → ${x.counterQuantity} ${x.counterAsset}` : ""}${x.fiatValue ? ` (${x.fiatValue} €)` : ""}`);
    assert.deepEqual(t, [
      "BUY atom 500 (5000 €)",
      "BUY tia 200 (1000 €)",
      "STAKING_REWARD atom 2.5",
      "SWAP tia 200 → 100 atom",
      "SWAP doge 3 → 0.001 bnb",
      "SWAP shib 1000 → 0.001 bnb",
      "TRANSFER_IN usdc 500", // emprunt sur marge : entre sur le compte (dette déduite de la valeur)
      "TRANSFER_OUT atom 600",
      "TRANSFER_IN atom 1",
      "BUY atom 50 (250 €)",
    ]);
    assert.equal(r.transactions[0]!.feeAmount, "0.5", "frais en ATOM rattachés à l'achat");
    assert.equal(r.transactions[1]!.feeAsset, "EUR");
    eqDec(r.fiat.deposited, 10000, "les achats carte sont payés depuis le solde : pas de double comptage");
    eqDec(r.fiat.cardPayments, 250);
    eqDec(r.fiat.spentOnCrypto, 6251);
    assert.deepEqual(r.unknownOperations, ["Weird New Operation"]);
  });

  test("swap TIA → ATOM : le coût des ATOM suit la valeur des TIA cédés", () => {
    const r = parseBinance(grid, { walletId: "bnb", currency: "EUR" });
    const txs = r.transactions.filter((t) => !t.asset.match(/doge|shib/) && t.type !== "TRANSFER_IN" && t.type !== "TRANSFER_OUT" && t.timestamp < "2024");
    // valeur de marché du swap (renseignée par le Price Engine) : 200 TIA à 4 € = 800 €
    txs.find((t) => t.type === "SWAP")!.fiatValue = "800";
    const p = computePortfolio(txs, prices({ atom: 6, tia: 3 }));
    const atom = p.positions.find((x) => x.asset === "atom")!;
    eqDec(atom.quantity, "601.9"); // 500 − 0,5 + 2,5 + 100 − 0,1
    // 5 000 € + 800 € de TIA convertis. Les 0,5 ATOM prélevés sur l'ACHAT restent dans le prix de revient
    // (PRU frais inclus : 5 000 € achètent 499,5 ATOM) ; seuls les 0,1 ATOM du swap sont des frais (0,96 €)
    eqDec(atom.costBasis.add(atom.feeCost), "5800", "rien ne se perd : coût + frais = 5 800 €");
    eqDec(atom.feeCost, "0.96345515", "frais du swap payés en ATOM", 8);
    eqDec(p.positions.find((x) => x.asset === "tia")!.realizedPnl, "-201", "TIA payés 1 001 € (frais inclus), cédés 800 €");
    eqDec(p.summary.capitalIn, 6001, "aucun capital créé par le swap");
  });
});

describe("Rapprochement Binance ↔ wallet on-chain", () => {
  test("retrait Binance + réception Cosmos = transfert interne", () => {
    const out = tx("TRANSFER_OUT", "atom", "600", { walletId: "bnb", timestamp: "2023-06-01T10:00:00.000Z" });
    const inn = tx("TRANSFER_IN", "atom", "599.99", { walletId: "hub", timestamp: "2023-06-01T10:40:00.000Z" });
    const far = tx("TRANSFER_IN", "atom", "599.99", { walletId: "hub", timestamp: "2023-07-20T10:00:00.000Z" });
    const m = matchTransfers([out, far, inn]);
    assert.equal(m.length, 1);
    assert.equal(m[0]!.in.id, inn.id);
    eqDec(m[0]!.fee, "0.01");
  });

  test("bout en bout : import, valorisation du swap au prix historique, rapprochement", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 21));
    const hist: PriceProvider = {
      id: "hist",
      async current() { return new Map(); },
      async range(id, _c, from, to) {
        const p = id === "celestia" ? "4" : id === "cosmos" ? "8" : "1";
        const out = [];
        for (let t = from - (from % 3600000); t <= to; t += 3600000) out.push({ ms: t, price: Dec.from(p) });
        return out;
      },
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [hist], now: () => Date.parse("2023-12-01T12:00:00Z") });
    const hub = await app.addWallet({ name: "Main Cosmos", network: "cosmoshub", address: ME });
    // réception on-chain (déjà synchronisée) du retrait Binance
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "atom", "599.99", { walletId: hub.id, timestamp: "2023-06-01T10:35:00.000Z", status: "NEEDS_REVIEW" }), source: "sync:cosmoshub", externalId: "H1" }]);
    const r = await app.importBinance("binance.csv", parseCsv(CSV));
    assert.equal(r.matched, 1, "retrait rapproché de la réception on-chain");
    while (app.valuation) await new Promise((res) => setTimeout(res, 10)); // valorisation en arrière-plan
    await new Promise((res) => setTimeout(res, 50));
    const all = await app.activeTransactions();
    const swap = all.find((t) => t.type === "SWAP" && t.asset === "tia")!;
    assert.equal(swap.fiatValue, "800", "200 TIA × 4 € au jour du swap");
    const internal = all.find((t) => t.type === "INTERNAL_TRANSFER")!;
    assert.equal(internal.counterWalletId, hub.id);
    const origins = await app.assetOrigins("atom");
    assert.equal(origins.swappedIn.length, 1);
    assert.equal(origins.swappedIn[0]!.from, "tia");
    eqDec(origins.swappedIn[0]!.value, 800);
    eqDec(origins.bought.qty, 550, "500 au comptant + 50 par carte");
    const again = await app.importBinance("binance-bis.csv", parseCsv(CSV));
    assert.equal(again.inserted, 0, "relevé ré-importé ou qui chevauche : aucun doublon");
  });
});

import { normalizeBinanceStatement } from "../src/services/import/binance";
describe("Relevé Binance reconnu par son contenu (toutes langues)", () => {
  test("export en français (en-têtes traduits, UTC+2, dates JJ/MM/AAAA, virgule décimale)", () => {
    const fr = parseCsv(`"ID utilisateur";"Heure (UTC+2)";"Compte";"Opération";"Jeton";"Modification";"Remarque"
"452419325";"13/05/2022 15:07:58";"Spot";"Fiat Deposit";"EUR";"1000";""
"452419325";"13/05/2022 15:10:00";"Spot";"Transaction Spend";"EUR";"-500";""
"452419325";"13/05/2022 15:10:00";"Spot";"Transaction Buy";"ATOM";"38,5";""
"452419325";"20/06/2022 09:00:00";"Spot";"Withdraw";"ATOM";"-38,5";"Withdraw fee is included"
`);
    const n = normalizeBinanceStatement(fr)!;
    assert.ok(n, "reconnu");
    assert.equal(n.tzOffsetHours, 2);
    const r = parseBinance(n.grid, { walletId: "b", currency: "EUR", tzOffsetHours: n.tzOffsetHours });
    eqDec(r.fiat.deposited, 1000);
    const buy = r.transactions.find((t) => t.type === "BUY")!;
    assert.equal(buy.quantity, "38.5");
    assert.equal(buy.timestamp, "2022-05-13T13:10:00.000Z", "heure convertie en UTC");
  });

  test("autres en-têtes possibles (« Temps », « Monnaie », « Changement ») : reconnus aussi", () => {
    const g = parseCsv(`Temps,Compte,Opération,Monnaie,Changement
2024-03-18 10:00:00,Spot,Deposit,EUR,1499
2024-03-18 10:05:00,Spot,Binance Convert,EUR,-1499
2024-03-18 10:05:01,Spot,Binance Convert,ATOM,140.2
`);
    const n = normalizeBinanceStatement(g)!;
    const r = parseBinance(n.grid, { walletId: "b", currency: "EUR" });
    assert.equal(r.transactions.filter((t) => t.type === "BUY").length, 1);
  });

  test("un tableur quelconque n'est pas pris pour un relevé Binance", () => {
    assert.equal(normalizeBinanceStatement(parseCsv("Date,Token,Quantité,Prix\n2024-01-01,BTC,0.1,40000\n")), null);
  });
});
