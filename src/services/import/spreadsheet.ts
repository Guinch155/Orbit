import type { Cell } from "./importer";

/**
 * Lecteur de tableurs sans dépendance : .ods (LibreOffice) et .xlsx (Excel).
 * Ces formats sont des archives ZIP de fichiers XML ; la décompression
 * utilise DecompressionStream, intégré aux navigateurs et à Node ≥ 18.
 */

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Fichier non reconnu (archive ZIP invalide)");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    const lNameLen = v.getUint16(local + 26, true);
    const lExtraLen = v.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = b.subarray(start, start + csize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflateRaw(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const unescape = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
const attr = (tag: string, name: string) => {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return m ? unescape(m[1]!) : null;
};
const MAX_COLS = 200;
const MAX_ROWS = 100000;

/** Supprime les lignes vides finales et les colonnes vides à droite. */
function trim(grid: Cell[][]): Cell[][] {
  while (grid.length && grid[grid.length - 1]!.every((c) => c === null || c === "")) grid.pop();
  let w = 0;
  for (const r of grid) for (let i = r.length - 1; i >= w; i--) if (r[i] !== null && r[i] !== "") (w = i + 1), (i = -1);
  return grid.map((r) => r.slice(0, w));
}

// ─────────────────────────── ODS ─────────────────────────────────────────

function odsText(inner: string): string {
  const ps = [...inner.matchAll(/<text:p[^>]*?(?:\/>|>([\s\S]*?)<\/text:p>)/g)].map((m) =>
    (m[1] ?? "")
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/g, (_, c) => " ".repeat(Number(c ?? 1)))
      .replace(/<text:tab\s*\/>/g, "\t")
      .replace(/<text:line-break\s*\/>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  );
  return unescape(ps.join("\n"));
}

function parseOds(xml: string): Record<string, Cell[][]> {
  const sheets: Record<string, Cell[][]> = {};
  for (const t of xml.matchAll(/<table:table\s([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    const name = attr(t[1]!, "table:name") ?? `Feuille ${Object.keys(sheets).length + 1}`;
    const grid: Cell[][] = [];
    for (const r of t[2]!.matchAll(/<table:table-row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
      const rowRep = Number(attr(r[1] ?? "", "table:number-rows-repeated") ?? 1);
      const row: Cell[] = [];
      for (const c of (r[2] ?? "").matchAll(/<table:(?:covered-)?table-cell(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
        const a = c[1] ?? "";
        const rep = Math.min(Number(attr(a, "table:number-columns-repeated") ?? 1), MAX_COLS);
        const type = attr(a, "office:value-type");
        let val: Cell = null;
        if (type === "float" || type === "currency" || type === "percentage") val = Number(attr(a, "office:value"));
        else if (type === "date") val = new Date(attr(a, "office:date-value")!.length <= 10 ? attr(a, "office:date-value") + "T12:00:00Z" : attr(a, "office:date-value") + "Z");
        else if (type === "boolean") val = attr(a, "office:boolean-value") === "true";
        else if (c[2]) val = odsText(c[2].replace(/<office:annotation[\s\S]*?<\/office:annotation>/g, "")) || null;
        for (let k = 0; k < rep && row.length < MAX_COLS; k++) row.push(val);
      }
      const empty = row.every((x) => x === null);
      // Les lignes vides répétées (souvent ×1 000 000) ne sont pas dépliées
      for (let k = 0; k < (empty ? Math.min(rowRep, 50) : rowRep) && grid.length < MAX_ROWS; k++) grid.push([...row]);
    }
    sheets[name] = trim(grid);
  }
  return sheets;
}

// ─────────────────────────── XLSX ────────────────────────────────────────

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseXlsx(files: Map<string, Uint8Array>): Record<string, Cell[][]> {
  const dec = new TextDecoder();
  const get = (p: string) => (files.has(p) ? dec.decode(files.get(p)!) : "");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    unescape([...m[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const rels = new Map([...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s([^>]*)\/?>/g)].map((m) => [attr(m[1]!, "Id")!, attr(m[1]!, "Target")!]));
  const sheets: Record<string, Cell[][]> = {};
  for (const s of get("xl/workbook.xml").matchAll(/<sheet\s([^>]*)\/?>/g)) {
    const name = attr(s[1]!, "name")!;
    const target = rels.get(attr(s[1]!, "r:id") ?? "") ?? "";
    const path = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    const grid: Cell[][] = [];
    for (const r of get(path).matchAll(/<row\s([^>]*)>([\s\S]*?)<\/row>/g)) {
      const ri = Number(attr(r[1]!, "r") ?? grid.length + 1) - 1;
      if (ri >= MAX_ROWS) break;
      while (grid.length <= ri) grid.push([]);
      for (const c of r[2]!.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1]!, "r");
        const ci = ref ? colIndex(ref) : grid[ri]!.length;
        if (ci >= MAX_COLS) continue;
        const t = attr(c[1]!, "t");
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
        let val: Cell = null;
        if (t === "s") val = shared[Number(v)] ?? null;
        else if (t === "inlineStr") val = unescape([...(c[2] ?? "").matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""));
        else if (t === "b") val = v === "1";
        else if (t === "str" || t === "e") val = v ? unescape(v) : null;
        else if (v !== undefined) val = Number(v);
        const row = grid[ri]!;
        while (row.length < ci) row.push(null);
        row[ci] = val;
      }
    }
    sheets[name] = trim(grid);
  }
  return sheets;
}

export async function readSpreadsheet(buf: ArrayBuffer, fileName: string): Promise<Record<string, Cell[][]>> {
  const files = await readZip(buf);
  if (files.has("content.xml")) return parseOds(new TextDecoder().decode(files.get("content.xml")!));
  if (files.has("xl/workbook.xml")) return parseXlsx(files);
  throw new Error(`Format non reconnu pour ${fileName} : enregistre-le en .xlsx, .ods ou .csv`);
}
