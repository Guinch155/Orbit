import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readPdfTable, readPdfItems, PdfError } from "../src/services/import/pdf";
import { buildPreview, findHeaderRow, headerScore, suggestMapping } from "../src/services/import/importer";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

// Relevés INVENTÉS fabriqués par tests/fixtures/pdf/make.cjs (Chromium : polices CID + ToUnicode ; pdf-lib : Helvetica, flux d'objets)
const fx = (n: string) => readFileSync(new URL(`./fixtures/pdf/${n}`, import.meta.url));

test("PDF Chromium (2 pages) : tableau reconstruit, en-tête répété retiré, import sans erreur", async () => {
  const grid = await readPdfTable(fx("releve-chromium.pdf"), headerScore);
  const h = findHeaderRow(grid);
  assert.deepEqual(grid[h], ["Date (UTC)", "Type", "Actif", "Quantité", "Prix unitaire", "Montant", "Frais"]);
  assert.deepEqual(grid[h + 2], ["2025-02-03 18:40:11", "Vente", "BTC", "0,0100", "60 000,00 €", "600,00 €", "0,50 €"]);
  const { mapping } = suggestMapping(grid[h]!);
  const p = buildPreview(grid, mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, h);
  assert.equal(p.stats.errors, 0);
  const txs = p.rows.filter((r) => r.tx).map((r) => r.tx!);
  assert.equal(txs.length, 60);
  assert.equal(txs[1]!.type, "SELL");
  assert.equal(txs[1]!.fiatValue, "600");
});

test("PDF standard (Helvetica, flux d'objets) : colonnes anglaises et dates américaines", async () => {
  const grid = await readPdfTable(fx("releve-standard.pdf"), headerScore);
  const h = findHeaderRow(grid);
  const { mapping } = suggestMapping(grid[h]!);
  const p = buildPreview(grid, mapping, { currency: "USD", defaultType: "BUY", defaultWalletId: null }, h);
  const txs = p.rows.filter((r) => r.tx).map((r) => r.tx!);
  assert.deepEqual(txs.map((t) => [t.timestamp.slice(0, 10), t.type, t.asset, t.quantity]), [["2025-05-14", "BUY", "eth", "0.5"], ["2025-06-30", "TRANSFER_OUT", "eth", "0.2"]]);
  assert.equal(txs[0]!.fiatValue, "1200");
});

test("PDF sans texte ou chiffré : erreur claire, rien d'inventé", async () => {
  const noText = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n4 0 obj << /Length 0 >> stream\n\nendstream endobj\ntrailer << /Root 1 0 R >>\n%%EOF");
  await assert.rejects(readPdfItems(noText), (e) => e instanceof PdfError && /scanné/.test((e as Error).message));
  const enc = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF");
  await assert.rejects(readPdfItems(enc), (e) => e instanceof PdfError && /protégé/.test((e as Error).message));
  await assert.rejects(readPdfItems(new TextEncoder().encode("pas un pdf")), PdfError);
});

test("PDF français Ledger : les titres spécialisés sont reconnus avant traduction", async () => {
  const { frenchHeaderScore, frenchExport } = await import("../src/services/import/french");
  const { linesToGrid } = await import("../src/services/import/pdf");
  const line = (y: number, labels: string[], step = 200) => ({ page: 0, y, cells: labels.map((str, i) => ({ str, x: i * step, x2: i * step + 100 })) });
  const title = line(200, ["Date", "Type", "Actif"]);
  const head = line(180, ["Date de l'opération", "Statut", "Symbole de la devise", "Type d'opération", "Montant de l'opération", "Frais de l'opération", "Hash de l'opération", "Nom du compte", "xpub du compte"]);
  const row = line(160, ["2025-02-01T04:30:00Z", "Confirmé", "ATOM", "Réception", "12,34", "0,01", "fictif", "Test", "fictif"]);
  assert.ok(frenchHeaderScore(head.cells.map(c => c.str)) > headerScore(title.cells.map(c => c.str)));
  const grid = linesToGrid([title, head, row], cells => Math.max(headerScore(cells), frenchHeaderScore(cells)));
  assert.equal(grid[0]![0], "Date de l'opération");
  const fr = frenchExport(grid)!;
  assert.equal(fr.platform, "Ledger Live");
  assert.equal(fr.grid[1]![3], "IN");
  assert.equal(fr.grid[1]![4], "12,34");
});

test("PDF : fuseau annoncé au-dessus du tableau reporté dans la colonne d'heure ; ancien import décalé jamais doublé", async () => {
  const { withStatedZone } = await import("../src/services/import/pdf");
  const { normalizeBinanceStatement } = await import("../src/services/import/binance");
  const rows = [["1", "2024-03-05 10:15:00", "Spot", "Deposit", "ATOM", "10", ""], ["1", "2024-03-06 10:15:00", "Spot", "Withdraw", "ATOM", "-3", ""]];
  const plain = [["User ID", "Time", "Account", "Operation", "Coin", "Change", "Remark"], ...rows];
  const g = withStatedZone(plain, ["Transaction History", "User ID: 1 Period(UTC+2): 2024-01-01 to 2024-12-31"]);
  assert.equal(g[0]![1], "Time (UTC+2)");
  assert.equal(normalizeBinanceStatement(g)!.tzOffsetHours, 2);
  assert.deepEqual(withStatedZone(plain, ["Period: 2024"]), plain);
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
  const first = await app.importBinance("a.pdf", plain);
  await assert.rejects(app.importBinance("a.pdf", g), /décalage horaire/);
  await app.undoImport(first.batchId);
  assert.equal((await app.importBinance("a.pdf", g)).inserted, 2);
  assert.ok((await app.repos.transactions.all()).some((t) => t.timestamp === "2024-03-05T08:15:00.000Z"));
});
