/**
 * KRAKEN — export « Ledgers » (ledgers.csv), le seul fichier qui contient tout : échanges, dépôts,
 * retraits, staking / Earn. Deux formats acceptés :
 *  - nouveau (16 colonnes) : txid, refid, time, type, subtype, aclass, subclass, asset, wallet, amount,
 *    fee, balance, amountusd, feeusd, balanceusd, feecurrency ;
 *  - ancien (9 colonnes) : txid, refid, time, type, subtype, aclass, asset, amount, fee, balance
 *    (codes d'actifs à l'ancienne : XXBT, XETH, ZEUR…).
 *
 * Une opération = plusieurs lignes partageant le même `refid` (un achat BTC/EUR : une ligne EUR négative
 * + une ligne BTC positive ; les frais sont dans la colonne `fee` de la ligne concernée).
 *  - euros → crypto : ACHAT ; crypto → euros : VENTE ; crypto → crypto (stablecoins compris) : ÉCHANGE ;
 *  - dépôt / retrait de crypto : réception / envoi (rapprochés ensuite de tes wallets) ;
 *  - dépôt d'euros : compté dans « argent versé », pas une transaction crypto ;
 *  - staking / Earn « reward » : REWARD ; passages Spot ↔ Staking / Earn : internes, ignorés ;
 *  - marge, règlements, crédits, ajustements, « transfer » sans contrepartie : gardés, mais à vérifier —
 *    jamais classés au hasard.
 */
import { Dec } from "../../core/decimal/decimal";
import { isFiat, type FiatCurrency, type Transaction } from "../../domain/types";
import { detectDecimalSeparator, detectUsDates, parseDate, parseNumber, type Cell } from "./importer";
import { binanceAsset } from "./binance";

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const FIAT = /^(EUR|USD|CHF|GBP|CAD|JPY|AUD)$/;

/** Anciens codes Kraken → symboles usuels (XXBT → BTC, ZEUR → EUR, DOT.S → DOT, ETH2 → ETH…). */
const OLD: Record<string, string> = { XXBT: "BTC", XBT: "BTC", XETH: "ETH", ETH2: "ETH", XXDG: "DOGE", XDG: "DOGE", XXRP: "XRP", XXLM: "XLM", XLTC: "LTC", XETC: "ETC", XZEC: "ZEC", XXMR: "XMR", XREP: "REP", XMLN: "MLN", ZEUR: "EUR", ZUSD: "USD", ZGBP: "GBP", ZCAD: "CAD", ZJPY: "JPY", ZAUD: "AUD", ZCHF: "CHF" };
export function krakenSymbol(code: string): string {
  let c = String(code ?? "").trim().toUpperCase();
  c = c.replace(/\.(S|M|P|F|B|HOLD)$/, "").replace(/\d+\.S$/, ""); // variantes de staking / Earn
  return OLD[c] ?? c;
}

function krakenTime(v: Cell, us = false): string | null {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number" || /^\d{9,11}(\.\d+)?$/.test(String(v ?? "").trim())) {
    const n = Number(v);
    return Number.isFinite(n) ? new Date(n * 1000).toISOString() : null;
  }
  const s = String(v ?? "").trim();
  if (!s) return null;
  // fichier réenregistré par Excel : « 04/03/2025 10:20:30 » (jour d'abord, ou mois d'abord si la colonne le montre)
  if (/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(s)) return parseDate(s, us);
  // « 2025-03-04 10:20:30 » (UTC chez Kraken) ou RFC 1123 « Tue, 04 Mar 2025 10:20:30 +0000 »
  const t = Date.parse(/^\d{4}-\d\d-\d\d[ T]\d/.test(s) && !/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(" ", "T") + "Z" : s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** montant d'une cellule ; le séparateur décimal du fichier est fixé par parseKraken (« 0,123 » ≠ 123) */
let krakenSep: "." | "," = ".";
const num = (v: Cell): Dec => parseNumber(v, krakenSep) ?? Dec.ZERO;

/** Ligne d'en-tête d'un export Ledgers de Kraken (nouveau ou ancien format), ou null. */
export function detectKraken(grid: Cell[][]): number | null {
  for (let i = 0; i < Math.min(10, grid.length); i++) {
    const h = (grid[i] ?? []).map(norm);
    if (h.includes("txid") && h.includes("refid") && h.includes("time") && h.includes("type") && h.includes("asset") && h.includes("amount") && h.includes("fee")) return i;
  }
  return null;
}

interface Row { raw: string; line: number; txid: string; refid: string; t: string; type: string; subtype: string; wallet: string; sym: string; amount: Dec; fee: Dec; balance: Dec | null; usd: Dec | null }

export interface KrakenImport {
  transactions: Transaction[];
  /** euros (ou autre monnaie) déposés sur Kraken */
  fiatDeposited: Dec;
  /** dernier solde connu par actif (colonne `balance`) : sert au contrôle des soldes */
  balances: Record<string, string>;
  rows: number;
  /** lignes gardées mais à vérifier (marge, crédits, ajustements…) */
  toReview: number;
  format: "nouveau" | "ancien";
}

export function parseKraken(grid: Cell[][], opts: { walletId: string; currency: FiatCurrency; batchId: string }): KrakenImport | null {
  const hr = detectKraken(grid);
  if (hr === null) return null;
  const h = (grid[hr] ?? []).map(norm);
  const c = (n: string) => h.indexOf(n);
  const C = { txid: c("txid"), refid: c("refid"), time: c("time"), type: c("type"), subtype: c("subtype"), asset: c("asset"), wallet: c("wallet"), amount: c("amount"), fee: c("fee"), balance: c("balance"), usd: c("amountusd") };
  const rows: Row[] = [];
  const usDates = detectUsDates(grid.slice(hr + 1).map((r) => r[C.time]));
  krakenSep = detectDecimalSeparator(grid.slice(hr + 1, hr + 600).flatMap((r) => [r[C.amount], r[C.fee], r[C.balance]]));
  for (let i = hr + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    const t = krakenTime(r[C.time], usDates);
    const type = norm(r[C.type]);
    if (!t || !type) continue;
    // ancien format : lignes sans txid = ordres en attente (pas encore réglés) — ignorées
    const txid = String(r[C.txid] ?? "").trim();
    if (!txid) continue;
    rows.push({
      raw: String(r[C.asset] ?? "").trim().toUpperCase(), line: i + 1, txid, refid: String(r[C.refid] ?? "").trim() || txid, t, type,
      subtype: C.subtype >= 0 ? norm(r[C.subtype]) : "", wallet: C.wallet >= 0 ? norm(r[C.wallet]) : "",
      sym: krakenSymbol(String(r[C.asset] ?? "")), amount: num(r[C.amount]), fee: num(r[C.fee]),
      balance: C.balance >= 0 && String(r[C.balance] ?? "").trim() !== "" ? num(r[C.balance]) : null,
      usd: C.usd >= 0 && String(r[C.usd] ?? "").trim() !== "" ? num(r[C.usd]) : null,
    });
  }
  rows.sort((a, b) => a.t.localeCompare(b.t) || a.line - b.line);
  const txs: Transaction[] = [];
  const base = (r: Row, k: string) => ({ walletId: opts.walletId, timestamp: r.t, currency: opts.currency, source: "import:kraken", status: "OK" as const, importBatchId: opts.batchId, externalId: `kraken:${r.refid}:${k}`, id: `kr:${opts.batchId}:${r.line}:${k}` });
  const asset = (sym: string) => binanceAsset(sym);
  // monnaie réelle de l'achat ou de la vente (un achat en dollars n'est pas en euros) ; monnaie non suivie : montant laissé inconnu
  const paid = (sym: string, value: Dec, fee: Dec, note: string) => isFiat(sym)
    ? { currency: sym as FiatCurrency, fiatValue: value.toString(), feeAsset: fee.isPos() ? sym : null, feeAmount: fee.isPos() ? fee.toString() : null, notes: note }
    : { fiatValue: null, feeAsset: null, feeAmount: null, notes: `${note} — [coût manquant] payé en ${sym}, monnaie non convertie` };
  let fiatDeposited = Dec.ZERO;
  let toReview = 0;
  const balances: Record<string, string> = {};
  // solde final par actif = somme des derniers soldes de chaque portefeuille Kraken (Spot, Earn, Staking…)
  const lastByWallet = new Map<string, { sym: string; bal: Dec }>();
  for (const r of rows) if (r.balance && !FIAT.test(r.sym)) lastByWallet.set(`${r.sym}|${r.wallet || (/\.(S|M|P|F|B)$/.test(r.raw) ? "staking" : "spot")}`, { sym: r.sym, bal: r.balance });
  for (const { sym, bal } of lastByWallet.values()) balances[sym] = Dec.from(balances[sym] ?? "0").add(bal).toString();

  // Passages Spot ↔ Staking / Earn sans sous-type (anciens exports) : une ligne « transfer » qui sort X et
  // une qui entre X.S (ou l'inverse), même quantité, à moins de 2 jours d'écart → internes, ignorées
  const internal = new Set<Row>();
  const staked = (r: Row) => /\.(S|M|P|F|B)$/.test(r.raw) || /^ETH2/.test(r.raw);
  const transfers = rows.filter((r) => r.type === "transfer" && !r.subtype);
  for (const a of transfers) {
    if (internal.has(a)) continue;
    const b = transfers.find((x) => x !== a && !internal.has(x) && x.sym === a.sym && staked(x) !== staked(a) && x.amount.isPos() !== a.amount.isPos()
      && x.amount.abs().sub(a.amount.abs()).abs().lte(a.amount.abs().mul("0.01")) && Math.abs(Date.parse(x.t) - Date.parse(a.t)) < 2 * 86400000);
    if (b) { internal.add(a); internal.add(b); }
  }
  // une entrée / sortie d'un actif de staking (X.S, ETH2…) reste un mouvement interne même sans sa contrepartie
  for (const r of transfers) if (staked(r)) internal.add(r);

  const byRef = new Map<string, Row[]>();
  for (const r of rows) byRef.set(r.refid, [...(byRef.get(r.refid) ?? []), r]);

  for (const [, group] of byRef) {
    const trades = group.filter((r) => r.type === "trade" || r.type === "spend" || r.type === "receive");
    if (trades.length) {
      const out = trades.filter((r) => r.amount.isNeg());
      const inn = trades.filter((r) => r.amount.isPos());
      const o = out[0], i = inn[0];
      if (o && i && out.length === 1 && inn.length === 1) {
        const qOut = o.amount.abs(), qIn = i.amount.sub(i.fee); // reçu net des frais
        const fiatOut = FIAT.test(o.sym), fiatIn = FIAT.test(i.sym);
        if (fiatOut && !fiatIn) {
          txs.push({ ...base(i, `buy:${i.sym}`), type: "BUY", asset: asset(i.sym), quantity: qIn.toString(), ...paid(o.sym, qOut, o.fee, `Kraken : achat de ${qIn.toString()} ${i.sym} pour ${qOut.toString()} ${o.sym}`) });
        } else if (!fiatOut && fiatIn) {
          txs.push({ ...base(o, `sell:${o.sym}`), type: "SELL", asset: asset(o.sym), quantity: qOut.add(o.fee).toString(), ...paid(i.sym, i.amount, i.fee, `Kraken : vente de ${qOut.add(o.fee).toString()} ${o.sym}`) });
        } else if (!fiatOut && !fiatIn) {
          txs.push({ ...base(o, `swap:${o.sym}:${i.sym}`), type: "SWAP", asset: asset(o.sym), quantity: qOut.toString(), counterAsset: asset(i.sym), counterQuantity: qIn.toString(), feeAsset: o.fee.isPos() ? asset(o.sym) : null, feeAmount: o.fee.isPos() ? o.fee.toString() : null, notes: `Kraken : échange ${o.sym} → ${i.sym}` });
        }
        // monnaie → monnaie (EUR ↔ USD) : sans effet sur tes cryptos
        continue;
      }
      // échange incomplet ou à plusieurs jambes : gardé, à vérifier
      for (const r of trades.filter((x) => !FIAT.test(x.sym))) {
        toReview++;
        txs.push({ ...base(r, `trade:${r.sym}:${r.line}`), type: r.amount.isPos() ? "TRANSFER_IN" : "TRANSFER_OUT", asset: asset(r.sym), quantity: r.amount.abs().toString(), status: "NEEDS_REVIEW", notes: `Kraken : échange incomplet dans le fichier (référence ${r.refid}) — à vérifier` });
      }
      continue;
    }
    for (const r of group) {
      if (internal.has(r)) continue;
      const fiat = FIAT.test(r.sym);
      const qNet = r.amount.abs().sub(r.amount.isPos() ? r.fee : Dec.ZERO);
      const feeOut = r.amount.isNeg() && r.fee.isPos();
      if (r.type === "deposit") {
        if (fiat) { if (r.sym === opts.currency) fiatDeposited = fiatDeposited.add(r.amount.sub(r.fee)); continue; }
        txs.push({ ...base(r, `in:${r.sym}`), type: "TRANSFER_IN", asset: asset(r.sym), quantity: qNet.toString(), notes: "Dépôt sur Kraken" });
      } else if (r.type === "withdrawal") {
        if (fiat) continue;
        txs.push({ ...base(r, `out:${r.sym}`), type: "TRANSFER_OUT", asset: asset(r.sym), quantity: r.amount.abs().toString(), feeAsset: feeOut ? asset(r.sym) : null, feeAmount: feeOut ? r.fee.toString() : null, notes: "Retrait de Kraken" });
      } else if ((r.type === "staking" || r.type === "earn") && (r.subtype === "reward" || r.subtype === "")) {
        if (!r.amount.isPos()) continue;
        txs.push({ ...base(r, `reward:${r.sym}`), type: "STAKING_REWARD", asset: asset(r.sym), quantity: qNet.toString(), notes: `Kraken : récompense de staking / Earn${r.wallet ? ` (${r.wallet})` : ""}` });
      } else if (r.type === "transfer" && staked(r) && !r.amount.isPos()) {
        continue; // sortie du staking vers le Spot (ancien format) : interne
      } else if (r.type === "transfer" && /spottostaking|stakingfromspot|stakingtospot|spotfromstaking|spottofutures|spotfromfutures|stakingfromfutures|allocation|deallocation|autoallocation|migration/.test(r.subtype)) {
        continue; // déplacement interne (Spot ↔ Staking / Earn / Futures) : mêmes jetons, même compte
      } else if (r.type === "earn" && /allocation|deallocation|autoallocation|migration/.test(r.subtype)) {
        continue;
      } else if (fiat) {
        continue;
      } else {
        // marge, règlement, crédit, ajustement, « transfer » (airdrop, fork…) : jamais classé au hasard
        toReview++;
        txs.push({ ...base(r, `${r.type}:${r.sym}:${r.line}`), type: r.amount.isPos() ? "TRANSFER_IN" : "TRANSFER_OUT", asset: asset(r.sym), quantity: r.amount.abs().toString(), status: "NEEDS_REVIEW", notes: `Kraken : opération « ${r.type}${r.subtype ? ` / ${r.subtype}` : ""} » — à vérifier (airdrop, marge, ajustement…)` });
      }
    }
  }
  return { transactions: txs, fiatDeposited, balances, rows: rows.length, toReview, format: C.wallet >= 0 ? "nouveau" : "ancien" };
}
