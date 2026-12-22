import test from "node:test";
import assert from "node:assert/strict";
import {adaptAccountHistory,adaptExport} from "../src/services/import/adapters";
import {buildPreview,parseCsv,suggestMapping,transactionsToImport} from "../src/services/import/importer";
import {PortfolioApp} from "../src/services/app";
import {createRepositories} from "../src/database/repositories";
import {memoryDb} from "./sqlite-driver";
import {computePortfolio} from "../src/core/index";
import {prices} from "./helpers";
import {parseDerivatives} from "../src/services/import/derivatives";

const GATE="No,Time (UTC),Trade type,Role,Market,Deal price,Deal amount,Total,Fee\n";
const GATE_SPOT=GATE+"1,2025-02-01 10:00:00,Buy,Taker,ATOM_USDT,4,10,40,0.1 ATOM\n2,2025-02-02 10:00:00,Sell,Maker,ATOM_USDT,5,2,10,0.02 USDT";
const GATE_LOG="no,account type,time (UTC),action type,currency,order id,change amount,amount,additional info\n";
const GATE_FUND=GATE_LOG+"1,Exchange account,2025-01-01 10:00:00,Deposits,USDT,,100,100,\n2,Exchange account,2025-02-03 10:00:00,Staking Interest Income,ATOM,,0.2,8.1,";
const MEXC="UID,Pairs,Time (UTC),Side,Filled Price,Executed Amount,Total,Fee,Role\n";
const MEXC_SPOT=MEXC+"DEMO,ATOM_USDT,2025-02-01 10:00:00,BUY,4,10,40,0.1ATOM,Taker\nDEMO,ATOM_USDT,2025-02-02 10:00:00,SELL,5,2,10,0.02USDT,Maker";
const DEPOSIT="UID,Status,Time (UTC),Crypto,Network,Deposit Amount,TxID,Progress\n";
const DEP=DEPOSIT+"DEMO,Credited Successfully,2025-01-01 10:00:00,USDT,DEMO,100,DEMO-DEP,";
const WITHDRAW="UID,Status,Time (UTC),Crypto,Network,Request Amount,Withdrawal Address,memo,TxID,Trading Fee,Settlement Amount,Withdrawal Descriptions\n";
const WD=WITHDRAW+"DEMO,Withdrawal Successful,2025-02-03 10:00:00,ATOM,DEMO,3,DEMO,,DEMO-WD,0.1,2.9,";
function read(raw:string,zone=""){
 const a=adaptAccountHistory(parseCsv(raw),zone)!;
 assert.ok(a);
 const p=buildPreview(a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:null},0);
 return {a,p,tx:transactionsToImport(p,false)};
}
test("Gate.io et MEXC : achats/ventes par paires, quantités et frais en monnaies distinctes",()=>{
 for(const csv of [GATE_SPOT,MEXC_SPOT]){
  const {a,p,tx}=read(csv);assert.equal(p.stats.errors,0);assert.equal(tx.length,2);
  assert.deepEqual(tx.map(t=>[t.type,t.asset,t.quantity,t.counterAsset,t.counterQuantity,t.feeAsset,t.feeAmount]),[
   ["SWAP","usdt","40","atom","10","atom","0.1"],["SWAP","atom","2","usdt","10","usdt","0.02"]]);
  assert.equal(adaptExport(parseCsv(csv))!.platform,a.platform);
 }
});
test("Gate.io : seules les lignes documentées et à monnaie explicite sont comptées",()=>{
 const csv=GATE_FUND+"\n3,Exchange account,2025-02-04 10:00:00,Withdrawals,ATOM,,-1,7.1,\n4,Exchange account,2025-02-04 11:00:00,Order Filled,ATOM,,1,8.1,\n5,Exchange account,2025-02-04 11:00:00,Trading Fees,ATOM,,-0.01,8.09,";
 const {p,tx}=read(csv);assert.equal(p.stats.errors,2);
 assert.deepEqual(tx.map(t=>[t.type,t.quantity]),[["DEPOSIT","100"],["STAKING_REWARD","0.2"],["WITHDRAWAL","1"]]);
 const old="no,time,action_desc,action_data,change_amount,amount,additional_info\n1,2025-02-01 10:00:00,Deposits,DEMO,10,10,";
 assert.equal(read(old,"UTC").p.stats.errors,1);
});
test("Spot : devises de frais, signes, total, fuseau et exécutions identiques non devinés",()=>{
 for(const csv of [GATE_SPOT,MEXC_SPOT]){
  assert.equal(read(csv.replaceAll("Time (UTC)","Time")).p.stats.errors,2);
  assert.equal(read(csv.replaceAll("Time (UTC)","Time"),"UTC+02:00").tx[0]!.timestamp,"2025-02-01T08:00:00.000Z");
  assert.equal(read(csv.replace(/0\.1 ?ATOM/,"0.1")).p.stats.errors,1);
  assert.equal(read(csv.replace(/0\.1 ?ATOM/,"-0.1ATOM")).p.stats.errors,1);
  assert.equal(read(csv.replace(",40,",",41,")).p.stats.errors,1);
  assert.equal(read(csv+"\n"+csv.split("\n")[1]).p.stats.errors,0);
 }
 const orders="Pairs,Time (UTC),Type,Direction,Average Filled Price,Filled Quantity,Order Amount,Status\nATOM_USDT,2025-02-01 10:00:00,LIMIT,BUY,4,10,40,Filled";
 assert.equal(read(orders).p.stats.errors,1);
});
test("MEXC : dépôt finalisé, retrait net + frais = débit demandé ; refus des autres statuts",()=>{
 assert.deepEqual(read(DEP).tx.map(t=>[t.type,t.quantity,t.txHash]),[["DEPOSIT","100","DEMO-DEP"]]);
 assert.deepEqual(read(WD).tx.map(t=>[t.type,t.quantity,t.feeAmount,t.txHash]),[["WITHDRAWAL","2.9","0.1","DEMO-WD"]]);
 assert.equal(read(WD.replace(",3,",",4,")).p.stats.errors,1);
 assert.equal(read(WD.replace("Withdrawal Successful","Processing")).p.stats.errors,1);
 assert.equal(read(DEP.replace("Credited Successfully","Pending")).p.stats.errors,1);
});
test("Gate.io et MEXC : conservation réelle du portefeuille et réimport = 0",async()=>{
 for(const [name,files,expected] of [
  ["Gate.io",[GATE_FUND,GATE_SPOT],{usdt:"69.98",atom:"8.1"}],
  ["MEXC",[DEP,MEXC_SPOT,WD],{usdt:"69.98",atom:"4.9"}],
 ] as const){
  const app=new PortfolioApp({repos:createRepositories(memoryDb()),fetchFn:async()=>new Response("",{status:503}),priceProviders:()=>[]});
  const w=await app.addWallet({name,network:"manual",address:""});
  for(const repeat of [false,true]) for(const [i,csv] of files.entries()){
   const a=adaptAccountHistory(parseCsv(csv))!;
   const result=await app.commitImport("demo-"+i+".csv",a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:w.id},0);
   assert.equal(result.inserted,repeat?0:a.grid.length-1);
  }
  const rep=computePortfolio(await app.activeTransactions(),prices({}));
  assert.deepEqual(Object.fromEntries(rep.positions.map(p=>[p.asset,p.quantity.toString()])),expected);
 }
});
test("MEXC Position History : PNL réalisé déjà net ; Gate Closed PNL déjà net",()=>{
 const m=parseCsv("Trading Pair,Close Time (UTC),Realized PNL,Trading Fee,Funding Fee\nATOM_USDT,2025-02-01 10:00:00,8,-1,-0.5");
 const g=parseCsv("Contract,Close Time (UTC),Closed PNL,Fee,Funding Fee\nATOM_USDT,2025-02-01 10:00:00,8,-1,-0.5");
 const opts={walletId:"demo",currency:"EUR" as const,batchId:"demo"};
 assert.equal(parseDerivatives(m,{...opts,fileName:"MEXC_Position_History.csv"})!.byCoin[0]!.net.toString(),"8");
 assert.equal(parseDerivatives(g,{...opts,fileName:"Gate_position.csv"})!.byCoin[0]!.net.toString(),"8");
});
test("Colonnes ambiguës : pas de repli sur le lecteur générique",()=>{
 const csv=GATE_SPOT.split("\n").map((r,i)=>r+(!i?",Fee":",0.9 GT")).join("\n");
 const {p,tx}=read(csv);assert.equal(p.stats.errors,2);assert.equal(tx.length,0);
});
test("Résultats futures Gate et MEXC déjà nets : réimport = 0",async()=>{
 const app=new PortfolioApp({repos:createRepositories(memoryDb()),fetchFn:async()=>new Response("",{status:503}),priceProviders:()=>[]});
 for(const [name,header] of [["MEXC_Position_History.csv","Trading Pair,Close Time (UTC),Realized PNL,Trading Fee,Funding Fee"],["Gate_position.csv","Contract,Close Time (UTC),Closed PNL,Fee,Funding Fee"]]){
  const g=parseCsv(header+"\nATOM_USDT,2025-02-01 10:00:00,-8,-1,-0.5");
  const a=await app.importDerivatives(name!,g);
  assert.equal(a.inserted,1);assert.equal(a.byCoin[0]!.net.toString(),"-8");
  assert.equal((await app.importDerivatives(name!,g)).inserted,0);
 }
});

test("Spot : totaux arrondis ou coupés acceptés, vraie incohérence refusée",()=>{
 const line=(p:string,q:string,v:string)=>MEXC+`DEMO,ATOM_USDT,2025-02-01 10:00:00,BUY,${p},${q},${v},0.01USDT,Taker`;
 assert.equal(read(line("4.123","0.37","1.52")).p.stats.errors,0);
 assert.equal(read(line("4.123","0.37","1.5255")).p.stats.errors,0);
 assert.equal(read(line("4.123","0.37","1.60")).p.stats.errors,1);
 assert.equal(read(line("4","10","41")).p.stats.errors,1);
});
test("exécutions identiques à la même seconde : toutes comptées, réimport = 0",async()=>{
 const l="DEMO,ATOM_USDT,2025-02-01 10:00:00,BUY,4,10,40,0.1ATOM,Taker";
 const app=new PortfolioApp({repos:createRepositories(memoryDb()),fetchFn:async()=>new Response("",{status:503}),priceProviders:()=>[]});
 const w=await app.addWallet({name:"MEXC",network:"manual",address:""});
 const a=adaptAccountHistory(parseCsv(MEXC+[l,l,l].join("\n")))!;
 for(const n of [3,0]) assert.equal((await app.commitImport("demo.csv",a.grid,suggestMapping(a.grid[0]!).mapping,{currency:a.currency,defaultType:"BUY",defaultWalletId:w.id,executions:a.executions},0)).inserted,n);
});
test("MEXC : dépôt sans TxID (transfert interne) accepté",()=>{
 assert.equal(read(DEP.replace("DEMO-DEP","")).p.stats.errors,0);
});
