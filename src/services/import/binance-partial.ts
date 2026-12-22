import { Dec } from "../../core/decimal/decimal";
import type { FiatCurrency, Transaction } from "../../domain/types";
import { parseDate, headerUtcOffset, shiftImportDate, detectUsDates, type Cell } from "./importer";
import { binanceAsset } from "./binance";

/**
 * Exports PARTIELS Binance « Historique des dépôts / retraits » (crypto).
 * Colonnes reconnues en français et en anglais : Date(UTC)/Heure, Coin/Jeton,
 * Amount/Montant, TXID/ID de transaction, Status/Statut, Fee/Frais.
 * Seules les opérations terminées sont gardées.
 */
export interface PartialRow {
  time: string;
  asset: string;
  amount: Dec;
  fee: Dec;
  txid: string | null;
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function parseBinanceTransfers(grid: Cell[][]): PartialRow[] {
  const head = (grid[0] ?? []).map(norm);
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const cDate = col("date", "heure", "time", "temps");
  const cCoin = col("coin", "jeton", "crypto");
  const cAmt = col("amount", "montant", "quantite");
  const cTx = col("txid", "id de transaction", "transaction id");
  const cStatus = col("status", "statut");
  const cFee = col("transactionfee", "transaction fee", "fee", "frais");
  if (cDate < 0 || cCoin < 0 || cAmt < 0) return [];
  const out: PartialRow[] = [];
  const us = detectUsDates(grid.slice(1).map(r=>r[cDate]));
  const offset = headerUtcOffset(grid[0]?.[cDate]);
  for (const r of grid.slice(1)) {
    const st = cStatus >= 0 ? norm(r[cStatus]) : "";
    if (st && !/complet|termin|reussi|success|done|valid/.test(st)) continue; // en attente, échoué…
    const raw = r[cDate];
    const time = shiftImportDate(parseDate(raw,us),raw,offset);
    const amount = Dec.tryFrom(String(r[cAmt] ?? "").replace(/\s/g, "").replace(",", "."));
    if (!time || !amount || !amount.isPos()) continue;
    out.push({
      time,
      asset: binanceAsset(String(r[cCoin] ?? "")),
      amount,
      fee: (cFee >= 0 ? Dec.tryFrom(String(r[cFee] ?? "").replace(",", ".")) : null) ?? Dec.ZERO,
      txid: cTx >= 0 && String(r[cTx] ?? "").trim() ? String(r[cTx]).trim() : null,
    });
  }
  return out;
}

/** Transaction PortfolioX correspondant à une ligne de l'export partiel. */
export function partialToTx(r: PartialRow, kind: "deposit" | "withdrawal", walletId: string, currency: FiatCurrency, batchId: string): Transaction {
  const key = r.txid ?? `${r.time}:${r.asset}:${r.amount.toString()}`;
  return {
    id: `bnbio:${batchId}:${key.slice(0, 40)}`,
    walletId,
    timestamp: r.time,
    type: kind === "deposit" ? "TRANSFER_IN" : "TRANSFER_OUT",
    asset: r.asset,
    quantity: r.amount.toString(),
    feeAsset: r.fee.isPos() ? r.asset : null,
    feeAmount: r.fee.isPos() ? r.fee.toString() : null,
    currency,
    source: "import:binance-partial",
    externalId: `binance-io:${kind}:${key}`,
    txHash: r.txid,
    status: "OK",
    notes: kind === "deposit" ? "Dépôt sur Binance (export des dépôts)" : "Retrait de Binance (export des retraits)",
    importBatchId: batchId,
  };
}

/**
 * Cette ligne est-elle déjà dans l'historique (relevé complet importé) ?
 * Même token, même quantité (frais de retrait compris ou non), à 12 h près.
 */
export function alreadyKnown(r: PartialRow, existing: readonly Transaction[]): Transaction | null {
  const t = Date.parse(r.time);
  return (
    existing.find((x) => {
      if (x.asset !== r.asset || !x.source.startsWith("import:binance") || x.source === "import:binance-partial") return false;
      if (!["TRANSFER_IN", "TRANSFER_OUT", "INTERNAL_TRANSFER", "DEPOSIT", "WITHDRAWAL"].includes(x.type)) return false;
      if (Math.abs(Date.parse(x.timestamp) - t) > 12 * 3600_000) return false;
      const q = Dec.from(x.quantity);
      const gross = q.add(x.feeAsset === x.asset && x.feeAmount ? x.feeAmount : "0");
      return [q, gross].some((v) => v.sub(r.amount).abs().lte("0.00000001") || v.sub(r.amount.add(r.fee)).abs().lte("0.00000001") || v.sub(r.amount.sub(r.fee)).abs().lte("0.00000001"));
    }) ?? null
  );
}
