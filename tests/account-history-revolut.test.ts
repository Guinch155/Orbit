import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Dec} from "../src/core/decimal/decimal";
import {adaptAccountHistory} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
import {workbook} from "./fixtures/imports/nexo/workbook";
const raw=parseCsv(readFileSync(new URL("./fixtures/imports/revolut/crypto.csv",import.meta.url),"utf8"));
function read(grid:import("../src/services/import/importer").Cell[][],zone="UTC"){
 const a=adaptAccountHistory(grid,zone)!; assert.equal(a.platform,"Revolut");
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,tx:transactionsToImport(p,true)};
}
test("Revolut : conservation du solde et montant brut, frais à part, CSV/Excel",async()=>{
 const excel=await workbook(raw.map((r,i)=>i?r.map((x,j)=>[2,7].includes(j)?Number(x):x):r));
 for(const grid of [raw,[raw[0]!,...raw.slice(1).reverse()],excel]) {
  const {a,p,tx}=read(grid);
  assert.equal(p.stats.errors,0); assert.equal(a.skipped,2); assert.equal(tx.length,6);
  assert.equal(Dec.sum(tx.map(t=>Dec.from(t.quantity).mul(["SELL","WITHDRAWAL"].includes(t.type)?-1:1))).toString(),String(raw.at(-1)![7]));
  assert.equal(tx.find(t=>t.type==="BUY")!.fiatValue,"61.7");
  assert.equal(tx.find(t=>t.type==="BUY")!.feeAmount,"0.25");
 }
});
test("Revolut : fuseau, prix, contrepartie, monnaie et frais inconnus",()=>{
 assert.equal(read(raw,"").tx.length,0);
 assert.equal(read(raw,"Europe/Paris").tx[0]!.timestamp,"2025-03-01T09:00:00.000Z");
 for(const [col,val] of [[4,"EUR 12.57"],[4,"USD 61.70"],[5,"0.25"],[1,"Exchange"]] as const){
  const grid=[raw[0]!,raw[1]!.map((x,i)=>i===col?val:x)];
  assert.equal(read(grid).tx.length,0);
 }
 assert.equal(adaptAccountHistory(parseCsv("Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2025-03-01,2025-03-01,Demo,-3,0,EUR,COMPLETED,10")),null);
});

test("Revolut : écritures réelles du relevé (milliers, date en toutes lettres, prix « €0.00 », envoi avec frais) et version française",()=>{
 const H="Symbol,Type,Quantity,Price,Value,Fees,Date\n";
 const {p,tx}=read(parseCsv(H+`BTC,Buy,0.00123457,"€40,012.34",€49.40,€0.49,"Jan 4, 2024, 3:37:08 PM"
SHIB,Buy,"5,123,456",€0.00,€22.12,€0.45,"Jul 5, 2024, 9:07:08 AM"
BTC,Send,0.0005,"€40,000.00",€20.00,€1.20,"Jan 6, 2024, 9:07:08 AM"
BTC,Buy,0.001,"€40,000.00",€80.00,€0.10,"Jan 7, 2024, 9:07:08 AM"`),"Europe/Paris");
 assert.equal(p.stats.errors,1,"prix × quantité du simple au double : toujours signalé");
 assert.deepEqual(tx.map(t=>[t.type,t.asset,t.quantity,t.fiatValue,t.feeAmount]),[["BUY","btc","0.00123457","49.4","0.49"],["BUY","shib","5123456","22.12","0.45"],["WITHDRAWAL","btc","0.0005",null,"1.2"]]);
 assert.equal(tx[1]!.timestamp,"2024-07-05T07:07:08.000Z");
 const fr=read(parseCsv(`Symbole,Type,Quantité,Prix,Valeur,Frais,Date
BTC,Achat,"0,00123457","40 012,34 €","49,40 €","0,49 €","4 janv. 2024, 15:37:08"
BTC,Vente,"0,001","41 000,00 €","41,00 €","0,41 €","12 août 2025, 08:05:00"`),"Europe/Paris");
 assert.equal(fr.p.stats.errors,0);
 assert.deepEqual(fr.tx.map(t=>[t.type,t.quantity,t.fiatValue,t.timestamp]),[["BUY","0.00123457","49.4","2024-01-04T14:37:08.000Z"],["SELL","0.001","41","2025-08-12T06:05:00.000Z"]]);
});
