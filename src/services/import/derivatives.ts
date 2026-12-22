import { Dec } from "../../core/decimal/decimal";
import type { FiatCurrency, Transaction } from "../../domain/types";
import { fileReaders, headerUtcOffset, shiftImportDate, type Cell } from "./importer";

/**
 * PRODUITS DÉRIVÉS (futures, perpétuels, options) importés depuis un exchange.
 *
 * Une position à effet de levier ne fait pas changer de mains des cryptos : seul son RÉSULTAT
 * (gain ou perte réalisé, frais de trading, frais de financement, liquidation) arrive ou part
 * du compte, dans la monnaie de règlement (USDT, USDC… ou BTC pour un contrat inverse).
 *
 * Traduction comptable — exactement celle de dYdX et Hyperliquid (même source « perp:<plateforme> ») :
 *  - résultat du jour positif → réception de la monnaie de règlement à 0 € (TRANSFER_IN, coût 0) ;
 *  - résultat du jour négatif → cette monnaie part pour 0 € (SELL, valeur 0) ;
 *  - rangé à part partout : décomposition du résultat (« Futures et perpétuels »), fiscalité (hors
 *    annexe 2086), jamais rapproché d'un transfert.
 * Un résultat par jour et par monnaie : la page reste lisible (un trader actif fait des centaines
 * d'ordres), et la somme est exactement celle des lignes du fichier.
 */

/** Monnaies de règlement valant 1 dollar. « USD » (compte en dollars) n'est pas une crypto suivie. */
export const USD_STABLES = new Set(["USDT", "USDC", "BUSD", "FDUSD", "DAI", "TUSD", "USDE", "USDD"]);

export interface TradingEntry { time: string; coin: string; amount: Dec }
export interface TradingSummary { coin: string; net: Dec; gains: Dec; losses: Dec; days: number }

export function tradingResults(
  entries: readonly TradingEntry[],
  opts: { walletId: string; currency: FiatCurrency; batchId: string; platform: string },
): { transactions: Transaction[]; byCoin: TradingSummary[]; days: number } {
  const byDay = new Map<string, { t: string; coin: string; v: Dec }>();
  for (const e of entries) {
    const coin = e.coin.trim().toUpperCase();
    if (!coin || e.amount.isZero()) continue;
    const k = `${e.time.slice(0, 10)}|${coin}`;
    const x = byDay.get(k) ?? { t: e.time, coin, v: Dec.ZERO };
    x.v = x.v.add(e.amount);
    if (e.time > x.t) x.t = e.time;
    byDay.set(k, x);
  }
  const txs: Transaction[] = [];
  const sums = new Map<string, TradingSummary>();
  const days = new Set<string>();
  for (const [k, x] of [...byDay].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const day = k.slice(0, 10);
    const s = sums.get(x.coin) ?? { coin: x.coin, net: Dec.ZERO, gains: Dec.ZERO, losses: Dec.ZERO, days: 0 };
    s.net = s.net.add(x.v);
    if (x.v.isPos()) s.gains = s.gains.add(x.v); else s.losses = s.losses.add(x.v.neg());
    s.days++;
    sums.set(x.coin, s);
    days.add(day);
    const base = {
      id: `perp:${opts.batchId}:${day}:${x.coin}`, walletId: opts.walletId, timestamp: x.t, asset: x.coin.toLowerCase(), currency: opts.currency,
      source: `perp:${opts.platform}`, externalId: `perp:${opts.platform}:${day}:${x.coin}`, status: "OK" as const, importBatchId: opts.batchId,
    };
    txs.push(x.v.isNeg()
      ? { ...base, type: "SELL", quantity: x.v.neg().toString(), fiatValue: "0", notes: `${opts.platform} : perte de trading du jour (futures / perpétuels : positions fermées, frais, financement)` }
      : { ...base, type: "TRANSFER_IN", quantity: x.v.toString(), costBasisOverride: "0", notes: `${opts.platform} : gain de trading du jour (futures / perpétuels : positions fermées, frais, financement)` });
  }
  return { transactions: txs, byCoin: [...sums.values()], days: days.size };
}

// ───────────────────────── exports de futures des exchanges ─────────────────────────

const norm = (c: Cell) => String(c ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const bare = (h: string) => h.replace(/\s*\(.*\)\s*$/, "").trim(); // « Trade Time(UTC+0) » → « trade time »
const PLATFORMS: [RegExp, string][] = [[/bybit/i, "Bybit"], [/binance/i, "Binance"], [/okx|okex/i, "OKX"], [/bitget/i, "Bitget"], [/kucoin/i, "KuCoin"], [/mexc/i, "MEXC"], [/gate/i, "Gate"], [/kraken/i, "Kraken"], [/bingx/i, "BingX"], [/phemex/i, "Phemex"], [/deribit/i, "Deribit"], [/bitmex/i, "BitMEX"], [/coinbase/i, "Coinbase"]];

/** Colonne de résultat : « net » si le nom le dit (Closed P&L de Bybit, déjà frais et financement compris). */
const PNL_NET = /^(closed p&l|closed pnl|closed profit|net p&l|net pnl|net profit|net realized p&l|net realized pnl)$/;
const PNL_GROSS = /^(realized p&l|realized pnl|realised pnl|realised p&l|realized profit|realized profit and loss|realized_pnl|realizedpnl|position pnl|p&l|pnl|profit|profit and loss)$/;
/** Colonnes qu'aucun export spot ne contient (levier, position, contrats…) */
const DERIV_MARK = /^(contracts?|leverage|position|position side|position id|closing direction|exit type|entry price|exit price|avg\. entry price|avg\. close price|margin mode|liq\. price|liquidation price|funding|funding fee|funding fees|reduce only|reduce-only|margin type|isolated|cross)$/;
const TYPE_DERIV = /^(realized_pnl|funding_fee|commission|insurance_clear|referral_kickback|commission_rebate|liquidation|auto_exchange|delivered_settelment|delivered_settlement|coin_swap_deposit|coin_swap_withdraw|position_limit_increase_fee|position_claim_transfer|strategy_umfutures_transfer|fee_return|bfusdt_reward|futures_presentation|event_contracts_order|event_contracts_payout|options_premium_fee|options_settle_profit)$/;

export interface DerivativesFormat { hr: number; platform: string; kind: "pnl" | "typed" | "orders" }

/** Export de futures / perpétuels reconnu (colonne de résultat réalisé, ou journal à types REALIZED_PNL…). */
export function detectDerivatives(grid: Cell[][], fileName = ""): DerivativesFormat | null {
  for (let i = 0; i < Math.min(30, grid.length); i++) {
    const h = (grid[i] ?? []).map(norm);
    const hb = h.map(bare);
    if (hb.filter(Boolean).length < 3) continue;
    const named = PLATFORMS.find(([re]) => re.test(fileName))?.[1];
    const typeCol = hb.findIndex((x) => x === "type" || x === "income type" || x === "transaction type");
    const amountCol = hb.findIndex((x) => x === "amount" || x === "income" || x === "change");
    if (typeCol >= 0 && amountCol >= 0) {
      const types = grid.slice(i + 1, i + 400).map((r) => norm(r[typeCol]).replace(/\s+/g, "_"));
      if (types.some((t) => /^(realized_pnl|funding_fee|insurance_clear)$/.test(t))) return { hr: i, platform: named ?? "Binance", kind: "typed" };
    }
    const net = hb.some((x) => PNL_NET.test(x));
    const strong = hb.some((x) => /^(realized|realised)/.test(x) && PNL_GROSS.test(x));
    const gross = hb.some((x) => PNL_GROSS.test(x));
    const marked = hb.some((x) => DERIV_MARK.test(x));
    const platform = named ?? (hb.includes("closing direction") || hb.includes("exit type") ? "Bybit" : hb.includes("realized profit") ? "Binance" : hb.includes("instrument") ? "OKX" : "Futures");
    if (net || strong || (gross && marked)) return { hr: i, platform, kind: "pnl" };
    // ordres de futures sans résultat (levier, contrats… mais aucune colonne de P&L) : ni du spot, ni importable tel quel
    const sideOrPrice = hb.some((x) => /^(side|direction|trade type|order type|price|filled price|avg\. filled price|qty|quantity|size)$/.test(x));
    if (marked && sideOrPrice) return { hr: i, platform, kind: "orders" };
  }
  return null;
}

/** Monnaie de règlement d'un contrat : BTCUSDT → USDT ; BTCUSD (contrat inverse) → BTC ; BTC-USDT-SWAP → USDT. */
export function settlementOf(symbol: string): string | null {
  const s = symbol.toUpperCase().replace(/\s+/g, "").replace(/[-_](SWAP|PERP|PERPETUAL|UMCBL|DMCBL|CMCBL|SPBL)$/, "").replace(/PERP$/, "").replace(/[-_/:]/g, "");
  const quote = /(USDT|USDC|BUSD|FDUSD)$/.exec(s);
  if (quote) return quote[1]!;
  const inv = /^([A-Z0-9]{2,10})USD(\d{6})?$/.exec(s); // contrat inverse (éventuellement à échéance : BTCUSD250328)
  return inv ? inv[1]! : null;
}

/** Message montré pour un historique d'ordres de futures (il ne dit pas combien chaque position a rapporté). */
export const ORDERS_ONLY = "Ce fichier liste tes ordres de futures / perpétuels, mais pas leur résultat : Orbit ne peut pas en déduire ce que tu as gagné ou perdu (et ce ne sont pas des achats de cryptos). Exporte plutôt le fichier des résultats : Bybit « P&L clôturé » (Closed P&L), Binance « Historique des transactions » des Futures, OKX « Historique des positions », Bitget « Historique des positions ».";

export interface DerivativesImport {
  platform: string;
  transactions: Transaction[];
  byCoin: TradingSummary[];
  days: number;
  rows: number;
  /** lignes sans monnaie de règlement reconnaissable, ou réglées en dollars (non suivis) */
  skipped: number;
}

export function parseDerivatives(grid: Cell[][], opts: { walletId: string; currency: FiatCurrency; batchId: string; fileName?: string; platform?: string }): DerivativesImport | null {
  const f = detectDerivatives(grid, opts.fileName ?? "");
  if (!f) return null;
  if (f.kind === "orders") throw new Error(ORDERS_ONLY);
  const platform = opts.platform ?? f.platform;
  const head = (grid[f.hr] ?? []).map(norm);
  const hb = head.map(bare);
  const find = (...re: RegExp[]) => { for (const r of re) { const i = hb.findIndex((x) => r.test(x)); if (i >= 0) return i; } return -1; };
  // date de clôture plutôt que d'ouverture : le résultat est réalisé à la clôture
  const cDate = find(/^(close time|closed time|closing time|close date|exit time|trade time|filled time|updated time|update time|end time)$/, /^(time|date|datetime|date\(utc\)|time\(utc\)|timestamp|date utc)$/, /time|date/);
  const cCoin = find(/^(asset|coin|currency|margin coin|margin asset|settle coin|settlement coin|settlement currency|settle currency|ccy|margin currency)$/);
  const cSym = find(/^(symbol|contract|contracts|instrument|market|pair|trading pair|futures|contract name)$/);
  const tz = cDate >= 0 ? headerUtcOffset(grid[f.hr]![cDate]) : null;
  const rows = grid.slice(f.hr + 1).filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
  const reader = fileReaders(rows, cDate);
  const { date } = reader;
  // montants parfois suivis de leur unité (« 0.0123 USDT ») : l'unité est retirée avant lecture
  const num = (c: Cell) => reader.num(typeof c === "string" ? c.replace(/\s*[A-Za-z]{2,10}\s*$/, "").trim() : c);
  const at = (r: Cell[]) => {
    const iso = date(r[cDate]);
    return shiftImportDate(iso,r[cDate],tz);
  };
  const coinOf = (r: Cell[]): string | null => {
    const c = cCoin >= 0 ? String(r[cCoin] ?? "").trim().toUpperCase() : "";
    if (c) return c === "USD" ? null : c;
    return cSym >= 0 ? settlementOf(String(r[cSym] ?? "")) : null;
  };
  const entries: TradingEntry[] = [];
  let skipped = 0;
  if (f.kind === "typed") {
    const cType = find(/^(type|income type|transaction type)$/), cAmt = find(/^(amount|income|change)$/);
    for (const r of rows) {
      const t = norm(r[cType]).replace(/\s+/g, "_");
      if (!t || /transfer/.test(t)) continue; // passages Spot ↔ Futures : internes
      const time = at(r), coin = coinOf(r), v = num(r[cAmt]);
      if (!time || v.isZero()) continue;
      if (!coin || !TYPE_DERIV.test(t) && !/pnl|fee|funding|commission|insurance|liquidat|rebate|kickback|bonus|reward|settle/.test(t)) { skipped++; continue; }
      entries.push({ time, coin, amount: v });
    }
  } else {
    const cNet = find(PNL_NET);
    const realizedCols = hb.map((x, i) => (PNL_GROSS.test(x) ? i : -1)).filter((i) => i >= 0);
    // « Realized PnL » à côté d'une colonne « PnL » brute (OKX) : le réalisé est déjà net de frais et de financement
    const cRealized = realizedCols.find((i) => /^(realized|realised)/.test(hb[i]!)) ?? -1;
    const cGross = realizedCols.find((i) => !/^(realized|realised)/.test(hb[i]!)) ?? -1;
    const realizedIsNet = cRealized >= 0 && cGross >= 0;
    const cPnl = cNet >= 0 ? cNet : cRealized >= 0 ? cRealized : cGross;
    const feeCols = hb.map((x, i) => (/^(fee|fees|trading fee|trading fees|commission|opening fee|closing fee|open fee|close fee|fee paid|transaction fee)$/.test(x) ? i : -1)).filter((i) => i >= 0);
    const cFunding = find(/^(funding|funding fee|funding fees|funding cost)$/);
    // MEXC Position History : le résultat réalisé comprend déjà commissions et
    // financement (guide officiel, cf. docs/imports-gate-mexc.md). Ne pas
    // appliquer cette règle aux journaux de flux ni à un autre exchange.
    const mexcPositionNet = platform === "MEXC" && /position[ _-]*history/i.test(opts.fileName ?? "") &&
      cRealized >= 0 && hb[cRealized] === "realized pnl" && hb.includes("close time");
    const isNet = cNet >= 0 || realizedIsNet || mexcPositionNet;
    for (const r of rows) {
      const time = at(r);
      const pnl = num(r[cPnl]);
      if (!time) continue;
      let v = pnl;
      if (!isNet) {
        for (const c of feeCols) v = v.sub(num(r[c]).abs()); // frais : toujours payés
        if (cFunding >= 0) v = v.add(num(r[cFunding])); // financement : reçu (+) ou payé (−), tel qu'écrit
      }
      if (v.isZero()) continue;
      const coin = coinOf(r);
      if (!coin) { skipped++; continue; }
      entries.push({ time, coin, amount: v });
    }
  }
  const res = tradingResults(entries, { walletId: opts.walletId, currency: opts.currency, batchId: opts.batchId, platform });
  return { platform, ...res, rows: rows.length, skipped };
}
