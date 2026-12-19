/**
 * Générateur PDF minimal, sans dépendance : A4, polices standard Helvetica
 * (normale et grasse) en encodage WinAnsi — accents français, «», €, ’, …
 * Titres, paragraphes avec retour à la ligne, encadrés, tableaux paginés
 * (en-tête répété), numéros de page.
 */

const W = 595.28, H = 841.89, M = 48;
// Largeurs Helvetica (1/1000 em) des caractères courants ; défaut 556
const WIDTHS: Record<string, number> = { " ": 278, "!": 278, '"': 355, "'": 191, "(": 333, ")": 333, ",": 278, "-": 333, ".": 278, "/": 278, ":": 278, ";": 278, "%": 889, "€": 556, "«": 556, "»": 556, "·": 278, "i": 222, "j": 222, "l": 222, "f": 278, "t": 278, "r": 333, "m": 833, "w": 722, "I": 278, "J": 500, "M": 833, "W": 944, "s": 500, "c": 500, "k": 500, "v": 500, "x": 500, "y": 500, "z": 500 };
const BOLD_EXTRA = 1.06;
const cw = (ch: string) => WIDTHS[ch] ?? (/[A-ZÀ-Ý]/.test(ch) ? 667 : 556);
export const textWidth = (s: string, size: number, bold = false) => [...s].reduce((a, c) => a + cw(c), 0) * size / 1000 * (bold ? BOLD_EXTRA : 1);

/** Unicode → octets WinAnsi (CP1252) ; caractères absents remplacés proprement. */
const CP1252: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99, "œ": 0x9c, "Œ": 0x8c };
function encode(s: string): string {
  let out = "";
  for (const ch of s.replace(/[\u202f\u00a0\u2009]/g, " ").replace(/[\u2212]/g, "-").replace(/→/g, "->").replace(/[✓✔]/g, "oui").replace(/[⬇📎ⓘ⚠]/g, "")) {
    const code = ch.codePointAt(0)!;
    const b = CP1252[ch] ?? (code < 256 ? code : 63);
    const c = String.fromCharCode(b);
    out += c === "(" || c === ")" || c === "\\" ? "\\" + c : c;
  }
  return out;
}

type Color = [number, number, number];
const hex = (h: string): Color => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export interface Column { title: string; width: number; align?: "left" | "right" }

export class PdfDoc {
  private pages: string[] = [];
  private cur = "";
  y = M;
  constructor(private footer: string) { this.newPage(); }

  newPage() {
    if (this.cur) this.pages.push(this.cur);
    this.cur = "";
    this.y = M;
  }
  /** Saute à la page suivante si la hauteur demandée ne tient plus. */
  ensure(h: number) { if (this.y + h > H - M - 18) this.newPage(); }

  private op(s: string) { this.cur += s + "\n"; }
  private fill(c: Color) { this.op(`${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)} rg`); }
  text(x: number, y: number, s: string, size = 10, bold = false, color: Color = [0.1, 0.1, 0.12]) {
    this.fill(color);
    this.op(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${(H - y).toFixed(2)} Td (${encode(s)}) Tj ET`);
  }
  rect(x: number, y: number, w: number, h: number, color: Color) {
    this.fill(color);
    this.op(`${x.toFixed(2)} ${(H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
  line(x1: number, y1: number, x2: number, y2: number, color: Color = [0.82, 0.82, 0.86], width = 0.6) {
    this.op(`${color.map((c) => c.toFixed(3)).join(" ")} RG ${width} w ${x1.toFixed(2)} ${(H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(H - y2).toFixed(2)} l S`);
  }

  /** Coupe un texte en lignes qui tiennent dans la largeur donnée. */
  wrap(s: string, width: number, size: number, bold = false): string[] {
    const out: string[] = [];
    for (const para of s.split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (textWidth(t, size, bold) > width && line) { out.push(line); line = word; } else line = t;
      }
      out.push(line);
    }
    return out;
  }

  h1(s: string) { this.ensure(40); this.text(M, this.y + 22, s, 20, true, hex("#2b2160")); this.y += 34; }
  h2(s: string) {
    // un titre n'est jamais seul en bas de page : il garde au moins quelques lignes de son texte
    this.ensure(110);
    this.y += 10;
    this.text(M, this.y + 14, s, 14, true, hex("#3b2f8f"));
    this.line(M, this.y + 20, W - M, this.y + 20, hex("#b9b2e6"), 1);
    this.y += 30;
  }
  p(s: string, opts: { size?: number; bold?: boolean; color?: string; indent?: number } = {}) {
    const size = opts.size ?? 10, lh = size * 1.42, x = M + (opts.indent ?? 0);
    for (const l of this.wrap(s, W - M - x, size, opts.bold)) {
      this.ensure(lh);
      this.text(x, this.y + size, l, size, opts.bold, opts.color ? hex(opts.color) : undefined);
      this.y += lh;
    }
    this.y += 4;
  }
  /** Encadré coloré (résumé, point important). */
  box(title: string, lines: string[], color = "#f1effc", accent = "#5b4bd6") {
    const size = 10.5, lh = size * 1.45;
    const wrapped = lines.flatMap((l) => this.wrap(l, W - 2 * M - 30, size).map((x, i) => (i === 0 ? x : "   " + x)));
    const h = 26 + wrapped.length * lh + 10;
    this.ensure(Math.min(h, 300));
    this.rect(M, this.y, W - 2 * M, h, hex(color));
    this.rect(M, this.y, 4, h, hex(accent));
    this.text(M + 16, this.y + 18, title, 12, true, hex(accent));
    let yy = this.y + 26;
    for (const l of wrapped) { this.text(M + 16, yy + size, l, size); yy += lh; }
    this.y += h + 12;
  }
  /** Tableau paginé : en-tête répété à chaque page, lignes alternées. */
  table(cols: Column[], rows: string[][], opts: { totalRow?: string[] } = {}) {
    const size = 8.6, rh = 15, total = cols.reduce((a, c) => a + c.width, 0), scale = (W - 2 * M) / total;
    const widths = cols.map((c) => c.width * scale);
    const header = () => {
      this.rect(M, this.y, W - 2 * M, rh + 2, hex("#3b2f8f"));
      let x = M;
      cols.forEach((c, i) => { this.cell(c.title, x, widths[i]!, c.align, size, true, [1, 1, 1]); x += widths[i]!; });
      this.y += rh + 2;
    };
    this.ensure(rh * 3);
    header();
    rows.forEach((r, k) => {
      if (this.y + rh > H - M - 18) { this.newPage(); header(); }
      if (k % 2) this.rect(M, this.y, W - 2 * M, rh, hex("#f5f5f9"));
      let x = M;
      r.forEach((v, i) => { this.cell(v, x, widths[i]!, cols[i]!.align, size, false); x += widths[i]!; });
      this.y += rh;
    });
    if (opts.totalRow) {
      this.ensure(rh + 2);
      this.line(M, this.y, W - M, this.y, hex("#3b2f8f"), 1);
      let x = M;
      opts.totalRow.forEach((v, i) => { this.cell(v, x, widths[i]!, cols[i]!.align, size, true); x += widths[i]!; });
      this.y += rh;
    }
    this.y += 10;
  }
  private cell(v: string, x: number, w: number, align: "left" | "right" | undefined, size: number, bold: boolean, color?: Color) {
    let s = v;
    while (s.length > 1 && textWidth(s, size, bold) > w - 8) s = s.slice(0, -2) + "…";
    const tx = align === "right" ? x + w - 4 - textWidth(s, size, bold) : x + 4;
    this.text(tx, this.y + size + 2.5, s, size, bold, color);
  }

  /** Assemble le fichier PDF (objets, table de références, numéros de page). */
  render(): Uint8Array {
    this.pages.push(this.cur);
    this.cur = "";
    const n = this.pages.length;
    const objs: string[] = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    const kids: string[] = [];
    this.pages.forEach((content, i) => {
      const pageObj = 5 + i * 2, contentObj = 6 + i * 2;
      const foot = `BT /F1 8 Tf 0.45 0.45 0.5 rg ${M} 26 Td (${encode(this.footer)}) Tj ET\nBT /F1 8 Tf 0.45 0.45 0.5 rg ${(W - M - 40).toFixed(2)} 26 Td (${encode(`Page ${i + 1} / ${n}`)}) Tj ET\n`;
      const stream = content + foot;
      objs[pageObj] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj} 0 R >>`;
      objs[contentObj] = `<< /Length ${latin1Length(stream)} >>\nstream\n${stream}\nendstream`;
      kids.push(`${pageObj} 0 R`);
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${n} >>`;
    let out = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
    const offsets: number[] = [];
    for (let i = 1; i < objs.length; i++) {
      offsets[i] = latin1Length(out);
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = latin1Length(out);
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
const latin1Length = (s: string) => s.length; // chaque caractère est déjà un octet (WinAnsi)
