import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { ConnectorError, type BlockchainConnector, type FetchFn, type OnChainBalance, type SyncContext, type SyncResult } from "../common/connector";

/**
 * SOLANA — lu sur les nœuds publics, gratuits et sans clé (vérifiés : scripts/diag-solprobe.mts) :
 *   getBalance                 SOL disponibles
 *   getTokenAccountsByOwner    tokens SPL (et Token-2022)
 *   getProgramAccounts(Stake)  SOL stakés (comptes de stake dont tu es l'autorité)
 *   getSignaturesForAddress + getTransaction   historique complet, du plus récent au plus ancien
 * Une transaction = ce qui a bougé pour TOI : variation de tes SOL (frais à part) et de tes
 * tokens. Un token sort et un autre entre = un échange (Jupiter, Raydium…). Les SOL déplacés
 * vers ou depuis tes propres comptes de stake ne sont pas des envois : stake et déstake.
 * Les rewards de staking s'ajoutent aux comptes de stake sans transaction : Orbit les
 * déduit de la croissance du solde staké (comme le rebase du stETH).
 */
export const SOLANA_RPC = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const LAMPORTS = Dec.from(1_000_000_000n);
const WSOL = "So11111111111111111111111111111111111111112";

/** Tokens SPL les plus courants : identifiant Orbit et CoinGecko (cours historiques). */
export const KNOWN_SPL: Record<string, { assetId: string; symbol: string; coingeckoId: string }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { assetId: "usdc", symbol: "USDC", coingeckoId: "usd-coin" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { assetId: "usdt", symbol: "USDT", coingeckoId: "tether" },
  [WSOL]: { assetId: "sol", symbol: "SOL", coingeckoId: "solana" },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { assetId: "jup", symbol: "JUP", coingeckoId: "jupiter-exchange-solana" },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { assetId: "jto", symbol: "JTO", coingeckoId: "jito-governance-token" },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { assetId: "bonk", symbol: "BONK", coingeckoId: "bonk" },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { assetId: "wif", symbol: "WIF", coingeckoId: "dogwifcoin" },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { assetId: "pyth", symbol: "PYTH", coingeckoId: "pyth-network" },
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": { assetId: "ray", symbol: "RAY", coingeckoId: "raydium" },
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: { assetId: "render", symbol: "RENDER", coingeckoId: "render-token" },
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: { assetId: "hnt", symbol: "HNT", coingeckoId: "helium" },
  "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ": { assetId: "w", symbol: "W", coingeckoId: "wormhole" },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { assetId: "msol", symbol: "mSOL", coingeckoId: "msol" },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { assetId: "jitosol", symbol: "JitoSOL", coingeckoId: "jito-staked-sol" },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: { assetId: "bsol", symbol: "bSOL", coingeckoId: "blazestake-staked-sol" },
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": { assetId: "weth", symbol: "WETH", coingeckoId: "weth" },
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": { assetId: "wbtc", symbol: "WBTC", coingeckoId: "wrapped-bitcoin" },
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { assetId: "cbbtc", symbol: "cbBTC", coingeckoId: "coinbase-wrapped-btc" },
};

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** Adresse Solana : clé publique de 32 octets en base58. */
export function isSolanaAddress(a: string): boolean {
  const s = a.trim();
  if (/^[a-z]+1[02-9ac-hj-np-z]{20,}$/.test(s)) return false; // bech32 (cosmos1…, osmo1…, bc1…)
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(B58.indexOf(c));
  let bytes = 0;
  while (n > 0n) { n >>= 8n; bytes++; }
  const lead = /^1*/.exec(s)![0].length;
  return bytes + lead === 32;
}

/** Identifiant Orbit d'un token SPL : le token connu, sinon « spl:symbole:fin-de-l'adresse ». */
export function splAssetId(mint: string, symbol: string): string {
  return KNOWN_SPL[mint]?.assetId ?? `spl:${symbol.toLowerCase().replace(/[^a-z0-9]/g, "") || "token"}:${mint.slice(-6).toLowerCase()}`;
}

type StakeAcc = { pubkey: string; lamports: number; stake: bigint; voter: string | null; activationEpoch: number | null; deactivationEpoch: number | null };
type Snapshot = { stakes: StakeAcc[]; ep: { epoch: number; endsAt: number } | null; stakeMissing: boolean; tokensMissing: boolean };
type TokenInfo = { symbol: string; name: string; decimals: number; logo: string | null; usdPrice: number | null; verified: boolean };
type ParsedTx = {
  blockTime?: number | null; slot?: number;
  meta?: { err?: unknown; fee?: number; preBalances?: number[]; postBalances?: number[]; preTokenBalances?: TokBal[]; postTokenBalances?: TokBal[]; innerInstructions?: { instructions?: Instr[] }[] } | null;
  transaction?: { signatures?: string[]; message?: { accountKeys?: ({ pubkey: string; signer?: boolean } | string)[]; instructions?: Instr[] } };
};
type TokBal = { accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { amount?: string; decimals?: number } };
type Instr = { programId?: string; program?: string; parsed?: { type?: string; info?: Record<string, unknown> } };

export class SolanaConnector implements BlockchainConnector {
  readonly network = "solana";
  private tokenCache = new Map<string, TokenInfo | null>();
  constructor(private fetchFn: FetchFn, private rpcs: string[] = SOLANA_RPC) {}

  validateAddress(a: string): boolean {
    return isSolanaAddress(a);
  }

  /** Appel JSON-RPC (ou lot d'appels), avec bascule de nœud et attente si le nœud limite le débit. */
  private async rpc<T>(body: unknown, only?: string[]): Promise<T> {
    let last: unknown = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      for (const url of only ?? this.rpcs) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 30_000);
          const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
          if (r.status === 429) { last = new Error("trop de requêtes"); continue; }
          if (!r.ok) { last = new Error(`HTTP ${r.status}`); continue; }
          const j = (await r.json()) as T & { error?: { message?: string } };
          if (!Array.isArray(j) && j.error) { last = new Error(j.error.message ?? "erreur"); continue; }
          if (!Array.isArray(j) && (j as {result?: unknown}).result == null) { last = new Error("réponse absente"); continue; }
          return j;
        } catch (e) { last = e; }
      }
      // tous les nœuds ont refusé : on patiente (limite de débit des nœuds publics) avant de réessayer
      if (attempt < 3) await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
    }
    throw new ConnectorError(`Nœuds Solana injoignables (${(last as Error)?.message ?? "?"})`, true);
  }
  private async call<T>(method: string, params: unknown[], only?: string[]): Promise<T> {
    return (await this.rpc<{ result: T }>({ jsonrpc: "2.0", id: 1, method, params }, only)).result;
  }

  /** Symbole, décimales, logo, prix : liste publique de Jupiter (100 adresses par requête). */
  private async tokenInfo(mints: string[]): Promise<Map<string, TokenInfo | null>> {
    const todo = [...new Set(mints)].filter((m) => !this.tokenCache.has(m));
    for (let i = 0; i < todo.length; i += 50) {
      const part = todo.slice(i, i + 50);
      try {
        const r = await this.fetchFn(`https://lite-api.jup.ag/tokens/v2/search?query=${part.join(",")}`);
        const list = r.ok ? ((await r.json()) as { id: string; symbol?: string; name?: string; decimals?: number; icon?: string; usdPrice?: number; isVerified?: boolean; tags?: string[] }[]) : [];
        for (const t of list) this.tokenCache.set(t.id, { symbol: (t.symbol || "SPL").slice(0, 16), name: t.name || t.symbol || "SPL", decimals: Number(t.decimals ?? 0), logo: t.icon ?? null, usdPrice: typeof t.usdPrice === "number" ? t.usdPrice : null, verified: !!t.isVerified || (t.tags ?? []).includes("verified") });
      } catch { /* liste indisponible : symboles inconnus */ }
      for (const m of part) if (!this.tokenCache.has(m)) this.tokenCache.set(m, null);
    }
    return new Map(mints.map((m) => [m, this.tokenCache.get(m) ?? null]));
  }

  /** Tes comptes de stake (tu en es l'autorité de stake ou de retrait). */
  private async stakeAccounts(address: string): Promise<{ stakes: StakeAcc[]; stakeMissing: boolean }> {
    const out = new Map<string, StakeAcc>();
    let stakeMissing = false;
    for (const offset of [12, 44]) {
      const list = await this.call<{ pubkey: string; account: { lamports: number; data?: { parsed?: { info?: { stake?: { delegation?: { stake?: string; voter?: string; activationEpoch?: string; deactivationEpoch?: string } } } } } } }[]>(
        "getProgramAccounts", [STAKE_PROGRAM, { encoding: "jsonParsed", filters: [{ memcmp: { offset, bytes: address } }] }]).catch(() => null);
      if (!Array.isArray(list)) { stakeMissing = true; continue; }
      for (const a of list) {
        if (!a.account.data?.parsed?.info) { stakeMissing = true; continue; }
        const d = a.account.data.parsed.info.stake?.delegation;
        const de = d?.deactivationEpoch && d.deactivationEpoch !== "18446744073709551615" ? Number(d.deactivationEpoch) : null;
        out.set(a.pubkey, { pubkey: a.pubkey, lamports: a.account.lamports, stake: BigInt(d?.stake ?? "0"), voter: d?.voter ?? null, activationEpoch: d?.activationEpoch ? Number(d.activationEpoch) : null, deactivationEpoch: de });
      }
    }
    return { stakes: [...out.values()], stakeMissing };
  }

  /** Époque en cours et date estimée de sa fin (≈ 2 jours par époque, 0,4 s par slot). */
  private async epochInfo(): Promise<{ epoch: number; endsAt: number } | null> {
    try {
      const e = await this.call<{ epoch: number; slotIndex: number; slotsInEpoch: number }>("getEpochInfo", []);
      return { epoch: e.epoch, endsAt: Date.now() + (e.slotsInEpoch - e.slotIndex) * 400 };
    } catch { return null; }
  }

  private async snapshot(address: string): Promise<Snapshot> {
    const [accounts, ep] = await Promise.all([this.stakeAccounts(address), this.epochInfo()]);
    return { ...accounts, ep, tokensMissing: false };
  }

  async getBalances(address: string): Promise<OnChainBalance[]> {
    const snap = await this.snapshot(address);
    const balances = await this.readBalances(address, snap);
    if (snap.stakeMissing || snap.tokensMissing) throw new ConnectorError("Soldes Solana incomplets, réessaie la synchronisation.", true);
    return balances;
  }

  private async readBalances(address: string, snap: Snapshot): Promise<OnChainBalance[]> {
    const lamports = await this.call<{ value: number }>("getBalance", [address]);
    const { stakes, ep } = snap;
    let staked = 0n, unbonding = 0n, extra = 0n;
    const entries: { quantity: string; until: string | null }[] = [];
    for (const s of stakes) {
      if (s.deactivationEpoch != null) {
        // désactivé : disponible dès l'époque suivante (retrait possible) ; en cours : retour à la fin de l'époque
        if (ep && s.deactivationEpoch < ep.epoch) extra += BigInt(s.lamports);
        else {
          unbonding += BigInt(s.lamports);
          entries.push({ quantity: Dec.from(BigInt(s.lamports)).div(LAMPORTS).toString(), until: ep ? new Date(ep.endsAt).toISOString() : null });
        }
      } else { staked += s.stake; extra += BigInt(s.lamports) - s.stake; } // réserve du compte (rent) + rewards non encore délégués
    }
    const out: OnChainBalance[] = [{
      denom: "lamports", assetId: "sol",
      liquid: Dec.from(BigInt(lamports.value) + (extra > 0n ? extra : 0n)).div(LAMPORTS).toString(),
      staked: Dec.from(staked).div(LAMPORTS).toString(), unbonding: Dec.from(unbonding).div(LAMPORTS).toString(), pendingRewards: "0",
      ...(entries.length ? { unbondingEntries: entries } : {}),
    }];
    // tokens SPL
    const accounts: { mint: string; amount: string; decimals: number }[] = [];
    for (const programId of TOKEN_PROGRAMS) {
      const r = await this.call<{ value: { account: { data: { parsed?: { info?: { mint: string; tokenAmount?: { amount: string; decimals: number } } } } } }[] }>("getTokenAccountsByOwner", [address, { programId }, { encoding: "jsonParsed" }]).catch(() => null);
      if (!Array.isArray(r?.value)) { snap.tokensMissing = true; continue; }
      for (const a of r.value) {
        const i = a.account.data.parsed?.info;
        if (!i?.tokenAmount) { snap.tokensMissing = true; continue; }
        if (i.tokenAmount.amount !== "0") accounts.push({ mint: i.mint, amount: i.tokenAmount.amount, decimals: i.tokenAmount.decimals });
      }
    }
    const info = await this.tokenInfo(accounts.map((a) => a.mint));
    const byMint = new Map<string, { amount: bigint; decimals: number }>();
    for (const a of accounts) { const e = byMint.get(a.mint) ?? { amount: 0n, decimals: a.decimals }; e.amount += BigInt(a.amount); byMint.set(a.mint, e); }
    for (const [mint, a] of byMint) {
      const known = KNOWN_SPL[mint], t = info.get(mint);
      const symbol = known?.symbol ?? t?.symbol ?? "SPL";
      out.push({
        denom: mint, assetId: splAssetId(mint, symbol),
        liquid: Dec.from(a.amount).div(Dec.from(10n ** BigInt(a.decimals))).toString(), staked: "0", unbonding: "0", pendingRewards: "0",
        meta: { symbol, name: t?.name ?? symbol, decimals: a.decimals, contract: mint, coingeckoId: known?.coingeckoId ?? null, logo: t?.logo ?? null, usdRate: t?.usdPrice != null ? String(t.usdPrice) : null, spam: !known && (!t || (!t.verified && t.usdPrice == null)) },
      });
    }
    return out;
  }

  /**
   * Curseur : « <dernière signature lue>|E<dernière époque de rewards lue> ». Les deux lectures
   * (historique, rewards) avancent chacune de leur côté et reprennent là où elles s'étaient arrêtées.
   */
  async sync(ctx: SyncContext): Promise<SyncResult> {
    ctx.onProgress?.("Lecture des soldes SOL et des tokens…");
    const snap = await this.snapshot(ctx.address);
    const balances = await this.readBalances(ctx.address, snap);
    const warnings: string[] = [];
    if (snap.stakeMissing) warnings.push("comptes de staking incomplets");
    if (snap.tokensMissing) warnings.push("soldes des tokens incomplets");
    const balancesIncomplete = snap.stakeMissing || snap.tokensMissing;
    const m = /^(.*?)(?:\|E(\d+))?$/.exec(ctx.cursor ?? "") ?? [];
    const sigCursor = m[1] || null, rewardEpoch = m[2] ? Number(m[2]) : null;
    const t0 = Date.now(), budget = ctx.deepBudgetMs ?? 4 * 60_000;
    let rw: { transactions: Transaction[]; epoch: number | null } = { transactions: [], epoch: rewardEpoch };
    if (!snap.stakeMissing && snap.stakes.length) {
      try {
        rw = await this.rewards(ctx, rewardEpoch, Math.round(budget / 3), snap);
        if (!snap.ep || (rw.epoch ?? -1) < snap.ep.epoch - 1) warnings.push("récompenses à compléter");
      } catch { warnings.push("récompenses indisponibles"); }
    }
    const join = (sig: string | null, ep: number | null) => (sig || ep != null ? `${sig ?? ""}${ep != null ? `|E${ep}` : ""}` : null);
    try {
      const h = await this.history({ ...ctx, cursor: sigCursor, deepBudgetMs: Math.max(60_000, budget - (Date.now() - t0)) }, snap);
      if (h.incomplete) warnings.push("transactions à relire");
      return { transactions: [...rw.transactions, ...h.transactions], balances, balancesIncomplete,
        ...(warnings.length ? { historyError: "Solana · " + warnings.join(", ") + ". Relance la synchronisation." } : {}), cursor: join(h.cursor, rw.epoch), unknownDenoms: [], tokens: h.tokens, ...(h.oldest ? { oldestSeen: h.oldest } : {}) };
    } catch (e) {
      return { transactions: rw.transactions, balances, balancesIncomplete, cursor: join(sigCursor, rw.epoch), unknownDenoms: [], historyError: `historique indisponible (${(e as Error).message})` };
    }
  }

  /**
   * Rewards de staking DATÉS : Solana les verse à chaque époque (≈ 2 jours) directement sur
   * tes comptes de stake, sans transaction. Lus époque par époque (getInflationReward), chacun
   * à la date de son versement : un vrai historique de revenus, comme sur Cosmos.
   */
  private async rewards(ctx: SyncContext, lastEpoch: number | null, budget: number, snap: Snapshot): Promise<{ transactions: Transaction[]; epoch: number | null }> {
    const { stakes, ep } = snap;
    if (!ep || !stakes.length) return { transactions: [], epoch: lastEpoch };
    const first = Math.min(...stakes.map((s) => s.activationEpoch ?? ep.epoch));
    const keys = stakes.map((s) => s.pubkey);
    const out: Transaction[] = [];
    let done = lastEpoch;
    const t0 = Date.now();
    for (let e = Math.max(first, (lastEpoch ?? first - 1) + 1); e < ep.epoch; e++) {
      if (Date.now() - t0 > budget) break;
      ctx.onProgress?.(`Rewards de staking Solana : époque ${e} (jusqu'à ${ep.epoch - 1})…`);
      const list = await this.call<({ epoch: number; effectiveSlot: number; amount: number } | null)[]>("getInflationReward", [keys, { epoch: e }]).catch(() => null);
      if (!Array.isArray(list) || list.length !== keys.length) break;
      const got = list.map((r, i) => (r && r.amount > 0 ? { r, key: keys[i]! } : null)).filter((x): x is { r: { epoch: number; effectiveSlot: number; amount: number }; key: string } => !!x);
      if (got.length) {
        const time = await this.call<number | null>("getBlockTime", [got[0]!.r.effectiveSlot]).catch(() => null);
        if (!time) break;
        const ts = new Date(time * 1000).toISOString();
        for (const { r, key } of got) {
          const voter = stakes.find((s) => s.pubkey === key)?.voter;
          out.push({ id: `sol:reward:${e}:${key}`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `reward:${e}:${key}`, txHash: null, status: "OK", type: "STAKING_REWARD", asset: "sol", quantity: Dec.from(BigInt(r.amount)).div(LAMPORTS).toString(), notes: `Rewards de staking Solana (époque ${e}${voter ? `, validateur ${voter.slice(0, 6)}…${voter.slice(-4)}` : ""})` });
        }
      }
      done = e;
      await new Promise((r) => setTimeout(r, 200));
    }
    return { transactions: out, epoch: done };
  }

  private async history(ctx: SyncContext, snap: Snapshot): Promise<{ incomplete: boolean; transactions: Transaction[]; cursor: string | null; oldest: string | null; tokens: NonNullable<SyncResult["tokens"]> }> {
    const me = ctx.address;
    // 1) signatures, du plus récent jusqu'à la dernière déjà lue (curseur)
    const sigs: { signature: string; err: unknown; blockTime?: number | null }[] = [];
    let before: string | undefined;
    for (let page = 0; page < 100; page++) {
      ctx.onProgress?.(`Historique Solana : ${sigs.length} transactions trouvées…`);
      const list = await this.call<{ signature: string; err: unknown; blockTime?: number | null }[]>("getSignaturesForAddress", [me, { limit: 1000, ...(before ? { before } : {}), ...(ctx.cursor ? { until: ctx.cursor } : {}) }]);
      sigs.push(...list);
      if (list.length < 1000) break;
      before = list[list.length - 1]!.signature;
    }
    const stakeKeys = new Set(snap.stakes.map((s) => s.pubkey));
    // 2) détail de chaque transaction, DU PLUS ANCIEN AU PLUS RÉCENT : le curseur avance à
    //    chaque lot lu, si bien qu'une lecture interrompue (limite de débit des nœuds publics,
    //    temps imparti) reprend exactement là où elle s'est arrêtée à la synchro suivante.
    const chrono = [...sigs].reverse();
    const parsed: { sig: string; tx: ParsedTx }[] = [];
    let cursor = ctx.cursor;
    const t0 = Date.now(), budget = ctx.deepBudgetMs ?? 4 * 60_000;
    const opts = { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" };
    // Nœud public : au plus ~40 lectures de transaction par 10 s (au-delà : « 429 »), et les lots
    // comptent pour autant de lectures. Lecture une à une, cadencée juste sous la limite
    // (≈ 3,5 / s : 2 000 transactions en une dizaine de minutes), pause et reprise au moindre 429.
    const one = async (sig: string): Promise<ParsedTx | null | "limit"> => {
      let limited = false;
      for (const url of this.rpcs) {
        try {
          const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30_000);
          const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, opts] }), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
          if (!r.ok) { limited ||= r.status === 429; continue; }
          const j = (await r.json()) as { result?: ParsedTx | null; error?: { code?: number } };
          if (j.error) { limited ||= j.error.code === 429; continue; }
          const tx = j.result;
          if (tx?.meta?.preBalances && tx.meta.postBalances && tx.transaction?.message?.accountKeys?.length && tx.blockTime) return tx;
        } catch { /* autre nœud */ }
      }
      return limited ? "limit" : null;
    };
    // fenêtres de 8 lectures lancées en parallèle, espacées de `pause` ms (le temps de réponse
    // du nœud, ~1 s, ne s'additionne pas), puis rangées dans l'ordre
    let i = 0, pause = 280, gap = false, limits = 0;
    while (i < chrono.length) {
      if (Date.now() - t0 > budget) break;
      ctx.onProgress?.(`Historique Solana : ${i} / ${chrono.length} transactions lues…`);
      const win = chrono.slice(i, i + 8);
      const res = await Promise.all(win.map(async (x, k) => {
        if (x.err) return "skip" as const; // échouée : rien n'a bougé pour toi
        await new Promise((r) => setTimeout(r, k * pause));
        return one(x.signature);
      }));
      // Une lacune bloque le curseur, jamais les autres opérations lisibles.
      // Les identifiants par signature permettent une relecture sans doublon.
      for (let k = 0; k < win.length; k++) {
        const g = res[k];
        if (!g || g === "limit") { gap = true; continue; }
        if (g !== "skip") {
          const instructions = [...(g.transaction?.message?.instructions ?? []), ...(g.meta?.innerInstructions ?? []).flatMap(x => x.instructions ?? [])];
          if (snap.stakeMissing && instructions.some(ins => ins.programId === STAKE_PROGRAM || ins.program === "stake")) {
            gap = true; continue; // éviter de transformer un stake en sortie de fonds
          }
          parsed.push({ sig: win[k]!.signature, tx: g });
        }
        if (!gap) cursor = win[k]!.signature;
      }
      i += win.length;
      if (res.includes("limit")) {
        pause = Math.min(1500, pause + 150);
        if (++limits >= 2) break;
        if (i < chrono.length) await new Promise(r => setTimeout(r, 3000));
      } else { limits = 0; pause = Math.max(280, pause - 20); }
    }
    if (i < chrono.length) ctx.onProgress?.(`Historique Solana : ${chrono.length - i} transactions plus récentes restent à lire (suite à la prochaine synchro)`);
    // 3) ce qui a bougé pour toi dans chaque transaction
    const mints = new Set<string>();
    for (const p of parsed) for (const b of [...(p.tx.meta?.preTokenBalances ?? []), ...(p.tx.meta?.postTokenBalances ?? [])]) if (b.owner === me) mints.add(b.mint);
    const info = await this.tokenInfo([...mints]);
    const out: Transaction[] = [];
    let oldest: string | null = null;
    for (const { sig, tx } of parsed) {
      const ts = new Date((tx.blockTime ?? 0) * 1000).toISOString();
      if (!oldest || ts < oldest) oldest = ts;
      const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
      const m = tx.meta ?? {};
      const fee = keys[0] === me ? BigInt(m.fee ?? 0) : 0n;
      // SOL : ton compte + tes comptes de stake (stake / déstake = déplacement interne)
      let solDelta = 0n;
      keys.forEach((k, i) => { if (k === me || stakeKeys.has(k)) solDelta += BigInt(m.postBalances?.[i] ?? 0) - BigInt(m.preBalances?.[i] ?? 0); });
      solDelta += fee; // les frais sont comptés à part
      const stakeOp = [...(tx.transaction?.message?.instructions ?? []), ...(m.innerInstructions ?? []).flatMap((x) => x.instructions ?? [])].some((ins) => ins.programId === STAKE_PROGRAM || ins.program === "stake");
      // tokens : variation de tes comptes de tokens, par token
      const tok = new Map<string, { raw: bigint; dec: number }>();
      const add = (b: TokBal, sign: 1n | -1n) => {
        if (b.owner !== me) return;
        const e = tok.get(b.mint) ?? { raw: 0n, dec: Number(b.uiTokenAmount?.decimals ?? 0) };
        e.raw += sign * BigInt(b.uiTokenAmount?.amount ?? "0");
        tok.set(b.mint, e);
      };
      for (const b of m.preTokenBalances ?? []) add(b, -1n);
      for (const b of m.postTokenBalances ?? []) add(b, 1n);
      const moves: { asset: string; qty: Dec }[] = [];
      // SOL natif (WSOL compris : SOL « emballé » le temps d'un échange)
      const wsol = tok.get(WSOL); tok.delete(WSOL);
      const solTotal = solDelta + (wsol ? wsol.raw : 0n);
      // création / fermeture de comptes de tokens : quelques millièmes de SOL de dépôt, rendus à la fermeture — ignorés seuls
      const RENT = 2_100_000n;
      // poussière reçue d'un inconnu (empoisonnement d'adresse : 0,0000001 SOL pour se glisser dans ton historique)
      const dust = solTotal > 0n && solTotal < 10_000n && keys[0] !== me;
      if (solTotal !== 0n && !dust && !(stakeOp && solTotal > -RENT && solTotal < RENT)) moves.push({ asset: "sol", qty: Dec.from(solTotal).div(LAMPORTS) });
      const spentToken = [...tok.values()].some(e => e.raw < 0n);
      for (const [mint, e] of tok) {
        if (e.raw === 0n) continue;
        const known = KNOWN_SPL[mint], t = info.get(mint);
        const isSpam = !known && (!t || (!t.verified && t.usdPrice == null));
        if (isSpam && e.raw > 0n && !spentToken && !moves.some((x) => x.qty.isNeg())) continue; // token inconnu reçu sans rien donner : spam
        moves.push({ asset: splAssetId(mint, known?.symbol ?? t?.symbol ?? "SPL"), qty: Dec.from(e.raw).div(Dec.from(10n ** BigInt(e.dec))) });
      }
      // petits restes de SOL d'un échange (dépôt de compte rendu) : pas un mouvement à part
      const outs = moves.filter((x) => x.qty.isNeg()).map((x) => ({ asset: x.asset, qty: x.qty.neg() }));
      const ins = moves.filter((x) => x.qty.isPos());
      const solSmall = (x: { asset: string; qty: Dec }) => x.asset === "sol" && x.qty.lt("0.0025");
      const outs2 = outs.length > 1 ? outs.filter((x) => !solSmall(x)) : outs;
      const ins2 = ins.length > 1 ? ins.filter((x) => !solSmall(x)) : ins;
      const base = (k: string) => ({ id: `sol:${sig}:${k}`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `${sig}:${k}`, txHash: sig, status: "OK" as const });
      const feeF = fee > 0n ? { feeAsset: "sol", feeAmount: Dec.from(fee).div(LAMPORTS).toString() } : {};
      if (outs2.length === 1 && ins2.length === 1 && outs2[0]!.asset !== ins2[0]!.asset) {
        out.push({ ...base("swap"), type: "SWAP", asset: outs2[0]!.asset, quantity: outs2[0]!.qty.toString(), counterAsset: ins2[0]!.asset, counterQuantity: ins2[0]!.qty.toString(), ...feeF, notes: "Échange sur Solana (même transaction)" });
        continue;
      }
      let feeUsed = false;
      const takeFee = () => (feeUsed ? {} : ((feeUsed = true), feeF));
      outs2.forEach((x, i) => out.push({ ...base(`out:${i}`), type: "TRANSFER_OUT", asset: x.asset, quantity: x.qty.toString(), ...takeFee(), notes: null }));
      ins2.forEach((x, i) => out.push({ ...base(`in:${i}`), type: "TRANSFER_IN", asset: x.asset, quantity: x.qty.toString(), notes: null }));
      if (!feeUsed && fee > 0n) out.push({ ...base("fee"), type: "FEE", asset: "sol", quantity: Dec.from(fee).div(LAMPORTS).toString(), notes: stakeOp ? "Frais de réseau (staking)" : "Frais de réseau" });
    }
    const tokens: NonNullable<SyncResult["tokens"]> = [];
    for (const mint of mints) {
      if (mint === WSOL) continue;
      const known = KNOWN_SPL[mint], t = info.get(mint);
      if (!known && (!t || (!t.verified && t.usdPrice == null))) continue; // spam : pas de fiche
      const symbol = known?.symbol ?? t?.symbol ?? "SPL";
      tokens.push({ assetId: splAssetId(mint, symbol), symbol, name: t?.name ?? symbol, decimals: t?.decimals ?? 0, contract: mint });
    }
    return { transactions: out, cursor, oldest, tokens, incomplete: gap || i < chrono.length };
  }
}
