import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseBinance, binanceAsset } from "../src/services/import/binance";
import { parseCsv } from "../src/services/import/importer";
import { computePortfolio, Dec } from "../src/core/index";
import { isFiat } from "../src/domain/types";
import { prices } from "./helpers";
import { PortfolioApp } from "../src/services/app";
import { createRepositories } from "../src/database/repositories";
import { memoryDb } from "./sqlite-driver";
import type { PriceProvider } from "../src/core/index";

/**
 * INVARIANT 1 — CONSERVATION. Pour chaque token, ce qu'Orbit retient d'un relevé doit retomber
 * exactement sur la somme des lignes du relevé (tous comptes Binance confondus). Relevé INVENTÉ
 * couvrant les produits de l'exchange.
 */
const ROWS: [string, string, string, string, string][] = [
  // [heure UTC, compte, opération, token, variation]
  ["2024-01-02 09:00:00", "Spot", "Deposit", "EUR", "5000"],
  // achat spot, frais payés en BNB (BNB déposé avant)
  ["2024-01-02 09:30:00", "Spot", "Deposit", "BNB", "1"],
  ["2024-01-03 10:00:00", "Spot", "Transaction Spend", "EUR", "-1000"],
  ["2024-01-03 10:00:00", "Spot", "Transaction Buy", "ATOM", "100"],
  ["2024-01-03 10:00:00", "Spot", "Transaction Fee", "BNB", "-0.002"],
  // conversion : jambes à une seconde d'écart
  ["2024-01-04 11:00:00", "Spot", "Binance Convert", "ATOM", "-10"],
  ["2024-01-04 11:00:01", "Spot", "Binance Convert", "USDT", "95"],
  // achat par carte (quelques minutes d'écart)
  ["2024-01-05 12:00:00", "Spot", "Buy Crypto With Fiat", "EUR", "-200"],
  ["2024-01-05 12:03:00", "Spot", "Buy Crypto With Fiat", "SOL", "2"],
  // Simple Earn : souscription et rachat écrits à une seconde d'écart entre comptes
  ["2024-01-06 08:00:00", "Spot", "Simple Earn Flexible Subscription", "USDT", "-90"],
  ["2024-01-06 08:00:01", "Earn", "Simple Earn Flexible Subscription", "USDT", "90"],
  ["2024-01-10 00:00:00", "Earn", "Simple Earn Flexible Interest", "USDT", "0.5"],
  ["2024-01-20 08:00:00", "Earn", "Simple Earn Flexible Redemption", "USDT", "-90.5"],
  ["2024-01-20 08:00:02", "Spot", "Simple Earn Flexible Redemption", "USDT", "90.5"],
  // staking, launchpool, airdrop, parrainage, cashback
  ["2024-02-01 00:00:00", "Earn", "ETH 2.0 Staking Rewards", "BETH", "0.01"],
  ["2024-02-02 00:00:00", "Spot", "Launchpool Interest", "ATOM", "0.3"],
  ["2024-02-03 00:00:00", "Spot", "Airdrop Assets", "ATOM", "0.2"],
  ["2024-02-04 00:00:00", "Spot", "Referral Commission", "USDT", "1.25"],
  ["2024-02-05 00:00:00", "Spot", "Cashback Voucher", "BNB", "0.001"],
  // petits soldes convertis en BNB
  ["2024-02-10 07:00:00", "Spot", "Small Assets Exchange BNB", "SOL", "-0.01"],
  ["2024-02-10 07:00:00", "Spot", "Small Assets Exchange BNB", "USDT", "-0.4"],
  ["2024-02-10 07:00:00", "Spot", "Small Assets Exchange BNB", "BNB", "0.0005"],
  // prêt crypto : emprunt, intérêts, remboursement
  ["2024-03-01 10:00:00", "Spot", "Crypto Loans Borrow", "USDT", "300"],
  ["2024-03-15 10:00:00", "Spot", "Crypto Loans Interest", "USDT", "-1.2"],
  ["2024-03-20 10:00:00", "Spot", "Crypto Loans Repay", "USDT", "-300"],
  // frais seuls à leur horodatage (retrait : ligne de frais séparée)
  ["2024-04-01 10:00:00", "Spot", "Withdraw", "ATOM", "-50"],
  ["2024-04-01 10:00:05", "Spot", "Withdraw Fee", "ATOM", "-0.005"],
  // opération inconnue : reste comptée (« à vérifier »)
  ["2024-04-02 10:00:00", "Spot", "Brand New Product", "ATOM", "0.7"],
  // futures : transfert, résultat, retour
  ["2024-05-01 10:00:00", "Spot", "Transfer Between Spot Account and UM Futures Account", "USDT", "-50"],
  ["2024-05-01 10:00:00", "USDT-Futures", "Transfer Between Spot Account and UM Futures Account", "USDT", "50"],
  ["2024-05-02 10:00:00", "USDT-Futures", "Realized Profit and Loss", "USDT", "7"],
  ["2024-05-02 10:00:00", "USDT-Futures", "Fee", "USDT", "-0.3"],
  ["2024-05-03 10:00:00", "USDT-Futures", "Funding Fee", "USDT", "-0.1"],
];
const CSV = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"\n` + ROWS.map((r) => `"1","${r.join('","')}",""`).join("\n");

function statementSums() {
  const sums = new Map<string, Dec>();
  for (const [, , , coin, ch] of ROWS) {
    if (isFiat(coin)) continue;
    const a = binanceAsset(coin);
    sums.set(a, (sums.get(a) ?? Dec.ZERO).add(Dec.from(ch)));
  }
  return sums;
}

describe("Imports — invariant de conservation (relevé Binance inventé)", () => {
  const parsed = parseBinance(parseCsv(CSV), { walletId: "bnb", currency: "EUR", batchId: "t" });
  const rep = computePortfolio(parsed.transactions, prices({}));
  const held = new Map(rep.positions.map((p) => [p.asset, p.quantity]));
  for (const [asset, sum] of statementSums()) {
    test(`${asset.toUpperCase()} : quantité retenue = somme des lignes du relevé (${sum.toString()})`, () => {
      const got = held.get(asset) ?? Dec.ZERO;
      assert.equal(got.toString(), sum.toString(), `${asset} : Orbit ${got.toString()} ≠ relevé ${sum.toString()}`);
    });
  }
  test("aucune opération ignorée en silence", () => {
    assert.ok(parsed.unknownOperations.includes("Brand New Product"));
  });
});

/** INVARIANTS 2 et 3 — réimport et ordre des fichiers, à travers toute l'application (relevés inventés). */
const HEAD = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"\n`;
const csvOf = (rows: string[][]) => parseCsv(HEAD + rows.map((r) => `"1","${r.join('","')}",""`).join("\n"));
const NO_FUT = ROWS.filter((r) => !/futures/i.test(r[1]) && !/Futures/.test(r[2]));
const provider: PriceProvider = {
  id: "faux",
  async current(ids) { return new Map(ids.map((i) => [i, { price: Dec.from("2"), change24h: null, marketCap: null }])); },
  async range() { return []; },
};

async function run(files: string[][][]) {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [provider] });
  let inserted: number[] = [];
  for (const [i, f] of files.entries()) inserted.push((await app.importBinance(`releve-${i}.csv`, csvOf(f))).inserted);
  const txs = await app.activeTransactions();
  const rep = computePortfolio(txs, prices({}));
  const state = rep.positions.filter((p) => !p.quantity.isZero()).map((p) => `${p.asset} ${p.quantity} coût ${p.costBasis}`).sort();
  return { app, inserted, state, count: txs.length };
}

describe("Imports — réimport et ordre des relevés", () => {
  const cut = NO_FUT.findIndex((r) => r[0] >= "2024-02-01"), over = NO_FUT.findIndex((r) => r[0] >= "2024-01-10");
  const A = NO_FUT.slice(0, cut), B = NO_FUT.slice(cut), Bover = NO_FUT.slice(over);

  test("réimporter le même relevé n'ajoute rien", async () => {
    const once = await run([NO_FUT]), twice = await run([NO_FUT, NO_FUT]);
    assert.equal(twice.inserted[1], 0);
    assert.deepEqual(twice.state, once.state);
  });
  test("relevés qui se chevauchent = relevé complet", async () => {
    assert.deepEqual((await run([A, Bover])).state, (await run([NO_FUT])).state);
  });
  test("A puis B = B puis A (quantités et coûts)", async () => {
    assert.deepEqual((await run([B, A])).state, (await run([A, B])).state);
  });
  test("prêt encore dû : dette déduite de la valeur, même si un relevé plus récent n'en parle pas, puis soldée", async () => {
    const loan = [["2024-03-01 10:00:00", "Spot", "Crypto Loans Borrow", "USDT", "300"]];
    const later = [["2025-01-01 10:00:00", "Spot", "Airdrop Assets", "ATOM", "1"]];
    const repay = [["2025-02-01 10:00:00", "Spot", "Crypto Loans Repay", "USDT", "-300"]];
    for (const [files, owed] of [[[loan, later], "300"], [[later, loan], "300"], [[loan, loan], "300"], [[loan, later, repay], "0"]] as [string[][][], string][]) {
      const { app } = await run(files);
      await app.setExchangeActive(await app.binanceWallet(), true);
      const d = await app.dashboard({ refreshPrices: true });
      const q = Dec.sum(d.global.debts.filter((x) => x.asset.startsWith("loan:")).map((x) => x.quantity));
      assert.equal(q.toString(), owed);
      if (owed === "300") assert.ok(d.global.debt.isPos(), "dette valorisée");
      assert.equal(d.global.versed.toString(), "0", "un emprunt n'est pas de l'argent versé");
      const usdt = d.report.positions.find((x) => x.asset === "usdt");
      assert.equal((usdt?.quantity ?? Dec.ZERO).toString(), owed, "remboursé = vraiment sorti (pas « toujours à toi »)");
      assert.ok((await app.activeTransactions()).filter((t) => t.notes?.includes("[emprunt Binance]")).every((t) => !t.notes!.includes("[coût manquant]") && t.costBasisOverride == null), "emprunt : jamais « coût manquant »");
    }
  });
});
