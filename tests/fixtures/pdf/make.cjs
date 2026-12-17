// Fabrique les relevés PDF de test (données INVENTÉES) : node tests/fixtures/pdf/make.cjs
const { chromium } = require("playwright");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const fs = require("fs");
const rows = [
  ["2025-01-14 09:12:05", "Achat", "ATOM", "120", "5,10 €", "612,00 €", "1,20 €"],
  ["2025-02-03 18:40:11", "Vente", "BTC", "0,0100", "60 000,00 €", "600,00 €", "0,50 €"],
  ["2025-03-21 07:05:59", "Retrait", "ATOM", "50", "", "", "0,01 ATOM"],
];
(async () => {
  const many = Array.from({ length: 60 }, (_, i) => rows[i % 3]);
  const html = `<html><body style="font-family:Arial;font-size:11px"><h2>Relevé de compte — Exemple Exchange</h2><p>Titulaire : Jean Exemple · Période : 2025</p>
  <table style="border-collapse:collapse;width:100%">${["Date (UTC)", "Type", "Actif", "Quantité", "Prix unitaire", "Montant", "Frais"].map((h) => `<th style="text-align:left;padding:3px">${h}</th>`).join("")}
  ${many.map((r) => `<tr>${r.map((c) => `<td style="padding:3px">${c}</td>`).join("")}</tr>`).join("")}</table><p>Document généré automatiquement.</p></body></html>`;
  const b = await chromium.launch(); const p = await b.newPage(); await p.setContent(html);
  fs.writeFileSync(__dirname + "/releve-chromium.pdf", await p.pdf({ format: "A4" })); await b.close();
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]); let y = 800;
  page.drawText("Account statement - Example", { x: 40, y, size: 14, font }); y -= 30;
  const xs = [40, 120, 180, 230, 300, 380, 460];
  ["Date", "Type", "Coin", "Amount", "Price", "Total", "Fee"].forEach((h, k) => page.drawText(h, { x: xs[k], y, size: 9, font })); y -= 16;
  for (const r of [["05/14/2025", "Buy", "ETH", "0.5", "2,400.00", "1,200.00", "2.00"], ["06/30/2025", "Transfer Out", "ETH", "0.2", "", "", "0.001"]]) { r.forEach((c, k) => c && page.drawText(c, { x: xs[k], y, size: 9, font })); y -= 14; }
  fs.writeFileSync(__dirname + "/releve-standard.pdf", await doc.save({ useObjectStreams: true }));
})();
