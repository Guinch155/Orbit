// PDF texte de test, entièrement inventé. Pas de compte, adresse, logo ni relevé réel.
export function tablePdf(pages: {rows:string[][];xs:number[]}[]): Uint8Array {
 const objects:string[]=[];
 const kids=pages.map((_,i)=>`${4+i*2} 0 R`).join(" ");
 objects.push("<< /Type /Catalog /Pages 2 0 R >>",`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
 for(const [i,p] of pages.entries()){
  const body=p.rows.map((r,j)=>r.map((v,k)=>v?`BT /F1 8 Tf 1 0 0 1 ${p.xs[k]} ${780-j*18} Tm (${v.replace(/[\\()]/g, c => "\\" + c)}) Tj ET`:"").join("\n")).join("\n");
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
 }
 return new TextEncoder().encode("%PDF-1.4\n"+objects.map((o,i)=>`${i+1} 0 obj\n${o}\nendobj\n`).join("")+"trailer << /Root 1 0 R >>\n%%EOF");
}
