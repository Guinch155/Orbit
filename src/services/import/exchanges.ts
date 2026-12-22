import { Dec } from "../../core/decimal/decimal";
import type { FiatCurrency, Transaction } from "../../domain/types";
import { detectDecimalSeparator, fileReaders, parseNumber, type Cell } from "./importer";
import { binanceAsset } from "./binance";

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const FIAT = /^(EUR|USD|CHF|GBP)$/;

// ─────────────────────────────── SwissBorg ───────────────────────────────

/** Ligne d'en-tête du relevé SwissBorg (précédée d'un bloc nom / adresse / période). */
export function detectSwissborg(grid: Cell[][]): number | null {
  for (let i = 0; i < Math.min(40, grid.length); i++) {
    const h = (grid[i] ?? []).map(norm);
    if (h.includes("time in utc") && h.includes("type") && h.includes("currency") && h.includes("gross amount") && h.includes("net amount")) return i;
  }
  return null;
}

/**
 * Relevé SwissBorg :
 *  - Deposit EUR (frais retenus) puis Sell EUR + Buy X au même instant → ACHAT de X,
 *    au prix en euros dépensés, frais de dépôt compris (ce qui est sorti de ta banque)
 *  - Sell X + Buy Y (cryptos) au même instant → SWAP
 *  - Sell X + Buy EUR → VENTE
 *  - Withdrawal / Deposit de crypto → envoi / réception (rapprochés ensuite de tes wallets)
 */
export function parseSwissborg(grid: Cell[][], opts: { walletId: string; currency: FiatCurrency; batchId: string }) {
  const hr = detectSwissborg(grid);
  if (hr === null) return null;
  const h = (grid[hr] ?? []).map(norm);
  const col = (name: string) => h.indexOf(name);
  const C = { t: col("time in utc"), type: col("type"), cur: col("currency"), gross: col("gross amount"), grossEur: col("gross amount (eur)"), fee: col("fee"), net: col("net amount"), note: col("note") };
  type Row = { t: string; type: string; cur: string; gross: Dec; grossEur: Dec; fee: Dec; net: Dec; note: string; line: number };
  const rows: Row[] = [];
  const { num: dec, date: isoUtc } = fileReaders(grid.slice(hr + 1), C.t);
  for (let i = hr + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    const t = isoUtc(r[C.t]);
    if (!t || !String(r[C.type] ?? "").trim()) continue;
    rows.push({ t, type: norm(r[C.type]), cur: String(r[C.cur] ?? "").trim().toUpperCase(), gross: dec(r[C.gross]), grossEur: dec(r[C.grossEur]), fee: dec(r[C.fee]), net: dec(r[C.net]), note: String(r[C.note] ?? ""), line: i + 1 });
  }
  const txs: Transaction[] = [];
  const base = (r: Row, k: string) => ({ walletId: opts.walletId, timestamp: r.t, currency: opts.currency, source: "import:swissborg", status: "OK" as const, importBatchId: opts.batchId, externalId: `swissborg:${r.t}:${k}`, id: `sb:${opts.batchId}:${r.line}` });
  let pendingDepositFee = Dec.ZERO; // frais de dépôt en euros, ajoutés au prochain achat
  let fiatDeposited = Dec.ZERO;
  const used = new Set<number>();
  /** lignes de crypto non comprises : jamais ignorées en silence (type → nombre) */
  const unread = new Map<string, number>();
  const miss = (r: Row) => unread.set(`${r.type} ${r.cur}`, (unread.get(`${r.type} ${r.cur}`) ?? 0) + 1);
  // relevé du plus récent au plus ancien : les frais d'un dépôt vont à l'achat qui SUIT dans le temps
  rows.sort((a, b) => a.t.localeCompare(b.t));
  for (let i = 0; i < rows.length; i++) {
    if (used.has(i)) continue;
    const r = rows[i]!;
    if (r.type === "deposit" && FIAT.test(r.cur)) {
      fiatDeposited = fiatDeposited.add(r.gross);
      pendingDepositFee = pendingDepositFee.add(r.fee);
      continue;
    }
    if (r.type === "sell") {
      // l'achat peut être écrit avant ou après la vente
      const j = rows.findIndex((x, k) => k !== i && !used.has(k) && x.type === "buy" && x.t === r.t && x.cur !== r.cur);
      if (j < 0) { if (!FIAT.test(r.cur)) miss(r); continue; }
      used.add(j);
      const b = rows[j]!;
      if (FIAT.test(r.cur)) {
        // euros → crypto : achat
        txs.push({ ...base(b, `buy:${b.cur}`), type: "BUY", asset: binanceAsset(b.cur), quantity: b.net.toString(), fiatValue: r.gross.toString(), feeAsset: pendingDepositFee.isPos() ? opts.currency : null, feeAmount: pendingDepositFee.isPos() ? pendingDepositFee.toString() : null, notes: `SwissBorg : achat de ${b.net.toString()} ${b.cur} pour ${r.gross.toString()} €${pendingDepositFee.isPos() ? ` (+ ${pendingDepositFee.toString()} € de frais de dépôt)` : ""}` });
        pendingDepositFee = Dec.ZERO;
      } else if (FIAT.test(b.cur)) {
        txs.push({ ...base(r, `sell:${r.cur}`), type: "SELL", asset: binanceAsset(r.cur), quantity: r.gross.toString(), fiatValue: b.net.toString(), notes: `SwissBorg : vente de ${r.gross.toString()} ${r.cur}` });
      } else {
        txs.push({ ...base(r, `swap:${r.cur}:${b.cur}`), type: "SWAP", asset: binanceAsset(r.cur), quantity: r.gross.toString(), counterAsset: binanceAsset(b.cur), counterQuantity: b.net.toString(), fiatValue: r.grossEur.toString(), notes: `SwissBorg : échange ${r.cur} → ${b.cur}` });
      }
      continue;
    }
    if (r.type === "withdrawal" && !FIAT.test(r.cur)) {
      txs.push({ ...base(r, `out:${r.cur}:${r.net}`), type: "TRANSFER_OUT", asset: binanceAsset(r.cur), quantity: r.net.toString(), feeAsset: r.fee.isPos() ? binanceAsset(r.cur) : null, feeAmount: r.fee.isPos() ? r.fee.toString() : null, notes: "Retrait SwissBorg" });
      continue;
    }
    if (r.type === "deposit" && !FIAT.test(r.cur)) {
      txs.push({ ...base(r, `in:${r.cur}:${r.net}`), type: "TRANSFER_IN", asset: binanceAsset(r.cur), quantity: r.net.toString(), notes: "Dépôt sur SwissBorg" });
      continue;
    }
    if (FIAT.test(r.cur)) continue;
    // rendements (« Payouts », « Earnings »…) et cadeaux : récompenses reçues sur le compte
    if (/payout|earning|yield|reward|interest|staking/.test(r.type) && r.net.isPos()) {
      txs.push({ ...base(r, `reward:${r.cur}:${r.net}`), type: "STAKING_REWARD", asset: binanceAsset(r.cur), quantity: r.net.toString(), fiatValue: r.grossEur.isPos() ? r.grossEur.toString() : null, notes: `SwissBorg : récompense (${r.type})` });
    } else if (/cashback|bonus|referral|airdrop|gift/.test(r.type) && r.net.isPos()) {
      txs.push({ ...base(r, `gift:${r.cur}:${r.net}`), type: "AIRDROP", asset: binanceAsset(r.cur), quantity: r.net.toString(), notes: `SwissBorg : ${r.type}` });
    } else if (r.type !== "buy") miss(r);
  }
  rows.forEach((r, i) => { if (r.type === "buy" && !used.has(i) && !FIAT.test(r.cur)) miss(r); }); // achat sans sa contrepartie
  return { transactions: txs, fiatDeposited, rows: rows.length, unread: [...unread].map(([type, count]) => ({ type, count })) };
}

// ────────────────────────────── Ledger Live ──────────────────────────────

export function detectLedgerLive(grid: Cell[][]): boolean {
  const h = (grid[0] ?? []).map(norm);
  return ["operation date", "currency ticker", "operation type", "operation amount", "account xpub"].every((k) => h.includes(k));
}

/**
 * Export « opérations » de Ledger Live. Ne garde que les comptes dont Orbit ne
 * lit pas l'historique lui-même (Ethereum, Bitcoin…) : les comptes Cosmos sont
 * déjà synchronisés depuis la blockchain (sinon doublons). Opérations de 0
 * (empoisonnement d'adresse) et échouées ignorées. Une sortie et une entrée de
 * tokens différents avec le même hash = un swap (ex. ETH → stETH chez Lido).
 */
export function parseLedgerLive(
  grid: Cell[][],
  opts: { walletFor: (account: string, xpub: string, ticker: string) => string | null; skipAccount: (xpub: string, ticker: string) => boolean; currency: FiatCurrency; batchId: string; knownHashes: Set<string> },
) {
  const h = (grid[0] ?? []).map(norm);
  const c = (k: string) => h.indexOf(k);
  const C = { t: c("operation date"), st: c("status"), tk: c("currency ticker"), ty: c("operation type"), amt: c("operation amount"), fee: c("operation fees"), hash: c("operation hash"), acc: c("account name"), xpub: c("account xpub"), cvT: c("countervalue ticker"), cv: c("countervalue at operation date") };
  type Row = { t: string; tk: string; ty: string; amt: Dec; fee: Dec; hash: string; acc: string; xpub: string; eur: Dec | null; line: number };
  const rows: Row[] = [];
  const { num: dec, date: isoUtc } = fileReaders(grid.slice(1), C.t);
  const sep = detectDecimalSeparator(grid.slice(1).flatMap(r => [r[C.amt], r[C.fee], r[C.cv]]));
  let skipped = 0;
  const unread: number[] = [];
  for (let i = 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    const t = isoUtc(r[C.t]);
    if (r.every(c => c == null || String(c).trim() === "")) continue;
    if (!t) { unread.push(i + 1); continue; }
    const status = norm(r[C.st]);
    if (status && status !== "confirmed") {
      if (/^(pending|failed|cancelled|canceled)$/.test(status)) skipped++;
      else unread.push(i + 1);
      continue;
    }
    const amt = parseNumber(r[C.amt], sep);
    const fee = String(r[C.fee] ?? "").trim() ? parseNumber(r[C.fee], sep) : Dec.ZERO;
    if (!amt || !fee) { unread.push(i + 1); continue; }
    const ty = String(r[C.ty] ?? "").trim().toUpperCase();
    if (!["IN", "OUT", "REWARD", "FEES"].includes(ty)) { unread.push(i + 1); continue; }
    const tk = String(r[C.tk] ?? "").trim();
    const xpub = String(r[C.xpub] ?? "").trim();
    if (!amt.isPos() && ty !== "FEES") continue; // transferts de 0 : empoisonnement d'adresse
    const hh = String(r[C.hash] ?? "");
    if (!hh.trim() || !tk || !xpub) { unread.push(i + 1); continue; }
    if (opts.skipAccount(xpub, tk) || opts.knownHashes.has(hh) || opts.knownHashes.has(hh.toUpperCase()) || opts.knownHashes.has(hh.toLowerCase())) { skipped++; continue; }
    const eur = norm(r[C.cvT]) === opts.currency.toLowerCase() && String(r[C.cv] ?? "").trim() !== "" ? dec(r[C.cv]) : null;
    // micro-réceptions publicitaires (spam : 0,000001 ATOM avec un message) : valeur < 1 centime
    if (ty === "IN" && eur && eur.lt("0.01") && amt.lt("0.001")) { skipped++; continue; }
    rows.push({ t, tk, ty, amt, fee, hash: String(r[C.hash] ?? ""), acc: String(r[C.acc] ?? ""), xpub, eur, line: i + 1 });
  }
  const txs: Transaction[] = [];
  const byHash = new Map<string, Row[]>();
  for (const r of rows) (byHash.get(r.hash) ?? byHash.set(r.hash, []).get(r.hash)!).push(r);
  for (const [hash, group] of byHash) {
    const outs = group.filter((r) => r.ty === "OUT");
    const ins = group.filter((r) => r.ty === "IN" || r.ty === "REWARD");
    const fees = group.filter((r) => r.ty === "FEES");
    const walletId = opts.walletFor(group[0]!.acc, group[0]!.xpub, group[0]!.tk);
    if (!walletId) { unread.push(...group.map(r => r.line)); continue; }
    const base = (r: Row, k: string) => ({ walletId, timestamp: r.t, currency: opts.currency, source: "import:ledger", status: "OK" as const, importBatchId: opts.batchId, externalId: `ledger:${hash}:${k}`, txHash: hash, id: `ll:${opts.batchId}:${r.line}` });
    const feeRow = fees[0] ?? outs.find((o) => o.fee.isPos() && o.tk === "ETH");
    const fee = feeRow ? { feeAsset: binanceAsset(feeRow.tk === "ETH" || fees.length ? "ETH" : feeRow.tk), feeAmount: (fees[0]?.amt ?? feeRow.fee).toString() } : {};
    if (outs.length === 1 && ins.length === 1 && outs[0]!.tk !== ins[0]!.tk) {
      const o = outs[0]!, i = ins[0]!;
      txs.push({ ...base(o, "swap"), type: "SWAP", asset: binanceAsset(o.tk), quantity: o.amt.toString(), counterAsset: binanceAsset(i.tk), counterQuantity: i.amt.toString(), fiatValue: o.eur?.toString() ?? null, ...fee, notes: `Ledger : échange ${o.tk} → ${i.tk}` });
      continue;
    }
    for (const o of outs) txs.push({ ...base(o, `out:${o.tk}`), type: "TRANSFER_OUT", asset: binanceAsset(o.tk), quantity: o.amt.toString(), fiatValue: o.eur?.toString() ?? null, ...(o === outs[0] ? fee : {}), notes: `Ledger (${o.acc}) : envoi` });
    for (const i of ins) txs.push({ ...base(i, `in:${i.tk}`), type: i.ty === "REWARD" ? "STAKING_REWARD" : "TRANSFER_IN", asset: binanceAsset(i.tk), quantity: i.amt.toString(), fiatValue: i.eur?.toString() ?? null, notes: `Ledger (${i.acc}) : réception` });
    if (!outs.length && !ins.length && fees.length) txs.push({ ...base(fees[0]!, "fee"), type: "FEE", asset: binanceAsset(fees[0]!.tk), quantity: fees[0]!.amt.toString(), notes: "Ledger : frais de réseau" });
  }
  return { transactions: txs, skipped, unread, accounts: [...new Set(rows.map((r) => `${r.acc}|${r.xpub}`))] };
}

// ──────────────── Export « fiscal » d'une adresse (type stake.tax) ────────────────

export function detectChainExport(grid: Cell[][]): boolean {
  const h = (grid[0] ?? []).map(norm);
  return ["timestamp", "tx_type", "received_amount", "received_currency", "sent_amount", "sent_currency", "txid", "wallet_address"].every((k) => h.includes(k));
}

/** Symbole de l'export → identifiant de token Orbit (parts de pool : gamm:osmosis:N). */
export function chainAsset(sym: string): string {
  const s = sym.trim();
  const g = /^gamm-(\d+)$/i.exec(s);
  if (g) return `gamm:osmosis:${g[1]}`;
  return s.toLowerCase();
}

/**
 * Historique complet d'une adresse (export type stake.tax : une ligne par
 * mouvement). Les transactions déjà lues depuis la blockchain (même hash) sont
 * ignorées : seul l'historique manquant est ajouté.
 *   TRADE → swap · TRANSFER → réception / envoi · STAKING → reward
 *   LP_DEPOSIT / LP_WITHDRAW → échange contre / depuis des parts de pool
 *   SPEND (frais d'une transaction échouée) → frais
 *   Délégations, votes, verrouillages… : rien ne change de mains (seuls les frais comptent)
 */
export function parseChainExport(
  grid: Cell[][],
  opts: { walletFor: (address: string) => string | null; currency: FiatCurrency; batchId: string; knownHashes: Set<string> },
) {
  const h = (grid[0] ?? []).map(norm);
  const c = (k: string) => h.indexOf(k);
  const C = { t: c("timestamp"), ty: c("tx_type"), ra: c("received_amount"), rc: c("received_currency"), sa: c("sent_amount"), sc: c("sent_currency"), fa: c("fee"), fc: c("fee_currency"), cm: c("comment"), id: c("txid"), w: c("wallet_address") };
  const txs: Transaction[] = [];
  let skipped = 0, noWallet = 0;
  const feeDone = new Set<string>();
  const { num: dec, date: isoUtc } = fileReaders(grid.slice(1), C.t);
  for (let i = 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    const t = isoUtc(r[C.t]);
    const rawId = String(r[C.id] ?? "").trim();
    if (!t || !rawId) continue;
    const hash = rawId.replace(/-\d+$/, "").toUpperCase();
    if (opts.knownHashes.has(hash)) { skipped++; continue; }
    const walletId = opts.walletFor(String(r[C.w] ?? "").trim());
    if (!walletId) { noWallet++; continue; }
    const ty = String(r[C.ty] ?? "").trim().toUpperCase();
    const ra = dec(r[C.ra]), sa = dec(r[C.sa]), fa = dec(r[C.fa]);
    const rc = String(r[C.rc] ?? "").trim(), sc = String(r[C.sc] ?? "").trim(), fc = String(r[C.fc] ?? "").trim();
    // frais : une seule fois par transaction
    const fee = fa.isPos() && fc && !feeDone.has(hash) ? (feeDone.add(hash), { feeAsset: chainAsset(fc), feeAmount: fa.toString() }) : {};
    const base = { walletId, timestamp: t, currency: opts.currency, source: "import:chain", status: "OK" as const, importBatchId: opts.batchId, externalId: `chain:${rawId}`, txHash: hash, id: `ce:${opts.batchId}:${i}`, notes: String(r[C.cm] ?? "").trim() || null };
    const hasIn = ra.isPos() && !!rc, hasOut = sa.isPos() && !!sc;
    const locking = /lock|superfluid/i.test(ty) || /lp_stake/i.test(String(r[C.cm] ?? ""));
    if (hasIn && hasOut && !locking) {
      txs.push({ ...base, type: "SWAP", asset: chainAsset(sc), quantity: sa.toString(), counterAsset: chainAsset(rc), counterQuantity: ra.toString(), ...fee });
    } else if (hasIn && (ty === "STAKING" || ty === "_MSGWITHDRAWDELEGATORREWARD")) {
      txs.push({ ...base, type: "STAKING_REWARD", asset: chainAsset(rc), quantity: ra.toString(), ...fee });
    } else if (hasIn && !locking) {
      txs.push({ ...base, type: "TRANSFER_IN", asset: chainAsset(rc), quantity: ra.toString(), ...fee });
    } else if (hasOut && ty === "SPEND") {
      txs.push({ ...base, type: "FEE", asset: chainAsset(sc), quantity: sa.toString() });
    } else if (hasOut && !locking) {
      txs.push({ ...base, type: "TRANSFER_OUT", asset: chainAsset(sc), quantity: sa.toString(), ...fee });
    } else if ("feeAsset" in fee) {
      // délégation, vote, verrouillage… : seuls les frais
      txs.push({ ...base, type: "FEE", asset: fee.feeAsset!, quantity: fee.feeAmount! });
    }
  }
  return { transactions: txs, skipped, noWallet };
}

// ───────────── Exports au format des logiciels fiscaux (Koinly, CSV générique…) ─────────────
// Colonnes reconnues quelle que soit leur graphie : Date · Sent Amount/Currency · Received
// Amount/Currency · Fee Amount/Currency · Label · Category · Description · TxHash · Address.

const key = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const TAX_COLS: Record<string, string[]> = {
  date: ["date", "dateutc", "datetime", "timestamp", "koinlydate"],
  sentAmount: ["sentamount", "sent", "outamount"],
  sentCur: ["sentcurrency", "sentasset", "outcurrency"],
  recAmount: ["receivedamount", "received", "inamount"],
  recCur: ["receivedcurrency", "receivedasset", "incurrency"],
  feeAmount: ["feeamount", "fee"],
  feeCur: ["feecurrency", "feeasset"],
  label: ["label", "tag", "type"],
  category: ["category"],
  description: ["description", "memo", "detail", "note"],
  hash: ["txhash", "transactionhash", "hash", "txid"],
  taxable: ["taxable"],
  address: ["address", "wallet", "walletaddress"],
};

/** Index des colonnes d'un export de logiciel fiscal, ou null si ce n'en est pas un. */
export function detectTaxSoftwareCsv(grid: Cell[][]): Record<string, number> | null {
  const h = (grid[0] ?? []).map(key);
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(TAX_COLS)) {
    const i = h.findIndex((x) => names.includes(x));
    if (i >= 0) col[k] = i;
  }
  return col.date !== undefined && col.sentAmount !== undefined && col.recAmount !== undefined ? col : null;
}

export function parseTaxSoftwareCsv(grid: Cell[][], opts: { walletFor: (address: string | null) => string | null; batchId: string; currency: FiatCurrency; knownHashes: Set<string>; source?: string }) {
  const C = detectTaxSoftwareCsv(grid);
  if (!C) throw new Error("Ce fichier n'est pas un export de logiciel fiscal reconnu (colonnes Date, Sent, Received…).");
  const txs: Transaction[] = [];
  let skipped = 0, noWallet = 0;
  const cell = (r: Cell[], k: string) => (C[k] === undefined ? "" : String(r[C[k]!] ?? "").trim());
  // même lecture que partout : « 0,123 » (Excel en français) n'est plus pris pour 123, « 05/03/2024 » est le 5 mars
  const { num: amount, date } = fileReaders(grid.slice(1), C.date);
  grid.slice(1).forEach((r, i) => {
    const ts = date(cell(r, "date"));
    if (!ts) return;
    const words = `${cell(r, "label")} ${cell(r, "category")} ${cell(r, "description")}`.toLowerCase();
    // délégations : aucun token ne sort de ta possession → rien à enregistrer
    if (/\b(re|un)?delegat|\b(un)?stake\b|record.only/.test(words) && !/reward|claim/.test(words)) { skipped++; return; }
    const hash = cell(r, "hash");
    if (hash && (opts.knownHashes.has(hash) || opts.knownHashes.has(hash.toUpperCase()))) { skipped++; return; }
    const walletId = opts.walletFor(cell(r, "address") || null);
    if (!walletId) { noWallet++; return; }
    const sent = amount(cell(r, "sentAmount")), rec = amount(cell(r, "recAmount")), fee = amount(cell(r, "feeAmount"));
    const sentCur = cell(r, "sentCur"), recCur = cell(r, "recCur"), feeCur = cell(r, "feeCur");
    const base = (k: string) => ({ id: `${opts.batchId}:${i}:${k}`, walletId, timestamp: ts, currency: opts.currency, source: opts.source ?? "import:taxcsv", externalId: `${hash || ts}:${i}:${k}`, importBatchId: opts.batchId, txHash: hash || null, status: "OK" as const, notes: cell(r, "description") || cell(r, "label") || null });
    const feePart = fee.isPos() && feeCur ? { feeAsset: binanceAsset(feeCur), feeAmount: fee.toString() } : {};
    if (sent.isPos() && rec.isPos() && sentCur && recCur && sentCur !== recCur) {
      txs.push({ ...base("swap"), type: "SWAP", asset: binanceAsset(sentCur), quantity: sent.toString(), counterAsset: binanceAsset(recCur), counterQuantity: rec.toString(), ...feePart });
    } else if (rec.isPos() && recCur) {
      const type = /reward|staking|commission|income|interest/.test(words) ? "STAKING_REWARD" : /airdrop/.test(words) ? "AIRDROP" : "TRANSFER_IN";
      txs.push({ ...base("in"), type, asset: binanceAsset(recCur), quantity: rec.toString(), ...feePart });
    } else if (sent.isPos() && sentCur) {
      const type = /\b(fee|cost|expense)\b/.test(words) ? "FEE" : "TRANSFER_OUT";
      txs.push({ ...base("out"), type, asset: binanceAsset(sentCur), quantity: sent.toString(), ...feePart });
    } else if (fee.isPos() && feeCur) {
      txs.push({ ...base("fee"), type: "FEE", asset: binanceAsset(feeCur), quantity: fee.toString() });
    } else skipped++;
  });
  return { transactions: txs, skipped, noWallet };
}
