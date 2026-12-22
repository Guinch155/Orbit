import { Dec } from "../decimal/decimal";
import { isFiat, type Transaction } from "../../domain/types";

/** Jour civil fiscal à Paris, indépendamment du fuseau de l'appareil. */
const parisDayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOfHour = new Map<number, string>();
/** Mémorisé par heure (le décalage de Paris ne change qu'à l'heure pile) : des dizaines de milliers de cours à dater. */
export const taxDay = (iso: string | number) => {
  const ms = typeof iso === "number" ? iso : Date.parse(iso), h = Math.floor(ms / 3600_000);
  let d = dayOfHour.get(h);
  if (d === undefined) { if (dayOfHour.size > 50_000) dayOfHour.clear(); dayOfHour.set(h, (d = parisDayFormat.format(new Date(ms)))); }
  return d;
};
export type TaxPrice = (asset: string, iso: string) => Dec | null;

/** Pas de mélange de devises ni de substitution d'un stablecoin au cours de change. */
export function taxEur(value: string | null | undefined, currency: string, iso: string, price: TaxPrice): Dec | null {
  const d = value == null || value === "" ? null : Dec.tryFrom(value);
  if (!d) return null;
  if (currency === "EUR" || d.isZero()) return d;
  const rate = price(currency.toLowerCase(), iso);
  return rate?.isPos() ? d.mul(rate) : null;
}

export function taxFee(t: Transaction, price: TaxPrice): Dec | null {
  if (!t.feeAmount && !t.feeValue) return Dec.ZERO;
  if (isFiat(t.feeAsset)) return taxEur(t.feeAmount, t.feeAsset.toUpperCase(), t.timestamp, price);
  if (t.feeValue != null) return taxEur(t.feeValue, t.currency, t.timestamp, price);
  const q = Dec.tryFrom(t.feeAmount ?? "");
  if (q?.isZero()) return Dec.ZERO;
  const p = t.feeAsset ? price(t.feeAsset, t.timestamp) : null;
  return q && p?.isPos() ? q.mul(p) : null;
}

/** Protège les formules CSV ; les nombres signés strictement numériques restent des nombres. */
export function taxCsvCell(value: string | number): string {
  const s = String(value);
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(s) && !/^[+-]?\d+(?:[.,]\d+)?$/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
}
