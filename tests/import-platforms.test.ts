import { test } from "node:test";
import assert from "node:assert/strict";
import { Dec } from "../src/core/decimal/decimal";
import { adaptExport } from "../src/services/import/adapters";
import { buildPreview, findHeaderRow, parseCsv, suggestMapping, transactionsToImport, headerUtcOffset } from "../src/services/import/importer";
import { FIXTURES, type Fixture } from "./matrix/platforms";

type Flavor = { sep: string; crlf: boolean; bom: boolean; quoteAll: boolean; excelFr?: boolean };
const FLAVORS: Flavor[] = [
  { sep: ",", crlf: false, bom: false, quoteAll: false }, { sep: ";", crlf: true, bom: true, quoteAll: false },
  { sep: ",", crlf: true, bom: true, quoteAll: true }, { sep: "\t", crlf: false, bom: false, quoteAll: false },
  // ouvert puis réenregistré dans Excel en français : « ; », « 58123,45 », « 05/03/2024 10:15 »
  { sep: ";", crlf: true, bom: false, quoteAll: false, excelFr: true },
];
/** Ce que fait Excel (français) en réenregistrant un CSV : nombres à virgule, dates JJ/MM/AAAA HH:MM. */
function excelFr(c: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::\d{2})?(?:\.\d+)?(?: ?UTC|Z)?$/.exec(c);
  if (d) return `${d[3]}/${d[2]}/${d[1]} ${d[4]}:${d[5]}`;
  if (/^-?\d+\.\d+$/.test(c)) return c.replace(".", ",");
  return c;
}
const write = (rows: string[][], f: Flavor) => (f.bom ? "\uFEFF" : "") + rows.map((r) => r.map((c) => (f.excelFr ? excelFr(c) : c)).map((c) => (f.quoteAll || c.includes(f.sep) || c.includes('"') || (f.sep === ";" && false)) ? `"${c.replace(/"/g, '""')}"` : c).join(f.sep)).join(f.crlf ? "\r\n" : "\n") + "\n";

/** Lecture comme l'écran d'import : adaptateur de plateforme, sinon import générique. */
export function readAny(text: string) {
  const raw = parseCsv(text);
  const a = adaptExport(raw);
  const g = a ? a.grid : raw;
  const h = findHeaderRow(g);
  const { mapping } = suggestMapping(g[h] ?? []);
  const p = buildPreview(g, mapping, { currency: a?.currency ?? "EUR", defaultType: "BUY", defaultWalletId: null }, h);
  return { platform: a?.platform ?? null, txs: transactionsToImport(p, true), errors: p.rows.filter((r) => r.errors.length).map((r) => `ligne ${r.line} : ${r.errors.join(" ; ")}`) };
}

/** Classeur Excel (.xlsx) : nombres et dates sont de vraies valeurs, pas du texte. */
function asXlsx(rows: string[][]): unknown[][] {
  return rows.map((r) => r.map((c) => {
    if (/^-?\d+(\.\d+)?$/.test(c) && c.length < 16) return Number(c);
    const d = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?: ?UTC|Z)?$/.exec(c);
    return d ? new Date(`${d[1]}T${d[2]}Z`) : c;
  }));
}

function readGrid(raw: unknown[][]) {
  const a = adaptExport(raw as never);
  const g = (a ? a.grid : raw) as never[][];
  const h = findHeaderRow(g);
  const { mapping } = suggestMapping(g[h] ?? []);
  const p = buildPreview(g, mapping, { currency: a?.currency ?? "EUR", defaultType: "BUY", defaultWalletId: null }, h);
  return { platform: a?.platform ?? null, txs: transactionsToImport(p, true), errors: p.rows.filter((r) => r.errors.length).map((r) => `ligne ${r.line} : ${r.errors.join(" ; ")}`) };
}

function compare(fx: Fixture, f: Flavor | "xlsx"): string[] {
  const r = f === "xlsx" ? readGrid(asXlsx(fx.rows)) : readAny(write(fx.rows, f));
  const errs = [...r.errors];
  if (!r.platform) errs.push("format non reconnu");
  if (r.txs.length !== fx.expect.length) errs.push(`${r.txs.length} opérations au lieu de ${fx.expect.length} : ${r.txs.map((t) => `${t.type} ${t.asset} ${t.quantity}`).join(" | ")}`);
  fx.expect.forEach((e, i) => {
    const t = r.txs[i];
    if (!t) return;
    const w = (m: string) => errs.push(`op ${i + 1} (${e.type} ${e.asset}) : ${m}`);
    if (t.type !== e.type) w(`type ${t.type}`);
    if (t.asset !== e.asset) w(`actif ${t.asset}`);
    if (!Dec.from(t.quantity).eq(e.qty)) w(`quantité ${t.quantity} ≠ ${e.qty}`);
    if (t.timestamp.slice(0, 10) !== e.day) w(`jour ${t.timestamp} ≠ ${e.day}`);
    if (e.total && !(t.fiatValue && Dec.from(t.fiatValue).eq(e.total))) w(`montant ${t.fiatValue} ≠ ${e.total}`);
    if (e.toAsset && t.counterAsset !== e.toAsset) w(`reçu ${t.counterAsset} ≠ ${e.toAsset}`);
    if (e.toQty && !(t.counterQuantity && Dec.from(t.counterQuantity).eq(e.toQty))) w(`quantité reçue ${t.counterQuantity} ≠ ${e.toQty}`);
    if (e.fee && !(t.feeAmount && Dec.from(t.feeAmount).eq(e.fee))) w(`frais ${t.feeAmount} ≠ ${e.fee}`);
  });
  return errs;
}

test("exports réels des plateformes, dans plusieurs variantes de fichier : lus sans faute (opérations inventées)", () => {
  const fails: string[] = [];
  for (const fx of FIXTURES) for (const f of [...FLAVORS, "xlsx" as const]) {
    const errs = compare(fx, f);
    if (errs.length) fails.push(`${fx.name} ${JSON.stringify(f)}\n    ${errs.slice(0, 6).join("\n    ")}`);
  }
  console.log(`${FIXTURES.length} plateformes × ${FLAVORS.length + 1} variantes, ${fails.length} en échec`);
  assert.equal(fails.length, 0, fails.slice(0, 10).join("\n"));
});
void headerUtcOffset;
