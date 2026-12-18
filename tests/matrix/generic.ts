/**
 * Banc d'essai « n'importe quel fichier » : des opérations de référence (INVENTÉES) écrites dans des
 * centaines de variantes de format, relues par l'import générique d'Orbit et comparées une à une.
 */
import { Dec } from "../../src/core/decimal/decimal";
import { buildPreview, detectFileCurrency, findHeaderRow, parseCsv, suggestMapping, transactionsToImport } from "../../src/services/import/importer";

export type Op = { at: string; type: "BUY" | "SELL" | "STAKING_REWARD" | "DEPOSIT" | "WITHDRAWAL"; sym: string; qty: string; price?: string; total?: string; fee?: string };

export const OPS: Op[] = [
  { at: "2024-03-05T10:15:00Z", type: "BUY", sym: "BTC", qty: "0.0125", price: "58123.45", total: "726.54", fee: "1.5" },
  { at: "2024-04-11T08:00:00Z", type: "SELL", sym: "ETH", qty: "0.5", price: "3210.7", total: "1605.35", fee: "0.8" },
  { at: "2024-07-14T23:59:00Z", type: "STAKING_REWARD", sym: "ATOM", qty: "0.123456" },
  { at: "2024-12-25T06:30:00Z", type: "BUY", sym: "SOL", qty: "1234.5678", price: "0.98", total: "1209.86" },
  { at: "2025-01-31T12:00:00Z", type: "DEPOSIT", sym: "USDC", qty: "1000" },
  { at: "2025-02-03T17:45:00Z", type: "WITHDRAWAL", sym: "ETH", qty: "0.00001" },
  { at: "2025-11-09T09:05:00Z", type: "BUY", sym: "ATOM", qty: "25", price: "4.1234", total: "103.09", fee: "0.1" },
];

export type Dialect = {
  sep: "," | ";" | "\t"; dec: "." | ","; thousands: "" | " " | "\u202f" | "." | ","; date: "iso" | "isoT" | "isoZ" | "fr" | "frdot" | "us" | "en" | "enUS" | "epochMs" | "epochS";
  quote: "none" | "all" | "needed"; bom: boolean; crlf: boolean; title: number; cur: "" | "€suffix" | "€prefix" | "EUR"; lang: "fr" | "en"; sci: boolean; blankCols: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(iso: string, f: Dialect["date"]): string {
  const d = new Date(iso);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, D = d.getUTCDate(), h = d.getUTCHours(), m = d.getUTCMinutes();
  switch (f) {
    case "iso": return `${Y}-${pad(M)}-${pad(D)} ${pad(h)}:${pad(m)}:00`;
    case "isoT": return `${Y}-${pad(M)}-${pad(D)}T${pad(h)}:${pad(m)}:00`;
    case "isoZ": return `${Y}-${pad(M)}-${pad(D)}T${pad(h)}:${pad(m)}:00.000Z`;
    case "fr": return `${pad(D)}/${pad(M)}/${Y} ${pad(h)}:${pad(m)}`;
    case "frdot": return `${pad(D)}.${pad(M)}.${Y} ${pad(h)}:${pad(m)}`;
    case "us": return `${pad(M)}/${pad(D)}/${Y} ${pad(h)}:${pad(m)}`;
    case "en": return `${D} ${MON[M - 1]} ${Y} ${pad(h)}:${pad(m)}`;
    case "enUS": { const ap = h >= 12 ? "PM" : "AM"; const h12 = h % 12 || 12; return `${MON[M - 1]} ${D}, ${Y} ${h12}:${pad(m)} ${ap}`; }
    case "epochMs": return String(d.getTime());
    case "epochS": return String(Math.floor(d.getTime() / 1000));
  }
}

export function fmtNum(v: string, d: Dialect, money = false): string {
  let s: string;
  if (d.sci && !money && Dec.from(v).lt("0.001") && Dec.from(v).isPos()) s = Number(v).toExponential().toUpperCase(); // 1E-5
  else {
    const [i, f] = v.split(".");
    const grouped = d.thousands ? i!.replace(/\B(?=(\d{3})+(?!\d))/g, d.thousands) : i!;
    s = f ? `${grouped}${d.dec}${f}` : grouped;
  }
  if (money) s = d.cur === "€suffix" ? `${s} €` : d.cur === "€prefix" ? `€${s}` : d.cur === "EUR" ? `${s} EUR` : s;
  return s;
}

const TYPE_WORD: Record<Dialect["lang"], Record<Op["type"], string>> = {
  fr: { BUY: "Achat", SELL: "Vente", STAKING_REWARD: "Récompense de staking", DEPOSIT: "Dépôt", WITHDRAWAL: "Retrait" },
  en: { BUY: "Buy", SELL: "Sell", STAKING_REWARD: "Staking Reward", DEPOSIT: "Deposit", WITHDRAWAL: "Withdrawal" },
};
const HEAD: Record<Dialect["lang"], string[]> = {
  fr: ["Date", "Type", "Actif", "Quantité", "Prix unitaire", "Montant", "Frais"],
  en: ["Date", "Type", "Asset", "Quantity", "Price", "Total", "Fee"],
};

export function render(d: Dialect, ops = OPS): string {
  // un vrai fichier met toujours entre guillemets une cellule qui contient le séparateur
  const q = (c: string) => d.quote === "all" || c.includes(d.sep) || c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c;
  const lines: string[][] = [];
  for (let i = 0; i < d.title; i++) lines.push([i === 0 ? "Mon export de transactions" : `Généré le 01/01/2026`]);
  const head = [...HEAD[d.lang]];
  if (d.blankCols) head.push("", "");
  lines.push(head);
  for (const o of ops) {
    const row = [fmtDate(o.at, d.date), TYPE_WORD[d.lang][o.type], o.sym, fmtNum(o.qty, d), o.price ? fmtNum(o.price, d, true) : "", o.total ? fmtNum(o.total, d, true) : "", o.fee ? fmtNum(o.fee, d, true) : ""];
    if (d.blankCols) row.push("", "");
    lines.push(row);
  }
  const nl = d.crlf ? "\r\n" : "\n";
  return (d.bom ? "\uFEFF" : "") + lines.map((r) => r.map(q).join(d.sep)).join(nl) + nl;
}

const EXPECT_TYPE: Record<Op["type"], string[]> = { BUY: ["BUY"], SELL: ["SELL"], STAKING_REWARD: ["STAKING_REWARD"], DEPOSIT: ["DEPOSIT", "TRANSFER_IN"], WITHDRAWAL: ["WITHDRAWAL", "TRANSFER_OUT"] };

/** Relit un fichier comme l'écran d'import (en-tête, colonnes, devise) ; renvoie les écarts trouvés. */
export function check(text: string, ops = OPS): string[] {
  const g = parseCsv(text);
  const h = findHeaderRow(g);
  const { mapping } = suggestMapping(g[h] ?? []);
  if (mapping.date === undefined || mapping.asset === undefined || mapping.quantity === undefined) return [`colonnes non reconnues : ${JSON.stringify(mapping)} (en-tête ligne ${h + 1} : ${JSON.stringify(g[h])})`];
  const p = buildPreview(g, mapping, { currency: detectFileCurrency(g[h] ?? [], g.slice(h + 1)), defaultType: "BUY", defaultWalletId: null }, h);
  const txs = transactionsToImport(p, true);
  const errs: string[] = [];
  for (const r of p.rows) if (r.errors.length) errs.push(`ligne ${r.line} : ${r.errors.join(" ; ")}`);
  if (txs.length !== ops.length) errs.push(`${txs.length} opérations lues au lieu de ${ops.length}`);
  ops.forEach((o, i) => {
    const t = txs[i];
    if (!t) return;
    const w = (m: string) => errs.push(`op ${i + 1} (${o.type} ${o.sym}) : ${m}`);
    if (!EXPECT_TYPE[o.type].includes(t.type)) w(`type ${t.type}`);
    if (t.asset !== o.sym.toLowerCase()) w(`actif ${t.asset}`);
    if (!Dec.from(t.quantity).eq(o.qty)) w(`quantité ${t.quantity} ≠ ${o.qty}`);
    if (t.timestamp.slice(0, 16) !== new Date(o.at).toISOString().slice(0, 16)) w(`date ${t.timestamp} ≠ ${o.at}`);
    if (o.total && !(t.fiatValue && Dec.from(t.fiatValue).eq(o.total))) w(`montant ${t.fiatValue} ≠ ${o.total}`);
    if (o.fee && !(t.feeAmount && Dec.from(t.feeAmount).eq(o.fee))) w(`frais ${t.feeAmount} ≠ ${o.fee}`);
  });
  return errs;
}

/** Combinaisons valides (un fichier réel n'utilise jamais le même signe pour les milliers et les décimales). */
export function* dialects(): Generator<Dialect> {
  const seps = [",", ";", "\t"] as const, decs = [".", ","] as const;
  const ths = ["", " ", "\u202f", ".", ","] as const;
  const dates = ["iso", "isoT", "isoZ", "fr", "frdot", "us", "en", "enUS", "epochMs", "epochS"] as const;
  let k = 0;
  for (const sep of seps) for (const dec of decs) for (const thousands of ths) for (const date of dates) {
    if (thousands === dec) continue;
    if (thousands === "," && dec === ",") continue;
    k++;
    yield {
      sep, dec, thousands, date,
      quote: (["none", "all", "needed"] as const)[k % 3]!, bom: k % 4 === 0, crlf: k % 2 === 0, title: k % 5 === 0 ? 2 : 0,
      cur: (["", "€suffix", "€prefix", "EUR"] as const)[k % 4]!, lang: k % 2 ? "fr" : "en", sci: k % 7 === 0, blankCols: k % 6 === 0,
    };
  }
}
