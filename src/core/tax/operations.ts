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

export type TaxAccount = { status: "unknown" | "foreign" | "other"; opened: string; closed: string };
export function validTaxAccount(a: TaxAccount): boolean {
  const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number(d.slice(0, 4)) >= 1900 &&
    !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  return ["unknown", "foreign", "other"].includes(a.status) &&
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
