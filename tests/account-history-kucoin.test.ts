import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {adaptAccountHistory} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
const fixture=(n:string)=>parseCsv(readFileSync(new URL("./fixtures/imports/kucoin/"+n+".csv",import.meta.url),"utf8"));
function read(raw:ReturnType<typeof parseCsv>){
 const a=adaptAccountHistory(raw)!; assert.equal(a.platform,"KuCoin");
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:"EUR",defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,txs:transactionsToImport(p,true)};
}
test("KuCoin journal : bons sens, sous-comptes sans vente, profits réservés au fichier Earn",()=>{
 const {a,p,txs}=read(fixture("account"));
 assert.equal(a.skipped,2);assert.equal(p.rows.filter(r=>r.errors.length).length,3);
 assert.deepEqual(txs.map(t=>[t.type,t.asset,t.quantity]),[["DEPOSIT","atom","12.345678"],["WITHDRAWAL","atom","1.234567"],["AIRDROP","kcs","0.023456"],["WITHDRAWAL","atom","1.222222"]]);
 assert.equal(txs[3]!.feeAmount,"0.012345","montant du journal = frais compris");
 assert.equal(txs[0]!.timestamp,"2025-03-01T02:00:00.000Z");
 const earn=read(fixture("earn"));assert.equal(earn.p.rows.filter(r=>r.errors.length).length,1);assert.equal(earn.txs[0]!.quantity,"0.012345");
});
test("KuCoin Convert : quantités réelles, pas de prix inventé ni taxe sans devise",()=>{
 const {p,txs}=read(fixture("convert"));assert.equal(txs.length,2);
 assert.equal(p.rows.filter(r=>r.errors.length).length,2);
 assert.deepEqual(txs.map(t=>[t.type,t.asset,t.quantity,t.counterQuantity,t.fiatValue]),[["SWAP","usdt","49.78","12.345678",null],["SELL","atom","1.234567",null,"4.99"]]);
});
