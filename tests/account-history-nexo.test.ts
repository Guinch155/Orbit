import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Dec} from "../src/core/decimal/decimal";
import {adaptAccountHistory} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
import {workbook} from "./fixtures/imports/nexo/workbook";
const raw=parseCsv(readFileSync(new URL("./fixtures/imports/nexo/general.csv",import.meta.url),"utf8"));
test("Nexo : mouvements miroir, swap, EURX, intérêt, cashback et refus des lignes ambiguës",async()=>{
 const excel=await workbook(raw.map((r,i)=>i?r.map((x,j)=>[3,5,6,7].includes(j)?Number(x):x):r));
 for(const grid of [raw,[raw[0]!,...raw.slice(1).reverse()],excel]) {
  const a=adaptAccountHistory(grid)!; assert.equal(a.platform,"Nexo"); assert.equal(a.currency,"EUR");
  const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:null},0);
  const tx=transactionsToImport(p,true);
  assert.equal(tx.length,6); assert.equal(p.stats.errors,2); assert.equal(a.skipped,1);
  assert.equal(tx.find(t=>t.type==="BUY")!.fiatValue,"12.34");
  assert.equal(tx.find(t=>t.type==="SWAP")!.counterQuantity,"6.789");
  const balances=new Map<string,Dec>();
  const move=(asset:string,q:Dec)=>balances.set(asset,(balances.get(asset)??Dec.ZERO).add(q));
  for(const t of tx){
   move(t.asset,Dec.from(t.quantity).mul(["SWAP","SELL","WITHDRAWAL"].includes(t.type)?-1:1));
   if(t.counterAsset&&t.counterQuantity) move(t.counterAsset,Dec.from(t.counterQuantity));
  }
  assert.equal(balances.get("usdc")!.toString(),"63.673");
  assert.equal(balances.get("atom")!.toString(),"9.146");
 }
});
