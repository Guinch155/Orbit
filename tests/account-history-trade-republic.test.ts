import test from "node:test";
import assert from "node:assert/strict";
import {adaptAccountHistory,adaptExport} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
const H=["datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","transaction_id"];
const row=(values:Partial<Record<string,string>>={})=>{
 const d={datetime:"2025-02-01T10:00:00.123Z",date:"2025-02-02",account_type:"DEFAULT",category:"TRADING",type:"BUY",asset_class:"CRYPTO",name:"Bitcoin",symbol:"BTC",shares:"0.02",price:"1000.00",amount:"-20.00",fee:"-1.00",tax:"",currency:"EUR",transaction_id:"DEMO-1",...values};
 return H.map(k=>d[k as keyof typeof d]);
};
function read(data:string[][]){
 const a=adaptAccountHistory(data)!;
 assert.equal(a.platform,"Trade Republic");
 assert.deepEqual(adaptExport(data),a);
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,tx:transactionsToImport(p,true)};
}
test("Trade Republic : crypto achat et vente, montant brut et frais distincts",()=>{
 const buy=row(),sell=row({type:"SELL",shares:"-0.01",amount:"10",fee:"-0.25",transaction_id:"DEMO-2"});
 const data=[H,buy,sell,row({asset_class:"STOCK",symbol:"DEMO",transaction_id:"DEMO-3"}),row({category:"CASH",type:"DEMO_CARD_FEE",asset_class:"",symbol:"",shares:"",price:"",transaction_id:"DEMO-4"})];
 for(const g of [data,[H,...data.slice(1).reverse()],parseCsv(data.map(r=>r.map(s=>'"'+s+'"').join(",")).join("\n"))]){
  const {a,p,tx}=read(g);
  assert.equal(a.skipped,2);assert.equal(p.stats.errors,0);assert.equal(tx.length,2);
  assert.deepEqual(tx.map(t=>[t.type,t.quantity,t.fiatValue,t.feeAsset,t.feeAmount]).sort(),[["BUY","0.02","20","EUR","1"],["SELL","0.01","10","EUR","0.25"]]);
  assert.ok(tx.every(t=>t.timestamp==="2025-02-01T10:00:00.123Z"));
 }
});
test("Trade Republic : aucune invention de type, quantité, devise, montant, frais, taxe ou date",()=>{
 const {p,tx}=read([H,...[
  {type:"DEMO_REWARD",amount:""},{type:"SELL"},{currency:"USD"},{fee:"1"},{tax:"-1"},
  {amount:""},{amount:"-400"},{symbol:"US0000000000"},{datetime:""},{transaction_id:""},
  {category:"CASH",type:"TRANSFER_IN"},{shares:"bad"}
 ].map(row)]);
 assert.equal(tx.length,0);assert.equal(p.stats.errors,12);
});
test("un relevé générique n'est pas Trade Republic",()=>{
 assert.notEqual(adaptAccountHistory([["Date","Type","Symbol","Shares","Price","Amount"],["2025-02-01","Buy","BTC","0.02","1000","20"]])?.platform,"Trade Republic");
});
