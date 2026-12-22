import test from "node:test";
import assert from "node:assert/strict";
import {prepareStatementGrid,prepareImportSheets} from "../src/services/import/statement-zones";
import {withStatedZone} from "../src/services/import/pdf";
import {normalizeBinanceStatement} from "../src/services/import/binance";
import {parseDate,shiftImportDate} from "../src/services/import/importer";
const header=["Timestamp","Transaction Type","Asset","Quantity Transacted","Notes"];
const row=["2025-03-01 10:00:00","Buy","BTC","0.1","Time zone UTC-9"];
const expected="2025-03-01T04:30:00.000Z";
test("CSV : préambule explicite, notes non interprétées",()=>{
 assert.deepEqual(prepareStatementGrid([["Time zone: UTC+5:30"],header,row]),[header,[expected,...row.slice(1)]]);
 assert.deepEqual(prepareStatementGrid([header,row]),[header,row]);
});
test("nom de fichier CSV : décalage fractionnaire",()=>{
 assert.equal(prepareStatementGrid([header,row],[],"history_UTC+0530.csv")[1]![0],expected);
});
test("classeur : fuseau d'une autre feuille et numéro de série Excel",()=>{
 const g=prepareImportSheets({Info:[["Fuseau horaire","UTC+5:30"]],Data:[header,row,[45717.5,...row.slice(1)]]},"demo.xlsx");
 assert.equal(g.Data![1]![0],expected);
 assert.equal(g.Data![2]![0],new Date(Date.parse(parseDate(45717.5)!)-330*60000).toISOString());
});
test("PDF non Binance : préambule appliqué à Timestamp",()=>{
 assert.equal(withStatedZone([header,row],["Period (UTC+5:30): March 2025"])[1]![0],expected);
});
test("UTC explicite, Unix, date seule et colonne UTC conservés",()=>{
 const g=prepareStatementGrid([header,row,["2025-03-01T10:00:00Z",...row.slice(1)],["1740823200000",...row.slice(1)],["2025-03-01",...row.slice(1)]],["Timezone UTC+5:30"]);
 assert.deepEqual(g.slice(2).map(r=>r[0]),["2025-03-01T10:00:00Z","1740823200000","2025-03-01"]);
 assert.equal(prepareStatementGrid([["Timestamp (UTC)",...header.slice(1)],row],["Timezone UTC+5:30"])[1]![0],"2025-03-01T10:00:00.000Z");
 assert.equal(shiftImportDate(parseDate("1740823200000"),"1740823200000",330),parseDate("1740823200000"));
});
test("Binance : garde le chemin dédié avec décalage non entier",()=>{
 const h=["User ID","Time","Account","Operation","Coin","Change","Remark"];
 const g=prepareStatementGrid([h,["TEST","2025-03-01 10:00:00","Spot","Deposit","BTC","0.1",""]],["Period (UTC-3:30)"]);
 assert.equal(g[0]![1],"Time (UTC-3:30)");
 assert.equal(normalizeBinanceStatement(g)!.tzOffsetHours,-3.5);
});
test("fuseaux contradictoires ou hors limites refusés",()=>{
 assert.throws(()=>prepareStatementGrid([header,row],["Timezone UTC+2"],"history_UTC-3.csv"),/incompatibles/);
 assert.throws(()=>prepareStatementGrid([header,row],["Timezone UTC+25"]),/illisible/);
 assert.throws(()=>prepareStatementGrid([header,row],["Timezone CET"]),/illisible/);
});

test("Binance partiel : date locale et date déjà absolue",async()=>{
 const {parseBinanceTransfers}=await import("../src/services/import/binance-partial");
 const h=["Date (UTC+5:30)","Coin","Amount","Status"];
 const result=parseBinanceTransfers([h,["2025-03-01 10:00:00","BTC","1","Completed"],["2025-03-01T10:00:00Z","BTC","2","Completed"]]);
 assert.deepEqual(result.map(r=>r.time),[expected,"2025-03-01T10:00:00.000Z"]);
});

test("nom réécrit par le téléphone (« UTC_2 ») : ni conflit ni fuseau inventé",()=>{
 const h=["User ID","Time","Account","Operation","Coin","Change","Remark"], r=["TEST","2025-03-01 10:00:00","Spot","Deposit","BTC","0.1",""];
 assert.equal(withStatedZone([h,r],["Period(UTC+2): 2025-01-01"],"Transaction-History_UTC_2__demo.pdf")[0]![1],"Time (UTC+2)");
 assert.deepEqual(prepareStatementGrid([h,r],[],"Transaction-History_UTC_2_.csv"),[h,r]);
});
test("fuseau nommé : été, hiver, et nuit du changement d'heure signalée",()=>{
 const at=(d:string)=>prepareStatementGrid([header,[d,...row.slice(1)]],["Timezone: Europe/Paris"])[1]![0];
 assert.equal(at("2025-07-01 10:00:00"),"2025-07-01T08:00:00.000Z");
 assert.equal(at("2025-01-15 10:00:00"),"2025-01-15T09:00:00.000Z");
 assert.equal(at("2025-10-26 01:30:00"),"2025-10-25T23:30:00.000Z");
 assert.equal(at("2025-10-26 03:30:00"),"2025-10-26T02:30:00.000Z");
 for(const d of ["2025-10-26 02:30:00","2025-03-30 02:30:00"]) assert.equal(parseDate(at(d)!),null,d);
});
test("une ligne illisible (total, pied de page) ne bloque pas le relevé",()=>{
 const g=prepareStatementGrid([header,row,["Total","","","0.1",""]],["Time zone: UTC+5:30"]);
 assert.equal(g[1]![0],expected);assert.equal(g[2]![0],"Total");
});
