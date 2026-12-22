/**
 * Lecture des relevés PDF (exchanges, banques) — sans dépendance.
 *
 * On ne cherche pas à « comprendre » la mise en page d'une plateforme : on extrait le texte avec sa position,
 * on regroupe les mots alignés en lignes et en colonnes, et on rend un tableau ordinaire (Cell[][]) que
 * l'import habituel traite comme un CSV (colonnes devinées, aperçu, corrections). Si la plateforme change son
 * PDF, on obtient simplement d'autres colonnes à vérifier — jamais une lecture silencieusement fausse.
 *
 * Pris en charge : flux compressés (FlateDecode), flux d'objets (PDF 1.5+), polices avec table Unicode
 * (ToUnicode, y compris CID sur 2 octets), polices simples (WinAnsi), formulaires (XObject).
 * Non pris en charge : PDF scannés (images) et PDF chiffrés — signalés par une erreur claire.
 */
import type { Cell } from "./importer";

export class PdfError extends Error {}

// ─────────────────────────── Objets ─────────────────────────────────────

type PdfVal = number | string | boolean | null | PdfName | PdfRef | PdfVal[] | PdfDict | PdfStr;
interface PdfName { n: string }
interface PdfRef { r: number }
interface PdfStr { s: Uint8Array }
interface PdfDict { [k: string]: PdfVal }
interface PdfObj { dict: PdfVal; stream?: Uint8Array }

const isName = (v: PdfVal): v is PdfName => !!v && typeof v === "object" && "n" in v;
const isRef = (v: PdfVal): v is PdfRef => !!v && typeof v === "object" && "r" in v;
const isStr = (v: PdfVal): v is PdfStr => !!v && typeof v === "object" && "s" in v;
const isDict = (v: PdfVal): v is PdfDict => !!v && typeof v === "object" && !Array.isArray(v) && !isName(v) && !isRef(v) && !isStr(v);

const WS = (c: number) => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;
const DELIM = (c: number) => c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25;

/** Analyseur de valeurs PDF (dictionnaires, tableaux, noms, chaînes, références). */
class Lexer {
  constructor(public b: Uint8Array, public i = 0) {}
  skip() {
    for (;;) {
      while (this.i < this.b.length && WS(this.b[this.i]!)) this.i++;
      if (this.b[this.i] === 0x25) { while (this.i < this.b.length && this.b[this.i] !== 0x0a && this.b[this.i] !== 0x0d) this.i++; continue; }
      return;
    }
  }
  word(): string {
    const s = this.i;
    while (this.i < this.b.length && !WS(this.b[this.i]!) && !DELIM(this.b[this.i]!)) this.i++;
    return latin1(this.b.subarray(s, this.i));
  }
  literal(): Uint8Array {
    // après « ( »
    const out: number[] = [];
    let depth = 1;
    while (this.i < this.b.length) {
      const c = this.b[this.i++]!;
      if (c === 0x5c) {
        const d = this.b[this.i++]!;
        const map: Record<number, number> = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12, 0x28: 0x28, 0x29: 0x29, 0x5c: 0x5c };
        if (d in map) out.push(map[d]!);
        else if (d >= 0x30 && d <= 0x37) {
          let o = d - 0x30;
          for (let k = 0; k < 2 && this.b[this.i]! >= 0x30 && this.b[this.i]! <= 0x37; k++) o = o * 8 + (this.b[this.i++]! - 0x30);
          out.push(o & 0xff);
        } else if (d === 0x0d) { if (this.b[this.i] === 0x0a) this.i++; }
        else if (d !== 0x0a) out.push(d);
        continue;
      }
      if (c === 0x28) depth++;
      if (c === 0x29 && --depth === 0) break;
      out.push(c);
    }
    return Uint8Array.from(out);
  }
  hex(): Uint8Array {
    // après « < »
    let h = "";
    while (this.i < this.b.length && this.b[this.i] !== 0x3e) { const c = this.b[this.i++]!; if (!WS(c)) h += String.fromCharCode(c); }
    this.i++;
    if (h.length % 2) h += "0";
    const out = new Uint8Array(h.length / 2);
    for (let k = 0; k < out.length; k++) out[k] = parseInt(h.slice(2 * k, 2 * k + 2), 16) || 0;
    return out;
  }
  /** Une valeur ; `ops` : rend aussi les opérateurs (contenu de page) sous forme de { op } */
  value(): PdfVal | { op: string } | undefined {
    this.skip();
    if (this.i >= this.b.length) return undefined;
    const c = this.b[this.i]!;
    if (c === 0x2f) { this.i++; return { n: this.word() }; }
    if (c === 0x28) { this.i++; return { s: this.literal() }; }
    if (c === 0x3c) {
      if (this.b[this.i + 1] === 0x3c) {
        this.i += 2;
        const d: PdfDict = {};
        for (;;) {
          this.skip();
          if (this.b[this.i] === 0x3e && this.b[this.i + 1] === 0x3e) { this.i += 2; return d; }
          const k = this.value();
          if (k === undefined) return d;
          if (!k || typeof k !== "object" || !("n" in k)) continue;
          const v = this.value();
          d[(k as PdfName).n] = (v && typeof v === "object" && "op" in v ? null : v) as PdfVal;
        }
      }
      this.i++;
      return { s: this.hex() };
    }
    if (c === 0x5b) {
      this.i++;
      const a: PdfVal[] = [];
      for (;;) {
        this.skip();
        if (this.b[this.i] === 0x5d) { this.i++; return a; }
        const v = this.value();
        if (v === undefined) return a;
        if (v && typeof v === "object" && "op" in v) {
          // « 12 0 R » dans un tableau
          if ((v as { op: string }).op === "R" && a.length >= 2) { a.splice(-2, 2, { r: a[a.length - 2] as number }); continue; }
          continue;
        }
        a.push(v as PdfVal);
      }
    }
    if (c === 0x5d || c === 0x3e || c === 0x29 || c === 0x7b || c === 0x7d) { this.i++; return { op: String.fromCharCode(c) }; }
    const w = this.word();
    if (w === "") { this.i++; return { op: "" }; }
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      // référence « n g R » (dictionnaires)
      const save = this.i;
      const m = /^\s+(\d+)\s+R(?![A-Za-z0-9])/.exec(latin1(this.b.subarray(this.i, this.i + 24)));
      if (m && /^\d+$/.test(w)) { this.i = save + m[0].length; return { r: Number(w) }; }
      return Number(w);
    }
    if (w === "true") return true;
    if (w === "false") return false;
    if (w === "null") return null;
    return { op: w };
  }
}

const latin1 = (b: Uint8Array) => { let s = ""; for (let k = 0; k < b.length; k++) s += String.fromCharCode(b[k]!); return s; };

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const tryFmt = async (fmt: "deflate" | "deflate-raw") => {
    const ds = new DecompressionStream(fmt);
    const w = ds.writable.getWriter();
    void w.write(data as Uint8Array<ArrayBuffer>).catch(() => {});
    void w.close().catch(() => {});
    const chunks: Uint8Array[] = [];
    const r = ds.readable.getReader();
    try {
      for (;;) { const { done, value } = await r.read(); if (done) break; chunks.push(value); }
    } catch (e) {
      if (!chunks.length) throw e; // flux tronqué : on garde ce qui a été décompressé
    }
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) (out.set(c, o), (o += c.length));
    return out;
  };
  try { return await tryFmt("deflate"); } catch { return await tryFmt("deflate-raw"); }
}

function indexOf(b: Uint8Array, s: string, from = 0): number {
  const n = s.length;
  outer: for (let i = from; i <= b.length - n; i++) {
    for (let k = 0; k < n; k++) if (b[i + k] !== s.charCodeAt(k)) continue outer;
    return i;
  }
  return -1;
}

class PdfDoc {
  objs = new Map<number, PdfObj>();
  trailer: PdfDict = {};
  constructor(public b: Uint8Array) {}

  async load() {
    const b = this.b;
    if (indexOf(b, "%PDF", 0) < 0 || indexOf(b, "%PDF", 0) > 1024) throw new PdfError("Ce fichier n'est pas un PDF.");
    // tous les objets « n g obj … endobj », dans l'ordre (les derniers remplacent les premiers : mises à jour)
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    const text = latin1(b);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const num = Number(m[1]);
      const lx = new Lexer(b, m.index + m[0].length);
      const dict = lx.value();
      if (dict === undefined || (dict && typeof dict === "object" && "op" in dict)) continue;
      lx.skip();
      let stream: Uint8Array | undefined;
      if (latin1(b.subarray(lx.i, lx.i + 6)) === "stream") {
        let s = lx.i + 6;
        if (b[s] === 0x0d) s++;
        if (b[s] === 0x0a) s++;
        const len = isDict(dict as PdfVal) ? (dict as PdfDict).Length : undefined;
        let e = typeof len === "number" && latin1(b.subarray(s + len, s + len + 12)).includes("endstream") ? s + len : indexOf(b, "endstream", s);
        if (e < 0) e = b.length;
        stream = b.subarray(s, e);
        re.lastIndex = e;
      }
      this.objs.set(num, { dict: dict as PdfVal, stream });
    }
    // dictionnaire de fin (« trailer » classique ou flux XRef)
    const t = text.lastIndexOf("trailer");
    if (t >= 0) { const v = new Lexer(b, t + 7).value(); if (isDict(v as PdfVal)) this.trailer = v as PdfDict; }
    for (const o of this.objs.values()) if (isDict(o.dict) && isName(o.dict.Type!) && o.dict.Type.n === "XRef") Object.assign(this.trailer, { Root: this.trailer.Root ?? o.dict.Root, Encrypt: this.trailer.Encrypt ?? o.dict.Encrypt });
    if (this.trailer.Encrypt) throw new PdfError("Ce PDF est protégé (chiffré) : ouvre-le et « imprime-le » en PDF pour obtenir une copie non protégée, puis importe cette copie.");
    // objets rangés dans des flux d'objets (PDF 1.5+)
    for (const o of [...this.objs.values()]) {
      if (!isDict(o.dict) || !isName(o.dict.Type!) || o.dict.Type.n !== "ObjStm" || !o.stream) continue;
      const data = await this.streamData(o).catch(() => null);
      if (!data) continue;
      const n = Number(o.dict.N), first = Number(o.dict.First);
      const head = new Lexer(data.subarray(0, first));
      const pairs: [number, number][] = [];
      for (let k = 0; k < n; k++) { const a = head.value(), off = head.value(); if (typeof a === "number" && typeof off === "number") pairs.push([a, off]); }
      for (const [num, off] of pairs) if (!this.objs.has(num)) { const v = new Lexer(data, first + off).value(); if (v !== undefined && !(v && typeof v === "object" && "op" in v)) this.objs.set(num, { dict: v as PdfVal }); }
    }
  }

  get(v: PdfVal | undefined): PdfVal | undefined {
    for (let k = 0; k < 20 && v !== undefined && isRef(v); k++) v = this.objs.get(v.r)?.dict;
    return v;
  }
  obj(v: PdfVal | undefined): PdfObj | undefined { return v !== undefined && isRef(v) ? this.objs.get(v.r) : undefined; }

  async streamData(o: PdfObj): Promise<Uint8Array> {
    if (!o.stream) return new Uint8Array();
    const d = isDict(o.dict) ? o.dict : {};
    const f = this.get(d.Filter);
    const filters = (Array.isArray(f) ? f : f ? [f] : []).map((x) => (isName(x) ? x.n : ""));
    let data = o.stream;
    for (const name of filters) {
      if (name === "FlateDecode" || name === "Fl") {
        data = await inflate(data);
        const parms = this.get(d.DecodeParms);
        const p = Array.isArray(parms) ? this.get(parms[0]) : parms;
        if (isDict(p as PdfVal) && Number((p as PdfDict).Predictor) >= 10) data = unpredict(data, Number((p as PdfDict).Columns ?? 1));
      } else if (name === "ASCIIHexDecode" || name === "AHx") data = new Lexer(Uint8Array.from([...data, 0x3e])).hex();
      else if (name === "DCTDecode" || name === "JPXDecode" || name === "CCITTFaxDecode") return new Uint8Array(); // images
      else throw new PdfError(`Compression PDF non prise en charge (${name}).`);
    }
    return data;
  }

  /** Pages dans l'ordre du document. */
  pages(): PdfDict[] {
    const out: PdfDict[] = [];
    const root = this.get(this.trailer.Root);
    let top = isDict(root as PdfVal) ? this.get((root as PdfDict).Pages) : undefined;
    const walk = (node: PdfVal | undefined, inherited: PdfDict, depth: number) => {
      const n = this.get(node);
      if (!isDict(n as PdfVal) || depth > 50) return;
      const d = n as PdfDict;
      const res = d.Resources ?? inherited.Resources;
      if (Array.isArray(this.get(d.Kids))) for (const k of this.get(d.Kids) as PdfVal[]) walk(k, { Resources: res as PdfVal }, depth + 1);
      else out.push({ ...d, Resources: res as PdfVal });
    };
    if (top) walk(top, {}, 0);
    if (!out.length) {
      // catalogue introuvable : pages dans l'ordre des objets
      for (const o of this.objs.values()) if (isDict(o.dict) && isName(o.dict.Type!) && o.dict.Type.n === "Page") out.push(o.dict);
    }
    return out;
  }
}

/** Prédicteurs PNG (flux XRef / ObjStm compressés avec « Predictor 12 »). */
function unpredict(data: Uint8Array, cols: number): Uint8Array {
  const row = cols + 1, rows = Math.floor(data.length / row);
  const out = new Uint8Array(rows * cols);
  let prev = new Uint8Array(cols);
  for (let r = 0; r < rows; r++) {
    const t = data[r * row]!, cur = data.subarray(r * row + 1, r * row + row), o = new Uint8Array(cols);
    for (let k = 0; k < cols; k++) {
      const a = k ? o[k - 1]! : 0, up = prev[k]!, c = k ? prev[k - 1]! : 0;
      o[k] = (cur[k]! + (t === 1 ? a : t === 2 ? up : t === 3 ? (a + up) >> 1 : t === 4 ? paeth(a, up, c) : 0)) & 0xff;
    }
    out.set(o, r * cols);
    prev = o;
  }
  return out;
}
function paeth(a: number, b: number, c: number) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }

// ─────────────────────────── Polices ────────────────────────────────────

interface Font { bytes: 1 | 2; map: Map<number, string> | null; widths: Map<number, number>; dw: number; diff: Map<number, string> }

const WIN_ANSI: Record<number, string> = { 0x80: "€", 0x82: "‚", 0x84: "„", 0x85: "…", 0x8a: "Š", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x99: "™", 0x9a: "š", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ" };
const GLYPHS: Record<string, string> = { space: " ", period: ".", comma: ",", hyphen: "-", minus: "-", colon: ":", slash: "/", Euro: "€", dollar: "$", percent: "%", parenleft: "(", parenright: ")", underscore: "_", plus: "+", at: "@", numbersign: "#", eacute: "é", egrave: "è", agrave: "à", ccedilla: "ç", quoteright: "’" };
const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

function parseCMap(text: string): { map: Map<number, string>; bytes: 1 | 2 } {
  const map = new Map<number, string>();
  const hexStr = (h: string) => { let s = ""; for (let k = 0; k + 4 <= h.length; k += 4) s += String.fromCharCode(parseInt(h.slice(k, k + 4), 16)); if (h.length === 2) s = String.fromCharCode(parseInt(h, 16)); return s; };
  let bytes: 1 | 2 = 1;
  const cs = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(text);
  if (cs && /<[0-9a-fA-F]{4}>/.test(cs[1]!)) bytes = 2;
  for (const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of blk[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map.set(parseInt(m[1]!, 16), hexStr(m[2]!)); if (m[1]!.length >= 4) bytes = 2; }
  }
  for (const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1]!, 16), hi = parseInt(m[2]!, 16);
      if (m[1]!.length >= 4) bytes = 2;
      if (hi - lo > 65535) continue;
      if (m[3]!.startsWith("[")) {
        const items = [...m[3]!.matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexStr(x[1]!));
        items.forEach((s, k) => map.set(lo + k, s));
      } else {
        const base = m[3]!.slice(1, -1);
        const start = hexStr(base);
        for (let c = lo; c <= hi; c++) map.set(c, start.slice(0, -1) + String.fromCharCode(start.charCodeAt(start.length - 1) + (c - lo)));
      }
    }
  }
  return { map, bytes };
}

async function loadFont(doc: PdfDoc, ref: PdfVal | undefined): Promise<Font> {
  const f = doc.get(ref);
  const font: Font = { bytes: 1, map: null, widths: new Map(), dw: 500, diff: new Map() };
  if (!isDict(f as PdfVal)) return font;
  const d = f as PdfDict;
  const sub = isName(d.Subtype!) ? d.Subtype.n : "";
  if (sub === "Type0") {
    font.bytes = 2;
    const desc = doc.get((doc.get(d.DescendantFonts) as PdfVal[] | undefined)?.[0]);
    if (isDict(desc as PdfVal)) {
      font.dw = Number((desc as PdfDict).DW ?? 1000);
      const w = doc.get((desc as PdfDict).W);
      if (Array.isArray(w)) {
        for (let k = 0; k < w.length; ) {
          const a = Number(doc.get(w[k])), nx = doc.get(w[k + 1]);
          if (Array.isArray(nx)) { nx.forEach((x, j) => font.widths.set(a + j, Number(doc.get(x)))); k += 2; }
          else { const b = Number(nx), wd = Number(doc.get(w[k + 2])); for (let c = a; c <= b && c - a < 65536; c++) font.widths.set(c, wd); k += 3; }
        }
      }
    }
  } else {
    const first = Number(d.FirstChar ?? 0), ws = doc.get(d.Widths);
    if (Array.isArray(ws)) ws.forEach((x, j) => font.widths.set(first + j, Number(doc.get(x))));
    const enc = doc.get(d.Encoding);
    if (isDict(enc as PdfVal) && Array.isArray(doc.get((enc as PdfDict).Differences))) {
      let code = 0;
      for (const x of doc.get((enc as PdfDict).Differences) as PdfVal[]) {
        const v = doc.get(x);
        if (typeof v === "number") code = v;
        else if (isName(v as PdfVal)) {
          const g = (v as PdfName).n;
          const ch = GLYPHS[g] ?? (DIGITS.includes(g) ? String(DIGITS.indexOf(g)) : /^uni([0-9A-F]{4})$/.test(g) ? String.fromCharCode(parseInt(g.slice(3), 16)) : g.length === 1 ? g : "");
          font.diff.set(code++, ch);
        }
      }
    }
  }
  const tu = doc.obj(d.ToUnicode);
  if (tu) {
    const { map, bytes } = parseCMap(latin1(await doc.streamData(tu).catch(() => new Uint8Array())));
    if (map.size) { font.map = map; if (sub !== "Type0") font.bytes = bytes === 2 && sub !== "Type1" && sub !== "TrueType" ? 2 : 1; }
  }
  return font;
}

function decode(font: Font, s: Uint8Array): { text: string; width: number } {
  let text = "", width = 0;
  for (let k = 0; k < s.length; ) {
    const code = font.bytes === 2 && k + 1 < s.length ? (s[k]! << 8) | s[k + 1]! : s[k]!;
    k += font.bytes === 2 && k + 1 < s.length ? 2 : 1;
    const ch = font.map?.get(code) ?? font.diff.get(code) ?? (font.bytes === 1 ? WIN_ANSI[code] ?? String.fromCharCode(code) : "");
    text += ch;
    width += (font.widths.get(code) ?? (font.bytes === 2 ? font.dw : 500)) / 1000;
  }
  return { text, width };
}

// ─────────────────────────── Texte positionné ───────────────────────────

export interface PdfItem { x: number; y: number; w: number; size: number; str: string; page: number }

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const ID: M = [1, 0, 0, 1, 0, 0];

async function runContent(doc: PdfDoc, data: Uint8Array, resources: PdfVal | undefined, page: number, ctm0: M, out: PdfItem[], depth: number) {
  const res = (doc.get(resources) ?? {}) as PdfDict;
  const fontsDict = (doc.get(res.Font) ?? {}) as PdfDict;
  const fonts = new Map<string, Font>();
  const lx = new Lexer(data);
  const st: PdfVal[] = [];
  let ctm = ctm0;
  const stack: M[] = [];
  let tm: M = ID, tlm: M = ID, font: Font | null = null, size = 10, leading = 0, tc = 0, tw = 0, th = 1, rise = 0;
  const show = (s: Uint8Array) => {
    if (!font) return;
    const { text, width } = decode(font, s);
    const trm = mul([size * th, 0, 0, size, 0, rise], mul(tm, ctm));
    const spaces = [...text].filter((c) => c === " ").length;
    const adv = (width * size + tc * text.length + tw * spaces) * th;
    const scale = Math.hypot(trm[0], trm[1]) / (size || 1) || 1;
    if (text.trim()) out.push({ x: trm[4], y: trm[5], w: adv * scale, size: Math.abs(trm[3]) || size, str: text, page });
    tm = mul([1, 0, 0, 1, adv, 0], tm);
  };
  for (;;) {
    const v = lx.value();
    if (v === undefined) break;
    if (!(v && typeof v === "object" && "op" in v)) { st.push(v as PdfVal); continue; }
    const op = (v as { op: string }).op;
    const n = (k: number) => Number(st[st.length - k]);
    switch (op) {
      case "q": stack.push(ctm); break;
      case "Q": ctm = stack.pop() ?? ctm; break;
      case "cm": ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
      case "BT": tm = tlm = ID; break;
      case "Tf": {
        const name = st[st.length - 2];
        size = n(1);
        if (isName(name as PdfVal)) {
          const key = (name as PdfName).n;
          if (!fonts.has(key)) fonts.set(key, await loadFont(doc, fontsDict[key]));
          font = fonts.get(key)!;
        }
        break;
      }
      case "Tc": tc = n(1); break;
      case "Tw": tw = n(1); break;
      case "Tz": th = n(1) / 100; break;
      case "TL": leading = n(1); break;
      case "Ts": rise = n(1); break;
      case "Td": tm = tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); break;
      case "TD": leading = -n(1); tm = tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); break;
      case "Tm": tm = tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; break;
      case "T*": tm = tlm = mul([1, 0, 0, 1, 0, -leading], tlm); break;
      case "Tj": { const s = st[st.length - 1]; if (isStr(s as PdfVal)) show((s as PdfStr).s); break; }
      case "'": case "\"": { tm = tlm = mul([1, 0, 0, 1, 0, -leading], tlm); const s = st[st.length - 1]; if (isStr(s as PdfVal)) show((s as PdfStr).s); break; }
      case "TJ": {
        const arr = st[st.length - 1];
        if (Array.isArray(arr)) for (const x of arr) {
          if (isStr(x)) show(x.s);
          else if (typeof x === "number") tm = mul([1, 0, 0, 1, (-x / 1000) * size * th, 0], tm);
        }
        break;
      }
      case "Do": {
        const name = st[st.length - 1];
        const xo = isName(name as PdfVal) ? doc.obj(((doc.get(res.XObject) ?? {}) as PdfDict)[(name as PdfName).n]) : undefined;
        if (xo && isDict(xo.dict) && isName(xo.dict.Subtype!) && xo.dict.Subtype.n === "Form" && depth < 8) {
          const mt = doc.get(xo.dict.Matrix);
          const fm: M = Array.isArray(mt) && mt.length === 6 ? (mt.map((x) => Number(doc.get(x))) as M) : ID;
          await runContent(doc, await doc.streamData(xo).catch(() => new Uint8Array()), xo.dict.Resources ?? resources, page, mul(fm, ctm), out, depth + 1);
        }
        break;
      }
    }
    st.length = 0;
  }
}

/** Texte positionné de toutes les pages. */
export async function readPdfItems(buf: ArrayBuffer | Uint8Array): Promise<PdfItem[]> {
  const doc = new PdfDoc(buf instanceof Uint8Array ? buf : new Uint8Array(buf));
  await doc.load();
  const pages = doc.pages();
  if (!pages.length) throw new PdfError("Aucune page lisible dans ce PDF.");
  const items: PdfItem[] = [];
  for (let p = 0; p < pages.length; p++) {
    const pg = pages[p]!;
    const c = doc.get(pg.Contents) === undefined ? [] : Array.isArray(doc.get(pg.Contents)) ? (doc.get(pg.Contents) as PdfVal[]) : [pg.Contents!];
    const parts: Uint8Array[] = [];
    for (const r of c) { const o = doc.obj(r); if (o) parts.push(await doc.streamData(o).catch(() => new Uint8Array())); }
    const data = new Uint8Array(parts.reduce((n, x) => n + x.length + 1, 0));
    let o = 0;
    for (const x of parts) (data.set(x, o), (o += x.length + 1), (data[o - 1] = 0x0a));
    await runContent(doc, data, pg.Resources, p, ID, items, 0);
  }
  if (!items.length) throw new PdfError("Ce PDF ne contient pas de texte (document scanné ou image) : Orbit ne peut pas le lire. Demande à la plateforme un export CSV ou Excel, ou un relevé PDF « texte ».");
  return items;
}

// ─────────────────────────── Lignes et colonnes ─────────────────────────

/** Regroupe le texte en lignes (même hauteur) puis en cellules (mots proches). */
export function itemsToLines(items: PdfItem[]): { page: number; y: number; cells: { x: number; x2: number; str: string }[] }[] {
  const lines: { page: number; y: number; size: number; items: PdfItem[] }[] = [];
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  for (const it of sorted) {
    const l = lines.find((L) => L.page === it.page && Math.abs(L.y - it.y) <= Math.max(2, Math.min(L.size, it.size) * 0.45));
    if (l) l.items.push(it);
    else lines.push({ page: it.page, y: it.y, size: it.size, items: [it] });
  }
  lines.sort((a, b) => a.page - b.page || b.y - a.y);
  return lines.map((l) => {
    const its = l.items.sort((a, b) => a.x - b.x);
    const cells: { x: number; x2: number; str: string }[] = [];
    for (const it of its) {
      const last = cells[cells.length - 1];
      const gap = last ? it.x - last.x2 : Infinity;
      // espace d'un mot (< ~0,6 em) : même cellule ; au-delà, nouvelle colonne
      if (last && gap < it.size * 0.6) { last.str += (gap > it.size * 0.15 && !last.str.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str; last.x2 = Math.max(last.x2, it.x + it.w); }
      else cells.push({ x: it.x, x2: it.x + it.w, str: it.str });
    }
    for (const c of cells) c.str = c.str.replace(/\s+/g, " ").trim();
    return { page: l.page, y: l.y, cells: cells.filter((c) => c.str) };
  });
}

/**
 * Tableau d'un relevé : la ligne d'en-tête (la plus riche en noms de colonnes connus) fixe les colonnes ;
 * chaque cellule des lignes suivantes va dans la colonne dont elle chevauche le plus la position.
 * Les en-têtes répétés en haut de chaque page sont retirés.
 */
export function linesToGrid(lines: ReturnType<typeof itemsToLines>, isHeader: (cells: string[]) => number): Cell[][] {
  let hi = -1, best = 1;
  lines.forEach((l, k) => { const s = isHeader(l.cells.map((c) => c.str)); if (s > best) (best = s), (hi = k); });
  if (hi < 0) return lines.map((l) => l.cells.map((c) => c.str)); // pas d'en-tête reconnu : lignes brutes, colonnes à choisir
  const head = lines[hi]!.cells;
  const signature = (cells: typeof head) => cells.map(c => c.str.toLowerCase().replace(/\s+/g," ").trim()).join("|");
  const sig = signature(head);
  const columns = (h: typeof head) => h.map((c, k) => ({ from: k ? (h[k - 1]!.x2 + c.x) / 2 : -Infinity, to: k < h.length - 1 ? (c.x2 + h[k + 1]!.x) / 2 : Infinity, c }));
  let bounds = columns(head);
  let page = lines[hi]!.page;
  // Si les marges changent entre deux pages, prendre les positions de l'en-tête
  // de cette page, et non celles de la première page.
  const repeated = new Map<number, number>();
  lines.slice(hi+1).forEach((l,k) => { if(signature(l.cells)===sig && !repeated.has(l.page)) repeated.set(l.page,hi+1+k); });
  const grid: Cell[][] = [head.map((c) => c.str)];
  for (let k=hi+1;k<lines.length;k++) {
    const l=lines[k]!;
    if (l.page!==page) {
      page=l.page;
      const header=repeated.get(page);
      if(header!==undefined){bounds=columns(lines[header]!.cells);if(k<header) continue;}
    }
    const header=repeated.get(page);
    if(header!==undefined && k<header) continue;
    if (signature(l.cells) === sig) { bounds=columns(l.cells); continue; }
    // Pieds de page explicites, jamais des opérations. Ne pas filtrer les types inconnus.
    const text=l.cells.map(c=>c.str).join(" ").trim();
    if (/^(?:page |p\. )?\d+\s*(?:\/|of|sur)\s*\d+$/i.test(text) || /^(?:document generated automatically|document généré automatiquement)\.?$/i.test(text)) continue;
    const row: string[] = head.map(() => "");
    for (const c of l.cells) {
      let col = 0, ov = -Infinity;
      bounds.forEach((b, k) => { const o = Math.min(c.x2, b.to) - Math.max(c.x, b.from); const center = (c.x + c.x2) / 2; const score = o + (center >= b.from && center < b.to ? 1e-3 : 0); if (score > ov) (ov = score), (col = k); });
      row[col] = row[col] ? `${row[col]} ${c.str}` : c.str;
    }
    grid.push(row);
  }
  return grid;
}

/** Un relevé PDF → tableau prêt pour l'import (même chemin qu'un CSV). */
export async function readPdfTable(buf: ArrayBuffer | Uint8Array, isHeader: (cells: string[]) => number): Promise<Cell[][]> {
  const lines = itemsToLines(await readPdfItems(buf));
  return withStatedZone(linesToGrid(lines, isHeader), lines.slice(0, 60).map((l) => l.cells.map((c) => c.str).join(" ")));
}

/**
 * Fuseau annoncé AU-DESSUS du tableau (Binance : « Period(UTC+2): … ») : reporté dans le titre de la colonne d'heure,
 * où les lecteurs le cherchent. Sans lui, tout le relevé était lu avec ce décalage (retraits partis après leur arrivée).
 */
export function withStatedZone(grid: Cell[][], preamble: string[]): Cell[][] {
  const zone = preamble.map((l) => /(?:period|p[ée]riode|time ?zone|fuseau)[^()]*\(?\s*(UTC\s*[+-]\s*\d{1,2}(?::\d{2})?)/i.exec(l)?.[1]).find(Boolean)?.replace(/\s/g, "");
  const i = zone && grid[0] ? grid[0].findIndex((c) => /^(time|date|heure|date et heure|date & time)$/i.test(String(c ?? "").trim())) : -1;
  if (i < 0) return grid;
  return [grid[0]!.map((c, k) => (k === i ? `${String(c).trim()} (${zone})` : c)), ...grid.slice(1)];
}
