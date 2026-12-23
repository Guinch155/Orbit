import { Dec } from "../core/decimal/decimal";
import { taxCsvCell } from "../core/tax/values";
import { EN_TAX } from "./tax-lang-en";

/** Langue des documents fiscaux : celle d'Orbit (réglage `lang`). Le français est le texte source. */
export type DocLang = "fr" | "en";
type Tag = (s: TemplateStringsArray | string, ...v: unknown[]) => string;

/** Textes d'un document anglais restés sans traduction (contrôle dans les tests). */
export const missingTaxText = new Set<string>();

/**
 * Textes et formats d'un document fiscal dans une langue.
 * `t` : phrase (clé = texte français, valeurs en {0}, {1}…) ; `th` : HTML, traduit morceau par
 * morceau entre les balises. `translate` : traducteur de l'interface, pour les notes composées.
 */
export function taxDoc(lang: DocLang, translate: (s: string) => string = (s) => s) {
  const en = lang === "en";
  const loc = en ? "en-US" : "fr-FR";
  const fill = (s: string, v: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i: string) => String(v[Number(i)] ?? ""));
  const lookup = (key: string, v: unknown[]) => {
    const hit = EN_TAX[key];
    if (hit !== undefined) return fill(hit, v);
    if (!v.length) { const other = translate(key); if (other !== key) return other; }
    if (/[A-Za-zÀ-ÿ]{2}/.test(key.replace(/\{\d+\}/g, ""))) missingTaxText.add(key);
    return fill(key, v);
  };
  const t: Tag = (s, ...v) => {
    if (typeof s === "string") return en && s ? lookup(s, []) : s;
    if (!en) return s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ""), "");
    return lookup(s.reduce((a, x, i) => a + x + (i < v.length ? `{${i}}` : ""), ""), v);
  };
  const th: Tag = (s, ...v) => {
    const parts = typeof s === "string" ? [s] : s;
    if (!en) return parts.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ""), "");
    const whole = parts.reduce((a, x, i) => a + x + (i < v.length ? `\u0001${i}\u0001` : ""), "");
    return whole.split(/(<[^>]*>|\n)/).map((seg, i) => {
      const put = (x: string) => x.replace(/\u0001(\d+)\u0001/g, (_, n: string) => String(v[Number(n)] ?? ""));
      if (i % 2) return put(seg);
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(seg)!;
      const vals: unknown[] = [];
      const key = m[2]!.replace(/\u0001(\d+)\u0001/g, (_, n: string) => `{${vals.push(v[Number(n)]) - 1}}`);
      return /[A-Za-zÀ-ÿ]{2}/.test(key.replace(/\{\d+\}/g, "")) ? m[1] + lookup(key, vals) + m[3] : put(seg);
    }).join("");
  };
  /** virgule décimale en français, point en anglais */
  const dec = (s: string) => (en ? s : s.replace(".", ","));
  const n2 = (d: Dec | null | undefined) => (d ? dec(d.toFixed(2)) : "");
  /** quantité signée lisible : 2 décimales au-delà de 1, sinon les chiffres utiles (0,00053 BTC, pas « 0,00 ») */
  const signedQty = (d: Dec) => (d.isNeg() ? "-" : "+") + dec(d.abs().cmp(Dec.ONE) >= 0 ? d.abs().toFixed(2) : d.abs().toString());
  const nq = (d: Dec | string | null | undefined) => (d === null || d === undefined || d === "" ? "" : dec(Dec.from(d).toString()));
  // en anglais, mois en lettres : « 4/1 » serait lu 4 janvier par un comptable français
  const usDate = { month: "short", day: "numeric", year: "numeric" } as const;
  const day = (iso: string) => new Date(iso).toLocaleString(loc, { timeZone: "Europe/Paris", ...(en ? { ...usDate, hour: "numeric", minute: "2-digit", second: "2-digit" } as const : {}) }).replace(/\u202f/g, en ? " " : "\u202f");
  const shortDay = (iso: string) => new Date(iso).toLocaleDateString(loc, { timeZone: "Europe/Paris", ...(en ? usDate : {}) });
  /** Quantité lisible : au plus 6 chiffres significatifs, sans zéros inutiles (ex. 0,086300 → 0,0863). */
  const nice = (d: Dec | string | null | undefined) => {
    if (d === null || d === undefined || d === "") return "";
    const x = Number(Dec.from(d).toString());
    const r = Math.abs(x) >= 1000 ? x.toFixed(2) : x.toPrecision(6);
    return Number(r).toLocaleString(loc, { maximumFractionDigits: 6 }).replace(/\u202f/g, " ");
  };
  /** Montant en euros des textes : « 1 234,50 € » ou « €1,234.50 » */
  const eur = (d: Dec | null | undefined) => {
    if (!d) return "—";
    const [i, f] = d.abs().toFixed(2).split(".") as [string, string];
    const sign = d.toFixed(2).startsWith("-") ? "-" : "";
    return en ? `${sign}€${i.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${f}` : `${sign}${i.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${f} €`;
  };
  /** Lignes d'un CSV : « ; » en français, « , » en anglais (ouverture directe dans Excel). */
  const csvRows = (rows: (string | number)[][]) => rows.map((r) => r.map(taxCsvCell).join(en ? "," : ";")).join("\r\n");
  /** avec BOM : accents lisibles dans Excel */
  const csv = (rows: (string | number)[][]) => "\uFEFF" + csvRows(rows);
  return { lang, loc, t, th, dec, n2, signedQty, nq, day, shortDay, nice, eur, csvRows, csv };
}
