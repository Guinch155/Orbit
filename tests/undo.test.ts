import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { createMemoryRepositories } from "../src/database/memory";
import { parseCsv } from "../src/services/import/importer";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { tx } from "./helpers";

const CSV = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"
"1","2022-05-14 10:00:00","Spot","Deposit","EUR","1000",""
"1","2022-05-14 10:05:00","Spot","Transaction Spend","EUR","-1000",""
"1","2022-05-14 10:05:00","Spot","Transaction Buy","ATOM","100",""
"1","2022-06-01 10:00:00","Spot","Withdraw","ATOM","-100",""
`;

describe("Annuler un import", () => {
  for (const [label, mk] of [["SQLite (.exe)", () => createRepositories(memoryDb())], ["mémoire (HTML)", () => createMemoryRepositories()]] as const) {
    test(`${label} : annuler, la réception absorbée revient ; ré-importer ou rétablir fonctionne`, async () => {
      const app = new PortfolioApp({ repos: mk(), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
      const hub = await app.addWallet({ name: "Hub", network: "cosmoshub", address: bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 44)) });
      await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "atom", "99.99", { walletId: hub.id, timestamp: "2022-06-01T10:30:00.000Z" }), source: "sync:cosmoshub", externalId: "RECV" }]);
      const r = await app.importBinance("binance.csv", parseCsv(CSV));
      assert.equal(r.matched, 1);
      assert.ok(!(await app.activeTransactions()).some((t) => t.externalId === "RECV"), "réception absorbée par le retrait");

      assert.equal(await app.undoImport(r.batchId), 2);
      assert.ok((await app.repos.imports.all())[0]!.undone_at, "import marqué « annulé »");
      const after = await app.activeTransactions();
      assert.deepEqual(after.map((t) => t.externalId), ["RECV"], "il ne reste que la réception on-chain, revenue");

      const again = await app.importBinance("binance.csv", parseCsv(CSV));
      assert.equal(again.inserted, 2, "ré-import possible après annulation");
      assert.equal((await app.dashboard()).report.positions.find((p) => p.asset === "atom")!.quantity.toFixed(2), "99.99", "pas de double comptage");
    });
  }
});
