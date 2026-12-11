import { Dec } from "../../core/decimal/decimal";
import type { FiatCurrency, Transaction } from "../../domain/types";
import type { OnChainBalance } from "../common/connector";

/**
 * dYdX v4 — COMPTES DE TRADING (sous-comptes)
 *
 * Les fonds déposés pour trader quittent le solde « banque » de l'adresse
 * dydx1… et vivent dans des sous-comptes que l'API publique de dYdX
 * (l'« indexer », gratuit, sans clé) décrit :
 *   - /addresses/{adresse}                 → sous-comptes et leur valeur (equity, en USDC)
 *   - /historical-pnl?address=&subaccountNumber=  → résultat cumulé (positions, frais,
 *                                                   financement compris), point par point
 *   - /transfers?address=&subaccountNumber=       → dépôts, retraits, envois vers d'autres adresses
 *
 * Traduction comptable :
 *   - valeur des sous-comptes → solde USDC de l'adresse (les soldes on-chain font foi)
 *   - variation quotidienne du résultat → perte (USDC vendus 0 €) ou gain (USDC reçus à 0 €),
 *     source « dydx:pnl » : produits dérivés, hors annexe 2086
 *   - dépôts / retraits entre l'adresse et ses sous-comptes → internes (rien)
 *   - envois vers une AUTRE adresse → envoi / réception d'USDC
 */
export const DYDX_INDEXER = "https://indexer.dydx.trade/v4";

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
const num = (x: unknown) => Dec.tryFrom(String(x ?? "")) ?? Dec.ZERO;

/** Requête bornée : 20 s au plus (une réponse qui ne vient pas bloquait toute la synchro dYdX), annulable. */
async function get<T>(fetchFn: FetchFn, path: string, signal?: AbortSignal): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  let r: Response;
  try { r = await fetchFn(`${DYDX_INDEXER}${path}`, { headers: { accept: "application/json" }, signal: ctrl.signal }); }
  catch (e) { throw new Error(signal?.aborted ? "Synchronisation arrêtée" : ctrl.signal.aborted ? "dYdX indexer : pas de réponse en 20 s" : (e as Error).message); }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
  if (r.status === 404) return null; // adresse sans compte de trading
  if (!r.ok) throw new Error(`dYdX indexer : HTTP ${r.status}`);
  return (await r.json()) as T;
}

export interface DydxResult {
  balances: OnChainBalance[];
  transactions: Transaction[];
  /** résultat cumulé total (USDC), pour information */
  totalPnl: Dec;
  subaccounts: number;
}

export async function readDydx(fetchFn: FetchFn, address: string, walletId: string, currency: FiatCurrency, opts: { history?: boolean; since?: string | null; signal?: AbortSignal } = {}): Promise<DydxResult> {
  const signal = opts.signal;
  const acc = await get<{ subaccounts?: { subaccountNumber: number; equity?: string }[] }>(fetchFn, `/addresses/${address}`, signal);
  const subs = acc?.subaccounts ?? [];
  // Sans relecture de l'historique : uniquement la valeur du compte (1 seule requête)
  if (opts.history === false) {
    const equity = subs.reduce((a, s) => a.add(num(s.equity)), Dec.ZERO);
    // même forme qu'une lecture complète (même nom, même seuil) : rien ne change pour le reste de l'app
    const balances: OnChainBalance[] = equity.gt("0.005")
      ? [{ denom: "dydx-subaccounts-usdc", assetId: "usdc", liquid: equity.toString(), staked: "0", unbonding: "0", pendingRewards: "0" }]
      : [];
    return { balances, transactions: [], totalPnl: Dec.ZERO, subaccounts: subs.length };
  }
  const txs: Transaction[] = [];
  let equity = Dec.ZERO;
  let totalPnl = Dec.ZERO;
  for (const s of subs) {
    const n = s.subaccountNumber ?? 0;
    equity = equity.add(num(s.equity));

    // ── Résultat cumulé, ramené à un point par jour ──────────────────────────
    // Incrémental : seulement depuis le dernier jour déjà enregistré (2 jours de marge) — avant, tout
    // l'historique heure par heure (jusqu'à 20 pages de 1 000 points) était relu à chaque synchro
    const stopAt = opts.since ? Date.parse(opts.since) - 2 * 86400_000 : null;
    let partial = false;
    const points: { t: string; pnl: Dec }[] = [];
    let before: string | null = null;
    for (let page = 0; page < 20; page++) {
      const q: string = `/historical-pnl?address=${address}&subaccountNumber=${n}&limit=1000${before ? `&createdBeforeOrAt=${encodeURIComponent(before)}` : ""}`;
      type PnlPage = { historicalPnl?: { totalPnl?: string; createdAt: string }[] };
      const r: PnlPage | null = await get<PnlPage>(fetchFn, q, signal);
      const rows: { totalPnl?: string; createdAt: string }[] = r?.historicalPnl ?? [];
      for (const p of rows) points.push({ t: p.createdAt, pnl: num(p.totalPnl) });
      if (rows.length < 1000) break;
      const oldest: string = rows[rows.length - 1]!.createdAt;
      if (stopAt !== null && Date.parse(oldest) < stopAt) { partial = true; break; }
      before = new Date(Date.parse(oldest) - 1).toISOString();
    }
    const byDay = new Map<string, { t: string; pnl: Dec }>();
    for (const p of points.sort((a, b) => (a.t < b.t ? -1 : 1))) byDay.set(p.t.slice(0, 10), p); // dernier point de chaque jour
    let prev = Dec.ZERO;
    let first = true;
    for (const [day, p] of byDay) {
      // lecture partielle : le premier jour lu sert de point de départ (déjà enregistré), pas un gain
      if (first && partial) { first = false; prev = p.pnl; continue; }
      first = false;
      const delta = p.pnl.sub(prev);
      prev = p.pnl;
      if (delta.abs().lt("0.01")) continue;
      const base = { walletId, timestamp: p.t, asset: "usdc", currency, source: "dydx:pnl", status: "OK" as const, externalId: `dydx-pnl:${address}:${n}:${day}` };
      txs.push(
        delta.isNeg()
          ? { ...base, id: `dydxpnl:${address}:${n}:${day}`, type: "SELL", quantity: delta.neg().toString(), fiatValue: "0", notes: `Perte de trading dYdX (positions, frais et financement) — sous-compte ${n}` }
          : { ...base, id: `dydxpnl:${address}:${n}:${day}`, type: "TRANSFER_IN", quantity: delta.toString(), costBasisOverride: "0", notes: `Gain de trading dYdX — sous-compte ${n}` },
      );
    }
    totalPnl = totalPnl.add(prev);

    // ── Envois vers / depuis d'autres adresses ──────────────────────────────
    const tr = await get<{ transfers?: { id?: string; type?: string; size?: string; symbol?: string; createdAt: string; transactionHash?: string; sender?: { address?: string }; recipient?: { address?: string } }[] }>(
      fetchFn,
      `/transfers?address=${address}&subaccountNumber=${n}&limit=1000`,
      signal,
    );
    for (const t of tr?.transfers ?? []) {
      if ((t.symbol ?? "USDC").toUpperCase() !== "USDC") continue;
      const from = t.sender?.address ?? "";
      const to = t.recipient?.address ?? "";
      // dépôt / retrait entre l'adresse et ses propres sous-comptes : interne
      if (from === to || (from === address && to === address)) continue;
      if (t.type === "DEPOSIT" || t.type === "WITHDRAWAL") continue;
      const outgoing = from === address;
      const other = outgoing ? to : from;
      if (!other || other === address) continue;
      txs.push({
        id: `dydxtr:${t.id ?? `${t.createdAt}:${t.size}`}`,
        walletId,
        timestamp: t.createdAt,
        type: outgoing ? "TRANSFER_OUT" : "TRANSFER_IN",
        asset: "usdc",
        quantity: num(t.size).toString(),
        currency,
        source: "dydx:transfer",
        externalId: `dydx-tr:${t.id ?? t.transactionHash ?? t.createdAt}`,
        txHash: t.transactionHash ?? null,
        status: "OK",
        notes: outgoing ? `Vers ${other} (depuis le compte de trading dYdX)` : `Depuis ${other} (vers le compte de trading dYdX)`,
      });
    }
  }
  const balances: OnChainBalance[] = equity.gt("0.005")
    ? [{ denom: "dydx-subaccounts-usdc", assetId: "usdc", liquid: equity.toString(), staked: "0", unbonding: "0", pendingRewards: "0" }]
    : [];
  return { balances, transactions: txs, totalPnl, subaccounts: subs.length };
}

/** Messages qui déplacent des fonds entre l'adresse et SES sous-comptes : internes. */
export const DYDX_INTERNAL_MSGS = /dydxprotocol\.sending\.(MsgDepositToSubaccount|MsgWithdrawFromSubaccount)/;
