import {makeZip} from "../../../../src/services/zip";
import {readSpreadsheet} from "../../../../src/services/import/spreadsheet";
import type {Cell} from "../../../../src/services/import/importer";
/** Classeur XLSX fictif en mémoire : nombres natifs et chaînes, aucune donnée privée. */
export async function workbook(rows:Cell[][]):Promise<Cell[][]>{
 const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
 const xml=rows.map((r,i)=>`<row r="${i+1}">${r.map((v,j)=>typeof v==="number"?`<c r="${String.fromCharCode(65+j)}${i+1}"><v>${v}</v></c>`:`<c r="${String.fromCharCode(65+j)}${i+1}" t="inlineStr"><is><t>${esc(String(v??""))}</t></is></c>`).join("")}</row>`).join("");
 const z=makeZip([
  {name:"xl/workbook.xml",data:'<workbook><sheets><sheet name="Demo" r:id="r1"/></sheets></workbook>'},
  {name:"xl/_rels/workbook.xml.rels",data:'<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'},
  {name:"xl/worksheets/sheet1.xml",data:`<worksheet><sheetData>${xml}</sheetData></worksheet>`},
 ]);
 return (await readSpreadsheet(z.buffer as ArrayBuffer,"demo.xlsx")).Demo!;
}
