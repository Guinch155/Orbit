import { isFiat, type Transaction } from "../../domain/types";
import { parseTaxPortfolioValue } from "./france";

export type TaxKind = "payment" | "gift_received" | "gift_sent";
export type TaxOperation = { kind: TaxKind; valueEur: string | null };
export const TAX_LABELS: Record<TaxKind, string> = {
  payment: "Paiement en crypto", gift_received: "Don reçu", gift_sent: "Don fait",
};
export function taxKinds(t: Pick<Transaction, "type" | "counterWalletId" | "asset" | "source">): TaxKind[] {
  if (t.counterWalletId || isFiat(t.asset) || t.source === "dydx:pnl" || t.source.startsWith("perp:")) return [];
  return t.type === "TRANSFER_OUT" || t.type === "WITHDRAWAL" ? ["payment", "gift_sent"]
    : t.type === "TRANSFER_IN" || t.type === "DEPOSIT" ? ["gift_received"] : [];
}
export function readTaxOperation(raw?: string): TaxOperation | null {
  try {
    const o = JSON.parse(raw || "null");
    if (!o || !Object.hasOwn(TAX_LABELS, o.kind)) return null;
    return { kind: o.kind, valueEur: typeof o.valueEur === "string" ? parseTaxPortfolioValue(o.valueEur)?.toString() ?? null : null };
  } catch { return null; }
}

export type TaxAccount = { status: "unknown" | "foreign" | "other"; opened: string; closed: string; /** numéro de compte ou e-mail d'ouverture, demandé par le 3916-bis (reste sur l'appareil et dans les sauvegardes) */ ref?: string };
export function validTaxAccount(a: TaxAccount): boolean {
  const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number(d.slice(0, 4)) >= 1900 &&
    !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  return ["unknown", "foreign", "other"].includes(a.status) && (a.ref === undefined || (typeof a.ref === "string" && a.ref.length <= 160)) &&
    (!a.opened || validDate(a.opened)) && (!a.closed || validDate(a.closed)) &&
    (!a.closed || !a.opened || a.closed >= a.opened);
}
export function readTaxAccount(raw?: string): TaxAccount {
  try { const a = JSON.parse(raw || "null"); if (a && typeof a.opened === "string" && typeof a.closed === "string" && validTaxAccount(a)) return a; } catch { /* ancienne sauvegarde */ }
  return { status: "unknown", opened: "", closed: "" };
}
export function taxAccountInYear(a: TaxAccount, year: number): boolean {
  return (!a.opened || a.opened <= `${year}-12-31`) && (!a.closed || a.closed >= `${year}-01-01`);
}

/**
 * Prix introuvable (token mort, trop ancien) : la réponse de l'utilisateur, jamais une supposition d'Orbit.
 *  - `tax_price:<token>` : { kind: "last" } dernier cours connu avant la vente ; { kind: "zero" } ne valait plus rien ;
 *    `tax_price:<token>|<vente>` : { kind: "value", price } prix d'une unité en euros ce jour-là.
 *  - `tax_estimate:<opération>` : "zero" (achat compté 0 €) ou "market" (vente au cours du jour du token vendu).
 */
export type TaxPriceAnswer = { kind: "last" } | { kind: "zero" } | { kind: "value"; price: string };
export function readTaxPrice(raw?: string): TaxPriceAnswer | null {
  try {
    const o = JSON.parse(raw || "null");
    if (o?.kind === "last" || o?.kind === "zero") return { kind: o.kind };
    const price = o?.kind === "value" && typeof o.price === "string" ? parseTaxPortfolioValue(o.price) : null;
    return price ? { kind: "value", price: price.toString() } : null;
  } catch { return null; }
}
/** Estimation retenue pour le dossier : ce qui a été estimé, comment, et la clé du réglage pour l'annuler. */
export type TaxEstimate = { key: string; date: string; asset: string; how: "last" | "zero" | "value" | "purchase-zero" | "sale-market"; price: string | null; priceDate: string | null };
export const TAX_ESTIMATE_LABELS: Record<TaxEstimate["how"], string> = {
  last: "dernier cours connu", zero: "ne valait plus rien", value: "prix saisi",
  "purchase-zero": "prix d'achat inconnu, compté 0 €", "sale-market": "prix de vente inconnu, estimé au cours du jour",
};
