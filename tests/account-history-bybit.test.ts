import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adaptAccountHistory, adaptExport } from "../src/services/import/adapters";
import { buildPreview, parseCsv, suggestMapping, transactionsToImport } from "../src/services/import/importer";
const fixture = (name:string) => parseCsv(readFileSync(new URL("./fixtures/imports/bybit/"+name+".csv",import.meta.url),"utf8"));
function read(raw: ReturnType<typeof parseCsv>) {
  const a=adaptAccountHistory(raw)!;
  assert.equal(a.platform,"Bybit"); assert.deepEqual(adaptExport(raw),a);
  const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:"EUR",defaultType:"BUY",defaultWalletId:null},0);
  return {a,p,txs:transactionsToImport(p,true)};
}
test("Bybit UTA : paire complète, frais, récompense, mouvements et erreurs explicites",()=>{
 const raw=fixture("uta");
 for(const data of [raw, [raw[0]!,...raw.slice(1).reverse()],raw.map((r,i)=>i?r.map((x,j)=>[5,6,7,8,9,10,11,12].includes(j)?String(x).replace(".",","):x):r)]) {
  const {a,p,txs}=read(data);
  assert.equal(a.skipped,1); assert.equal(p.rows.filter(r=>r.errors.length).length,3);
  assert.equal(txs.length,4);
  const swap=txs.find(t=>t.type==="SWAP")!;
  assert.deepEqual([swap.asset,swap.quantity,swap.counterAsset,swap.counterQuantity,swap.feeAsset?.toLowerCase(),swap.feeAmount],["usdt","49.78","atom","12.3456","usdt","0.12"]);
  const withdrawal=txs.find(t=>t.type==="WITHDRAWAL")!;
  assert.equal(withdrawal.quantity,"1.2345"); assert.equal(withdrawal.feeAmount,"0.0123");
  assert.equal(txs.find(t=>t.type==="STAKING_REWARD")?.quantity,"0.0234");
 }
});
test("Bybit Funding : transfert interne neutralisé, retrait compté pour ce qui quitte le compte",()=>{
 const {a,p,txs}=read(fixture("funding"));
 assert.equal(a.skipped,1); assert.equal(p.rows.filter(r=>r.errors.length).length,0);
 assert.deepEqual(txs.map(t=>[t.type,t.quantity]),[["DEPOSIT","3.4567"],["WITHDRAWAL","0.1234"],["STAKING_REWARD","0.0123"]]);
});

test("Bybit UTA : ordre exécuté en plusieurs fois à la même seconde — une seule opération, frais additionnés",()=>{
 const H=fixture("uta")[0]!;
 const row=(cur:string,fee:string,cash:string,ch:string)=>["DEMO",cur,"ATOMUSDT","TRADE","Buy","1","0","4","0",fee,cash,ch,"1","Trade","2025-04-01 10:00:00"];
 const {p,txs}=read([H,row("USDT","0.01","-10.11","-10.12"),row("ATOM","0","2.5","2.5"),row("USDT","0.02","-20.22","-20.24"),row("ATOM","0","5","5")]);
 assert.equal(p.rows.filter(r=>r.errors.length).length,0);
 assert.deepEqual(txs.map(t=>[t.type,t.asset,t.quantity,t.counterAsset,t.counterQuantity,t.feeAmount]),[["SWAP","usdt","30.33","atom","7.5","0.03"]]);
});
