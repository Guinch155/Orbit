/**
 * NOLUS — positions « lease » (achat d'un token avec effet de levier : apport + emprunt, le token
 * acheté reste en dépôt dans un contrat à ton nom jusqu'à la fermeture).
 *
 * Sources :
 *  - l'indexeur officiel de Nolus (ETL) : toutes les positions d'une adresse, ouvertes ET fermées,
 *    avec l'apport, l'emprunt, la quantité achetée, les remboursements, et à la fermeture ce qui
 *    est revenu et le résultat réalisé (en dollars) ;
 *  - le contrat du lease lui-même (requête { state: {} } sur la chaîne) : quantité détenue et
 *    dette exacte À CET INSTANT (capital restant + intérêts dus ou en retard).
 *
 * Dans Orbit, un lease ouvert devient deux lignes :
 *  - le token acheté, en entier (« SOL · lease Nolus », id `nlease-sol`) : il est à toi, en dépôt ;
 *  - la dette (id `ndebt-usdc`), déduite de ta valeur, comme un emprunt Aave.
 * Valeur nette du lease = token acheté au cours du jour − dette.
 */
import { Dec } from "../../core/decimal/decimal";

export const NOLUS_ETL = "https://etl.nolus.network/api/v2";

/** Ticker Nolus → id Orbit du token (variantes d'USDC selon le protocole, tokens Solana…). */
export function nolusAsset(ticker: string): string {
  const t = ticker.toUpperCase();
  if (t.startsWith("USDC")) return "usdc";
  const map: Record<string, string> = { SOL: "sol", CB_BTC: "cbbtc", WBTC: "wbtc", WETH: "eth", ETH: "eth", NLS: "nls", ATOM: "atom", ST_ATOM: "statom", OSMO: "osmo", ST_OSMO: "stosmo", NTRN: "ntrn", TIA: "tia", ST_TIA: "sttia", INJ: "inj", AKT: "akt", JUNO: "juno", DYDX: "dydx", STK_ATOM: "stkatom", D_ATOM: "datom", ALL_BTC: "allbtc", ALL_SOL: "allsol" };
  return map[t] ?? t.toLowerCase().replace(/_/g, "");
}
export const leaseAssetId = (asset: string) => `nlease-${asset}`;
export const debtAssetId = (asset: string) => `ndebt-${asset}`;
export const isNolusLease = (assetId: string) => assetId.startsWith("nlease-");
export const isNolusDebt = (assetId: string) => assetId.startsWith("ndebt-");
/** Token sous-jacent d'une ligne de lease ou de dette (`nlease-sol` → `sol`). */
export const nolusUnderlying = (assetId: string) => assetId.replace(/^n(lease|debt)-/, "");

interface Coin { amount: string; ticker: string; usd?: string }
/** Position telle que renvoyée par l'ETL (champs utiles seulement). */
interface EtlPosition {
  contract: string; protocol: string; status: string; position_type?: string; asset: string;
  opened_at: string; open_tx_hash?: string;
  down_payment: Coin; loan: Coin; leased: Coin;
  entry_price?: string; leverage_at_open?: string; opening_slippage_usd?: string;
  repaid_usd?: string; loan_interest_paid_usd?: string; margin_interest_paid_usd?: string; liquidated_usd?: string;
  close?: { closed_at: string; close_type?: string; strategy?: string | null; liquidation_cause?: string | null; closing_tx_hash?: string; owner_tx_hash?: string | null; cost_basis_usd?: string; collected_usd?: string; realized_pnl_usd?: string } | null;
  valuation?: { liquidation_price?: string } | null;
  history?: { kind: string; at: string; tx_hash?: string; amount?: Coin | null; position_amount?: Coin | null }[];
}

/** Un lease, dans le vocabulaire d'Orbit (quantités en unités du token, montants en dollars). */
export interface NolusLease {
  contract: string;
  protocol: string;
  /** token acheté (id Orbit) et son ticker Nolus */
  asset: string; ticker: string;
  status: "open" | "closed";
  /** position courte (vente à découvert) : le token est emprunté, la dette est en token */
  short: boolean;
  openedAt: string; openTx: string | null;
  downPayment: { asset: string; quantity: string; usd: string };
  loan: { asset: string; quantity: string; usd: string };
  /** quantité achetée à l'ouverture */
  leased: string;
  entryPrice: string | null;
  leverage: string | null;
  repaidUsd: string; interestPaidUsd: string; liquidatedUsd: string;
  repays: { at: string; tx: string | null; asset: string; quantity: string }[];
  /** état lu sur le contrat (lease ouvert) : quantité détenue et dette exacte */
  live: { quantity: string; debtAsset: string; debt: string; interestDue: string; liquidationPrice: string | null } | null;
  close: { at: string; kind: string; liquidation: boolean; tx: string | null; ownerTx: string | null; costUsd: string; collectedUsd: string; pnlUsd: string } | null;
}

/** Nombre de décimales d'une quantité écrite en clair par l'ETL (« 35.974840000 » → 9). */
const decimalsOf = (s: string) => (s.includes(".") ? s.split(".")[1]!.length : 0);

/** Conversion d'une position ETL (pure : testée sans réseau). */
export function fromEtl(p: EtlPosition): NolusLease {
  const short = (p.position_type ?? "long") === "short";
  return {
    contract: p.contract,
    protocol: p.protocol,
    asset: nolusAsset(p.asset), ticker: p.asset,
    status: p.status === "open" ? "open" : "closed",
    short,
    openedAt: p.opened_at, openTx: p.open_tx_hash ?? null,
    downPayment: { asset: nolusAsset(p.down_payment.ticker), quantity: p.down_payment.amount, usd: p.down_payment.usd ?? "0" },
    loan: { asset: nolusAsset(p.loan.ticker), quantity: p.loan.amount, usd: p.loan.usd ?? "0" },
    leased: p.leased.amount,
    entryPrice: p.entry_price ?? null,
    leverage: p.leverage_at_open ?? null,
    repaidUsd: p.repaid_usd ?? "0",
    interestPaidUsd: Dec.from(p.loan_interest_paid_usd ?? "0").add(p.margin_interest_paid_usd ?? "0").toString(),
    liquidatedUsd: p.liquidated_usd ?? "0",
    repays: (p.history ?? []).filter((h) => h.kind === "repay" && h.amount).map((h) => ({ at: h.at, tx: h.tx_hash ?? null, asset: nolusAsset(h.amount!.ticker), quantity: h.amount!.amount })),
    live: null,
    close: p.close ? {
      at: p.close.closed_at, kind: p.close.close_type ?? "close",
      liquidation: !!p.close.liquidation_cause || /liquidat/i.test(p.close.close_type ?? ""),
      tx: p.close.closing_tx_hash ?? null, ownerTx: p.close.owner_tx_hash ?? null,
      costUsd: p.close.cost_basis_usd ?? "0", collectedUsd: p.close.collected_usd ?? "0", pnlUsd: p.close.realized_pnl_usd ?? "0",
    } : null,
  };
}

/** État d'un lease ouvert lu sur son contrat ({ state: {} }), converti en unités du token. */
export function fromState(l: NolusLease, st: unknown): NolusLease["live"] {
  const o = (st as { data?: { opened?: Record<string, { amount: string; ticker: string } | unknown> } })?.data?.opened as Record<string, { amount: string; ticker: string }> | undefined;
  if (!o?.amount || !o.principal_due) return null;
  // décimales : celles de l'ETL pour le même token (quantité achetée, emprunt)
  const qDec = decimalsOf(l.leased), dDec = decimalsOf(l.loan.quantity);
  const unit = (x: { amount: string } | undefined, d: number) => (x ? Dec.from(x.amount).div("1" + "0".repeat(d)) : Dec.ZERO);
  const interest = ["due_interest", "overdue_interest", "due_margin", "overdue_margin"].reduce((a, k) => a.add(unit(o[k], dDec)), Dec.ZERO);
  return {
    quantity: unit(o.amount, qDec).toString(),
    debtAsset: nolusAsset(o.principal_due.ticker),
    debt: unit(o.principal_due, dDec).add(interest).toString(),
    interestDue: interest.toString(),
    liquidationPrice: null,
  };
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const getJson = async (fetchFn: Fetch, url: string, signal?: AbortSignal) => {
  const r = await fetchFn(url, { signal: signal ?? AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<unknown>;
};

/**
 * Tous les leases d'une adresse Nolus (ouverts et fermés). Les leases ouverts sont complétés par
 * leur état exact lu sur la chaîne (sinon : les chiffres de l'ETL, apport/emprunt/remboursements).
 */
export async function readNolusLeases(fetchFn: Fetch, address: string, lcd: string[], signal?: AbortSignal): Promise<NolusLease[]> {
  const raw = await getJson(fetchFn, `${NOLUS_ETL}/wallets/${address}/positions`, signal);
  const list = (Array.isArray(raw) ? raw : (raw as { data?: unknown[] })?.data ?? []) as EtlPosition[];
  const out = list.filter((p) => (p as { position_kind?: string }).position_kind !== "lp" && p.contract && p.leased).map(fromEtl);
  for (const l of out.filter((x) => x.status === "open")) {
    const q = btoa(JSON.stringify({ state: {} }));
    for (const base of lcd) {
      try { l.live = fromState(l, await getJson(fetchFn, `${base}/cosmwasm/wasm/v1/contract/${l.contract}/smart/${encodeURIComponent(q)}`, signal)); break; }
      catch { /* nœud suivant */ }
    }
    if (!l.live) {
      // repli : quantité achetée, emprunt moins ce qui a été remboursé (sans les intérêts courus)
      const repaid = Dec.sum(l.repays.filter((r) => r.asset === l.loan.asset).map((r) => Dec.from(r.quantity)));
      l.live = { quantity: l.leased, debtAsset: l.loan.asset, debt: Dec.max(Dec.from(l.loan.quantity).sub(repaid), Dec.ZERO).toString(), interestDue: "0", liquidationPrice: null };
    }
  }
  return out;
}
