import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { ConnectorError, type BlockchainConnector, type FetchFn, type OnChainBalance, type SyncContext, type SyncResult } from "../common/connector";

/**
 * HYPERLIQUID — contrats perpétuels. API publique, sans clé :
 *   POST https://api.hyperliquid.xyz/info
 *     { type: "clearinghouseState", user }               → valeur du compte (USDC)
 *     { type: "userFillsByTime", user, startTime }       → ordres exécutés (closedPnl, fee)
 *     { type: "userFunding", user, startTime }           → financement (delta.usdc)
 *     { type: "userNonFundingLedgerUpdates", user, startTime } → dépôts / retraits
 * Comme pour dYdX : le résultat de trading est compté jour par jour (source
 * « perp:hyperliquid », produits dérivés, hors annexe 2086), les dépôts et
 * retraits sont des transferts d'USDC rapprochés de tes autres wallets.
 */
export const HL_API = "https://api.hyperliquid.xyz/info";
const num = (v: unknown) => Dec.tryFrom(String(v ?? "0")) ?? Dec.ZERO;

export class HyperliquidConnector implements BlockchainConnector {
  readonly network = "hyperliquid";
  constructor(private fetchFn: FetchFn, private api = HL_API) {}

  validateAddress(a: string): boolean {
    return /^0x[0-9a-fA-F]{40}$/.test(a.trim());
  }

  private async post<T>(body: Record<string, unknown>): Promise<T> {
    const r = await this.fetchFn(this.api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new ConnectorError(`Hyperliquid HTTP ${r.status}`, r.status >= 500 || r.status === 429);
    return (await r.json()) as T;
  }

  async getBalances(address: string): Promise<OnChainBalance[]> {
    const st = await this.post<{ marginSummary?: { accountValue?: string } }>({ type: "clearinghouseState", user: address.toLowerCase() });
    const v = num(st.marginSummary?.accountValue);
    return v.isPos() ? [{ denom: "usdc", assetId: "usdc", liquid: v.toString(), staked: "0", unbonding: "0", pendingRewards: "0" }] : [];
  }

  /** Pages par le temps : l'API renvoie au plus ~2 000 éléments par appel. */
  private async byTime<T extends { time: number }>(type: string, user: string, start = 0): Promise<T[]> {
    const all: T[] = [];
    let from = start;
    for (let k = 0; k < 40; k++) {
      const page = await this.post<T[]>({ type, user, startTime: from });
      if (!Array.isArray(page) || !page.length) break;
      all.push(...page);
      const last = Math.max(...page.map((x) => x.time));
      if (page.length < 500 || last <= from) break;
      from = last + 1;
    }
    return all;
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    const user = ctx.address.toLowerCase();
    ctx.onProgress?.("Hyperliquid : valeur du compte…");
    const balances = await this.getBalances(user);
    const txs: Transaction[] = [];
    let historyError: string | undefined;
    try {
      ctx.onProgress?.("Hyperliquid : ordres, frais et financement…");
      const fills = await this.byTime<{ time: number; closedPnl?: string; fee?: string; feeToken?: string; coin?: string }>("userFillsByTime", user);
      const funding = await this.byTime<{ time: number; delta?: { usdc?: string } }>("userFunding", user);
      const ledger = await this.byTime<{ time: number; hash?: string; delta?: { type?: string; usdc?: string; destination?: string; user?: string } }>("userNonFundingLedgerUpdates", user);
      // résultat de trading jour par jour : gains/pertes clôturés − frais + financement
      const byDay = new Map<string, { t: number; pnl: Dec; trades: number }>();
      const add = (t: number, v: Dec, trade = false) => {
        const k = new Date(t).toISOString().slice(0, 10);
        const e = byDay.get(k) ?? { t, pnl: Dec.ZERO, trades: 0 };
        e.pnl = e.pnl.add(v);
        e.t = Math.max(e.t, t);
        if (trade) e.trades++;
        byDay.set(k, e);
      };
      for (const f of fills) add(f.time, num(f.closedPnl).sub((f.feeToken ?? "USDC").toUpperCase() === "USDC" ? num(f.fee) : Dec.ZERO), true);
      for (const f of funding) add(f.time, num(f.delta?.usdc));
      for (const [day, e] of [...byDay].sort()) {
        if (e.pnl.abs().lt("0.01")) continue;
        const base = { walletId: ctx.walletId, timestamp: new Date(e.t).toISOString(), asset: "usdc", currency: ctx.currency, source: "perp:hyperliquid", status: "OK" as const, externalId: `hl-pnl:${user}:${day}`, id: `hlpnl:${user}:${day}` };
        txs.push(e.pnl.isNeg()
          ? { ...base, type: "SELL", quantity: e.pnl.neg().toString(), fiatValue: "0", notes: `Perte de trading Hyperliquid (${e.trades} ordre${e.trades > 1 ? "s" : ""}, frais et financement)` }
          : { ...base, type: "TRANSFER_IN", quantity: e.pnl.toString(), costBasisOverride: "0", notes: `Gain de trading Hyperliquid (${e.trades} ordre${e.trades > 1 ? "s" : ""}, frais et financement)` });
      }
      // dépôts / retraits d'USDC (pont Arbitrum, transferts)
      for (const u of ledger) {
        const ty = u.delta?.type ?? "";
        const q = num(u.delta?.usdc).abs();
        if (!q.isPos()) continue;
        const ts = new Date(u.time).toISOString();
        if (ty === "deposit") txs.push({ id: `hl:${u.hash ?? u.time}:in`, walletId: ctx.walletId, timestamp: ts, type: "TRANSFER_IN", asset: "usdc", quantity: q.toString(), currency: ctx.currency, source: "sync:hyperliquid", status: "OK", externalId: `hl:${u.hash ?? u.time}:in`, txHash: u.hash ?? null, notes: "Dépôt sur Hyperliquid" });
        else if (ty === "withdraw") txs.push({ id: `hl:${u.hash ?? u.time}:out`, walletId: ctx.walletId, timestamp: ts, type: "TRANSFER_OUT", asset: "usdc", quantity: q.toString(), currency: ctx.currency, source: "sync:hyperliquid", status: "OK", externalId: `hl:${u.hash ?? u.time}:out`, txHash: u.hash ?? null, notes: "Retrait de Hyperliquid" });
      }
    } catch (e) {
      historyError = (e as Error).message;
    }
    return { transactions: txs, balances, cursor: null, unknownDenoms: [], historyError };
  }
}
