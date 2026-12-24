import { isAaveSupply } from "./aave";
import { Dec } from "./decimal/decimal";
import type { Transaction } from "../domain/types";
import { monthKey, monthStart } from "./dates";

/** Solde d'un token sur un wallet, tel que lu sur la chaîne. */
export interface StakingBalance {
  wallet_id: string;
  asset_id: string;
  liquid: string;
  staked: string;
  unbonding: string;
  pending_rewards: string | null;
}

/**
 * REVENUS DE STAKING — uniquement les rewards réels (datés), à leur valeur le jour de la
 * réception : par mois, par année, sur 12 mois ; rendement mesuré par token (seulement sur
 * les wallets où le token est staké, et seulement s'il y a assez de données).
 */
export function aggregateStakingIncome(input: { transactions: readonly Transaction[]; balances: readonly StakingBalance[]; now: number; rebasing: ReadonlySet<string> }) {
const { balances, rebasing } = input;
const rewards = input.transactions.filter((t) => t.type === "STAKING_REWARD" && t.source !== "adjust");
const now = new Date(input.now);
  const thisMonth = monthKey(now);
  const prev = monthStart(now, -1);
  const yearAgo = input.now - 365 * 86400000;
  const months = new Map<string, Dec>();
  const years = new Map<string, Dec>();
  // Quantité qui travaille aujourd'hui, wallet par wallet (stakée, en retour, ou token qui grossit tout seul)
  const stakedIn = new Map<string, Map<string, Dec>>(); // token → wallet → quantité
  for (const b of balances) {
    const q = rebasing.has(b.asset_id) ? Dec.from(b.liquid).add(b.staked) : Dec.from(b.staked).add(b.unbonding);
    if (!q.isPos()) continue;
    const m = stakedIn.get(b.asset_id) ?? new Map<string, Dec>();
    m.set(b.wallet_id, (m.get(b.wallet_id) ?? Dec.ZERO).add(q));
    stakedIn.set(b.asset_id, m);
  }
  const per = new Map<string, { qty12: Dec; value12: Dec; qtyAll: Dec; valueAll: Dec; count: number; first12: number | null; last12: number | null; n12: number; aprQty: Dec; aprWallets: Set<string> }>();
  let unpriced = 0, monthCount = 0, monthUnpriced = 0;
  for (const t of rewards) {
    const v = t.fiatValue ? Dec.from(t.fiatValue) : null;
    if (!v) unpriced++;
    const k = monthKey(t.timestamp);
    if (k === thisMonth) { monthCount++; if (!v) monthUnpriced++; }
    if (v) {
      months.set(k, (months.get(k) ?? Dec.ZERO).add(v));
      years.set(k.slice(0, 4), (years.get(k.slice(0, 4)) ?? Dec.ZERO).add(v));
    }
    const r = per.get(t.asset) ?? { qty12: Dec.ZERO, value12: Dec.ZERO, qtyAll: Dec.ZERO, valueAll: Dec.ZERO, count: 0, first12: null, last12: null, n12: 0, aprQty: Dec.ZERO, aprWallets: new Set<string>() };
    const q = Dec.from(t.quantity);
    r.qtyAll = r.qtyAll.add(q);
    r.valueAll = r.valueAll.add(v ?? Dec.ZERO);
    r.count++;
    if (Date.parse(t.timestamp) >= yearAgo && Date.parse(t.timestamp) <= input.now) {
      // Rendement : seulement les rewards reçus par un wallet où ce token est réellement staké
      // (pas un reward Binance comparé à des stETH sur un Ledger, par exemple)
      if (t.walletId && stakedIn.get(t.asset)?.has(t.walletId)) {
        const ms = Date.parse(t.timestamp);
        if (r.first12 === null || ms < r.first12) r.first12 = ms;
        if (r.last12 === null || ms > r.last12) r.last12 = ms;
        r.n12++;
        r.aprQty = r.aprQty.add(q);
        r.aprWallets.add(t.walletId);
      }
      r.qty12 = r.qty12.add(q);
      r.value12 = r.value12.add(v ?? Dec.ZERO);
    }
    per.set(t.asset, r);
  }
  // Quantité qui travaille aujourd'hui (stakée, en retour, ou token qui grossit tout seul)
  const base = new Map<string, Dec>();
  for (const b of balances) {
    const q = rebasing.has(b.asset_id) ? Dec.from(b.liquid).add(b.staked) : Dec.from(b.staked).add(b.unbonding);
    if (q.isPos()) base.set(b.asset_id, (base.get(b.asset_id) ?? Dec.ZERO).add(q));
  }
  const stakeMoves = input.transactions.filter((t) => t.type === "DELEGATE" || t.type === "UNDELEGATE"); // une fois pour tous les tokens
  const perAsset = [...per].map(([asset, r]) => {
    const b = base.get(asset) ?? Dec.ZERO;
    // La période rémunérée se termine au dernier versement observé.
    // un historique qui ne remonte qu'à 5 mois ne doit pas diviser le rendement par 2,4.
    // n rewards régulièrement espacés couvrent (dernier − premier) × n ÷ (n − 1) :
    // le premier reward paie déjà la période qui le précède
    const spanDays = r.first12 !== null && r.last12 !== null && r.n12 > 1 ? Math.min(365, Math.max(30, ((r.last12 - r.first12) / 86400000) * r.n12 / (r.n12 - 1))) : 365;
    // base : uniquement ce qui est staké sur les wallets qui ont reçu ces rewards
    const wallets = stakedIn.get(asset);
    const aprBase = Dec.sum([...r.aprWallets].map((w) => wallets?.get(w) ?? Dec.ZERO));
    // Quantité qui a VRAIMENT travaillé : moyenne dans le temps de la quantité stakée sur la
    // période mesurée, reconstituée à rebours depuis aujourd'hui avec les délégations et
    // retraits (des ATOM ajoutés en cours d'année n'ont pas rapporté toute l'année : les
    // compter dès le début ferait paraître le rendement bien plus bas qu'il n'est).
    // Sans aucune délégation dans l'historique : ancienne estimation (aujourd'hui − moitié des rewards).
    const end = r.last12 ?? input.now;
    const avg = timeWeightedStake(stakeMoves, asset, r.aprWallets, aprBase, end - spanDays * 86400000, end, input.now)
      ?? Dec.max(aprBase.sub(r.aprQty.div(2)), Dec.ZERO);
    const measurable = r.n12 >= 3 && r.first12 !== null && r.last12 !== null && r.last12 - r.first12 >= 25 * 86400000 && !!wallets;
    const apr = measurable && avg.isPos() && r.aprQty.isPos() ? r.aprQty.div(avg).mul(365).div(Math.round(spanDays)) : null;
    return { asset, ...r, staked: b, apr, coveredMonths: Math.max(1, Math.round(spanDays / 30.4)) };
  }).sort((x, y) => y.value12.cmp(x.value12));
  const last12 = [...months].filter(([k]) => k > monthKey(new Date(yearAgo))).reduce((a, [, v]) => a.add(v), Dec.ZERO);
  const series: { month: string; value: Dec }[] = [];
  // tout l'historique : du premier mois avec un revenu (24 mois au minimum) jusqu'à ce mois-ci
  const firstKey = [...months.keys()].filter((k) => (months.get(k) ?? Dec.ZERO).isPos()).sort()[0];
  let back = 23;
  if (firstKey) {
    const [fy, fm] = firstKey.split("-").map(Number) as [number, number];
    const [ny, nm] = monthKey(now).split("-").map(Number) as [number, number];
    back = Math.max(23, Math.min(240, (ny - fy) * 12 + (nm - fm)));
  }
  for (let i = back; i >= 0; i--) {
    const m = monthKey(monthStart(now, -i));
    series.push({ month: m, value: months.get(m) ?? Dec.ZERO });
  }
  return {
    thisMonth: months.get(thisMonth) ?? Dec.ZERO,
    lastMonth: months.get(monthKey(prev)) ?? Dec.ZERO,
    last12,
    avgMonthly: last12.div(12),
    allTime: [...months.values()].reduce((a, v) => a.add(v), Dec.ZERO),
    years: [...years].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([year, value]) => ({ year, value })),
    series,
    perAsset,
    // rewards à réclamer en quantité, par token (lus à chaque synchro)
    pendingQuantities: (() => {
      const m = new Map<string, Dec>();
      for (const b of balances) { const q = Dec.from(b.pending_rewards || "0"); if (q.isPos()) m.set(b.asset_id, (m.get(b.asset_id) ?? Dec.ZERO).add(q)); }
      return [...m].map(([asset, quantity]) => ({ asset, quantity }));
    })(),
    monthCount,
    monthUnpriced,
    unpriced,
    count: rewards.length,
    since: rewards[0]?.timestamp.slice(0, 4) ?? null,
  };
}

/**
 * Moyenne dans le temps de la quantité stakée entre `from` et `to`, reconstituée à rebours
 * depuis la quantité stakée aujourd'hui : avant une délégation il y en avait moins, avant un
 * retrait (undelegate) il y en avait plus. null s'il n'y a aucune délégation ni aucun
 * retrait dans la période (rien pour reconstituer : l'appelant garde son estimation).
 */
export function timeWeightedStake(transactions: readonly Transaction[], asset: string, wallets: ReadonlySet<string>, stakedNow: Dec, from: number, to: number, asOf = to): Dec | null {
  const moves = transactions
    .filter((t) => t.asset === asset && t.walletId && wallets.has(t.walletId) && (t.type === "DELEGATE" || t.type === "UNDELEGATE"))
    .map((t) => ({ ms: Date.parse(t.timestamp), q: Dec.from(t.quantity).abs(), up: t.type === "DELEGATE" }))
    .filter((m) => m.ms > from && m.ms <= asOf && m.q.isPos())
    .sort((a, b) => b.ms - a.ms);
  if (!moves.length || to <= from) return null;
  let level = stakedNow, t = to, area = Dec.ZERO;
  for (const m of moves) {
    // Un mouvement postérieur modifie le solde de départ, mais ne couvre aucun jour rémunéré.
    const boundary = Math.min(m.ms, to);
    area = area.add(level.mul((t - boundary) / 86400000));
    level = m.up ? level.sub(m.q) : level.add(m.q);
    if (level.isNeg()) level = Dec.ZERO; // historique incomplet : jamais une quantité négative
    t = boundary;
  }
  area = area.add(level.mul((t - from) / 86400000));
  const avg = area.div((to - from) / 86400000);
  return avg.isPos() ? avg : null;
}

/**
 * Tokens qui ne se stakent pas (preuve de travail, stablecoins…) : ce qu'ils « rapportent »
 * sur un exchange (Binance Simple Earn, intérêts…) est un INTÉRÊT de prêt, pas du staking.
 * Même traitement (revenu à coût 0), autre nom à l'écran.
 */
export const NOT_STAKABLE = new Set(["btc", "wbtc", "bitcoin", "ltc", "bch", "doge", "xrp", "xlm", "etc", "zec", "xmr", "usdt", "usdc", "fdusd", "busd", "tusd", "usdp", "dai", "eur", "eurc", "eurt", "eure", "pyusd", "usde", "tether", "usd-coin"]);
export const rewardKind = (asset: string): "Staking" | "Intérêts" => (NOT_STAKABLE.has(asset.toLowerCase()) || isAaveSupply(asset) ? "Intérêts" : "Staking");

/**
 * Rewards GAGNÉS mois par mois (et non réclamés) : chaque reward est réparti, au prorata des
 * jours, sur la période où il s'est accumulé — depuis le reward précédent du même token sur le
 * même wallet (au plus 180 jours ; pour le premier, l'intervalle habituel de ce wallet, 30 jours
 * par défaut). Un claim qui ramasse 6 semaines de rewards (ou le claim automatique lors d'une
 * délégation) n'est donc plus compté en entier dans le mois où il arrive. Valeur : celle du jour
 * de réception, au prorata de la quantité. Les mois sont ceux de Paris.
 */
export function earnedByMonth(transactions: readonly Transaction[]): Map<string, { value: Dec; tokens: Map<string, Dec> }> {
  const rewards = transactions.filter((t) => t.type === "STAKING_REWARD" && t.source !== "adjust").slice().sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
  const out = new Map<string, { value: Dec; tokens: Map<string, Dec> }>();
  const add = (k: string, asset: string, q: Dec, v: Dec | null) => {
    const e = out.get(k) ?? { value: Dec.ZERO, tokens: new Map<string, Dec>() };
    if (v) e.value = e.value.add(v);
    e.tokens.set(asset, (e.tokens.get(asset) ?? Dec.ZERO).add(q));
    out.set(k, e);
  };
  const DAY = 86400000, MAX = 180 * DAY;
  const last = new Map<string, number>(); // wallet|token → date du reward précédent
  const gaps = new Map<string, number[]>(); // intervalles observés, pour le premier reward
  for (const t of rewards) {
    const key = `${t.walletId}|${t.asset}`;
    const end = Date.parse(t.timestamp);
    const prev = last.get(key);
    last.set(key, end);
    let span: number;
    if (prev !== undefined && end > prev) { span = Math.min(MAX, end - prev); (gaps.get(key) ?? gaps.set(key, []).get(key)!).push(span); }
    else { const g = gaps.get(key); span = g?.length ? g[Math.floor(g.length / 2)]! : 30 * DAY; }
    // rewards quasi continus (moins d'un jour d'écart) : rien à répartir
    const q = Dec.from(t.quantity), v = t.fiatValue ? Dec.from(t.fiatValue) : null;
    if (span < DAY) { add(monthKey(end), t.asset, q, v); continue; }
    const start = end - span;
    // découpe [start, end] aux frontières de mois (heure de Paris)
    let cur = start;
    while (cur < end) {
      const k = monthKey(cur);
      const [y, m] = k.split("-").map(Number) as [number, number];
      const nextMonth = monthStart(new Date(Date.UTC(y, m - 1, 15)), 1).getTime();
      const segEnd = Math.min(end, nextMonth);
      const share = (segEnd - cur) / span;
      if (share > 0) add(k, t.asset, q.mul(share.toFixed(12)), v ? v.mul(share.toFixed(12)) : null);
      cur = segEnd;
    }
  }
  return out;
}

/** Relevé des rewards « à réclamer » (lus sur la chaîne à chaque synchro) : instant → quantité par token. */
export type PendingLog = { t: number; q: Record<string, string> }[];

/** Quantité à réclamer relevée au plus près d'un instant (au plus 36 h d'écart), sinon null. */
function pendingAt(log: PendingLog, t: number): Record<string, string> | null {
  let best: PendingLog[number] | null = null;
  for (const p of log) if (Math.abs(p.t - t) <= 36 * 3600000 && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p;
  return best ? best.q : null;
}

/**
 * Tokens gagnés en staking, mois par mois et token par token, d'après la chaîne :
 *   gagnés du mois = versés par la chaîne dans le mois (claims, retraits automatiques)
 *                    + à réclamer à la fin du mois − à réclamer au début du mois.
 * « À réclamer » vient du relevé tenu à chaque synchro (et de la lecture du moment pour le mois en
 * cours). Un mois dont un bord n'a pas de relevé compte ce bord à 0 : il est marqué non exact (≈).
 * Rien n'est réparti ni déplacé : le chiffre d'un mois passé ne bouge plus.
 */
export function stakingTokensByMonth(opts: { transactions: readonly Transaction[]; log: PendingLog; pendingNow: Map<string, Dec>; now: number }): Map<string, Map<string, { quantity: Dec; exact: boolean }>> {
  const { transactions, log, pendingNow, now } = opts;
  const claims = new Map<string, Map<string, Dec>>(); // mois → token → quantité
  let first: string | null = null;
  for (const t of transactions) {
    if (t.type !== "STAKING_REWARD" || t.source === "adjust") continue;
    const k = monthKey(t.timestamp);
    if (!first || k < first) first = k;
    const m = claims.get(k) ?? new Map<string, Dec>();
    m.set(t.asset, (m.get(t.asset) ?? Dec.ZERO).add(t.quantity));
    claims.set(k, m);
  }
  const out = new Map<string, Map<string, { quantity: Dec; exact: boolean }>>();
  if (!first && !pendingNow.size) return out;
  const nowKey = monthKey(new Date(now).toISOString());
  let k = first ?? nowKey;
  for (let guard = 0; guard < 600 && k <= nowKey; guard++) {
    const [y, m] = k.split("-").map(Number) as [number, number];
    const start = monthStart(new Date(Date.UTC(y, m - 1, 15))).getTime();
    const next = monthStart(new Date(Date.UTC(y, m - 1, 15)), 1).getTime();
    const cur = k === nowKey;
    const pStart = pendingAt(log, start);
    const pEnd: Record<string, string> | null = cur ? Object.fromEntries([...pendingNow].map(([a, q]) => [a, q.toString()])) : pendingAt(log, next);
    const c = claims.get(k) ?? new Map<string, Dec>();
    const assets = new Set([...c.keys(), ...Object.keys(pEnd ?? {}), ...Object.keys(pStart ?? {})]);
    const row = new Map<string, { quantity: Dec; exact: boolean }>();
    for (const a of assets) {
      const q = (c.get(a) ?? Dec.ZERO).add(Dec.from(pEnd?.[a] ?? "0")).sub(Dec.from(pStart?.[a] ?? "0"));
      if (q.isPos()) row.set(a, { quantity: q, exact: !!pStart && !!pEnd });
    }
    if (row.size) out.set(k, row);
    k = monthKey(new Date(next + 3600000).toISOString());
  }
  return out;
}

/** Ajoute un relevé des rewards à réclamer (au plus un toutes les 3 h ; 100 jours gardés). */
export function appendPendingLog(log: PendingLog, now: number, pending: Map<string, Dec>): PendingLog {
  const q: Record<string, string> = {};
  for (const [a, v] of pending) if (v.isPos()) q[a] = v.toString();
  const out = log.filter((p) => now - p.t <= 100 * 86400000);
  const last = out[out.length - 1];
  // même tranche de 3 h : le relevé le plus récent remplace le précédent
  if (last && now - last.t < 3 * 3600000) out[out.length - 1] = { t: now, q };
  else out.push({ t: now, q });
  return out;
}
