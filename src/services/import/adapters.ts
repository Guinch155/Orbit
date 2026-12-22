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
import { detectDecimalSeparator, headerUtcOffset, absoluteImportDate, shiftImportDate, parseDate, parseNumber, type Cell, type DecimalSep } from "./importer";

/** En-tête standard compris par l'import générique (voir SYNONYMS d'importer.ts). */
export const STANDARD_HEADER = ["Date (UTC)", "Type", "Asset", "Quantity", "Price", "Total", "Fee", "Fee currency", "Received asset", "Received quantity", "Notes", "Tx hash"];
type Row = { date: string; type: string; asset: string; qty: string; price?: string; total?: string; fee?: string; feeAsset?: string; toAsset?: string; toQty?: string; notes?: string; hash?: string };

export interface AdaptedExport { platform: string; grid: Cell[][]; currency: "EUR" | "USD"; skipped: number; /** historique d'ordres par paire (format générique) */ pairs?: boolean; /** une ligne = une exécution (voir ImportOptions.executions) */ executions?: boolean }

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
    // ETH2 : ancien nom de l'ETH mis en staking chez Coinbase, même token
    const asset = str(cell(r, c.asset)).toUpperCase().replace(/^ETH2$/, "ETH");
    const q = numUnit(cell(r, c.qty), sep).n;
    const cur = str(cell(r, c.cur)).toUpperCase();
    if (cur === "USD") currency = "USD";
    const price = numUnit(cell(r, c.price), sep).n, total = numUnit(cell(r, c.total), sep).n, sub = numUnit(cell(r, c.sub), sep).n, fee = numUnit(cell(r, c.fee), sep).n;
    const notes = str(cell(r, c.notes));
    const base = { date: str(cell(r, c.date)), asset, qty: abs(q) ?? "", price: abs(price), fee: fee && !fee.isZero() ? abs(fee) : undefined, feeAsset: fee && !fee.isZero() ? cur || undefined : undefined, notes: notes || undefined, hash: str(cell(r, c.id)) || undefined };
    if (!asset || !q || FIAT.has(asset)) { skipped++; continue; } // dépôts / retraits d'euros
    // Passage en staking / hors staking, coffre, migration : mêmes tokens, même compte — jamais une récompense
    if (/(staking|unstaking) transfer|deprecation|vault|asset migration/.test(t)) { skipped++; continue; }
    // « Total » comprend les frais, qui sont comptés à part : montant hors frais = sous-total (sinon total − frais)
    if (/buy/.test(t)) rows.push({ ...base, type: "Buy", total: abs(sub ?? (total && fee ? total.abs().sub(fee.abs()) : total)) });
    else if (/sell/.test(t)) rows.push({ ...base, type: "Sell", total: abs(sub ?? total) });
    else if (/convert/.test(t)) {
      // « Converted 0.1 ETH to 230.5 USDC »
      const m = /convert(?:ed)?\s+([\d.,]+)\s+([A-Z0-9]+)\s+to\s+([\d.,]+)\s+([A-Z0-9]+)/i.exec(notes);
      if (m) rows.push({ ...base, type: "Swap", asset: m[2]!.toUpperCase(), qty: abs(parseNumber(m[1]!, ".")) ?? base.qty, toAsset: m[4]!.toUpperCase(), toQty: abs(parseNumber(m[3]!, ".")), total: abs(sub ?? total) });
      else rows.push({ ...base, type: "NEEDS_REVIEW" });
    } else if (/(staking|reward|interest|income|learning|earn|inflation)/.test(t)) rows.push({ ...base, type: "Staking reward", total: abs(sub ?? total) });
    // « Exchange / Pro Deposit » : envoyé vers Coinbase Exchange, donc une sortie (et « Withdrawal » un retour)
    else if (/^(exchange|pro|prime|advanced)\b.*deposit/.test(t)) rows.push({ ...base, type: "Withdrawal" });
    else if (/^(exchange|pro|prime|advanced)\b.*withdraw/.test(t)) rows.push({ ...base, type: "Deposit" });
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

function bitpanda(grid: Cell[][], zone = ""): AdaptedExport | null {
  const hr = findRow(grid, (h) => h.includes("in/out") && h.includes("amount asset") && h.includes("transaction type"));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = { id: col(h, "transaction id"), date: col(h, "timestamp", /^timestamp \(/), type: col(h, "transaction type"), io: col(h, "in/out"), fiatAmt: col(h, "amount fiat"), fiat: col(h, "fiat"), amt: col(h, "amount asset"), asset: col(h, "asset"), price: col(h, "asset market price"), cls: col(h, "asset class"), fee: col(h, "fee"), feeAsset: col(h, "fee asset") };
  const data = grid.slice(hr + 1).filter((r) => r.some((x) => str(x)));
  const sep = sepOf(data, [c.fiatAmt, c.amt, c.price, c.fee]);
  const currencies = new Set(data.map(r => str(cell(r,c.fiat)).toUpperCase()).filter(x => x === "EUR" || x === "USD"));
  const currency = currencies.size === 1 && currencies.has("USD") ? "USD" : "EUR";
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const t = norm(cell(r, c.type)), io = norm(cell(r, c.io));
    const asset = str(cell(r, c.asset)).toUpperCase();
    const cls = norm(cell(r, c.cls));
    const fiat = str(cell(r,c.fiat)).toUpperCase();
    const q = numUnit(cell(r, c.amt), sep).n, fiatAmt = numUnit(cell(r, c.fiatAmt), sep).n, price = numUnit(cell(r, c.price), sep).n, fee = numUnit(cell(r, c.fee), sep).n;
    if (cls.startsWith("fiat") || FIAT.has(asset)) { skipped++; continue; }
    const feeAsset = str(cell(r, c.feeAsset)).toUpperCase();
    const base = { date: accountDate(cell(r,c.date),grid[hr]![c.date],true,zone), asset: asset || "INCONNU", qty: abs(q)??"", price: abs(price), fee: fee && !fee.isZero() ? abs(fee) : undefined, feeAsset: fee && !fee.isZero() ? feeAsset || undefined : undefined, hash: str(cell(r, c.id)) || undefined };
    const review = () => rows.push({...base,type:"NEEDS_REVIEW",notes:`Bitpanda : ${t} ${io}`});
    if (!base.date || !asset || !q || q.isZero() || (cls && !/^(crypto|digital asset)/.test(cls)) || (str(cell(r,c.fee)) && str(cell(r,c.fee)) !== "-" && !fee) || (fee && !fee.isZero() && !feeAsset) || (fiatAmt && !fiatAmt.isZero() && fiat!==currency)) { review(); continue; }
    if ((t==="buy"||t==="sell") && (!fiatAmt || fiatAmt.isZero() || fiat!==currency || (t==="buy"?io!=="incoming":io!=="outgoing"))) { review();continue; }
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

// ────────────────── Journaux de solde des exchanges ─────────────────────
// Le journal est lu comme des mouvements signés, jamais comme une liste d'ordres.
// Les frais sont positifs dans la représentation interne ; les montants bruts
// excluent les frais. Un groupe incomplet n'est jamais transformé en achat/vente.
type AccountLeg = { date: string; asset: string; amount: Dec | null; fee: Dec | null; type: string; note: string; id?: string; group?: string; pair?: [string, string] | null; invalid?: boolean };
function accountDate(v: Cell, header: Cell, requireZone = false, chosenZone = ""): string {
  const raw = str(v);
  // Les archives API peuvent fournir des millisecondes en texte.
  if (/^\d{13}$/.test(raw)) return new Date(Number(raw)).toISOString();
  const annotated = /(?:UTC|GMT)/i.test(str(header));
  const explicit = absoluteImportDate(v);
  if (requireZone && !annotated && !explicit && !chosenZone) return "";
  const iso = parseDate(v);
  if (!iso) return "";
  if (explicit) return iso;
  if (annotated) {
    const tz = headerUtcOffset(header);
    return tz ? new Date(Date.parse(iso) - tz * 60000).toISOString() : iso;
  }
  if (chosenZone === "Europe/Paris") {
    const offset = zoneOffset(chosenZone, iso);
    if (offset === null) return "";
    const ms = Date.parse(iso) - offset * 60000;
    // Refuser une heure locale inexistante ou répétée lors du changement d'heure.
    const options: Intl.DateTimeFormatOptions = {year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"};
    const utc = new Intl.DateTimeFormat("en-GB",{...options,timeZone:"UTC"}).format(Date.parse(iso));
    const local = new Intl.DateTimeFormat("en-GB",{...options,timeZone:chosenZone});
    if (local.format(ms) !== utc || local.format(ms-3600000) === utc || local.format(ms+3600000) === utc) return "";
    return new Date(ms).toISOString();
  }
  if (chosenZone && chosenZone !== "UTC" && !/^UTC[+-](?:0[0-9]|1[0-4]):[0-5][0-9]$/.test(chosenZone)) return "";
  const tz = headerUtcOffset(chosenZone);
  return tz ? new Date(Date.parse(iso) - tz * 60000).toISOString() : iso;
}
/** Égalité à l'arrondi du fichier près (dernières décimales) : 0,0001 % au plus, jamais un écart réel. */
const sameAmount = (a: Dec, b: Dec) => a.sub(b).abs().lte(Dec.max(a.abs(), b.abs()).mul("0.000001"));
const keyType = (v: Cell) => norm(v).replace(/[_-]+/g, " ").trim();
const accountNum = (v: Cell, sep: DecimalSep) => numUnit(v, sep).n;
function accountFee(v: Cell, sep: DecimalSep, sign: 1 | -1 = 1): Dec | null {
  return str(v) === "" || str(v) === "-" ? Dec.ZERO : accountNum(v, sep)?.mul(sign) ?? null;
}
function accountRows(platform: string, legs: AccountLeg[]): AdaptedExport {
  const rows: Row[] = [];
  let skipped = 0;
  const base = (l: AccountLeg): Row => ({ date: l.date, type: l.type, asset: l.asset || "INCONNU", qty: l.amount?.abs().toString() ?? "", notes: platform + " : " + l.note, hash: l.id || undefined });
  const review = (l: AccountLeg, why: string) => rows.push({ ...base(l), type: "NEEDS_REVIEW", notes: platform + " : " + l.note + " — " + why });
  const invalid = (l: AccountLeg) => l.invalid || !l.date || !l.asset || !l.amount || !l.fee || l.fee.isNeg() || (FIAT.has(l.asset) && l.asset !== "EUR");
  const groups = new Map<string, AccountLeg[]>();
  for (const l of legs) {
    if (l.type === "TRADE") {
      if (!l.group) review(l, "contrepartie non identifiable");
      else (groups.get(l.group) ?? groups.set(l.group, []).get(l.group)!).push(l);
      continue;
    }
    if (invalid(l)) { review(l, "date, montant ou frais à vérifier"); continue; }
    const a = l.amount!, f = l.fee!;
    if (l.type === "INTERNAL") {
      // Même portefeuille d'exchange : ne jamais créer de nouvelle acquisition.
      if (f.isPos()) review(l, "frais sur transfert interne à vérifier");
      else skipped++;
      continue;
    }
    if (l.type === "DEPOSIT" || l.type === "WITHDRAWAL") {
      if (FIAT.has(l.asset)) { skipped++; continue; }
      if (l.type === "DEPOSIT" ? !a.isPos() : !a.isNeg()) { review(l, "sens du mouvement incohérent"); continue; }
    } else if (l.type === "STAKING_REWARD" || l.type === "AIRDROP") {
      if (!a.isPos() || FIAT.has(l.asset)) { review(l, "récompense ambiguë"); continue; }
    } else if (l.type === "FEE") {
      if (FIAT.has(l.asset) || !a.isNeg() || !f.isZero()) { review(l, "frais isolés ambigus"); continue; }
    } else { review(l, "opération non prise en charge"); continue; }
    rows.push({ ...base(l), fee: f.isPos() ? f.toString() : undefined, feeAsset: f.isPos() ? l.asset : undefined });
  }
  for (const raw of groups.values()) {
    // Ordre exécuté en plusieurs fois à la même seconde : une jambe par monnaie (montants et frais additionnés),
    // seulement si toutes les lignes sont lisibles et de même sens pour chaque monnaie.
    const byAsset = new Map<string, AccountLeg[]>();
    for (const l of raw) (byAsset.get(l.asset) ?? byAsset.set(l.asset, []).get(l.asset)!).push(l);
    const mergeable = raw.length > 2 && !raw.some(invalid) && [...byAsset.values()].every(ls => ls.every(l => l.amount!.isNeg()) || ls.every(l => l.amount!.isPos()));
    const group = !mergeable ? raw : [...byAsset.values()].map(ls => ({ ...ls[0]!, amount: Dec.sum(ls.map(l => l.amount!)), fee: Dec.sum(ls.map(l => l.fee!)) }));
    const outs = group.filter(l => l.amount?.isNeg()), ins = group.filter(l => l.amount?.isPos());
    const o = outs[0], i = ins[0];
    const fail = (why: string) => raw.forEach(l => review(l, why));
    if (group.length !== 2 || !o || !i || o.asset === i.asset || group.some(invalid) || o.date !== i.date || group.some(l => l.pair && !(l.pair.includes(o.asset) && l.pair.includes(i.asset)))) { fail("échange incomplet ou ambigu"); continue; }
    const withFee = group.filter(l => l.fee!.isPos());
    // L'import générique ne sait porter qu'un token de frais ; pas de perte de frais.
    if (withFee.length > 1 || (FIAT.has(o.asset) && FIAT.has(i.asset)) || (o.group?.startsWith("fiat|") && o.asset !== "EUR" && i.asset !== "EUR")) { fail("deux frais ou deux monnaies fiat"); continue; }
    const f = withFee[0];
    const common = { date: o.date, notes: platform + " : échange", hash: o.id && i.id ? [o.id, i.id].sort().join(":") : undefined, fee: f?.fee?.toString(), feeAsset: f?.asset };
    if (o.asset === "EUR") rows.push({ ...common, type: "BUY", asset: i.asset, qty: i.amount!.toString(), total: o.amount!.abs().toString() });
    else if (i.asset === "EUR") rows.push({ ...common, type: "SELL", asset: o.asset, qty: o.amount!.abs().toString(), total: i.amount!.toString() });
    else rows.push({ ...common, type: "SWAP", asset: o.asset, qty: o.amount!.abs().toString(), toAsset: i.asset, toQty: i.amount!.toString() });
  }
  return out(platform, rows, "EUR", skipped);
}

// Bybit Account Change Details (UTA, Funding, Spot).
// https://support.rikyu.io/rikyu/help/bybit-csv-export/
// https://bybit-exchange.github.io/docs/v5/account/transaction-log
function bybitHistory(grid: Cell[][]): AdaptedExport | null {
  const hr = findRow(grid, h => h.includes("uid") && h.includes("type") &&
    ((h.includes("currency") && h.includes("cash flow") && h.includes("change") && h.includes("fee paid") && h.includes("wallet balance") && h.includes("contract")) ||
    (h.includes("coin") && ((h.includes("qty") && h.includes("account balance")) || (h.includes("amount") && h.includes("wallet balance"))))) &&
    h.some(x => /^(date & )?time\s*\(utc\)$/.test(x)));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm), uta = h.includes("cash flow");
  const c = { uid: col(h, "uid"), date: col(h, /^(date & )?time\s*\(utc\)$/), asset: col(h, "currency", "coin"), type: col(h, "type"), amount: col(h, "cash flow", "qty", "amount"), fee: col(h, "fee paid"), change: col(h, "change"), funding: col(h, "funding"), pair: col(h, "contract"), direction: col(h, "direction"), id: col(h, "trade id", "transaction id"), action: col(h, "action") };
  const data = grid.slice(hr + 1).filter(r => r.some(x => str(x))), sep = sepOf(data, [c.amount,c.fee,c.change,c.funding]);
  const legs: AccountLeg[] = [];
  for (const r of data) {
    const t = keyType(cell(r,c.type)), action = keyType(cell(r,c.action)), date = accountDate(cell(r,c.date),grid[hr]![c.date]), asset = str(cell(r,c.asset)).toUpperCase();
    let amount = accountNum(cell(r,c.amount),sep), fee = accountFee(cell(r,c.fee),sep);
    const change = accountNum(cell(r,c.change),sep), funding = accountFee(cell(r,c.funding),sep);
    const id = str(cell(r,c.id)) || undefined, pair = splitPair(cell(r,c.pair));
    let type = "UNKNOWN";
    if (/^(deposit|crypto deposit)$/.test(t)) type = "DEPOSIT";
    else if (/^(withdraw|withdrawal|crypto withdrawal)$/.test(t)) type = "WITHDRAWAL";
    else if (/^(transfer in|transfer out|internal transfer|transfer)$/.test(t)) type = "INTERNAL";
    else if (/^(staking reward|staking income|interest|earn interest|earn reward)$/.test(t)) type = "STAKING_REWARD";
    else if (/^(airdrop|reward|referral reward|cashback)$/.test(t)) type = "AIRDROP";
    else if (/^(fee|withdrawal fee)$/.test(t) && !uta) type = "FEE";
    else if (uta && t === "trade" && pair && !/futures|perpetual|option|liquidation/.test(action)) type = "TRADE";
    const direction = keyType(cell(r,c.direction));
    // Hors UTA, les types de dépôt/retrait/cotisation donnent le sens même si QTY est positif.
    // Journal de solde : la quantité d'un retrait est ce qui quitte le compte, frais compris. Il est donc importé tel
    // quel (le refuser laisserait des tokens déjà partis) ; l'écart avec le montant reçu correspond aux frais de réseau.
    if (!uta && type === "DEPOSIT" && amount) amount = amount.abs();
    if (!uta && type === "WITHDRAWAL" && amount) amount = amount.abs().neg();
    if (!uta && type === "FEE" && amount) amount = amount.abs().neg();
    const invalid = uta ? !amount || !fee || !change || !funding || !funding.isZero() || !sameAmount(amount.sub(fee), change) : false;
    // Aucun rapprochement sur la seule date : trade ID, ou paire/direction/date exactement identiques avec deux jambes.
    const group = type === "TRADE" ? id ? [str(cell(r,c.uid)),id].join("|") : date && pair && /^(buy|sell)$/.test(direction) ? [str(cell(r,c.uid)),date,pair.join("/"),direction].join("|") : undefined : undefined;
    legs.push({date,asset,amount,fee,type,note:t + (action ? " / " + action : ""),id,group,pair,invalid});
  }
  return accountRows("Bybit",legs);
}

// OKX Trading / Funding History : une ligne par monnaie de solde.
// https://www.okx.com/en-us/help/how-to-check-download-order-history-position-history-and-trading-history
// https://taxchain.eu/en/sources/okx
function okxHistory(grid: Cell[][], chosenZone = ""): AdaptedExport | null {
  const hr = findRow(grid,h => h.some(x=>/^time(?:\s*\(.*\))?$/.test(x)) &&
    ((h.includes("trade type") && h.includes("order id") && h.includes("balance change") && (h.includes("balance unit") || h.includes("unit")) && h.includes("fee")) ||
    (h.includes("before balance") && h.includes("after balance") && h.includes("symbol") && h.includes("type") && h.includes("amount"))));
  if (hr < 0) return null;
  const h=grid[hr]!.map(norm), trading=h.includes("trade type");
  const c={date:col(h,/^time(?:\s*\(.*\))?$/), id:col(h,"id","bill id","user id"), order:col(h,"order id"), product:col(h,"trade type"), action:col(h,"action","type"), asset:trading?(col(h,"balance unit")>=0?col(h,"balance unit"):h.lastIndexOf("unit")):col(h,"symbol"), pair:col(h,"symbol","instrument"), amt:col(h,"amount"), fee:col(h,"fee"), feeUnit:col(h,"fee unit"), change:col(h,"balance change"), before:col(h,"before balance"), after:col(h,"after balance"), status:col(h,"status"), pnl:col(h,"pnl","pl")};
  const data=grid.slice(hr+1).filter(r=>r.some(x=>str(x))), sep=sepOf(data,[c.amt,c.fee,c.change,c.before,c.after,c.pnl]);
  const legs:AccountLeg[]=[];
  for(const r of data) {
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,chosenZone), asset=str(cell(r,c.asset)).toUpperCase(), product=keyType(cell(r,c.product)), action=keyType(cell(r,c.action));
    const id=c.id>=0 && h[c.id]!=="user id" ? str(cell(r,c.id))||undefined : undefined;
    const order=str(cell(r,c.order)), pair=trading?splitPair(cell(r,c.pair)):undefined;
    const fee=accountFee(cell(r,c.fee),sep,trading?-1:1);
    const feeUnit=str(cell(r,c.feeUnit)).toUpperCase();
    const before=accountNum(cell(r,c.before),sep), after=accountNum(cell(r,c.after),sep);
    const delta=trading?accountNum(cell(r,c.change),sep):before&&after?after.sub(before):null;
    const principal=delta&&fee?delta.add(fee):null;
    let type="UNKNOWN", invalid=!delta||!fee||(fee.isPos()&&!!feeUnit&&feeUnit!==asset);
    if(trading) {
      if((product==="spot"||product==="convert") && /^(buy|sell)$/.test(action) && pair) type="TRADE";
      else if(product==="transfer" && /^(transfer|transfer in|transfer out|buy|sell|in|out)$/.test(action)) type="INTERNAL";
      else if(/^(staking reward|earn interest|interest|staking)$/.test(action) && /^(earn|staking)$/.test(product)) type="STAKING_REWARD";
      // Pas de valeur de PnL de dérivé réinterprétée en spot.
      const pnl=accountFee(cell(r,c.pnl),sep);
      if(type==="TRADE" && (!pnl || !pnl.isZero())) invalid=true;
    } else {
      if(/^(deposit|crypto deposit)$/.test(action)) type="DEPOSIT";
      else if(/^(withdrawal|withdraw|crypto withdrawal)$/.test(action)) type="WITHDRAWAL";
      else if(/^(transfer|transfer in|transfer out|internal transfer|funding to trading|trading to funding)$/.test(action)) type="INTERNAL";
      else if(/^(staking reward|earn interest|interest)$/.test(action)) type="STAKING_REWARD";
      else if(/^(airdrop|reward|referral reward)$/.test(action)) type="AIRDROP";
      const amount=accountNum(cell(r,c.amt),sep)?.abs();
      const status=keyType(cell(r,c.status));
      if(status && !/^(success|successful|completed|complete|credited)$/.test(status)) invalid=true;
      if(type==="WITHDRAWAL" && c.fee<0) invalid=true;
      if(type!=="INTERNAL" && (!amount||!principal||!sameAmount(principal.abs(), amount))) invalid=true;
    }
    legs.push({date,asset,amount:principal,fee,type,note:[product,action].filter(Boolean).join(" / "),id,pair,group:type==="TRADE" && date && (order||id) ? [order||id,date,pair?.join("/")].join("|"):undefined,invalid});
  }
  return accountRows("OKX",legs);
}

// KuCoin Order Center : account statements, Earn profit et convert orders.
// https://taxchain.eu/en/sources/kucoin
function kucoinHistory(grid: Cell[][], chosenZone = ""): AdaptedExport | null {
  const hr=findRow(grid,h=>h.includes("uid") && h.includes("account type") && (
    (h.includes("currency") && h.includes("side") && h.includes("amount") && h.includes("fee") && h.includes("remark") && h.includes("type")) ||
    (h.includes("staked coin") && h.includes("earnings coin") && h.includes("earnings type") && h.includes("amount")) ||
    (h.includes("payment account") && h.includes("sell") && h.includes("buy") && h.includes("tax") && h.includes("status"))));
  if(hr<0) return null;
  const h=grid[hr]!.map(norm), earn=h.includes("earnings coin"), convert=h.includes("payment account");
  const c={date:col(h,/^time of update(?:\s*\(.*\))?$/,/^time(?:\s*\(.*\))?$/), asset:col(h,"earnings coin","currency"), type:col(h,"earnings type","type"), side:col(h,"side"), amt:col(h,"amount"), fee:col(h,"fee"), sell:col(h,"sell"), buy:col(h,"buy"), tax:col(h,"tax"), status:col(h,"status"), id:col(h,"order id","id"), account:col(h,"account type")};
  const data=grid.slice(hr+1).filter(r=>r.some(x=>str(x))), sep=sepOf(data,[c.amt,c.fee,c.tax,c.buy,c.sell]);
  const legs:AccountLeg[]=[];
  for(const r of data) {
    // L'export est paramétrable : sans fuseau explicite, signaler la ligne plutôt que se décaler de 8 h.
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,chosenZone), id=str(cell(r,c.id))||undefined, t=keyType(cell(r,c.type)), status=keyType(cell(r,c.status));
    if(convert) {
      const o=numUnit(cell(r,c.sell),sep), i=numUnit(cell(r,c.buy),sep), tax=accountFee(cell(r,c.tax),sep);
      const invalid=!o.n?.isPos()||!i.n?.isPos()||!o.unit||!i.unit||!tax?.isZero()||!/^(success|successful|completed|complete|deal|filled)$/.test(status);
      // Une seule ligne = une seule opération ; un id facultatif n'est pas inventé.
      const group="convert:"+legs.length;
      legs.push({date,asset:o.unit,amount:o.n?.neg()??null,fee:Dec.ZERO,type:"TRADE",note:"convert",group,id,invalid},{date,asset:i.unit,amount:i.n,fee:Dec.ZERO,type:"TRADE",note:"convert",group,id,invalid});
      continue;
    }
    const asset=str(cell(r,c.asset)).toUpperCase(), side=keyType(cell(r,c.side)), account=keyType(cell(r,c.account));
    const q=accountNum(cell(r,c.amt),sep), fee=accountFee(cell(r,c.fee),sep);
    const incoming=/^(in|credit|income|deposit)$/.test(side), outgoing=/^(out|debit|expense|withdraw)$/.test(side);
    let amount=q, type="UNKNOWN", invalid=!q||!fee?.isZero();
    if(earn) {
      if(/^(interest|profit|earnings|staking profit|staking reward|soft staking profit|voting earnings|reward|earn profit)$/.test(t)) type="STAKING_REWARD";
      if(!q?.isPos()) invalid=true;
    } else {
      if(!incoming&&!outgoing) invalid=true;
      amount=q?(outgoing?q.abs().neg():q.abs()):null;
      // Les trades et profits Earn ont des fichiers dédiés : ne pas les recréer en
      // notifications isolées de solde, ni compter deux fois une récompense.
      if(/^(deposit|crypto deposit)$/.test(t)) type="DEPOSIT";
      else if(/^(withdrawal|withdraw|crypto withdrawal)$/.test(t)) type="WITHDRAWAL";
      else if(/^(transfer|internal transfer|transfer in|transfer out|staking|redemption|sub account transfer|main account transfer)$/.test(t)) type="INTERNAL";
      else if(/^(kucoin bonus|referral bonus|reward|rewards|other rewards|distribution|airdrop|airdrop\/fork|fee rebate|refunded fees)$/.test(t)) type="AIRDROP";
      else if(/^(fee|withdrawal fee)$/.test(t)) type="FEE";
      // Emprunts, remboursement, liquidation : attendre le traitement du moteur.
      if(/margin|futures|contract|cross|isolated/.test(account)) invalid=true;
      // « Amount » du journal KuCoin comprend les frais (variation totale du solde) : retrait = montant − frais, frais à part.
      // https://www.kucoin.com/docs/rest/account/basic-info/get-account-ledgers-spot-margin
      else if(type==="WITHDRAWAL" && outgoing && q && fee?.isPos() && fee.lt(q.abs())) { amount=q.abs().sub(fee).neg(); invalid=false; }
    }
    legs.push({date,asset,amount,fee,type,note:t||"earn",id,invalid});
  }
  return accountRows("KuCoin",legs);
}

// Bitget Spot asset history : Date,Coin,Type,Amount,Fee,Available.
// https://grid.cryptact.com/exchanges/bitget
// https://www.crypto-master.io/blog/export-bitget-history
function bitgetHistory(grid: Cell[][], chosenZone = ""): AdaptedExport | null {
  const hr=findRow(grid,h=>["coin","type","amount","fee","available"].every(x=>h.includes(x)) &&
    h.some(x=>/^date(?:\s*\(.*\))?$/.test(x)) && !h.includes("wallet balance"));
  if(hr<0) return null;
  const h=grid[hr]!.map(norm);
  const c={date:col(h,/^date(?:\s*\(.*\))?$/),asset:col(h,"coin"),type:col(h,"type"),amount:col(h,"amount"),fee:col(h,"fee"),id:col(h,"transaction id","bill id"),trade:col(h,"trade id","order id")};
  const data=grid.slice(hr+1).filter(r=>r.some(x=>str(x))), sep=sepOf(data,[c.amount,c.fee]);
  const legs:AccountLeg[]=[];
  for(const r of data) {
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,chosenZone), asset=str(cell(r,c.asset)).toUpperCase(), t=keyType(cell(r,c.type));
    const a=accountNum(cell(r,c.amount),sep), f=accountFee(cell(r,c.fee),sep,-1);
    const id=str(cell(r,c.id))||undefined, trade=str(cell(r,c.trade));
    let type="UNKNOWN", family="", invalid=!a||!f;
    if(/^(deposit|crypto deposit)$/.test(t)) type="DEPOSIT";
    else if(/^(withdrawal|withdraw|crypto withdrawal)$/.test(t)) type="WITHDRAWAL";
    else if(/^(interest|earn interest|staking reward)$/.test(t)) type="STAKING_REWARD";
    else if(/^(airdrop|reward|referral reward|cashback)$/.test(t)) type="AIRDROP";
    else if(/^(transfer|transfer in|transfer out|internal transfer|earn subscription|earn redemption)$/.test(t)) type="INTERNAL";
    else if(/^(fee|withdrawal fee)$/.test(t)) type="FEE";
    else if(t==="buy"||t==="sell") {
      type="TRADE";family="spot";
      if(t==="buy"?!a?.isPos():!a?.isNeg()) invalid=true;
    } else if(t==="fiat") {type="TRADE";family="fiat";}
    else if(t==="exchange income"||t==="exchange spending") {
      type="TRADE";family="convert";
      if(t==="exchange income"?!a?.isPos():!a?.isNeg()) invalid=true;
    }
    // Sans ID, ne relier que deux jambes uniques du même type et au même instant.
    // Deux opérations simultanées, une conversion de poussières à plusieurs tokens
    // ou un fichier tronqué restent à vérifier.
    const group=family && date ? [family,date,trade].join("|") : undefined;
    legs.push({date,asset,amount:a,fee:f,type,note:t,id,group,invalid});
  }
  return accountRows("Bitget",legs);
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
    const date = shiftImportDate(iso,cell(r,c.date),tz) ?? str(cell(r,c.date));
    const base = { date, fee: f.n && !f.n.isZero() ? abs(f.n) : undefined, feeAsset: f.n && !f.n.isZero() ? feeAsset : undefined, hash: str(cell(r, c.id)) || undefined, price: abs(p.n) };
    if (quote === "USD") currency = "USD";
    if (FIAT.has(quote)) rows.push({ ...base, type: buy ? "Buy" : "Sell", asset: b, qty: abs(q.n)!, total: abs(value) });
    // achat BTC contre USDT = échange USDT → BTC ; vente = échange BTC → USDT
    else if (buy) rows.push({ ...base, type: "Swap", asset: quote, qty: abs(value) ?? "", toAsset: b, toQty: abs(q.n), price: undefined });
    else rows.push({ ...base, type: "Swap", asset: b, qty: abs(q.n)!, toAsset: quote, toQty: abs(value), price: undefined });
  }
  const platform = /^(spot pairs)$/.test(h[c.pair] ?? "") ? "Bybit" : /instrument/.test(h[c.pair] ?? "") ? "OKX" : "Échange par paires";
  return { ...out(platform, rows, currency, skipped), pairs: true, executions: true };
}

// Nexo : export général avec les deux jambes explicites (pas l'historique futures).
// Les comptes fiat internes EURX/USDX sont des équivalents de fiat, pas des tokens on-chain.
function nexoHistory(grid: Cell[][], zone: string): AdaptedExport | null {
  const hr = findRow(grid, h => ["transaction","type","input currency","input amount","output currency","output amount","usd equivalent","details"].every(k => h.includes(k)) && h.some(k => /^date \/ time/.test(k)));
  if (hr < 0) return null;
  const h = grid[hr]!.map(norm);
  const c = {id:col(h,"transaction"),type:col(h,"type"),a:col(h,"input currency"),q:col(h,"input amount"),b:col(h,"output currency"),r:col(h,"output amount"),usd:col(h,"usd equivalent"),details:col(h,"details"),date:col(h,/^date \/ time/),fee:col(h,"fee"),feeAsset:col(h,"fee currency")};
  const data = grid.slice(hr+1).filter(r => r.some(x => str(x)));
  const sep = sepOf(data,[c.q,c.r,c.usd,c.fee]);
  const symbol = (v:Cell) => str(v).toUpperCase().replace(/^(EUR|USD|GBP)X$/, "$1");
  const trade = (t:string) => ["exchange","exchange crypto","buy crypto","sell crypto"].includes(t);
  const currencies = new Set(data.filter(r => trade(keyType(cell(r,c.type)))).flatMap(r => [symbol(cell(r,c.a)),symbol(cell(r,c.b))]).filter(a => a === "EUR" || a === "USD"));
  const currency = currencies.size === 1 && currencies.has("USD") ? "USD" : "EUR";
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of data) {
    const t = keyType(cell(r,c.type)), a=symbol(cell(r,c.a)), b=symbol(cell(r,c.b));
    const q=accountNum(cell(r,c.q),sep), z=accountNum(cell(r,c.r),sep), f=accountFee(cell(r,c.fee),sep), fa=symbol(cell(r,c.feeAsset));
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,zone);
    const details=keyType(cell(r,c.details));
    const base: Row={date,type:"NEEDS_REVIEW",asset:a||b||"INCONNU",qty:abs(q)??abs(z)??"",hash:str(cell(r,c.id))||undefined,notes:"Nexo : "+t};
    const review=()=>rows.push(base);
    // L'état doit être approuvé ; jamais faire passer une opération en attente pour un mouvement.
    if (/^(rejected|cancelled|canceled|failed|pending)\b/.test(details)) { skipped++; continue; }
    if (!date || (details && !/^approved\b/.test(details)) || !q || !z || !f || (!f.isZero() && !fa)) { review(); continue; }
    const fee=f.abs();
    const common={...base,fee:fee.isPos()?fee.toString():undefined,feeAsset:fee.isPos()?fa:undefined};
    if (trade(t)) {
      if (!a || !b || a===b || !q.isNeg() || !z.isPos() || (fee.isPos() && (fa===a || fa===b))) { review(); continue; }
      if (FIAT.has(a) && FIAT.has(b)) { skipped++; continue; }
      if (FIAT.has(a) || FIAT.has(b)) {
        const fiat=FIAT.has(a)?a:b;
        if (fiat!==currency) { review(); continue; }
        rows.push({...common,type:fiat===a?"BUY":"SELL",asset:fiat===a?b:a,qty:(fiat===a?z:q.abs()).toString(),total:(fiat===a?q.abs():z).toString()});
      } else rows.push({...common,type:"SWAP",asset:a,qty:q.abs().toString(),toAsset:b,toQty:z.toString()});
      continue;
    }
    const single = !!a && (!b || a===b) && (z.isZero() || sameAmount(q.abs(),z.abs()));
    if (["locking term deposit","unlocking term deposit","deposit to exchange","exchange deposited on","transfer between wallets"].includes(t) && single && fee.isZero()) { skipped++; continue; }
    // Écritures miroir input/output du même actif : un seul mouvement, pas deux.
    if (single && fee.isZero() && FIAT.has(a) && ["top up crypto","top up fiat","deposit","withdrawal","withdraw","interest","fixed term interest"].includes(t)) { skipped++; continue; }
    // Retrait avec frais dans le même token : quantité + frais (le refuser laisserait des tokens déjà partis).
    if (single && fee.isPos() && fa===a && q.isNeg() && !FIAT.has(a) && ["withdrawal","withdraw","withdraw crypto"].includes(t)) { rows.push({...common,type:"WITHDRAWAL"}); continue; }
    if (!single || !fee.isZero() || FIAT.has(a) || q.isZero()) { review(); continue; }
    if (["top up crypto","deposit crypto","deposit"].includes(t) && q.isPos()) rows.push({...base,type:"DEPOSIT"});
    else if (["withdrawal","withdraw","withdraw crypto"].includes(t) && q.isNeg()) rows.push({...base,type:"WITHDRAWAL"});
    else if (["interest","fixed term interest","staking reward"].includes(t) && q.isPos()) rows.push({...base,type:"STAKING_REWARD"});
    else if (["referral bonus","exchange cashback","cashback","airdrop"].includes(t) && q.isPos()) rows.push({...base,type:"AIRDROP"});
    else review();
  }
  return out("Nexo",rows,currency,skipped);
}

// Revolut et Revolut X : relevé crypto (et non relevé bancaire).
// La monnaie est inscrite dans Price/Value/Fees. Ne jamais supposer EUR pour un montant sans unité.
function revolutMoney(v: Cell, sep: DecimalSep): {n:Dec|null;unit:string} {
  const x = str(v).replace(/−/g,"-");
  const sign = x.startsWith("-") ? "-" : "";
  const raw = x.replace(/^[-+]/,"").trim();
  const match = /^(EUR|USD|GBP|€|\$|£)\s*(.+)$|^(.+?)\s*(EUR|USD|GBP|€|\$|£)$/i.exec(raw);
  if (!match) return {n:accountNum(v,sep),unit:""};
  const unit=(match[1]??match[4]!).toUpperCase().replace("€","EUR").replace("$","USD").replace("£","GBP");
  return {n:accountNum(sign+(match[2]??match[3]!),sep),unit};
}
const REVOLUT_FR: Record<string,string> = {symbole:"symbol","quantité":"quantity",quantite:"quantity",prix:"price",valeur:"value",frais:"fees"};
const REVOLUT_TYPES: Record<string,string> = {achat:"buy",vente:"sell",envoi:"send","réception":"receive",reception:"receive","récompense de staking":"staking reward"};
function revolutHistory(source: Cell[][], zone: string): AdaptedExport | null {
  // relevé demandé en français : seuls les titres de colonnes changent, remis sous leur nom anglais
  const fr = findRow(source, h => ["symbole","type","prix","valeur","frais"].every(k => h.includes(k)));
  const grid = fr < 0 ? source : source.map((r,i) => i === fr ? r.map(x => REVOLUT_FR[norm(x)] ?? x) : r);
  const hr = findRow(grid, h => ["symbol","type","quantity","price","value","fees"].every(k => h.includes(k)) && h.some(k => /^date(?:$| \()/.test(k)));
  if(hr<0) return null;
  const h=grid[hr]!.map(norm);
  const c={asset:col(h,"symbol"),type:col(h,"type"),q:col(h,"quantity"),price:col(h,"price"),value:col(h,"value"),fee:col(h,"fees"),date:col(h,/^date(?:$| \()/)};
  const data=grid.slice(hr+1).filter(r=>r.some(x=>str(x)));
  const sep=sepOf(data,[c.q,c.price,c.value,c.fee]);
  const currencies=new Set(data.flatMap(r=>[c.price,c.value,c.fee].map(j=>revolutMoney(cell(r,j),sep).unit)).filter(Boolean));
  const currency=currencies.size===1&&currencies.has("USD")?"USD":"EUR";
  const rows:Row[]=[];
  let skipped=0;
  for(const r of data){
    const kind=keyType(cell(r,c.type)), t=REVOLUT_TYPES[kind]??kind, asset=str(cell(r,c.asset)).toUpperCase(), q=accountNum(cell(r,c.q),sep);
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,zone);
    const price=revolutMoney(cell(r,c.price),sep), value=revolutMoney(cell(r,c.value),sep), f=revolutMoney(cell(r,c.fee),sep);
    const fee=f.n?.abs()??(str(cell(r,c.fee))===""||str(cell(r,c.fee))==="-"?Dec.ZERO:null);
    const base:Row={date,type:"NEEDS_REVIEW",asset:asset||"INCONNU",qty:abs(q)??"",notes:"Revolut : "+t};
    const review=()=>rows.push(base);
    if(!date||!asset||FIAT.has(asset)||!q||q.isZero()||!fee){review();continue;}
    if(["stake","unstake"].includes(t)&&fee.isZero()){skipped++;continue;}
    if(t==="buy"||t==="sell"){
      if(!price.n||price.n.isNeg()||!value.n||value.n.isZero()||price.unit!==currency||value.unit!==currency||(fee.isPos()&&f.unit!==currency)){review();continue;}
      // Value = contrepartie brute, Fees = montant indépendant. Contrôle du prix arrondi.
      // Le prix affiché n'a que quelques décimales (« €0.00 » pour un token très bon marché) : sa demi-unité d'arrondi × quantité est tolérée.
      const gross=value.n.abs(), expected=q.abs().mul(price.n);
      const shown=/[.,](\d{1,8})\D*$/.exec(str(cell(r,c.price)))?.[1]?.length??0;
      const rounding=q.abs().mul(Dec.from("0.5").div(Dec.from((10**shown).toString())));
      if(gross.sub(expected).abs().gt(Dec.sum([Dec.max(expected.mul("0.002"),Dec.from("0.02")),rounding]))){review();continue;}
      rows.push({...base,type:t==="buy"?"BUY":"SELL",total:gross.toString(),fee:fee.isPos()?fee.toString():undefined,feeAsset:fee.isPos()?currency:undefined});
    } else if(t==="send"&&(fee.isZero()||!!f.unit)) rows.push({...base,type:"WITHDRAWAL",fee:fee.isPos()?fee.toString():undefined,feeAsset:fee.isPos()?f.unit:undefined}); // un envoi refusé laisserait des tokens déjà partis
    else if(!fee.isZero()) review();
    else if(t==="receive"&&q.isPos()) rows.push({...base,type:"DEPOSIT"});
    else if(t==="staking reward"&&q.isPos()) rows.push({...base,type:"STAKING_REWARD"});
    else if(t==="learn reward"&&q.isPos()) rows.push({...base,type:"AIRDROP"});
    else review();
  }
  return out("Revolut",rows,currency,skipped);
}

/**
 * Export CSV officiel Trade Republic (structure documentée par des lecteurs publics,
 * récapitulatif des sources dans docs/imports-coinhouse-trade-republic.md).
 * Périmètre strict : achats/ventes crypto, compte EUR, frais distincts.
 * Aucun titre boursier, mouvement bancaire, impôt ou récompense non documentée
 * n'est transformé en opération crypto.
 */
function tradeRepublicHistory(grid: Cell[][]): AdaptedExport | null {
  const keys = ["datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","transaction_id"] as const;
  const hr = findRow(grid,h=>keys.every(k=>h.filter(v=>v===k).length===1));
  if(hr<0) return null;
  const h=grid[hr]!.map(norm);
  const c=Object.fromEntries(keys.map(k=>[k,col(h,k)])) as Record<typeof keys[number],number>;
  const rows: Row[]=[];
  let skipped=0;
  // Le CSV natif est décimal à point ; accepter aussi les cellules numériques du classeur,
  // mais ne pas deviner une virgule ou un séparateur de milliers dans un fichier modifié.
  const number=(v:Cell):Dec|null=>{
    const raw=str(v);
    return /^[-+]?\d+(?:\.\d+)?$/.test(raw)?Dec.tryFrom(raw):null;
  };
  const zeroOrNumber=(v:Cell)=>str(v)===""?Dec.ZERO:number(v);
  for(const r of grid.slice(hr+1)){
    if(!r.some(v=>str(v))) continue;
    const cls=str(r[c.asset_class]).toUpperCase(), category=str(r[c.category]).toUpperCase(), type=str(r[c.type]).toUpperCase();
    if(["STOCK","FUND","BOND","DERIVATIVE"].includes(cls) ||
      // Compte bancaire (virement, carte, intérêts, frais de carte…) : ni classe d'actif, ni symbole, ni quantité.
      (!cls && category==="CASH" && !str(r[c.symbol]) && (!str(r[c.shares]) || number(r[c.shares])?.isZero()))){
      skipped++; continue;
    }
    const asset=str(r[c.symbol]).toUpperCase(), id=str(r[c.transaction_id]);
    const q=number(r[c.shares]), amount=number(r[c.amount]), price=number(r[c.price]), fee=zeroOrNumber(r[c.fee]), tax=zeroOrNumber(r[c.tax]);
    const rawDate=str(r[c.datetime]);
    // La colonne datetime est documentée UTC. Ne jamais substituer la date de valeur.
    const date=/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawDate)?parseDate(rawDate)??"":"";
    const base:Row={date,type:"NEEDS_REVIEW",asset:asset||"INCONNU",qty:abs(q)??"",notes:"Trade Republic : "+(type||"type absent"),hash:id||undefined};
    if(cls!=="CRYPTO"||category!=="TRADING"||!["BUY","SELL"].includes(type)||!date||!id||
      !/^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(asset)||FIAT.has(asset)||/^[A-Z]{2}[A-Z0-9]{10}$/.test(asset)||
      str(r[c.currency]).toUpperCase()!=="EUR"||!q||!amount||!price||!price.isPos()||!fee||fee.isPos()||!tax||!tax.isZero()||
      (type==="BUY"?(!q.isPos()||!amount.isNeg()):(!q.isNeg()||!amount.isPos()))){
      rows.push(base);continue;
    }
    // amount est brut hors frais et impôts. Vérification du prix avec marge d'arrondi.
    const gross=amount.abs(), expected=q.abs().mul(price);
    const decimals=/\.(\d+)$/.exec(str(r[c.price]))?.[1]?.length??0;
    const rounding=q.abs().mul(Dec.from("0.5").div(Dec.from("1"+"0".repeat(decimals))));
    if(gross.sub(expected).abs().gt(rounding.add("0.02"))){rows.push(base);continue;}
    rows.push({...base,type,price:price.toString(),total:gross.toString(),fee:fee.isZero()?undefined:fee.abs().toString(),feeAsset:fee.isZero()?undefined:"EUR"});
  }
  return out("Trade Republic",rows,"EUR",skipped);
}

// Gate.io et MEXC : formats prouvés, voir docs/imports-gate-mexc.md.
// Les signatures complètes priment sur l'adaptateur générique par paire : une
// ligne invalide reste visible, notamment si les frais ou le fuseau sont ambigus.
const exchangeTime = /^(?:time|trade time)(?:\s*\((?:utc|gmt)[^)]*\))?$/;
const ticker = (s:string) => /^[A-Z0-9][A-Z0-9._-]{0,19}$/.test(s);
const cash = new Set([...FIAT,"TRY","BRL","CNY","HKD","KRW","RUB","INR","PLN","SEK","NOK","DKK","NZD","SGD","AED","IDR","THB","VND","ZAR","ARS","MXN"]);
function knownHeader(h:string[], keys:string[]):boolean {
  return keys.every(k=>h.includes(k)) && h.some(v=>exchangeTime.test(v));
}
function strictHeader(h:string[], keys:string[]):boolean {
  return keys.every(k=>h.filter(v=>v===k).length===1) && h.filter(v=>exchangeTime.test(v)).length===1;
}
type SpotColumns = { pair:string; side:string; price:string; qty:string; value:string; time?:RegExp };
/**
 * Dernière décimale écrite dans la cellule : les plateformes arrondissent ou coupent prix, quantité et total chacun de leur côté.
 * L'écart toléré est au plus de 1 % : au-delà, la ligne est à vérifier.
 */
const shownStep = (v: Cell) => { const n = /[.,](\d+)(?=\s*[A-Za-z]*\s*$)/.exec(str(v))?.[1]?.length ?? 0; return n ? Dec.from("0." + "0".repeat(n - 1) + "1") : Dec.ZERO; };
function roundedTotal(q: Dec, p: Dec, v: Dec, raw: { q: Cell; p: Cell; v: Cell }): boolean {
  const gap = q.mul(p).sub(v).abs();
  return gap.lte(shownStep(raw.v).add(q.mul(shownStep(raw.p))).add(p.mul(shownStep(raw.q)))) && gap.lte(v.mul("0.01"));
}
function strictSpot(grid:Cell[][], hr:number, platform:string, names:SpotColumns, zone:string, refused=false):AdaptedExport {
  const h=grid[hr]!.map(norm);
  const feeHeaders=platform==="Gate.io"?["fee currency","fee coin","fee unit"]:["fee currency","fee coin"];
  const c={date:col(h,names.time??exchangeTime),pair:col(h,names.pair),side:col(h,names.side),price:col(h,names.price),qty:col(h,names.qty),total:col(h,names.value),fee:col(h,"fee"),feeAsset:col(h,...feeHeaders),id:platform==="Gate.io"?col(h,"trade id"):-1};
  const data=grid.slice(hr+1).filter(r=>r.some(v=>str(v)));
  const sep=sepOf(data,[c.price,c.qty,c.total,c.fee]);
  const rows:Row[]=[];
  for(const r of data){
    const pair=splitPair(cell(r,c.pair)), side=norm(cell(r,c.side));
    const q=numUnit(cell(r,c.qty),sep), p=numUnit(cell(r,c.price),sep), v=numUnit(cell(r,c.total),sep), f=numUnit(cell(r,c.fee),sep);
    const date=accountDate(cell(r,c.date),grid[hr]![c.date],true,zone);
    const feeAsset=(str(cell(r,c.feeAsset))||f.unit).toUpperCase();
    const id=str(cell(r,c.id));
    const base:Row={date,type:"NEEDS_REVIEW",asset:pair?.[0]??"INCONNU",qty:abs(q.n)??"",notes:platform+" : "+(side||"sens absent"),hash:id||undefined};
    const review=(why:string)=>rows.push({...base,notes:base.notes+" — "+why});
    if(refused||h.filter(v=>feeHeaders.includes(v)).length>1||h.filter(v=>v==="trade id").length>1||h.some(v=>/^(?:contract|contracts|leverage|position|position side|margin mode|funding fee|realized pnl)$/.test(v))){review("historique d'ordres ou statut non prouvé ; exporter les exécutions");continue;}
    if(!date||!pair||pair[0]===pair[1]||!["buy","sell"].includes(side)||!q.n?.isPos()||!p.n?.isPos()||!v.n?.isPos()){
      review("date, sens ou montants non valides");continue;
    }
    const [asset,quote]=pair;
    // Le prix et la contrepartie sont obligatoires, en plus de la quantité.
    if(!ticker(asset)||!ticker(quote)||cash.has(asset)||cash.has(quote)&&quote!=="EUR"||
      (q.unit&&q.unit!==asset)||(p.unit&&p.unit!==quote)||(v.unit&&v.unit!==quote)||
      !sameAmount(q.n.mul(p.n),v.n)&&!roundedTotal(q.n,p.n,v.n,{q:cell(r,c.qty),p:cell(r,c.price),v:cell(r,c.total)})){
      review("paire, unité ou total incohérent");continue;
    }
    if(!f.n||f.n.isNeg()||!f.n.isZero()&&(!ticker(feeAsset)||cash.has(feeAsset)&&feeAsset!=="EUR"||!!f.unit&&f.unit!==feeAsset)){
      review("frais absents, devise inconnue ou remise à vérifier");continue;
    }
    const common={...base,fee:f.n.isZero()?undefined:f.n.toString(),feeAsset:f.n.isZero()?undefined:feeAsset};
    if(quote==="EUR") rows.push({...common,type:side==="buy"?"BUY":"SELL",price:p.n.toString(),total:v.n.toString()});
    else if(side==="buy") rows.push({...common,type:"SWAP",asset:quote,qty:v.n.toString(),toAsset:asset,toQty:q.n.toString()});
    else rows.push({...common,type:"SWAP",toAsset:quote,toQty:v.n.toString()});
  }
  // Un ordre au marché s'exécute souvent en plusieurs fois identiques à la même seconde : chaque ligne compte
  // (au réimport, l'aperçu les reconnaît une à une). Seul un même identifiant sur deux contenus différents est suspect.
  const ids=new Map<string,number[]>();
  rows.forEach((r,i)=>{ if(r.type!=="NEEDS_REVIEW"&&r.hash) (ids.get(r.hash)??ids.set(r.hash,[]).get(r.hash)!).push(i); });
  for(const group of ids.values()) if(group.length>1 && new Set(group.map(i=>JSON.stringify(rows[i]))).size>1) for(const i of group) {
    const r=rows[i]!;
    rows[i]={...r,type:"NEEDS_REVIEW",notes:r.notes+" — identifiant d'exécution contradictoire"};
  }
  return {...out(platform,rows,"EUR",0),executions:true};
}

function gateHistory(grid:Cell[][],zone:string):AdaptedExport|null {
  // Format explicitement listé par Cryptolinc et deux variantes de TaxChain.
  const layouts=[
    {keys:["no","trade type","role","market","deal price","deal amount","total","fee"],names:{pair:"market",side:"trade type",price:"deal price",qty:"deal amount",value:"total"}},
    {keys:["no.","market","side","price","amount","total","fee"],names:{pair:"market",side:"side",price:"price",qty:"amount",value:"total"}},
    {keys:["no.","pair","type","order price","order amount","price","amount","total","fee","status"],names:{pair:"pair",side:"type",price:"price",qty:"amount",value:"total"},refused:true},
  ];
  for(const l of layouts){
    const hr=findRow(grid,h=>knownHeader(h,l.keys));
    if(hr>=0) return strictSpot(grid,hr,"Gate.io",l.names,zone,l.refused||!strictHeader(grid[hr]!.map(norm),l.keys));
  }
  const keys=["no","account type","action type","currency","order id","change amount","amount","additional info"];
  const hr=findRow(grid,h=>knownHeader(h,keys));
  if(hr<0) {
    // Cryptolinc liste aussi un ancien mypurselog sans colonne Currency.
    // Ne pas deviner la monnaie à partir d'action_data.
    const old=findRow(grid,h=>knownHeader(h,["no","action_desc","action_data","change_amount","amount","additional_info"])||knownHeader(h,["no","account type","action type","order id","change amount","amount","additional info"]));
    if(old<0) return null;
    const h=grid[old]!.map(norm);
    return out("Gate.io",grid.slice(old+1).filter(r=>r.some(v=>str(v))).map(r=>({
      date:accountDate(r[col(h,exchangeTime)],grid[old]![col(h,exchangeTime)],true,zone),
      type:"NEEDS_REVIEW",asset:"INCONNU",qty:"",notes:"Gate.io : "+str(r[col(h,"action_desc","action type")])+" — monnaie non documentée",
    })),"EUR",0);
  }
  const h=grid[hr]!.map(norm);
  const c={at:col(h,exchangeTime),account:col(h,"account type"),type:col(h,"action type"),asset:col(h,"currency"),delta:col(h,"change amount")};
  const data=grid.slice(hr+1).filter(r=>r.some(v=>str(v)));
  const sep=sepOf(data,[c.delta,col(h,"amount")]);
  const legs:AccountLeg[]=[];
  for(const r of data){
    const date=accountDate(cell(r,c.at),grid[hr]![c.at],true,zone);
    const asset=str(cell(r,c.asset)).toUpperCase(), note=str(cell(r,c.type)), t=norm(cell(r,c.type));
    const delta=numUnit(cell(r,c.delta),sep);
    // Ordre placé/rempli et frais peuvent aussi figurer dans l'historique spot.
    // Ne jamais créer une acquisition ou déduire deux fois les frais.
    // Retrait : le débit du journal est exactement ce qui a quitté le compte (frais compris ou non, le solde reste juste).
    let type="NEEDS_REVIEW";
    if(t==="deposits" && delta.n?.isPos()) type="DEPOSIT";
    else if(t==="withdrawals" && delta.n?.isNeg()) type="WITHDRAWAL";
    else if(t==="staking interest income" && delta.n?.isPos()) type="STAKING_REWARD";
    legs.push({date,asset,amount:delta.n,fee:Dec.ZERO,type,note,invalid:!strictHeader(h,keys)||!ticker(asset)||cash.has(asset)||!!delta.unit&&delta.unit!==asset||norm(cell(r,c.account))!=="exchange account"});
  }
  return accountRows("Gate.io",legs);
}

function mexcHistory(grid:Cell[][],zone:string):AdaptedExport|null {
  const layouts=[
    {keys:["pairs","side","filled price","executed amount","total","fee","role"],names:{pair:"pairs",side:"side",price:"filled price",qty:"executed amount",value:"total"}},
    {keys:["pairs","side","filled price","filled qty","filled amount","fee","role"],names:{pair:"pairs",side:"side",price:"filled price",qty:"filled qty",value:"filled amount"}},
    {keys:["pairs","type","direction","average filled price","filled quantity","order amount","status"],names:{pair:"pairs",side:"direction",price:"average filled price",qty:"filled quantity",value:"order amount"},refused:true},
  ];
  for(const l of layouts){
    const hr=findRow(grid,h=>knownHeader(h,l.keys));
    if(hr>=0) return strictSpot(grid,hr,"MEXC",l.names,zone,l.refused||!strictHeader(grid[hr]!.map(norm),l.keys));
  }
  const deposit=["uid","status","crypto","network","deposit amount","txid","progress"];
  const withdraw=["uid","status","crypto","network","request amount","withdrawal address","memo","txid","trading fee","settlement amount","withdrawal descriptions"];
  const hr=findRow(grid,h=>knownHeader(h,deposit)||knownHeader(h,withdraw));
  if(hr<0) return null;
  const h=grid[hr]!.map(norm), incoming=knownHeader(h,deposit);
  const c={at:col(h,exchangeTime),status:col(h,"status"),asset:col(h,"crypto"),id:col(h,"txid"),amount:col(h,incoming?"deposit amount":"settlement amount"),request:col(h,"request amount"),fee:col(h,"trading fee")};
  const data=grid.slice(hr+1).filter(r=>r.some(v=>str(v)));
  const sep=sepOf(data,[c.amount,c.request,c.fee]);
  const legs:AccountLeg[]=[];
  for(const r of data){
    const date=accountDate(cell(r,c.at),grid[hr]![c.at],true,zone);
    const asset=str(cell(r,c.asset)).toUpperCase(), id=str(cell(r,c.id)), status=norm(cell(r,c.status));
    const q=numUnit(cell(r,c.amount),sep), fee=incoming?{n:Dec.ZERO,unit:""}:numUnit(cell(r,c.fee),sep), request=numUnit(cell(r,c.request),sep);
    const good=status===(incoming?"credited successfully":"withdrawal successful");
    const invalid=!strictHeader(h,incoming?deposit:withdraw)||knownHeader(h,deposit)&&knownHeader(h,withdraw)||!good||!ticker(asset)||cash.has(asset)||!q.n?.isPos()||!fee.n||fee.n.isNeg()||
      !!q.unit&&q.unit!==asset||!!fee.unit&&fee.unit!==asset||!incoming&&(!request.n?.isPos()||!!request.unit&&request.unit!==asset||!sameAmount(request.n,q.n.add(fee.n)));
    legs.push({date,asset,id,amount:q.n?.mul(incoming?1:-1)??null,fee:fee.n,type:incoming?"DEPOSIT":"WITHDRAWAL",note:status||"statut absent",invalid});
  }
  return accountRows("MEXC",legs);
}

/** Format de plateforme reconnu → tableau standard ; null si le fichier n'est d'aucune de ces familles. */
export function adaptAccountHistory(grid: Cell[][], chosenZone = ""): AdaptedExport | null {
  return gateHistory(grid, chosenZone) ?? mexcHistory(grid, chosenZone) ?? tradeRepublicHistory(grid) ?? bybitHistory(grid) ?? okxHistory(grid, chosenZone) ?? kucoinHistory(grid, chosenZone) ?? bitgetHistory(grid, chosenZone) ?? nexoHistory(grid, chosenZone) ?? revolutHistory(grid, chosenZone) ?? bitpanda(grid, chosenZone);
}

export function adaptExport(grid: Cell[][]): AdaptedExport | null {
  const account = adaptAccountHistory(grid);
  if (account) return account;
  for (const f of [coinbase, cryptoCom, bitvavo, pairTrades]) {
    const r = f(grid);
    if (r && r.grid.length > 1) return r;
  }
  return null;
}
