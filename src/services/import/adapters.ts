/**
 * Adaptateurs d'exports de plateformes : chaque format connu est réécrit en un tableau standard
 * (une ligne par opération) que l'import générique d'Orbit lit sans faute. Aucun réseau, rien d'inventé :
 * une ligne qu'un adaptateur ne sait pas classer est gardée telle quelle avec le type « à vérifier ».
 *
 * Familles couvertes :
 *   - Coinbase (rapport de transactions, ancien et nouveau format, conversions écrites en phrase)
 *   - Crypto.com App (crypto_transactions_record : viban_purchase, crypto_exchange, récompenses…)
 *   - Bitpanda (en-tête précédé d'avertissements, In/Out)
 *   - Tout export « par paire » : Bybit, OKX, Bitget, KuCoin, Gate, MEXC, ancien « Trade History »
 *     de Binance… (BTCUSDT, BTC-USDT, BTC/USDT ; achat / vente ; montants « 726.54USDT »)
 */
import { Dec } from "../../core/decimal/decimal";
import { detectDecimalSeparator, headerUtcOffset, parseDate, parseNumber, type Cell, type DecimalSep } from "./importer";

/** En-tête standard compris par l'import générique (voir SYNONYMS d'importer.ts). */
export const STANDARD_HEADER = ["Date (UTC)", "Type", "Asset", "Quantity", "Price", "Total", "Fee", "Fee currency", "Received asset", "Received quantity", "Notes", "Tx hash"];
type Row = { date: string; type: string; asset: string; qty: string; price?: string; total?: string; fee?: string; feeAsset?: string; toAsset?: string; toQty?: string; notes?: string; hash?: string };

export interface AdaptedExport { platform: string; grid: Cell[][]; currency: "EUR" | "USD"; skipped: number }

const FIAT = new Set(["EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY"]);
/** Monnaies de cotation des paires, de la plus longue à la plus courte (USDT avant USD). */
const QUOTES = ["FDUSD", "USDT", "USDC", "BUSD", "TUSD", "USDE", "EURC", "EURI", "DAI", "USD", "EUR", "GBP", "TRY", "BRL", "BTC", "ETH", "BNB", "SOL"];

const norm = (s: Cell) => (s instanceof Date || typeof s === "number" ? "" : String(s ?? "")).trim().toLowerCase().replace(/\s+/g, " ");
const findRow = (grid: Cell[][], test: (h: string[]) => boolean, max = 30) => {
  for (let i = 0; i < Math.min(grid.length, max); i++) if (test((grid[i] ?? []).map(norm))) return i;
  return -1;
};
const col = (h: string[], ...names: (string | RegExp)[]) => {
  for (const n of names) { const i = h.findIndex((x) => (typeof n === "string" ? x === n : n.test(x))); if (i >= 0) return i; }
  return -1;
};
const cell = (r: Cell[], i: number) => (i >= 0 ? r[i] : undefined);
/** Texte d'une cellule ; une vraie date (classeur Excel) en ISO, un vrai nombre sans notation exponentielle. */
const str = (c: Cell) => c instanceof Date ? (isNaN(c.getTime()) ? "" : c.toISOString()) : typeof c === "number" ? (Number.isFinite(c) ? Dec.from(c).toString() : "") : String(c ?? "").trim();
/** « 726.54USDT », « €1,234.56 », « 0.5 ETH » → nombre et unité éventuelle */
function numUnit(c: Cell, sep: DecimalSep): { n: Dec | null; unit: string } {
  if (typeof c === "number") return { n: Dec.from(c), unit: "" };
  const s = str(c);
  const m = /^([-+]?[\d\s.,\u00a0\u202f]*\d[\d\s.,\u00a0\u202f]*(?:[eE][-+]?\d+)?)\s*([A-Za-z][A-Za-z0-9]{0,11})?$/.exec(s.replace(/^[€$£]\s*/, "").replace(/\s*[€$£]$/, ""));
  if (!m) return { n: parseNumber(s, sep), unit: "" };
  let n: Dec | null;
  if (/[eE][-+]?\d+$/.test(m[1]!)) n = Dec.tryFrom(Number(m[1]!.replace(",", ".")).toFixed(18));
  else n = parseNumber(m[1]!, sep);
  return { n, unit: (m[2] ?? "").toUpperCase() };
}
const sepOf = (rows: Cell[][], cols: number[]) => detectDecimalSeparator(rows.flatMap((r) => cols.filter((c) => c >= 0).map((c) => r[c])));
const abs = (d: Dec | null) => (d ? d.abs().toString() : undefined);
const out = (platform: string, rows: Row[], currency: "EUR" | "USD", skipped: number): AdaptedExport => ({
  platform, currency, skipped,
  grid: [STANDARD_HEADER, ...rows.map((r) => [r.date, r.type, r.asset, r.qty, r.price ?? "", r.total ?? "", r.fee ?? "", r.feeAsset ?? "", r.toAsset ?? "", r.toQty ?? "", r.notes ?? "", r.hash ?? ""])],
});

/** Paire « BTCUSDT », « BTC-USDT », « BTC/USDT », « BTC_USDT » → [base, cotation] */
export function splitPair(p: Cell): [string, string] | null {
  // suffixes de marché (« BTCUSDT_SPBL » de Bitget, « BTC-USDT-SPOT ») retirés d'abord
  const s = str(p).toUpperCase().replace(/\s+/g, "").replace(/[-_](SPBL|SPOT|UMCBL|DMCBL|CMCBL)$/, "");
  const m = /^([A-Z0-9]{2,12})[-/_:]([A-Z0-9]{2,12})$/.exec(s);
  if (m) return [m[1]!, m[2]!];
  for (const q of QUOTES) if (s.length > q.length + 1 && s.endsWith(q)) return [s.slice(0, -q.length), q];
  return null;
}

// ─────────────────────────── Coinbase ──────────────────────────────────

function coinbase(grid: Cell[][]): AdaptedExport | null {
  const hr = findRow(grid, (h) => h.includes("transaction type") && h.some((x) => x.startsWith("quantity transacted")) && h.includes("asset"));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = {
    date: col(h, "timestamp"), type: col(h, "transaction type"), asset: col(h, "asset"), qty: col(h, /^quantity transacted/),
    cur: col(h, "price currency", "spot price currency"), price: col(h, /^(spot )?price at transaction/), sub: col(h, "subtotal"),
    total: col(h, /^total \(inclusive/), fee: col(h, /^fees/), notes: col(h, "notes"), id: col(h, "id"),
  };
  const data = grid.slice(hr + 1).filter((r) => r.some((x) => str(x)));
  const sep = sepOf(data, [c.qty, c.price, c.total, c.fee]);
  let currency: "EUR" | "USD" = "EUR";
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const t = norm(cell(r, c.type));
    const asset = str(cell(r, c.asset)).toUpperCase();
    const q = numUnit(cell(r, c.qty), sep).n;
    const cur = str(cell(r, c.cur)).toUpperCase();
    if (cur === "USD") currency = "USD";
    const price = numUnit(cell(r, c.price), sep).n, total = numUnit(cell(r, c.total), sep).n, sub = numUnit(cell(r, c.sub), sep).n, fee = numUnit(cell(r, c.fee), sep).n;
    const notes = str(cell(r, c.notes));
    const base = { date: str(cell(r, c.date)), asset, qty: abs(q) ?? "", price: abs(price), fee: fee && !fee.isZero() ? abs(fee) : undefined, feeAsset: fee && !fee.isZero() ? cur || undefined : undefined, notes: notes || undefined, hash: str(cell(r, c.id)) || undefined };
    if (!asset || !q || FIAT.has(asset)) { skipped++; continue; } // dépôts / retraits d'euros
    if (/buy/.test(t)) rows.push({ ...base, type: "Buy", total: abs(total ?? sub) });
    else if (/sell/.test(t)) rows.push({ ...base, type: "Sell", total: abs(sub ?? total) });
    else if (/convert/.test(t)) {
      // « Converted 0.1 ETH to 230.5 USDC »
      const m = /convert(?:ed)?\s+([\d.,]+)\s+([A-Z0-9]+)\s+to\s+([\d.,]+)\s+([A-Z0-9]+)/i.exec(notes);
      if (m) rows.push({ ...base, type: "Swap", asset: m[2]!.toUpperCase(), qty: abs(parseNumber(m[1]!, ".")) ?? base.qty, toAsset: m[4]!.toUpperCase(), toQty: abs(parseNumber(m[3]!, ".")), total: abs(sub ?? total) });
      else rows.push({ ...base, type: "NEEDS_REVIEW" });
    } else if (/(staking|reward|interest|income|learning|earn|inflation)/.test(t)) rows.push({ ...base, type: "Staking reward", total: abs(sub ?? total) });
    else if (/(receive|deposit)/.test(t)) rows.push({ ...base, type: "Deposit" });
    else if (/(send|withdraw)/.test(t)) rows.push({ ...base, type: "Withdrawal" });
    else rows.push({ ...base, type: "NEEDS_REVIEW", notes: `Coinbase : ${str(cell(r, c.type))}${notes ? ` — ${notes}` : ""}` });
  }
  return out("Coinbase", rows, currency, skipped);
}

// ─────────────────────────── Crypto.com App ────────────────────────────

const CDC_REWARD = /interest_paid|stake_reward|cashback|reward|referral|reimbursement|admin_wallet_credited|airdrop|rebate|bonus|supercharger|gift/;
const CDC_INTERNAL = /program_created|program_withdrawn|lockup_lock|lockup_unlock|swap_debited|swap_credited|_to_exchange|exchange_to_|dust_conversion_credited_disabled|viban_deposit|viban_card_top_up|crypto_to_van/;

function cryptoCom(grid: Cell[][]): AdaptedExport | null {
  const hr = findRow(grid, (h) => h.includes("transaction kind") && h.includes("to currency") && h.some((x) => x.startsWith("native amount")));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = { date: col(h, /^timestamp/), desc: col(h, "transaction description"), cur: col(h, "currency"), amt: col(h, "amount"), to: col(h, "to currency"), toAmt: col(h, "to amount"), ncur: col(h, "native currency"), namt: col(h, "native amount"), kind: col(h, "transaction kind"), hash: col(h, "transaction hash") };
  const data = grid.slice(hr + 1).filter((r) => r.some((x) => str(x)));
  const sep = sepOf(data, [c.amt, c.toAmt, c.namt]);
  let currency: "EUR" | "USD" = "EUR";
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const kind = norm(cell(r, c.kind));
    const cur = str(cell(r, c.cur)).toUpperCase(), to = str(cell(r, c.to)).toUpperCase();
    const amt = numUnit(cell(r, c.amt), sep).n, toAmt = numUnit(cell(r, c.toAmt), sep).n, native = numUnit(cell(r, c.namt), sep).n;
    if (str(cell(r, c.ncur)).toUpperCase() === "USD") currency = "USD";
    const base = { date: str(cell(r, c.date)), notes: `Crypto.com : ${str(cell(r, c.desc)) || kind}`, hash: str(cell(r, c.hash)) || undefined };
    if (!amt || CDC_INTERNAL.test(kind)) { skipped++; continue; }
    if (kind === "viban_purchase" || kind === "recurring_buy_order") {
      // euros dépensés (« Amount » négatif en EUR) → token reçu (« To Amount »)
      if (to && toAmt && !FIAT.has(to)) rows.push({ ...base, type: "Buy", asset: to, qty: abs(toAmt)!, total: abs(native ?? amt) });
      else { skipped++; }
    } else if (kind === "crypto_purchase" || kind === "van_purchase") rows.push({ ...base, type: "Buy", asset: cur, qty: abs(amt)!, total: abs(native) });
    else if (kind === "crypto_viban_exchange" || kind === "crypto_to_van_sell_order" || kind === "card_top_up") rows.push({ ...base, type: "Sell", asset: cur, qty: abs(amt)!, total: abs(toAmt && FIAT.has(to) ? toAmt : native) });
    else if (kind === "crypto_exchange" || kind === "dust_conversion_debited" || kind === "trading.limit_order.crypto_wallet.exchange") {
      if (to && toAmt) rows.push({ ...base, type: "Swap", asset: cur, qty: abs(amt)!, toAsset: to, toQty: abs(toAmt), total: abs(native) });
      else skipped++;
    } else if (kind === "dust_conversion_credited") skipped++; // l'autre moitié de la conversion de poussière (déjà lue)
    else if (CDC_REWARD.test(kind)) {
      if (amt.isPos()) rows.push({ ...base, type: "Staking reward", asset: cur, qty: abs(amt)!, total: abs(native) });
      else skipped++;
    } else if (kind === "crypto_withdrawal" || kind === "crypto_payment") rows.push({ ...base, type: "Withdrawal", asset: cur, qty: abs(amt)! });
    else if (kind === "crypto_deposit") rows.push({ ...base, type: "Deposit", asset: cur, qty: abs(amt)! });
    else if (FIAT.has(cur)) skipped++;
    else rows.push({ ...base, type: "NEEDS_REVIEW", asset: cur, qty: abs(amt)! });
  }
  return out("Crypto.com", rows, currency, skipped);
}

// ─────────────────────────── Bitpanda ──────────────────────────────────

function bitpanda(grid: Cell[][]): AdaptedExport | null {
  const hr = findRow(grid, (h) => h.includes("in/out") && h.includes("amount asset") && h.includes("transaction type"));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = { id: col(h, "transaction id"), date: col(h, "timestamp"), type: col(h, "transaction type"), io: col(h, "in/out"), fiatAmt: col(h, "amount fiat"), fiat: col(h, "fiat"), amt: col(h, "amount asset"), asset: col(h, "asset"), price: col(h, "asset market price"), cls: col(h, "asset class"), fee: col(h, "fee"), feeAsset: col(h, "fee asset") };
  const data = grid.slice(hr + 1).filter((r) => r.some((x) => str(x)));
  const sep = sepOf(data, [c.fiatAmt, c.amt, c.price, c.fee]);
  let currency: "EUR" | "USD" = "EUR";
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const t = norm(cell(r, c.type)), io = norm(cell(r, c.io));
    const asset = str(cell(r, c.asset)).toUpperCase();
    const cls = norm(cell(r, c.cls));
    if (str(cell(r, c.fiat)).toUpperCase() === "USD") currency = "USD";
    const q = numUnit(cell(r, c.amt), sep).n, fiatAmt = numUnit(cell(r, c.fiatAmt), sep).n, price = numUnit(cell(r, c.price), sep).n, fee = numUnit(cell(r, c.fee), sep).n;
    if (!q || !asset || cls.startsWith("fiat") || FIAT.has(asset)) { skipped++; continue; }
    const feeAsset = str(cell(r, c.feeAsset)).toUpperCase();
    const base = { date: str(cell(r, c.date)), asset, qty: abs(q)!, price: abs(price), fee: fee && !fee.isZero() ? abs(fee) : undefined, feeAsset: fee && !fee.isZero() ? feeAsset || undefined : undefined, hash: str(cell(r, c.id)) || undefined };
    if (t === "buy") rows.push({ ...base, type: "Buy", total: abs(fiatAmt) });
    else if (t === "sell") rows.push({ ...base, type: "Sell", total: abs(fiatAmt) });
    else if (/reward|staking|interest|bonus|airdrop/.test(t) || (t === "transfer" && /stak|reward/.test(norm(r.join(" "))))) rows.push({ ...base, type: "Staking reward", total: abs(fiatAmt) });
    else if (t === "deposit" || (t === "transfer" && io === "incoming")) rows.push({ ...base, type: "Deposit" });
    else if (t === "withdrawal" || (t === "transfer" && io === "outgoing")) rows.push({ ...base, type: "Withdrawal" });
    else rows.push({ ...base, type: "NEEDS_REVIEW", notes: `Bitpanda : ${t} ${io}` });
  }
  return out("Bitpanda", rows, currency, skipped);
}

/** Décalage (minutes) d'un fuseau nommé (« Europe/Amsterdam ») à une date locale : heure d'été comprise. */
export function zoneOffset(zone: string, localIso: string): number | null {
  const at = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Math.round((Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(ms / 1000) * 1000) / 60000);
  };
  const local = Date.parse(localIso);
  // deux passes : le décalage dépend de l'instant UTC, lui-même déduit du décalage (nuits de changement d'heure)
  try { return at(local - at(local) * 60000); } catch { return null; }
}

// ─────────────────────────── Bitvavo (historique CSV récent) ────────────
// Format documenté : https://taxchain.eu/en/sources/bitvavo
// Montant brut déduit du montant payé / reçu, contrôlé par quantité × cours (à l'arrondi près).
function bitvavo(grid: Cell[][]): AdaptedExport | null {
  const hr = findRow(grid, h => ["timezone", "date", "time", "type", "currency", "amount", "quote currency", "quote price", "received / paid currency", "received / paid amount", "fee currency", "fee amount", "status"].every(x => h.includes(x)));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = { tz: col(h, "timezone"), date: col(h, "date"), time: col(h, "time"), type: col(h, "type"), asset: col(h, "currency"), qty: col(h, "amount"), quote: col(h, "quote currency"), price: col(h, "quote price"), paid: col(h, "received / paid amount"), paidAsset: col(h, "received / paid currency"), fee: col(h, "fee amount"), feeAsset: col(h, "fee currency"), status: col(h, "status"), id: col(h, "transaction id") };
  const data = grid.slice(hr + 1).filter(r => r.some(x => str(x)));
  const sep = sepOf(data, [c.qty, c.price, c.paid, c.fee]);
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const t = norm(cell(r, c.type)).replace(/_/g, " "), status = norm(cell(r, c.status));
    const asset = str(cell(r, c.asset)).toUpperCase(), quote = str(cell(r, c.quote)).toUpperCase(), paidAsset = str(cell(r, c.paidAsset)).toUpperCase();
    const q = numUnit(cell(r, c.qty), sep).n?.abs(), price = numUnit(cell(r, c.price), sep).n?.abs(), paid = numUnit(cell(r, c.paid), sep).n?.abs();
    const fee = numUnit(cell(r, c.fee), sep).n?.abs(), feeAsset = str(cell(r, c.feeAsset)).toUpperCase();
    const zone = str(cell(r, c.tz)), tz = zone.toUpperCase(), dayCell = cell(r, c.date), timeCell = cell(r, c.time);
    const day = dayCell instanceof Date ? str(dayCell).slice(0, 10) : str(dayCell);
    const time = timeCell instanceof Date ? str(timeCell).slice(11, 19) : typeof timeCell === "number" && timeCell >= 0 && timeCell < 1 ? new Date(Math.round(timeCell * 86400) * 1000).toISOString().slice(11, 19) : str(timeCell).replace(/[.,]\d+$/, "");
    const iso = /^\d{1,2}:\d{2}(:\d{2})?$/.test(time) ? parseDate(day + " " + time) : null;
    const offset = /^(UTC|GMT|Z)$/.test(tz) ? 0 : tz === "CET" ? 60 : tz === "CEST" ? 120 : iso && zone.includes("/") ? zoneOffset(zone, iso) : headerUtcOffset(tz);
    const date = iso && offset !== null ? new Date(Date.parse(iso) - offset * 60000).toISOString() : "";
    const base = { date, asset, qty: q?.toString() ?? str(cell(r, c.qty)), fee: fee?.isPos() ? fee.toString() : undefined, feeAsset: fee?.isPos() ? feeAsset : undefined, hash: str(cell(r, c.id)) || undefined, notes: "Bitvavo : " + str(cell(r, c.type)) };
    // Le type non reconnu rend la ligne non importable et visible dans l'aperçu.
    const review = (reason: string) => rows.push({ ...base, asset: asset || "INCONNU", type: "NEEDS_REVIEW", notes: base.notes + " — " + reason });
    if (!date || !asset || !q?.isPos() || !/^(completed|complete|success|successful|filled)$/.test(status) || (fee?.isPos() && (!feeAsset || (FIAT.has(feeAsset) && feeAsset !== "EUR"))) || (str(cell(r, c.fee)) && !fee && !/^(-|—|n\/a)$/i.test(str(cell(r, c.fee))))) { review("date, état, quantité ou frais ambigus"); continue; }
    if (t === "buy" || t === "sell") {
      const buy = t === "buy";
      if (!price?.isPos() || !paid?.isPos() || !quote || paidAsset !== quote || FIAT.has(asset) || (FIAT.has(quote) && quote !== "EUR") || (fee?.isPos() && feeAsset === asset)) { review("contrepartie ou frais ambigus"); continue; }
      // « Payé / reçu » comprend les frais (net) ou non (brut) selon les lignes : on garde la lecture la plus
      // proche de quantité × cours. Le fichier arrondit montants et cours : tolérance 0,2 % (au moins 2 centimes).
      const expected = q.mul(price);
      const withoutFee = fee?.isPos() && feeAsset === quote ? (buy ? paid.sub(fee) : paid.add(fee)) : paid;
      const gap = (x: Dec) => x.sub(expected).abs();
      const gross = gap(withoutFee).lte(gap(paid)) ? withoutFee : paid;
      if (!gross.isPos() || gap(gross).gt(Dec.max(expected.mul("0.002"), Dec.from("0.02")))) { review("montants incohérents"); continue; }
      if (quote === "EUR") rows.push({ ...base, type: buy ? "Buy" : "Sell", total: gross.toString() });
      else if (buy) rows.push({ ...base, type: "Swap", asset: quote, qty: gross.toString(), toAsset: asset, toQty: q.toString() });
      else rows.push({ ...base, type: "Swap", toAsset: quote, toQty: gross.toString() });
    } else if ((t === "deposit" || t === "withdrawal") && FIAT.has(asset)) { skipped++; // virements en euros : comme les autres plateformes
    } else if (t === "deposit" || t === "withdrawal") {
      rows.push({ ...base, type: t === "deposit" ? "Deposit" : "Withdrawal" });
    } else if (["staking", "fixed staking", "staking reward", "coin reward", "reward"].includes(t) && !FIAT.has(asset)) {
      if (fee?.isPos()) { review("frais sur récompense à vérifier"); continue; }
      rows.push({ ...base, type: "Staking reward" });
    } else if (["affiliate", "distribution", "rebate"].includes(t) && !FIAT.has(asset)) {
      rows.push({ ...base, type: "Airdrop" });
    } else review("opération non prise en charge : " + t);
  }
  return out("Bitvavo", rows, "EUR", skipped);
}

// ─────────────────────────── Exports « par paire » ─────────────────────

function pairTrades(grid: Cell[][]): AdaptedExport | null {
  const isPair = (x: string) => /^(spot )?(pairs?|symbol|instrument|market|trading pair|contract|instrument id|marché|paire)$/.test(x);
  const hr = findRow(grid, (h) => h.some(isPair) && h.some((x) => /^(side|direction|action|type|order side|trade type|sens|buy\/sell)$/.test(x)));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  // noms EXACTS (éventuellement suivis d'une précision entre parenthèses : « Filled Volume (USDT) ») —
  // « filled » seul attrapait « Filled Value » ou « Filled Price »
  const exact = (...names: string[]) => new RegExp(`^(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|")})\\s*(\\(.*\\))?$`);
  const c = {
    date: col(h, exact("date", "time", "timestamp", "trade time", "filled time", "order time", "created time", "transaction time", "date(utc)", "time(utc)", "datetime", "heure", "date et heure")),
    pair: h.findIndex(isPair),
    side: col(h, exact("side", "direction", "action", "order side", "buy/sell", "sens"), exact("type", "trade type")),
    price: col(h, exact("filled price", "avg. filled price", "avg. price", "average price", "average filled price", "price", "deal price", "executed price", "prix")),
    qty: col(h, exact("filled quantity", "filled amount", "filled qty", "executed", "executed qty", "quantity", "amount", "size", "deal amount", "qty", "quantité")),
    value: col(h, exact("filled value", "filled volume", "filled total", "total", "turnover", "volume", "deal funds", "order value", "trading volume", "montant")),
    fee: col(h, exact("fee", "fees", "trading fee", "commission", "frais")),
    feeAsset: col(h, exact("fee coin", "fee currency", "fee asset", "fee unit", "fee ccy", "fee symbol", "devise des frais")),
    id: col(h, exact("trade id", "transaction id", "order no.", "order no", "order id", "id")),
  };
  // fuseau horaire annoncé par l'en-tête de la date (« Filled Time(UTC+08:00) ») : dates ramenées en UTC
  const tz = c.date >= 0 ? headerUtcOffset(grid[hr]![c.date]) : null;
  if (c.pair < 0 || c.side < 0 || c.qty < 0 || c.date < 0) return null;
  const data = grid.slice(hr + 1).filter((r) => r.some((x) => str(x)));
  const sep = sepOf(data, [c.price, c.qty, c.value, c.fee]);
  const rows: Row[] = [];
  let skipped = 0, currency: "EUR" | "USD" = "EUR";
  for (const r of data) {
    const pair = splitPair(cell(r, c.pair));
    const side = norm(cell(r, c.side));
    const q = numUnit(cell(r, c.qty), sep), v = numUnit(cell(r, c.value), sep), p = numUnit(cell(r, c.price), sep), f = numUnit(cell(r, c.fee), sep);
    if (!pair || !q.n || q.n.isZero()) { skipped++; continue; }
    const [b, quote] = pair;
    const value = v.n ?? (p.n ? q.n.abs().mul(p.n) : null);
    const buy = /buy|achat|^b$|long|open long/.test(side), sell = /sell|vente|^s$|short|close long/.test(side);
    if (!buy && !sell) { skipped++; continue; }
    const feeAsset = (str(cell(r, c.feeAsset)) || f.unit).toUpperCase() || undefined;
    const iso = parseDate(cell(r, c.date));
    const date = iso && tz ? new Date(Date.parse(iso) - tz * 60000).toISOString() : str(cell(r, c.date));
    const base = { date, fee: f.n && !f.n.isZero() ? abs(f.n) : undefined, feeAsset: f.n && !f.n.isZero() ? feeAsset : undefined, hash: str(cell(r, c.id)) || undefined, price: abs(p.n) };
    if (quote === "USD") currency = "USD";
    if (FIAT.has(quote)) rows.push({ ...base, type: buy ? "Buy" : "Sell", asset: b, qty: abs(q.n)!, total: abs(value) });
    // achat BTC contre USDT = échange USDT → BTC ; vente = échange BTC → USDT
    else if (buy) rows.push({ ...base, type: "Swap", asset: quote, qty: abs(value) ?? "", toAsset: b, toQty: abs(q.n), price: undefined });
    else rows.push({ ...base, type: "Swap", asset: b, qty: abs(q.n)!, toAsset: quote, toQty: abs(value), price: undefined });
  }
  const platform = /^(spot pairs)$/.test(h[c.pair] ?? "") ? "Bybit" : /instrument/.test(h[c.pair] ?? "") ? "OKX" : "Échange par paires";
  return out(platform, rows, currency, skipped);
}

/** Format de plateforme reconnu → tableau standard ; null si le fichier n'est d'aucune de ces familles. */
export function adaptExport(grid: Cell[][]): AdaptedExport | null {
  for (const f of [coinbase, cryptoCom, bitpanda, bitvavo, pairTrades]) {
    const r = f(grid);
    if (r && r.grid.length > 1) return r;
  }
  return null;
}
