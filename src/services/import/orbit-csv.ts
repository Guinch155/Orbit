import { FIAT_CURRENCIES, TX_TYPES, type Transaction, type TxType } from "../../domain/types";
import type { Cell } from "./importer";

export type CsvLang = "fr" | "en";
const MARKER = "Orbit JSON v1";
const HEADS = {
  fr: ["Date", "Type", "Actif", "Quantité", "Prix unitaire", "Valeur", "Variation du coût", "Résultat réalisé", "Valeur à réception", "Devise des frais", "Frais", "ID wallet", "Actif reçu", "Quantité reçue", "Hash", "Statut", "Notes", "Symbole", "Symbole reçu", "Wallet", "Wallet destinataire", "Devise", MARKER],
  en: ["Date", "Type", "Asset", "Quantity", "Unit price", "Value", "Cost basis delta", "Realized P&L", "Value at receipt", "Fee asset", "Fee amount", "Wallet ID", "Received asset", "Received quantity", "Hash", "Status", "Notes", "Symbol", "Received symbol", "Wallet", "Destination wallet", "Currency", MARKER],
};
const TYPES: Record<TxType, [string, string]> = {
  BUY: ["Achat", "Buy"], SELL: ["Vente", "Sell"], SWAP: ["Échange", "Swap"],
  TRANSFER_IN: ["Réception", "Incoming transfer"], TRANSFER_OUT: ["Envoi", "Outgoing transfer"],
  INTERNAL_TRANSFER: ["Transfert interne", "Internal transfer"], STAKING_REWARD: ["Récompense de staking", "Staking reward"],
  AIRDROP: ["Airdrop", "Airdrop"], FEE: ["Frais", "Fee"], DEPOSIT: ["Dépôt", "Deposit"],
  WITHDRAWAL: ["Retrait", "Withdrawal"], DELEGATE: ["Délégation", "Delegation"],
  UNDELEGATE: ["Annulation de délégation", "Undelegation"], REDELEGATE: ["Redélégation", "Redelegation"], OTHER: ["Autre", "Other"],
};
type Effect = { costBasisDelta?: unknown; realizedPnl?: unknown; valueAtReceipt?: unknown };

export function writeOrbitCsv(txs: Transaction[], lang: CsvLang, names: ReadonlyMap<string, string>, symbols: ReadonlyMap<string, string>, effects: ReadonlyMap<string, Effect>): string {
  const sep = lang === "fr" ? ";" : ",";
  const num = (v: unknown) => v == null ? "" : String(v).replace(".", lang === "fr" ? "," : ".");
  // Excel interprète aussi une formule entre guillemets. Les champs texte restent du texte,
  // et la colonne JSON conserve l'original exact, y compris les apostrophes.
  const safe = (v: unknown) => { const s = String(v ?? ""); return /^[\s]*[=+@-]|^[\t\r\n]/.test(s) ? "'" + s : s; };
  const enc = (v: string) => /[",;\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  const lines = [HEADS[lang].join(sep)];
  for (const t of txs) {
    const e = effects.get(t.id);
    lines.push([
      t.timestamp, TYPES[t.type][lang === "fr" ? 0 : 1], safe(t.asset), num(t.quantity), num(t.priceAtTransaction), num(t.fiatValue),
      num(e?.costBasisDelta), num(e?.realizedPnl), num(e?.valueAtReceipt), safe(t.feeAsset), num(t.feeAmount),
      safe(t.walletId), safe(t.counterAsset), num(t.counterQuantity), safe(t.txHash),
      t.status === "OK" ? "OK" : lang === "fr" ? "À vérifier" : "Needs review",
      safe(t.notes), safe(symbols.get(t.asset) ?? t.asset), safe(t.counterAsset ? symbols.get(t.counterAsset) ?? t.counterAsset : ""),
      safe(t.walletId ? names.get(t.walletId) : ""), safe(t.counterWalletId ? names.get(t.counterWalletId) : ""), t.currency,
      JSON.stringify(t),
    ].map(enc).join(sep));
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function isOrbitCsv(grid: Cell[][]): boolean {
  return !!grid[0]?.includes(MARKER);
}

/** Lecture de la colonne exacte, indépendante des décimales/date d'Excel et de la langue.
 * Les colonnes lisibles sont informatives : ce fichier n'est pas un formulaire de modification.
 * Valide toutes les lignes avant toute écriture. */
export function readOrbitCsv(grid: Cell[][]): Transaction[] {
  const col = grid[0]?.indexOf(MARKER) ?? -1;
  if (col < 0) throw new Error("CSV Orbit invalide.");
  const out: Transaction[] = [];
  const decimal = (x: unknown) => typeof x === "string" && /^-?\d+(?:\.\d+)?$/.test(x);
  const optionalStrings = ["walletId", "counterWalletId", "counterAsset", "feeAsset", "txHash", "externalId", "reviewReason", "notes", "importBatchId"] as const;
  const optionalNumbers = ["priceAtTransaction", "fiatValue", "counterQuantity", "feeAmount", "feeValue", "costBasisOverride", "investedOverride"] as const;
  for (let i = 1; i < grid.length; i++) {
    const row = grid[i]!;
    if (row.every(c => c == null || c === "")) continue;
    try {
      if (row.length !== grid[0]!.length || typeof row[col] !== "string") throw new Error();
      const t = JSON.parse(row[col] as string) as Transaction;
      if (!t || ![t.id, t.asset, t.source, t.timestamp].every(v => typeof v === "string" && v.length)
        || !Number.isFinite(Date.parse(t.timestamp)) || !TX_TYPES.includes(t.type) || !FIAT_CURRENCIES.includes(t.currency)
        || !decimal(t.quantity) || t.quantity.startsWith("-") || !["OK", "NEEDS_REVIEW"].includes(t.status)
        || optionalStrings.some(k => t[k] != null && typeof t[k] !== "string")
        || optionalNumbers.some(k => t[k] != null && !decimal(t[k]))
        || (t.feeKind != null && !["TRADING","NETWORK","IBC","GAS","OTHER"].includes(t.feeKind))
        || (t.excluded != null && typeof t.excluded !== "boolean")) throw new Error();
      out.push(t);
    } catch { throw new Error("CSV Orbit invalide : ligne " + (i + 1)); }
  }
  return out;
}
