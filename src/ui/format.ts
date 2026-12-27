import { Dec } from "../core/decimal/decimal";
import type { TxType } from "../domain/types";
import { locale, tr } from "./i18n";

/** Formatage d'affichage uniquement — les calculs restent en Dec. */
const cache = new Map<string, Intl.NumberFormat>();
const nf = (key: string, opts: Intl.NumberFormatOptions) => {
  const k = locale() + "|" + key;
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.NumberFormat(locale(), opts)));
  return f;
};

/** Montants : 2 décimales. `precise` (prix unitaires) : jusqu'à 6 pour les petits prix. */
/**
 * UNITÉ D'AFFICHAGE — les calculs restent toujours en euros (monnaie de tes
 * achats et de ta fiscalité) ; seuls les montants affichés sont convertis.
 * Taux = combien d'unités pour 1 € (ex. USD 1,08 ; BTC 0,0000134), mis à jour
 * avec les prix. "EUR" passé explicitement n'est jamais converti.
 */
export type DisplayUnit = "EUR" | "USD" | "BTC";
const RATES: Record<DisplayUnit, number | null> = { EUR: 1, USD: null, BTC: null };
export function setDisplayRates(r: Partial<Record<DisplayUnit, number | null>>) {
  Object.assign(RATES, r);
}
export function displayRate(unit: string): number | null {
  return unit in RATES ? RATES[unit as DisplayUnit] : 1;
}

/**
 * Mode discret : montants et quantités masqués (pour montrer l'écran sans dévoiler son
 * patrimoine). Pourcentages et noms restent visibles. Retenu sur cet appareil.
 */
let PRIVATE = (() => { try { return localStorage.getItem("orbit_private") === "1"; } catch { return false; } })();
export const isPrivate = () => PRIVATE;
export function setPrivate(on: boolean) {
  PRIVATE = on;
  try { localStorage.setItem("orbit_private", on ? "1" : "0"); } catch { /* sans importance */ }
  // l'interface se redessine aussitôt (sans recharger l'application)
  try { window.dispatchEvent(new Event("orbit:private")); } catch { /* hors navigateur */ }
}
const MASK = "••••";

/** Montant déjà exprimé dans l'unité `unit` (aucune conversion). */
export function formatUnit(n: number, unit: string, opts: { sign?: boolean; compact?: boolean; precise?: boolean; digits?: number } = {}): string {
  if (PRIVATE) return unit === "BTC" ? `₿ ${MASK}` : `${MASK} ${unit === "EUR" ? "€" : unit === "USD" ? "$" : unit}`;
  const abs = Math.abs(n);
  if (unit === "BTC") {
    const digits = opts.digits ?? (abs >= 10 ? 3 : abs >= 1 ? 4 : abs >= 0.01 ? 6 : 8);
    const s = `₿ ${nf(`btc${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(abs)}`;
    return (n < 0 ? "−" : opts.sign && n > 0 ? "+" : "") + s;
  }
  const digits = opts.digits ?? (opts.precise && abs !== 0 && abs < 1 ? (abs < 0.01 ? 6 : 4) : 2);
  if (opts.digits === undefined && !opts.precise && abs < 0.005) n = 0;
  const f = opts.compact && abs >= 10000
    ? nf(`c${unit}`, { style: "currency", currency: unit, notation: "compact", maximumFractionDigits: 1 })
    : nf(`m${unit}${digits}n:${opts.digits ?? ""}`, { style: "currency", currency: unit, currencyDisplay: "narrowSymbol", minimumFractionDigits: opts.digits ?? Math.min(2, digits), maximumFractionDigits: digits });
  const s = f.format(n);
  return opts.sign && n > 0 ? "+" + s : s;
}

export function money(v: Dec | null | undefined, currency = "EUR", opts: { sign?: boolean; compact?: boolean; precise?: boolean; digits?: number } = {}): string {
  if (!v) return "—";
  if (PRIVATE) return formatUnit(0, currency === "USD" || currency === "BTC" ? currency : "EUR");
  const rate = displayRate(currency);
  // Unité non EUR mais taux pas encore connu : on affiche en euros plutôt qu'un chiffre faux
  if (rate === null) return formatUnit(v.toNumber(), "EUR", opts);
  if (currency === "USD" || currency === "BTC") return formatUnit(v.toNumber() * rate, currency, opts);
  let n = v.toNumber();
  const abs = Math.abs(n);
  const digits = opts.digits ?? (opts.precise && abs !== 0 && abs < 1 ? (abs < 0.01 ? 6 : 4) : 2);
  if (opts.digits === undefined && !opts.precise && abs < 0.005) n = 0;
  const f = opts.compact && abs >= 10000
    ? nf(`c${currency}`, { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 })
    : nf(`m${currency}${digits}:${opts.digits ?? ""}`, { style: "currency", currency, minimumFractionDigits: opts.digits ?? Math.min(2, digits), maximumFractionDigits: digits });
  const s = f.format(n);
  return opts.sign && n > 0 ? "+" + s : s;
}

export function qty(v: Dec | null | undefined, max = 6): string {
  if (!v) return "—";
  if (PRIVATE) return MASK;
  const n = v.toNumber();
  const abs = Math.abs(n);
  // Très petites quantités (ex. rewards quotidiens de stETH) : assez de décimales
  // pour ne jamais afficher « 0 » à la place d'une vraie quantité
  if (abs > 0 && abs < 0.01) return nf("qsig", { maximumSignificantDigits: 3 }).format(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : max;
  return nf(`q${digits}`, { maximumFractionDigits: digits }).format(n);
}

/** Quantité exacte (jusqu'à 6 décimales, sans arrondi visible pour un reward). */
export function qtyExact(v: Dec | null | undefined): string {
  if (!v) return "—";
  if (PRIVATE) return MASK;
  const n = v.toNumber();
  if (Math.abs(n) > 0 && Math.abs(n) < 0.000001) return nf("qsig", { maximumSignificantDigits: 3 }).format(n);
  return nf("q6", { maximumFractionDigits: 6 }).format(n);
}

export function pct(v: Dec | null | undefined, opts: { sign?: boolean; ratio?: boolean } = { ratio: true }): string {
  if (!v) return "—";
  let n = opts.ratio === false ? v.toNumber() / 100 : v.toNumber();
  if (Math.abs(n) < 0.0005) n = 0;
  const s = nf("p", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(n);
  return (opts.sign ?? true) && n > 0 ? "+" + s : s;
}

/** Couleur gain/perte ; la poussière d'arrondi (< 0,005) reste neutre. */
export const tone = (v: Dec | null | undefined) => (!v || v.abs().lt("0.005") ? "" : v.isNeg() ? "loss" : "gain");

// formateurs de dates créés une fois (toLocaleDateString en recrée un à chaque appel : très lent
// sur téléphone, avec des milliers de lignes et de points de courbe)
const DATE_FMT: Record<string, Intl.DateTimeFormat> = {};
const DATE_TIME_FMT: Record<string, Intl.DateTimeFormat> = {};
const dateCache = new Map<string, string>();
export function date(iso: string, withTime = false): string {
  const loc = locale();
  const k = loc + (withTime ? "t" : "") + iso;
  const hit = dateCache.get(k);
  if (hit !== undefined) return hit;
  const fmt = withTime
    ? (DATE_TIME_FMT[loc] ??= new Intl.DateTimeFormat(loc, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }))
    : (DATE_FMT[loc] ??= new Intl.DateTimeFormat(loc, { day: "2-digit", month: "short", year: "numeric" }));
  const out = fmt.format(new Date(iso));
  if (dateCache.size > 20000) dateCache.clear();
  dateCache.set(k, out);
  return out;
}

export function relative(iso: string | null, now = Date.now()): string {
  if (!iso) return tr("jamais");
  const s = Math.round((now - Date.parse(iso)) / 1000);
  if (s < 60) return tr("à l'instant");
  if (s < 3600) return tr("il y a {0} min", Math.round(s / 60));
  if (s < 86400) return tr("il y a {0} h", Math.round(s / 3600));
  return tr("il y a {0} j", Math.round(s / 86400));
}

const TYPE_FR: Record<TxType, string> = {
  BUY: "Achat",
  SELL: "Vente",
  SWAP: "Swap",
  TRANSFER_IN: "Réception",
  TRANSFER_OUT: "Envoi",
  INTERNAL_TRANSFER: "Transfert interne",
  STAKING_REWARD: "Reward de staking",
  AIRDROP: "Airdrop",
  FEE: "Frais",
  DEPOSIT: "Dépôt",
  WITHDRAWAL: "Retrait",
  DELEGATE: "Délégation",
  UNDELEGATE: "Annulation de délégation",
  REDELEGATE: "Redélégation",
  OTHER: "Autre",
};
/** Libellés des types, dans la langue de l'interface (lue à l'affichage). */
export const TYPE_LABELS: Record<TxType, string> = new Proxy(TYPE_FR, { get: (o, k: string) => (k in o ? tr(o[k as TxType]) : undefined) }) as Record<TxType, string>;

const PALETTE: Record<string, string> = { atom: "#8ea8ff", osmo: "#c79bf2", btc: "#f2a65a", eth: "#9fb3c8", usdc: "#5aa9e6", ntrn: "#e8ecf3", strd: "#e872a8", statom: "#d58fe0", tia: "#a98bf5" };
export function assetColor(id: string): string {
  if (PALETTE[id]) return PALETTE[id]!;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 68%)`;
}

/** Montants cumulés (ex. argent versé) : chaque apport converti au cours de SA date, puis additionné. */
export function cumulativeInUnit(values: number[], rateAt: (i: number) => number): number[] {
  const out: number[] = [];
  let acc = 0;
  values.forEach((v, i) => {
    const delta = v - (i ? values[i - 1]! : 0);
    acc += delta * rateAt(i);
    out.push(acc);
  });
  return out;
}
