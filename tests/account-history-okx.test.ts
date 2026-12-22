import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adaptAccountHistory } from "../src/services/import/adapters";
import { buildPreview, parseCsv, suggestMapping, transactionsToImport } from "../src/services/import/importer";
const fixture=(n:string)=>parseCsv(readFileSync(new URL("./fixtures/imports/okx/"+n+".csv",import.meta.url),"utf8"));
function read(raw:ReturnType<typeof parseCsv>){
 const a=adaptAccountHistory(raw)!; assert.equal(a.platform,"OKX");
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:"EUR",defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,txs:transactionsToImport(p,true)};
}
test("OKX Trading : brut reconstitué par le changement net, jamais de double frais",()=>{
 const raw=fixture("trading");
 for(const data of [raw,[raw[0]!,...raw.slice(1).reverse()]]){
  const {a,p,txs}=read(data); assert.equal(a.skipped,1); assert.equal(p.rows.filter(r=>r.errors.length).length,2); assert.equal(txs.length,2);
  const swap=txs.find(t=>t.type==="SWAP")!; assert.equal(swap.quantity,"49.78");assert.equal(swap.counterQuantity,"12.345678");assert.equal(swap.feeAmount,"0.012345");
  const sale=txs.find(t=>t.type==="SELL")!; assert.equal(sale.fiatValue,"9.67");assert.equal(sale.feeAmount,"0.03");
 }
});
test("OKX Funding : écart avant/après contrôlé et frais séparés ; fuseau obligatoire",()=>{
 const raw=fixture("funding"), {a,p,txs}=read(raw);
 assert.equal(a.skipped,1);assert.equal(p.rows.filter(r=>r.errors.length).length,2);
 assert.deepEqual(txs.map(t=>[t.type,t.quantity,t.feeAmount]),[["DEPOSIT","3.4567",null],["WITHDRAWAL","1.2345","0.0123"],["STAKING_REWARD","0.0123",null]]);
 const ambiguous=raw.map((r,i)=>i===0?["Time",...r.slice(1)]:r);
 assert.equal(read(ambiguous).txs.length,0);
});
