import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adaptExport } from "../src/services/import/adapters";
import { buildPreview, parseCsv, suggestMapping, transactionsToImport } from "../src/services/import/importer";
const csv = readFileSync(new URL("./fixtures/imports/bitvavo/transactions.csv", import.meta.url), "utf8");

test("Bitvavo : montants bruts, frais distincts, swaps, staking et lignes ambiguës signalées", () => {
  const raw = parseCsv(csv);
  const french = raw.map((r, i) => i ? r.map((v, j) => j === 1 ? String(v).split("-").reverse().join("/") : [5,7,9,11].includes(j) ? String(v).replace(".", ",") : v) : r);
  const excel = raw.map((r, i) => i ? r.map((v, j) => j === 1 ? new Date(String(v) + "T00:00:00Z") : j === 2 ? new Date("1970-01-01T" + v + "Z") : [5,7,9,11].includes(j) && v !== "" ? Number(v) : v) : r);
  for (const grid of [raw, french, excel]) {
    const a = adaptExport(grid)!;
    assert.equal(a.platform, "Bitvavo");
    assert.equal(a.skipped, 1, "dépôt en euros");
    const preview = buildPreview(a.grid, suggestMapping(a.grid[0]!).mapping, {currency: "EUR", defaultType: "BUY", defaultWalletId: null}, 0);
    const txs = transactionsToImport(preview, true);
    assert.deepEqual(txs.map(t => [t.type,t.asset,t.quantity,t.fiatValue,t.feeAmount]), [
      ["BUY","atom","10","50","1"], ["SELL","atom","2","12","0.5"],
      ["DEPOSIT","sol","3",null,null], ["STAKING_REWARD","atom","0.25",null,null],
      ["SWAP","usdc","40",null,"0.5"], ["WITHDRAWAL","sol","1",null,null]
    ]);
    assert.equal(txs[2]!.timestamp, "2025-01-04T23:30:00.000Z");
    assert.equal(txs[4]!.counterAsset,"sol"); assert.equal(txs[4]!.counterQuantity,"2");
    assert.equal(preview.rows.filter(r=>r.errors.length).length,3);
  }
});

test("Bitvavo : montants arrondis, fuseau nommé (été / hiver), millisecondes, retrait avec frais, parrainage", () => {
  const H = "Timezone,Date,Time,Type,Currency,Amount,Quote Currency,Quote Price,Received / Paid Currency,Received / Paid Amount,Fee currency,Fee amount,Status,Transaction ID,Address\n";
  const a = adaptExport(parseCsv(H + `Europe/Amsterdam,2025-07-03,09:00:00.123,buy,ATOM,12.34567891,EUR,4.0317,EUR,-49.90,EUR,0.12,Completed,D1,
Europe/Amsterdam,2025-01-03,09:00:00,sell,ATOM,3.3333,EUR,4.0317,EUR,13.41,EUR,0.03,Completed,D2,
UTC,2025-01-04,09:00:00,withdrawal,ATOM,-5,,,,,ATOM,0.01,Completed,D3,
UTC,2025-01-05,09:00:00,affiliate,ATOM,0.2,,,,,,,Completed,D4,
UTC,2025-01-06,09:00:00,buy,ATOM,10,EUR,4,EUR,-60,EUR,0.1,Completed,D5,`))!;
  const p = buildPreview(a.grid, suggestMapping(a.grid[0]!).mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, 0);
  const txs = transactionsToImport(p, true);
  assert.deepEqual(txs.map((t) => [t.type, t.quantity, t.fiatValue, t.feeAmount]), [
    ["BUY", "12.34567891", "49.78", "0.12"], ["SELL", "3.3333", "13.44", "0.03"], ["WITHDRAWAL", "5", null, "0.01"], ["AIRDROP", "0.2", null, null]]);
  assert.equal(txs[0]!.timestamp, "2025-07-03T07:00:00.000Z"); assert.equal(txs[1]!.timestamp, "2025-01-03T08:00:00.000Z");
  assert.equal(p.rows.filter((r) => r.errors.length).length, 1, "50 % d'écart : toujours signalé");
});
