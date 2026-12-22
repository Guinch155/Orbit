import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createRepositories } from "../src/database/repositories";
import { memoryDb } from "./sqlite-driver";
import { adaptExport } from "../src/services/import/adapters";
import { parseCsv, suggestMapping } from "../src/services/import/importer";
import { computePortfolio } from "../src/core/index";
import { prices } from "./helpers";

/** INVARIANT 4 — la même opération dans deux fichiers d'une plateforme ne compte qu'une fois (relevés inventés). */
const UTA = "Uid,Currency,Contract,Type,Direction,Quantity,Position,Filled Price,Funding,Fee Paid,Cash Flow,Change,Wallet Balance,Action,Time(UTC)\n";
const leg = (cur: string, fee: string, cash: string, ch: string, at: string) => `DEMO,${cur},ATOMUSDT,TRADE,Buy,1,0,4,0,${fee},${cash},${ch},1,Trade,${at}`;
// historique du compte : dépôt, un ordre exécuté en 2 fois, puis deux achats identiques à 1 minute d'écart
const JOURNAL = UTA + [
  "DEMO,USDT,,DEPOSIT,,,,,0,0,500,500,500,,2025-04-01 09:00:00",
  leg("USDT", "0.01", "-10", "-10.01", "2025-04-01 10:00:00"), leg("ATOM", "0", "2.5", "2.5", "2025-04-01 10:00:00"),
  leg("USDT", "0.02", "-20", "-20.02", "2025-04-01 10:00:00"), leg("ATOM", "0", "5", "5", "2025-04-01 10:00:00"),
  leg("USDT", "0", "-4", "-4", "2025-04-02 10:00:00"), leg("ATOM", "0", "1", "1", "2025-04-02 10:00:00"),
  leg("USDT", "0", "-4", "-4", "2025-04-02 10:01:00"), leg("ATOM", "0", "1", "1", "2025-04-02 10:01:00"),
].join("\n");
// historique des trades : le même ordre en 2 morceaux, les deux achats, et un achat absent du journal
const T = "Spot Pairs,Order Type,Direction,Filled Value,Filled Price,Filled Quantity,Fees,Transaction ID,Order No.,Timestamp (UTC)\n";
const TRADES = T + [
  "ATOMUSDT,MARKET,BUY,10,4,2.5,0.01 USDT,t1,o1,2025-04-01 10:00:01",
  "ATOMUSDT,MARKET,BUY,20,4,5,0.02 USDT,t2,o1,2025-04-01 10:00:01",
  "ATOMUSDT,MARKET,BUY,4,4,1,0 USDT,t3,o2,2025-04-02 10:00:00",
  "ATOMUSDT,MARKET,BUY,4,4,1,0 USDT,t4,o3,2025-04-02 10:01:00",
  "ATOMUSDT,MARKET,BUY,12,4,3,0 USDT,t5,o4,2025-04-03 10:00:00",
].join("\n");

async function run(files: string[]) {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const w = await app.addWallet({ name: "Bybit", network: "manual", address: "" });
  for (const [i, f] of files.entries()) {
    const a = adaptExport(parseCsv(f))!;
    assert.equal(a.platform, "Bybit");
    await app.commitImport(`f${i}.csv`, a.grid, suggestMapping(a.grid[0]!).mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: w.id }, 0);
  }
  const rep = computePortfolio(await app.activeTransactions(), prices({}));
  return Object.fromEntries(rep.positions.map((p) => [p.asset, p.quantity.toString()]));
}
const FULL = { usdt: "449.97", atom: "12.5" }; // 500 − 30,03 − 8 − 12 ; 7,5 + 2 + 3

describe("Imports — deux fichiers de la même plateforme", () => {
  test("journal puis trades : rien en double, l'achat manquant est ajouté", async () => { assert.deepEqual(await run([JOURNAL, TRADES]), FULL); });
  test("trades puis journal : même résultat", async () => { assert.deepEqual(await run([TRADES, JOURNAL]), FULL); });
  test("journal, trades, puis les deux à nouveau : rien de plus", async () => { assert.deepEqual(await run([JOURNAL, TRADES, JOURNAL, TRADES]), FULL); });
});
