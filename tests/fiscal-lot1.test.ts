import { test } from "node:test";
import assert from "node:assert/strict";
import { computeFrenchTax } from "../src/core/tax/france";
import { PortfolioApp } from "../src/services/app";
import { buildTaxDossier } from "../src/services/tax-dossier";
import { createRepositories } from "../src/database/repositories";
import { memoryDb } from "./sqlite-driver";
import { Dec } from "../src/core/index";
import { tx, eqDec } from "./helpers";
import type { Transaction } from "../src/domain/types";

const B = "2025-01-01T10:00:00.000Z", S = "2025-06-01T10:00:00.000Z";
const acq = [{date:B, amount:Dec.from(100)}];
const sale = (price:number, vgp:number, fees=0) => ({txId:"test",date:S,asset:"atom",quantity:Dec.ONE,price:Dec.from(price),fees:Dec.from(fees),portfolioValue:Dec.from(vgp),portfolioValueSource:"saisie" as const});
async function setup(entries: Transaction[] = []) {
  const app = new PortfolioApp({repos:createRepositories(memoryDb()),fetchFn:async()=>new Response("",{status:503}),priceProviders:()=>[]});
  const w = await app.addWallet({name:"Plateforme fictive",network:"manual",address:""});
  await app.repos.transactions.insertMany(entries.map((t,i)=>({...t,walletId:w.id,externalId:"synthetic-"+i,source:t.source==="test"?"manual":t.source})));
  return {app,w};
}
const buy = (extra:Partial<Transaction>={})=>tx("BUY","atom","10",{timestamp:B,fiatValue:"100",...extra});
const sell = (extra:Partial<Transaction>={})=>tx("SELL","atom","1",{timestamp:S,fiatValue:"400",...extra});
async function vgp(app:PortfolioApp,value="1000") {
  for(const t of await app.repos.transactions.all()) if(t.type==="SELL") await app.setTaxPortfolioValue(t.id,value);
}
function zipText(b:Uint8Array) {
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),o=new Map<string,string>(),d=new TextDecoder();
  let p=0; while(v.getUint32(p,true)===0x04034b50) {
    const n=v.getUint16(p+26,true),e=v.getUint16(p+28,true),s=v.getUint32(p+18,true);
    o.set(d.decode(b.subarray(p+30,p+30+n)),d.decode(b.subarray(p+30+n+e,p+30+n+e+s)));p+=30+n+e+s;
  } return o;
}
test("A1 — seuil net : 310 − 10 = 300, exonéré",()=>{
  const r=computeFrenchTax(acq,[sale(310,1000,10)],2025);
  eqDec(r.totalCessions,300); eqDec(r.lines[0]!.l218,300);
  assert.equal(r.exempt,true); eqDec(r.pfu,0);
});
test("A2 — cession exonérée : seulement lignes 213 à 218 et 51",async()=>{
  const {app}=await setup([buy(),sell({fiatValue:"300"})]);await vgp(app);
  const r=await app.taxReport(2025);assert.equal(r.exempt,true);eqDec(r.net,270);
  const csv=await app.exportForm2086Csv(2025);assert.doesNotMatch(csv,/3AN|3BN|3CN|"212 |"220 /);assert.match(csv,/"51 Total des cessions nettes";"300"/);
  const d=await buildTaxDossier(app,2025);assert.doesNotMatch(new TextDecoder("latin1").decode(d.pdf),/3AN|3BN|3CN/);
});
test("A3 — change EUR du jour et frais crypto en 214",async()=>{
  const {app}=await setup([buy({currency:"USD",fiatValue:"100",feeAsset:"USD",feeAmount:"10"}),sell({feeAsset:"btc",feeAmount:"0.001",feeValue:"20"})]);await vgp(app);
  await app.repos.prices.save([{asset_id:"usd",timestamp:B,price:"0.8",currency:"EUR",source:"fictif"}]);
  const r=await app.taxReport(2025);assert.equal(r.complete,true);eqDec(r.lines[0]!.l220,88);eqDec(r.lines[0]!.l214,20);
  // attendu : acquisition convertie en EUR au jour de l'achat ; 20 € en 214 (frais documentés en EUR).
});
test("A4 — vente sans prix et opération à vérifier bloquent le rapport",async()=>{
  const {app}=await setup([buy({fiatValue:null,status:"NEEDS_REVIEW"}),sell({fiatValue:null,status:"NEEDS_REVIEW"})]);await vgp(app);
  const r=await app.taxReport(2025);assert.equal(r.complete,false);assert.equal(r.lines.length,0);assert.ok(r.inputIssues.length >= 2);
  await assert.rejects(app.exportForm2086Csv(2025),/incomplet/);await assert.rejects(buildTaxDossier(app,2025),/incomplet/);
});
test("A5 — VGP contradictoire bloque le calcul",()=>{
  const r=computeFrenchTax(acq,[sale(400,200)],2025);assert.equal(r.complete,false);assert.equal(r.lines[0]!.l212,null);
  // attendu : demander une vérification d'une valorisation incohérente, ne pas inventer 400.
});
test("A9 — micro-BNC : minimum 305 et reward sans cours signalé",async()=>{
  const {app}=await setup([tx("STAKING_REWARD","atom","1",{timestamp:B,fiatValue:"100"}),tx("STAKING_REWARD","atom","1",{timestamp:S})]);
  await app.setSetting("tax_rewards_mode","income");const r=await app.taxReport(2025);
  eqDec(r.income.taxableBase,0);eqDec(r.income.estimate(11),0);assert.equal(r.income.unpriced,1);
  assert.equal(r.complete,true);assert.equal(r.inputWarnings.length,1);
  assert.match(await app.exportRewardsCsv(2025),/1 réception\(s\) sans cours connu/);await buildTaxDossier(app,2025);
});
test("A11 — deux ventes à 500 ms : VGP avant chacune",async()=>{
  const {app}=await setup([buy(),sell({quantity:"2",fiatValue:"400"}),sell({timestamp:"2025-06-01T10:00:00.500Z",quantity:"2",fiatValue:"400"})]);
  await app.repos.prices.save([{asset_id:"atom",timestamp:"2025-06-01T09:00:00.000Z",price:"200",currency:"EUR",source:"fictif"}]);
  const r=await app.taxReport(2025);eqDec(r.lines[0]!.l212,2000);eqDec(r.lines[1]!.l212,1600);
  // attendu seconde VGP = 8 × 200 = 1600.
});
test("A12 — récompense classée au mois de Paris",async()=>{
  const {app}=await setup([tx("STAKING_REWARD","atom","1",{timestamp:"2025-06-30T22:30:00.000Z",fiatValue:"100"})]);
  const r=await app.taxReport(2025);assert.equal(r.income.byMonth[0]!.key,"2025-07"); // à Paris : juillet
});
test("A14 — ligne 51, pas de 3CN avant 2023",async()=>{
  const {app}=await setup([buy({timestamp:"2022-01-01T10:00:00.000Z"}),sell({timestamp:"2022-06-01T10:00:00.000Z"})]);await vgp(app);
  const csv=await app.exportForm2086Csv(2022);assert.doesNotMatch(csv,/Case 3CN/);assert.match(csv,/"51 /);
});
test("A17 — cours du lendemain ne valide pas la cession",async()=>{
  const {app}=await setup([buy(),sell()]);
  await app.repos.prices.save([{asset_id:"atom",timestamp:"2025-06-02T09:00:00.000Z",price:"200",currency:"EUR",source:"fictif"}]);
  const r=await app.taxReport(2025);assert.equal(r.complete,false);assert.equal(r.lines[0]!.l212,null);
});
test("A18 — formule neutralisée dans le journal",async()=>{
  const {app}=await setup([buy({notes:"=1+1"})]);
  const d=await buildTaxDossier(app,2025);const z=zipText(d.zip);
  assert.match(z.get("donnees-detaillees/04_journal-des-transactions-2025.csv")!,/;"'=1\+1"/);
  // chaîne neutre inventée ; les guillemets CSV n'empêchent pas Excel d'interpréter une formule.
});
test("A20 — résultat de dérivés en EUR même en affichage USD",async()=>{
  const {app}=await setup([tx("TRANSFER_IN","usdt","100",{timestamp:S,source:"perp:Demo"})]);
  await app.setSetting("currency","USD");
  await app.repos.prices.save([
    {asset_id:"usdt",timestamp:S,price:"1",currency:"USD",source:"fictif"},
    {asset_id:"usdt",timestamp:S,price:"0.8",currency:"EUR",source:"fictif"},
  ]);
  const r=await app.taxReport(2025);eqDec(r.derivatives.eur,80);
  const d=await buildTaxDossier(app,2025);const z=zipText(d.zip);
  assert.match(z.get("donnees-detaillees/09_produits-derives-2025.csv")!,/"80,00"/);
});
test("A11 — deux ventes au même instant sont ordonnées par le moteur",async()=>{
  const {app}=await setup([buy(),sell({quantity:"2"}),sell({quantity:"2"})]);
  await app.repos.prices.save([{asset_id:"atom",timestamp:S,price:"200",currency:"EUR",source:"fictif"}]);
  const r=await app.taxReport(2025);assert.equal(r.complete,true);
  eqDec(r.lines[0]!.l212,2000);eqDec(r.lines[1]!.l212,1600);
});
test("A3 — USD non converti : aucune addition au PTA, export bloqué",async()=>{
  const {app}=await setup([buy({currency:"USD"}),sell()]);await vgp(app);
  const r=await app.taxReport(2025);assert.equal(r.complete,false);
  eqDec(r.lines[0]!.l220,0);assert.equal(r.lines[0]!.l224,null);
  await assert.rejects(app.exportForm2086Csv(2025),/incomplet/);
});
test("A12 — changement d'année à Paris",async()=>{
  const {app}=await setup([tx("STAKING_REWARD","atom","1",{timestamp:"2024-12-31T23:30:00.000Z",fiatValue:"100"})]);
  assert.equal((await app.taxReport(2024)).income.count,0);
  assert.equal((await app.taxReport(2025)).income.byMonth[0]!.key,"2025-01");
});
test("A9 — base micro-BNC supérieure à zéro : minimum 305 plutôt que 34 %",async()=>{
  const {app}=await setup([tx("STAKING_REWARD","atom","2",{timestamp:B,fiatValue:"500"})]);
  const r=await app.taxReport(2025,{rewardsMode:"income"});
  assert.equal(r.complete,true);eqDec(r.income.taxableBase,195);eqDec(r.income.estimate(11),"57.72");
  assert.equal((await app.taxReport(2025)).income.mode,"zero");
});
test("A18 — texte dangereux neutralisé et nombres signés inchangés",async()=>{
  const {taxCsvCell}=await import("../src/core/tax/values");
  assert.equal(taxCsvCell("-27,00"),'"-27,00"');
  assert.equal(taxCsvCell("+27,00"),'"+27,00"');
  assert.equal(taxCsvCell("  =1+1"),'"\'  =1+1"');
});

test("seul ce qui change le calcul bloque : réception à vérifier, frais sans cours, année sans vente",async()=>{
  const a=await setup([buy({feeAsset:"bnb",feeAmount:"0.01"}),tx("TRANSFER_IN","osmo","5",{timestamp:B,status:"NEEDS_REVIEW"}),sell()]);await vgp(a.app);
  const r=await a.app.taxReport(2025);assert.equal(r.complete,true);assert.equal(r.inputIssues.length,0);
  assert.deepEqual(r.inputWarnings.map(w=>w.reason),["Frais sans cours en euros, non comptés"]);eqDec(r.lines[0]!.l224!,360);
  const b=await setup([buy({fiatValue:null})]);const q=await b.app.taxReport(2025);
  assert.equal(q.complete,true);assert.equal(q.inputIssues.length,1);await buildTaxDossier(b.app,2025);
});
test("cours absent le jour même : dernier connu à 3 jours au plus, signalé ; au-delà, à compléter",async()=>{
  for(const [day,ok] of [["2025-05-30",true],["2025-05-25",false]] as const){
    const {app}=await setup([buy(),sell()]);
    await app.repos.prices.save([{asset_id:"atom",timestamp:day+"T12:00:00.000Z",price:"200",currency:"EUR",source:"fictif"}]);
    const r=await app.taxReport(2025);assert.equal(r.complete,ok);assert.equal(r.nearbyPrices.length,ok?1:0);
    if(ok) eqDec(r.lines[0]!.l212!,2000);
  }
});
test("dollar : converti au cours de l'USDC du jour, comme à l'import",async()=>{
  const {app}=await setup([buy({currency:"USD"}),sell()]);await vgp(app);
  await app.repos.prices.save([{asset_id:"usdc",timestamp:B,price:"0.9",currency:"EUR",source:"fictif"}]);
  const r=await app.taxReport(2025);assert.equal(r.complete,true);eqDec(r.lines[0]!.l220,90);
});

test("staking : le choix est demandé, jamais fait d'office ; un choix déjà fait est respecté",async()=>{
  const {app}=await setup([tx("STAKING_REWARD","atom","1",{timestamp:B,fiatValue:"100"})]);
  assert.equal((await app.taxReport(2025)).income.choiceNeeded,true);
  assert.equal((await app.taxReport(2026)).income.choiceNeeded,true); // l'historique compte aussi
  assert.equal((await app.taxReport(2024)).income.choiceNeeded,false);
  for(const m of ["zero","income"]){await app.setSetting("tax_rewards_mode",m);const r=await app.taxReport(2025);assert.equal(r.income.choiceNeeded,false);assert.equal(r.income.mode,m);}
  const b=await setup([buy()]);assert.equal((await b.app.taxReport(2025)).income.choiceNeeded,false);
});
