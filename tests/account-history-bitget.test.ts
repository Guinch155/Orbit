import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {adaptAccountHistory} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
const raw=parseCsv(readFileSync(new URL("./fixtures/imports/bitget/spot.csv",import.meta.url),"utf8"));
function read(grid:ReturnType<typeof parseCsv>,zone=""){
 const a=adaptAccountHistory(grid,zone)!; assert.equal(a.platform,"Bitget");
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:"EUR",defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,txs:transactionsToImport(p,true)};
}
test("Bitget : solde par token, swaps à deux jambes, dust, fiat et intérêt, sans appairage ambigu",()=>{
 for(const grid of [raw,[raw[0]!,...raw.slice(1).reverse()],raw.map((r,i)=>i?r.map((x,j)=>[4,5,6].includes(j)?String(x).replace(".",","):x):r)]) {
  const {a,p,txs}=read(grid);
  assert.equal(a.skipped,1);assert.equal(p.rows.filter(r=>r.errors.length).length,5);
  assert.equal(txs.length,6);
  const swap=txs.find(t=>t.type==="SWAP"&&t.counterAsset==="atom")!;
  assert.deepEqual([swap.quantity,swap.counterQuantity,swap.feeAmount],["49.78","12.345678","0.12"]);
  const convert=txs.find(t=>t.type==="SWAP"&&t.counterAsset==="bgb")!;
  assert.equal(convert.quantity,"0.123456");assert.equal(convert.counterQuantity,"0.012345");
  const fiat=txs.find(t=>t.type==="BUY")!;assert.equal(fiat.fiatValue,"15.27");assert.equal(fiat.feeAmount,"0.04");
  const out=txs.find(t=>t.type==="WITHDRAWAL")!;assert.equal(out.quantity,"1.234567");assert.equal(out.feeAmount,"0.012345");
 }
});
test("Bitget : les dates sans fuseau ne sont pas présumées UTC",()=>{
 const grid=raw.map((r,i)=>i===0?r.map(x=>x==="Date (UTC)"?"Date":x):r);
 assert.equal(read(grid).txs.length,0);
 const confirmed=read(grid,"Europe/Paris").txs;
 assert.equal(confirmed.length,6); assert.equal(confirmed.find(t=>t.type==="DEPOSIT")!.timestamp,"2025-03-01T09:00:00.000Z");
 assert.equal(read(raw,"UTC+08:00").txs.find(t=>t.type==="DEPOSIT")!.timestamp,"2025-03-01T10:00:00.000Z");
 for(const ambiguous of ["2025-10-26 02:30:00","2025-03-30 02:30:00"]){
   const one=[grid[0]!,grid[1]!.map((v,j)=>j===1?ambiguous:v)];
   assert.equal(read(one,"Europe/Paris").txs.length,0);
 }
});
