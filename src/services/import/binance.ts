import { Dec } from "../../core/decimal/decimal";
import { isFiat, type FiatCurrency, type Transaction, type TxType } from "../../domain/types";
import type { Cell } from "./importer";
import { detectDecimalSeparator, detectUsDates, parseDate, parseNumber, headerUtcOffset, shiftImportDate } from "./importer";
import { tradingResults, type TradingSummary } from "./derivatives";

/**
 * IMPORT DU RELEVÉ BINANCE (« Historique des transactions » / Transaction History)
 *
 * Format : une ligne par variation de solde.
 *   User_ID, UTC_Time, Account, Operation, Coin, Change, Remark
 * Un achat produit plusieurs lignes à la même seconde (dépense, achat, frais).
 *
 * Méthode :
 *  1. on regroupe les lignes par horodatage ;
 *  2. dans un groupe, on additionne les variations par token, tous comptes
 *     Binance confondus — les mouvements internes (Spot → Earn, Funding…)
 *     s'annulent d'eux-mêmes ;
 *  3. on classe ce qui reste : achat en euros, vente, swap crypto → crypto,
 *     reward, airdrop, dépôt, retrait, frais.
 * Tout ce qui est ambigu est marqué « à vérifier », jamais deviné.
 */

const STAKING = /interest|staking reward|reward|savings|earn.*(interest|reward)|eth 2\.0 staking reward|beth|commission rebate|cashback|launchpool|mining|dividend|apr/i;
const AIRDROP = /airdrop|distribution|giveaway|referral/i;
const IGNORE = /transfer between|inter-wallet|transfer_(in|out)|main and funding|subscription|redemption|purchase|to pool|from pool|isolated margin.*transfer|cross margin.*transfer|collateral/i;
const FEE = /fee|margin interest|interest.*(margin|loan)|(loans?|margin|borrow).*interest/i;
/** Prêts (Crypto Loans, marge) : l'emprunt entre réellement sur le compte, le remboursement en sort.
 *  Ignorés avant : un emprunt dépensé laissait une sortie sans entrée (conservation fausse). */
const LOAN_IN = /borrow|margin loan|loans? (disburse|receive)/i;
const LOAN_OUT = /repay/i;

/** Achat par carte : le débit en euros et le crédit en crypto peuvent avoir quelques secondes d'écart. */
/** Comptes de produits dérivés du relevé (« USDT-Futures », « USDⓈ-M Futures », « Coin-M Futures », « Options »…) */
const DERIV_ACCOUNT = /futures|options|delivery/i;
const CARD = /buy crypto with fiat|credit card|card purchase/i;
const CARD_WINDOW_MS = 10 * 60_000;
/** Opérations dont les deux jambes peuvent être écrites à des instants différents. */
const PAIRABLE = /binance convert|buy crypto with fiat|large otc|credit card|card purchase/i;
const CONVERT_WINDOW_MS = 5_000;

export interface BinanceRow {
  time: string;
  account: string;
  operation: string;
  coin: string;
  change: Dec;
  remark: string;
  line: number;
}

export interface BinanceImport {
  transactions: Transaction[];
  stats: {
    rows: number;
    groups: number;
    buys: number;
    sells: number;
    swaps: number;
    rewards: number;
    deposits: number;
    withdrawals: number;
    review: number;
  };
  /** deposited = euros arrivés sur le compte (virements, dépôts). cardPayments = achats « carte » payés depuis ce solde. */
  fiat: {
    deposited: Dec;
    withdrawn: Dec;
    spentOnCrypto: Dec;
    receivedFromSales: Dec;
    cardPayments: Dec;
    /** Dépôts en euros par libellé Binance (« Fiat Deposit » 2022-2023, « Deposit » depuis 2024) */
    byLabel: { label: string; total: string; count: number; first: string; last: string }[];
  };
  unknownOperations: string[];
  /** comptes Futures / Options : résultats de trading rangés à part (source « perp:Binance ») */
  derivatives: { byCoin: TradingSummary[]; days: number };
  /** emprunts encore dus à la fin du relevé (token → quantité) : dette déduite de la valeur */
  loans: Record<string, string>;
  /** solde en espèces (monnaie de l'utilisateur) d'après le relevé : total, période couverte, solde à chaque fin d'année */
  cash: { currency: string; total: string; first: string; last: string; byYearEnd: Record<string, string> } | null;
}

/** Repère un relevé Binance à partir de son en-tête. */
export function isBinanceStatement(headers: Cell[]): boolean {
  const h = headers.map((x) => String(x ?? "").trim().toLowerCase());
  return ["utc_time", "operation", "coin", "change"].every((k) => h.includes(k));
}

/** Symbole Binance → identifiant d'actif PortfolioX. */
export function binanceAsset(coin: string): string {
  const c = coin.trim().toLowerCase();
  const map: Record<string, string> = { beth: "steth", wbeth: "steth", ldbtc: "btc", ldeth: "eth" };
  if (map[c]) return map[c]!;
  // Produits « Earn » (LDATOM…) = le token sous-jacent
  if (/^ld[a-z]{2,}$/.test(c)) return c.slice(2);
  return c;
}

export function parseBinance(
  grid: Cell[][],
  opts: { walletId: string; currency: FiatCurrency; batchId?: string; /** décalage horaire du relevé (PDF Binance : UTC+2 → 2) */ tzOffsetHours?: number },
): BinanceImport {
  const head = grid[0]!.map((x) => String(x ?? "").trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const [cT, cA, cO, cC, cV, cR] = ["utc_time", "account", "operation", "coin", "change", "remark"].map(col) as [number, number, number, number, number, number];
  const rows: BinanceRow[] = [];
  const unread = new Set<string>();
  const sep = detectDecimalSeparator(grid.slice(1).map(r => r[cV]));
  const usDates = detectUsDates(grid.slice(1).map((r) => r[cT]));
  grid.slice(1).forEach((r, i) => {
    const raw = r[cT];
    // « 2022-05-14 10:00:00 » est en UTC ; autre écriture (réenregistré par Excel : « 14/05/2022 10:00:00 ») lue telle quelle
    let time = parseDate(raw instanceof Date || typeof raw === "number" ? raw : /^\d{4}-\d\d-\d\d[ T]\d/.test(String(raw ?? "").trim()) && !/[zZ]|[+-]\d\d:?\d\d$/.test(String(raw).trim()) ? String(raw).trim().replace(" ", "T") + "Z" : String(raw ?? "").trim(), usDates);
    time = shiftImportDate(time, raw, (opts.tzOffsetHours ?? 0)*60);
    if (r.every(c => c == null || String(c).trim() === "")) return;
    const rawAmount = String(r[cV] ?? "").trim();
    const change = parseNumber(r[cV], /^[+-]?\d+,\d+$/.test(rawAmount) ? "," : sep);
    if (!time || !change || !String(r[cC] ?? "").trim() || !String(r[cO] ?? "").trim()) {
      unread.add("Ligne " + (i + 2) + " : date, montant, token ou opération illisible");
      return;
    }
    if (change.isZero()) return;
    const account = String(r[cA] ?? "").trim();
    if (account && !/^(spot|earn|funding|isolated margin|cross margin|pool|savings|card|options|margin|wallet)\b/i.test(account) && !DERIV_ACCOUNT.test(account)) {
      // signalé, mais compté : ignorer la ligne laisserait des tokens déjà partis (ou en perdrait)
      unread.add("Ligne " + (i + 2) + " : type de compte non reconnu");
    }
    rows.push({ time, account: String(r[cA] ?? ""), operation: String(r[cO] ?? ""), coin: String(r[cC] ?? ""), change, remark: cR >= 0 ? String(r[cR] ?? "") : "", line: i + 2 });
  });

  // Comptes Futures / Options : résultats de trading (P&L réalisé, financement, commissions,
  // liquidation), jamais des achats ou ventes de cryptos. Les passages Spot ↔ Futures restent internes.
  const allRows = [...rows].sort((a, b) => (a.time < b.time ? -1 : 1));
  const derivRows = rows.filter((r) => DERIV_ACCOUNT.test(r.account) && !IGNORE.test(r.operation) && !/transfer/i.test(r.operation));
  for (const r of derivRows) rows.splice(rows.indexOf(r), 1);
  const derivatives = tradingResults(derivRows.map((r) => ({ time: r.time, coin: binanceAsset(r.coin).toUpperCase(), amount: r.change })), { walletId: opts.walletId, currency: opts.currency, batchId: opts.batchId ?? "binance", platform: "Binance" });

  // Conversions et achats par carte : la jambe payée et la jambe reçue sont
  // souvent écrites à 1 seconde d'écart (Convert) ou quelques minutes (carte).
  // Chaque jambe REÇUE isolée est rattachée à la jambe PAYÉE la plus proche.
  const key = new Map<BinanceRow, string>();
  const used = new Set<BinanceRow>();
  const pairable = rows.filter((r) => PAIRABLE.test(r.operation));
  for (const r of pairable) {
    if (!r.change.isPos()) continue;
    const sameTimeOpposite = rows.some((x) => x !== r && x.time === r.time && x.change.isNeg() && x.coin !== r.coin && !IGNORE.test(x.operation) && !FEE.test(x.operation));
    if (sameTimeOpposite) continue;
    const t = Date.parse(r.time);
    const win = CARD.test(r.operation) ? CARD_WINDOW_MS : CONVERT_WINDOW_MS;
    const partner = rows
      .filter((x) => !used.has(x) && x.change.isNeg() && x.coin !== r.coin && Math.abs(Date.parse(x.time) - t) <= win)
      // même opération, ou (achat carte) une ligne en euros de type dépôt
      .filter((x) => x.operation === r.operation || (CARD.test(r.operation) && isFiat(x.coin) && /deposit|fiat/i.test(x.operation)))
      .sort((a, b) => Math.abs(Date.parse(a.time) - t) - Math.abs(Date.parse(b.time) - t))[0];
    if (partner) {
      used.add(partner);
      key.set(r, partner.time);
      // l'euro d'un achat carte payé via une ligne « Deposit » a déjà été compté comme dépôt
      if (!CARD.test(partner.operation)) void 0; // jambe en euros issue d'un dépôt déjà compté
    }
  }
  const groups = new Map<string, BinanceRow[]>();
  for (const r of rows) {
    const k = key.get(r) ?? r.time;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }

  const batch = opts.batchId ?? "binance";
  const out: Transaction[] = [];
  const unknown = new Set<string>(unread);
  const fiat = { deposited: Dec.ZERO, withdrawn: Dec.ZERO, spentOnCrypto: Dec.ZERO, receivedFromSales: Dec.ZERO, cardPayments: Dec.ZERO, byLabel: [] as BinanceImport["fiat"]["byLabel"] };
  const labels = new Map<string, { total: Dec; count: number; first: string; last: string }>();
  const stats = { rows: rows.length, groups: groups.size, buys: 0, sells: 0, swaps: 0, rewards: 0, deposits: 0, withdrawals: 0, review: 0 };
  let n = 0;

  const base = (type: TxType, asset: string, qty: Dec, time: string, ops: string, extra: Partial<Transaction> = {}): Transaction => {
    const id = `binance:${batch}:${n++}`;
    return {
      id,
      walletId: opts.walletId,
      timestamp: time,
      type,
      asset,
      quantity: qty.abs().toString(),
      currency: opts.currency,
      // Source fixe : une opération présente dans deux relevés qui se
      // chevauchent n'est insérée qu'une fois (clé source + externalId)
      source: "import:binance",
      externalId: `binance:${time}:${asset}:${type}:${qty.abs().toString()}`,
      status: "OK",
      notes: `Binance · ${ops}`,
      importBatchId: batch,
      ...extra,
    };
  };

  const loans = new Map<string, Dec>();
  for (const [time, g] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const ops = [...new Set(g.map((r) => r.operation))].join(", ");
    const attached = new Set<string>();
    // Lignes de frais et lignes « métier », séparées
    const feeRows = g.filter((r) => FEE.test(r.operation) && r.change.isNeg() && !STAKING.test(r.operation));
    // Prêts sortis du groupe : une vente sur marge et le remboursement qu'elle paie portent la même
    // seconde ; additionnés, l'échange paraissait minuscule (594 ATOM → 38 USDC) et son coût partait
    // sur le mauvais token. L'emprunt entre avant l'échange, le remboursement sort juste après.
    const isLoan = (r: BinanceRow) => !isFiat(r.coin.toUpperCase()) && !feeRows.includes(r) && !IGNORE.test(r.operation)
      && (r.change.isPos() ? LOAN_IN.test(r.operation) : r.change.isNeg() && LOAN_OUT.test(r.operation));
    const loanRows = g.filter(isLoan);
    const loanTx = (positive: boolean) => {
      const sums = new Map<string, { v: Dec; op: string }>();
      for (const r of loanRows) if (r.change.isPos() === positive) { const c = r.coin.toUpperCase(), e = sums.get(c); sums.set(c, { v: (e?.v ?? Dec.ZERO).add(r.change), op: e?.op ?? r.operation }); }
      for (const [coin, { v, op }] of sums) {
        loans.set(coin, (loans.get(coin) ?? Dec.ZERO).add(v));
        const asset = binanceAsset(coin);
        if (positive) out.push(base("TRANSFER_IN", asset, v, time, op, { investedOverride: "0", notes: `[emprunt Binance] Emprunté sur Binance (${op}) : à rembourser, la dette restante est déduite de ta valeur` }));
        else out.push(base("TRANSFER_OUT", asset, v, time, op, { ...(g.length > loanRows.length ? { timestamp: new Date(Date.parse(time) + 1).toISOString() } : {}), notes: `[remboursement Binance] Remboursement d'un emprunt Binance (${op})` }));
      }
    };
    loanTx(true);
    const main = g.filter((r) => !feeRows.includes(r) && !IGNORE.test(r.operation) && !loanRows.includes(r));
    const net = new Map<string, Dec>();
    for (const r of main) net.set(r.coin.toUpperCase(), (net.get(r.coin.toUpperCase()) ?? Dec.ZERO).add(r.change));
    const fees = new Map<string, Dec>();
    for (const r of feeRows) fees.set(r.coin.toUpperCase(), (fees.get(r.coin.toUpperCase()) ?? Dec.ZERO).add(r.change.abs()));
    const legs = [...net].filter(([, v]) => !v.isZero());
    const outs = legs.filter(([, v]) => v.isNeg());
    const ins = legs.filter(([, v]) => v.isPos());
    const fiatOf = (legsList: [string, Dec][]) => legsList.find(([c]) => isFiat(c));
    const feeExtra = (): Partial<Transaction> => {
      const [fc, fv] = [...fees][0] ?? [];
      if (!fc || !fv) return {};
      attached.add(fc);
      return { feeAsset: isFiat(fc) ? fc : binanceAsset(fc), feeAmount: fv.toString(), feeKind: "TRADING" };
    };
    grp: {

    // ── Opérations à un seul token ──────────────────────────────────────
    if (outs.length + ins.length === 1) {
      const [coin, v] = legs[0]!;
      const op = g.find((r) => r.coin.toUpperCase() === coin)?.operation ?? ops;
      if (isFiat(coin)) {
        if (/deposit|fiat/i.test(op) && v.isPos()) {
          fiat.deposited = fiat.deposited.add(v);
          const e = labels.get(op) ?? { total: Dec.ZERO, count: 0, first: time, last: time };
          labels.set(op, { total: e.total.add(v), count: e.count + 1, first: e.first < time ? e.first : time, last: e.last > time ? e.last : time });
        }
        else if (/withdraw/i.test(op) && v.isNeg()) fiat.withdrawn = fiat.withdrawn.add(v.abs());
        break grp; // le cash n'est pas suivi comme un actif
      }
      const asset = binanceAsset(coin);
      if (v.isPos() && STAKING.test(op)) {
        out.push(base("STAKING_REWARD", asset, v, time, op));
        stats.rewards++;
      } else if (v.isPos() && AIRDROP.test(op)) {
        out.push(base("AIRDROP", asset, v, time, op));
        stats.rewards++;
      } else if (v.isPos() && /deposit/i.test(op)) {
        out.push(base("TRANSFER_IN", asset, v, time, op, { status: "NEEDS_REVIEW", reviewReason: "Dépôt sur Binance depuis l'extérieur : sera rapproché de tes wallets ; sinon indique son coût d'acquisition." }));
        stats.deposits++;
      } else if (v.isNeg() && /withdraw/i.test(op)) {
        out.push(base("TRANSFER_OUT", asset, v, time, op, { ...feeExtra(), status: "NEEDS_REVIEW", reviewReason: "Retrait de Binance : sera rapproché de tes wallets on-chain." }));
        stats.withdrawals++;
      } else if (v.isNeg() && FEE.test(op)) {
        out.push(base("FEE", asset, v, time, op));
      } else {
        unknown.add(op);
        out.push(base(v.isPos() ? "TRANSFER_IN" : "TRANSFER_OUT", asset, v, time, op, { status: "NEEDS_REVIEW", reviewReason: `Opération Binance non reconnue : « ${op} »` }));
        stats.review++;
      }
      break grp;
    }

    // ── Échanges ────────────────────────────────────────────────────────
    if (outs.length === 1 && ins.length === 1) {
      const [oc, ov] = outs[0]!;
      const [ic, iv] = ins[0]!;
      if (isFiat(oc)) {
        // Achat payé en euros : frais en euros ajoutés au coût
        out.push(base("BUY", binanceAsset(ic), iv, time, ops, { fiatValue: ov.abs().toString(), priceAtTransaction: ov.abs().div(iv).toString(), ...feeExtra() }));
        fiat.spentOnCrypto = fiat.spentOnCrypto.add(ov.abs()).add(isFiat([...fees.keys()][0]) ? [...fees.values()][0]! : Dec.ZERO);
        // Achat « par carte » : montant noté pour information. Il n'est PAS
        // ajouté aux euros versés : sur Binance, la ligne en euros négative
        // montre qu'il est débité du solde (déjà alimenté par un virement).
        if (CARD.test(ops)) fiat.cardPayments = fiat.cardPayments.add(ov.abs());
        stats.buys++;
      } else if (isFiat(ic)) {
        out.push(base("SELL", binanceAsset(oc), ov, time, ops, { fiatValue: iv.toString(), priceAtTransaction: iv.div(ov.abs()).toString(), ...feeExtra() }));
        fiat.receivedFromSales = fiat.receivedFromSales.add(iv);
        stats.sells++;
      } else {
        // Swap crypto → crypto : valeur de marché ajoutée ensuite (prix historiques)
        out.push(base("SWAP", binanceAsset(oc), ov, time, ops, { counterAsset: binanceAsset(ic), counterQuantity: iv.toString(), ...feeExtra() }));
        stats.swaps++;
      }
      break grp;
    }

    // ── Conversions multiples (petits soldes → BNB…) ou cas complexes ───
    if (ins.length === 1 && outs.length > 1 && !fiatOf(outs)) {
      const [ic, iv] = ins[0]!;
      const share = iv.div(outs.length);
      for (const [oc, ov] of outs) {
        out.push(base("SWAP", binanceAsset(oc), ov, time, ops, {
          counterAsset: binanceAsset(ic),
          counterQuantity: share.toString(),
          status: "NEEDS_REVIEW",
          reviewReason: "Conversion de plusieurs tokens en une fois : la quantité reçue est répartie à parts égales (petits montants en général).",
        }));
        stats.swaps++;
        stats.review++;
      }
      break grp;
    }
    for (const [c, v] of legs) {
      if (isFiat(c)) continue;
      unknown.add(ops);
      out.push(base(v.isPos() ? "TRANSFER_IN" : "TRANSFER_OUT", binanceAsset(c), v, time, ops, { status: "NEEDS_REVIEW", reviewReason: `Groupe d'opérations Binance complexe (${ops}) : à classer manuellement.` }));
      stats.review++;
    }
    }
    loanTx(false);
    // Frais non rattachés à une opération (ligne de frais seule à son heure, 2e token de frais, frais
    // d'un reward…) : comptés à part, jamais perdus. Les frais en euros ne touchent aucun token suivi.
    for (const [fc, fv] of fees) {
      if (attached.has(fc) || isFiat(fc) || !fv.isPos()) continue;
      out.push(base("FEE", binanceAsset(fc), fv, time, ops, { feeKind: "TRADING", notes: `Binance · frais (${ops})` }));
    }
  }
  fiat.byLabel = [...labels].map(([label, e]) => ({ label, total: e.total.toString(), count: e.count, first: e.first, last: e.last })).sort((a, b) => (a.first < b.first ? -1 : 1));
  out.push(...derivatives.transactions);
  // Espèces : solde exact de la monnaie de l'utilisateur sur le compte (somme de tous ses mouvements),
  // au total et à chaque fin d'année — pour « Mes versements » (euros versés pas encore investis)
  const cur = opts.currency.toUpperCase();
  const cashRows = allRows.filter((r) => r.coin.toUpperCase() === cur).sort((a, b) => (a.time < b.time ? -1 : 1));
  const byYearEnd: Record<string, string> = {};
  let run = Dec.ZERO;
  for (const r of cashRows) { run = run.add(r.change); byYearEnd[r.time.slice(0, 4)] = run.toString(); }
  const cash = cashRows.length ? { currency: cur, total: run.toString(), first: allRows[0]?.time ?? cashRows[0]!.time, last: allRows[allRows.length - 1]?.time ?? cashRows[cashRows.length - 1]!.time, byYearEnd } : null;
  const owed: Record<string, string> = {};
  for (const [c, q] of loans) if (q.isPos()) owed[binanceAsset(c)] = q.toString();
  return { transactions: out, stats, fiat, unknownOperations: [...unknown], derivatives: { byCoin: derivatives.byCoin, days: derivatives.days }, cash, loans: owed };
}

/**
 * RECONNAISSANCE PAR LE CONTENU — quelle que soit la langue de l'export.
 *
 * Binance traduit les en-têtes (« Opération », « Jeton », « Modification »,
 * « Heure »…) mais pas les opérations (« Deposit », « Transaction Buy »…).
 * On reconnaît une signature d'en-tête explicite, puis on reconstruit
 * un relevé au format standard. Le décalage horaire est lu dans l'en-tête
 * (« UTC+2 ») s'il y figure.
 */
const STD = ["User_ID", "UTC_Time", "Account", "Operation", "Coin", "Change", "Remark"];
const heading = (v: Cell) => String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").replace(/_/g, " ").replace(/\s*\([^)]*\)$/, "").trim();
// Uniquement les titres déjà employés par le lecteur français et ses tests.
// Au-delà de ces signatures, demander un autre export plutôt que deviner par les valeurs.
const ALIASES = [
  ["user id", "id utilisateur", "identifiant utilisateur", "id de l'utilisateur"],
  ["utc time", "time", "heure utc", "temps utc", "heure", "temps", "date", "date et heure", "horodatage", "duree"],
  ["account", "compte"],
  ["operation", "type d'operation"],
  ["coin", "jeton", "token", "crypto", "piece", "monnaie", "actif", "cryptomonnaie"],
  ["change", "changement", "variation", "modifier", "modification", "montant", "evolution"],
  ["remark", "remarque", "remarques", "note", "commentaire"],
];

/** Opérations du relevé : Binance ne les traduit pas, quelle que soit la langue des titres. */
const KNOWN_OPS = /^(deposit|withdraw|fiat deposit|fiat withdraw|transaction (buy|spend|fee|sold|revenue|related)|buy|sell|fee|binance convert|simple earn|staking|eth 2\.0|distribution|airdrop|small assets|inter-wallet|transfer|(isolated|cross) margin|crypto loans?|funding fee|realized)/i;

export function normalizeBinanceStatement(grid: Cell[][]): { grid: Cell[][]; tzOffsetHours: number } | null {
  if (grid.length < 2) return null;
  const head = grid[0]!, h = head.map(heading);
  const hits = ALIASES.map(names => h.flatMap((v, i) => names.includes(v) ? [i] : []));
  if (hits.some(x => x.length > 1)) return null;
  let [user, time, account, op, coin, change, remark] = hits.map(x => x[0] ?? -1) as [number,number,number,number,number,number,number];
  if (op >= 0 && [time, coin, change].some(i => i < 0)) {
    // Titre inconnu (Binance en change) : la colonne est reconnue à son contenu, seulement si les
    // opérations sont bien celles de Binance et si UNE seule colonne libre convient.
    const sample = grid.slice(1, 400).filter(r => r.some(c => c != null && String(c).trim() !== ""));
    const all = (i: number, ok: (v: string) => boolean, min = 0.95) => sample.length > 0 && sample.filter(r => ok(String(r[i] instanceof Date ? (r[i] as Date).toISOString() : r[i] ?? "").trim())).length >= sample.length * min;
    if (all(op, v => KNOWN_OPS.test(v), 0.6)) {
      const free = () => head.map((_, i) => i).filter(i => ![user, time, account, op, coin, change, remark].includes(i));
      const only = (ok: (v: string) => boolean) => { const l = free().filter(i => all(i, ok)); return l.length === 1 ? l[0]! : -1; };
      if (time < 0) time = only(v => /^\d{2,4}[-/.]\d{1,2}[-/.]\d{1,4}[ T]\d{1,2}:\d{2}/.test(v));
      if (coin < 0) coin = only(v => /^(?=.*[A-Z])[A-Z0-9]{2,12}$/.test(v));
      if (change < 0) { const i = only(v => /^[+-]?\d+(?:[.,]\d+)?(?:e-?\d+)?$/i.test(v) && !/^\d{8,}$/.test(v)); if (i >= 0 && sample.some(r => /^-/.test(String(r[i]).trim()))) change = i; }
    }
  }
  if ([time,op,coin,change].some(i => i < 0)) return null;
  // Un journal personnel Date/Opération/Actif/Montant n'est pas un relevé Binance.
  if (user < 0 && account < 0 && h[time] !== "utc time") return null;
  const tzOffsetHours = (headerUtcOffset(head[time]) ?? 0)/60;
  // Garder les montants sous forme décimale et les lignes mal formées : le lecteur les signalera.
  // Pas de Number(), et pas d'inférence de colonne à partir d'une simple variation négative.
  const rows: Cell[][] = [STD, ...grid.slice(1).map(r => r.every(c => c == null || String(c).trim() === "") ? [] :
    ["", r[time], account >= 0 ? r[account] : "Spot", r[op], r[coin], r[change], remark >= 0 ? r[remark] : ""])];
  return { grid: rows, tzOffsetHours };
}
