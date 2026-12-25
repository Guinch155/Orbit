import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { KEY_CLOSED } from "../evm/sources";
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
 * Les rewards de staking s'ajoutent aux comptes de stake sans transaction : lus par époque (getInflationReward).
 * Clé Alchemy gratuite (facultative) : même lecture, environ dix fois plus rapide.
 */
export const SOLANA_RPC = ["https://api.mainnet-beta.solana.com", "https://api.mainnet.solana.com", "https://solana-rpc.publicnode.com"];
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

const isKeyed = (url: string) => /alchemy/.test(url);
/** Refus d'Alchemy : son message (qui cite le compte) n'est jamais montré, seulement ce qu'il veut dire. */
async function keyRefusal(r: Response): Promise<string> {
  if (r.status !== 401 && r.status !== 403) return `erreur HTTP ${r.status}`;
  return /capacity|quota/i.test(await r.text().catch(() => "")) ? "quota Alchemy du mois atteint" : KEY_CLOSED("Solana");
}

type StakeAcc = { pubkey: string; lamports: number; stake: bigint; voter: string | null; activationEpoch: number | null; deactivationEpoch: number | null };
/** Compte de tokens détenu (vide compris) : adresse du compte et token. */
type TokenAcc = { pubkey: string; mint: string };
type TokenBal = { mint: string; amount: string; decimals: number };
type Snapshot = {
  tokenAccounts: TokenAcc[]; tokenBalances: TokenBal[]; stakes: StakeAcc[]; ep: { epoch: number; endsAt: number } | null; stakeMissing: boolean; tokensMissing: boolean;
  /** listes pas encore obtenues (position de ton adresse dans le compte de stake, programme de tokens) */
  stakeLeft: number[]; tokensLeft: string[];
  /** staking lu compte par compte, d'après l'historique (liste refusée par les serveurs) */
  byKeys?: boolean;
};
type StakeAccount = { lamports: number; owner?: string; data?: { parsed?: { info?: { meta?: { authorized?: { staker?: string; withdrawer?: string } }; stake?: { delegation?: { stake?: string; voter?: string; activationEpoch?: string; deactivationEpoch?: string } } } } } };
const toStake = (pubkey: string, a: StakeAccount): StakeAcc => {
  const d = a.data?.parsed?.info?.stake?.delegation;
  return { pubkey, lamports: a.lamports, stake: BigInt(d?.stake ?? "0"), voter: d?.voter ?? null, activationEpoch: d?.activationEpoch ? Number(d.activationEpoch) : null,
    deactivationEpoch: d?.deactivationEpoch && d.deactivationEpoch !== "18446744073709551615" ? Number(d.deactivationEpoch) : null };
};
/** Débit de chaque serveur et listes complètes, partagés d'une lecture à l'autre : sinon chaque étape repartait à zéro et dépassait la limite. */
type Shared = { turns: Map<string, number>; pace: Map<string, number>; streak: Map<string, number>; barred: Map<string, number>; lists: Map<string, { at: number; snap: Snapshot }>; /** transactions déjà fouillées à la recherche de stakings, par adresse */ dug: Map<string, { done: Set<string>; keys: Set<string> }> };
const sharedBy = new WeakMap<FetchFn, Shared>();
const sharedOf = (f: FetchFn): Shared => { let x = sharedBy.get(f); if (!x) sharedBy.set(f, x = { turns: new Map(), pace: new Map(), streak: new Map(), barred: new Map(), lists: new Map(), dug: new Map() }); return x; };
type TokenInfo = { symbol: string; name: string; decimals: number; logo: string | null; usdPrice: number | null; verified: boolean };
type ParsedTx = {
  blockTime?: number | null; slot?: number;
  meta?: { err?: unknown; fee?: number; preBalances?: number[]; postBalances?: number[]; preTokenBalances?: TokBal[]; postTokenBalances?: TokBal[]; innerInstructions?: { instructions?: Instr[] }[] } | null;
  transaction?: { signatures?: string[]; message?: { accountKeys?: ({ pubkey: string; signer?: boolean } | string)[]; instructions?: Instr[] } };
};
type Sig = { signature: string; slot?: number; err: unknown; blockTime?: number | null };
type TokBal = { accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { amount?: string; decimals?: number } };
type Instr = { programId?: string; program?: string; parsed?: { type?: string; info?: Record<string, unknown> } };

/**
 * Curseur : « <dernière signature>|A|E<dernière époque de récompenses>|X<compte:signature,…>|C<compte:époque,…> ».
 *  A : lecture qui comprend les comptes de tokens et de stake (sans elle : tout est relu une fois) ;
 *  H : comptes de tokens ou de stake pas listés lors d'une lecture précédente ; leurs mouvements restent à lire depuis
 *      cette signature (vide : depuis le début) ;
 *  S : comptes de stake connus jusqu'à cette signature (même vide : « aucun ») ; sans S : jamais établis en entier.
 *      Permet de relire le staking compte par compte quand les serveurs refusent d'en donner la liste ;
 *  X : anciens comptes encore à lire ; C : anciens stakings dont les récompenses restent à lire.
 */
type Cursor = { sig: string | null; epoch: number | null; pending: Map<string, string | null>; closed: Map<string, number>; hole?: string | null; stakes?: Set<string> };
export function readCursor(raw: string | null | undefined): Cursor {
  const [first = "", ...rest] = (raw ?? "").split("|");
  const part = (k: string) => rest.find((x) => x[0] === k)?.slice(1);
  const pairs = (v: string | undefined) => (v ?? "").split(",").filter(Boolean).map((x) => x.split(":") as [string, string]);
  const ok = part("A") !== undefined, e = part("E");
  const h = ok ? part("H") : undefined, k = ok ? part("S") : undefined;
  return { sig: ok ? first || null : null, epoch: e ? Number(e) : null, ...(h !== undefined ? { hole: h || null } : {}), ...(k !== undefined ? { stakes: new Set(k.split(",").filter(Boolean)) } : {}),
    pending: new Map(pairs(ok ? part("X") : "").map(([a, b]) => [a, b || null])), closed: new Map(pairs(ok ? part("C") : "").map(([a, b]) => [a, Number(b)])) };
}
export function writeCursor(c: Cursor): string | null {
  if (!c.sig && c.epoch == null && !c.pending.size) return null;
  return [c.sig ?? "", ...(c.sig || c.pending.size || c.closed.size ? ["A"] : []), ...(c.sig && c.hole !== undefined ? [`H${c.hole ?? ""}`] : []), ...(c.epoch != null ? [`E${c.epoch}`] : []),
    ...(c.pending.size ? [`X${[...c.pending].map(([a, b]) => `${a}:${b ?? ""}`).join(",")}`] : []), ...(c.closed.size ? [`C${[...c.closed].map(([a, b]) => `${a}:${b}`).join(",")}`] : []), ...(c.sig && c.stakes ? [`S${[...c.stakes].join(",")}`] : [])].join("|");
}
/** Programme qui distribue aux stakers les primes MEV de leur validateur. */
const JITO_TIPS = "4R3gSG8BpU4t19KYj8CfnbtRpnT8gtk4dvTHxVRwc2r7";
/** Slots par époque (fixe sur le réseau principal) : date une ancienne mise en staking sans autre requête. */
const SLOTS_PER_EPOCH = 432_000;
/** Comptes de tokens relus un par un à chaque synchro, au plus. */
const MAX_TOKEN_ACCOUNTS = 60;

const instructionsOf = (tx: ParsedTx): Instr[] => [...(tx.transaction?.message?.instructions ?? []), ...(tx.meta?.innerInstructions ?? []).flatMap((x) => x.instructions ?? [])];
/** Instruction de stake que le serveur n'a pas détaillée : impossible de savoir à qui est le compte. */
const unreadStake = (tx: ParsedTx) => instructionsOf(tx).some((x) => isStake(x) && !x.parsed?.info);
const isStake = (ins: Instr) => ins.programId === STAKE_PROGRAM || ins.program === "stake";

/**
 * Comptes de stake dont tu es l'autorité D'APRÈS la transaction elle-même. Un staking terminé puis retiré ferme son
 * compte : il n'est plus dans la liste actuelle, et la mise en staking passait pour un envoi, le retrait pour une
 * réception sans prix d'achat.
 */
export function stakeKeysOf(tx: ParsedTx, me: string): string[] {
  const out: string[] = [];
  for (const ins of instructionsOf(tx)) {
    if (!isStake(ins)) continue;
    const i = ins.parsed?.info ?? {};
    const auth = (i.authorized ?? {}) as { staker?: unknown; withdrawer?: unknown };
    if (![i.stakeAuthority, i.withdrawAuthority, i.authority, i.staker, i.withdrawer, auth.staker, auth.withdrawer, i.newAuthority, i.newAuthorized].includes(me)) continue;
    const merge = ins.parsed?.type === "merge";
    // « destination » n'est un compte de stake que pour une fusion (sinon : le wallet qui reçoit)
    for (const k of [i.stakeAccount, i.newSplitAccount, i.source, merge ? i.destination : null]) if (typeof k === "string" && k !== me) out.push(k);
  }
  return out;
}

/** Récompense d'une époque : `postBalance` = solde du compte de stake juste après le versement. */
type EpochReward = { epoch: number; effectiveSlot: number; amount: number; postBalance?: number } | null;
/** Récompenses déjà lues sur un serveur officiel (faits définitifs) : jamais redemandées pendant la même utilisation. */
const rewardCache = new Map<string, EpochReward>();
export function clearSolanaRewardCache(): void { rewardCache.clear(); }

/**
 * Primes MEV calculées EXACTEMENT, sans lire leur transaction (une par époque et par staking : des centaines).
 * Entre deux versements, le solde d'un compte de stake ne change que par ses transactions. S'il n'y en a qu'UNE et
 * qu'elle ne vient pas du wallet, son montant est : (solde après − récompense) − solde après le versement précédent.
 * Au-delà de 0,3 % du staking ce n'est pas une prime habituelle : la transaction est lue comme les autres.
 */
export function tipsFromBalances(rewards: EpochReward[], sigs: { signature: string; slot?: number; blockTime?: number | null }[]): Map<string, bigint> {
  const out = new Map<string, bigint>();
  const pts = rewards.filter((x): x is NonNullable<EpochReward> => !!x && x.amount > 0 && x.postBalance != null).sort((a, b) => a.effectiveSlot - b.effectiveSlot);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    if (b.epoch !== a.epoch + 1) continue; // une époque manque entre les deux : récompense inconnue
    // la liste doit remonter avant ce versement, sinon une transaction plus ancienne de la même période peut manquer
    if (!sigs.some((x) => x.slot != null && x.slot < a.effectiveSlot)) continue;
    const inside = sigs.filter((x) => (x.slot ?? 0) >= a.effectiveSlot && (x.slot ?? 0) <= b.effectiveSlot);
    // transaction dans le bloc même d'un versement : avant ou après ? inconnu
    if (inside.length !== 1 || inside[0]!.slot === a.effectiveSlot || inside[0]!.slot === b.effectiveSlot || !inside[0]!.blockTime) continue;
    const delta = BigInt(b.postBalance!) - BigInt(b.amount) - BigInt(a.postBalance!);
    if (delta > 0n && delta * 1000n <= BigInt(a.postBalance!) * 3n) out.set(inside[0]!.signature, delta);
  }
  return out;
}

export class SolanaConnector implements BlockchainConnector {
  readonly network = "solana";
  private tokenCache = new Map<string, TokenInfo | null>();
  constructor(private fetchFn: FetchFn, private rpcs: string[] = SOLANA_RPC) {
    const x = sharedOf(fetchFn);
    this.turns = x.turns; this.pace = x.pace; this.streak = x.streak; this.barred = x.barred; this.lists = x.lists; this.dug = x.dug;
  }

  /**
   * Débit des serveurs publics (mesuré le 22/12/2026) : 10 appels par méthode et par tranche de 10 s, puis « 429 » avec
   * « retry-after: 10 ». Avant, Orbit lisait trois fois plus vite et abandonnait au deuxième refus : la plupart des
   * transactions n'étaient jamais lues. Chaque appel attend maintenant son tour ; un refus repousse seulement ce tour.
   */
  private turns: Map<string, number>;
  /** Serveur qui interdit une méthode (403) : plus sollicité pour elle pendant 10 min. */
  private barred: Map<string, number>;
  private lists: Map<string, { at: number; snap: Snapshot }>;
  private dug: Shared["dug"];
  /** Le dernier appel a échoué parce que la signature de départ est inconnue du serveur. */
  private lost = false;
  private lostSigs = new Map<string, number | null>();
  /**
   * Signatures d'une adresse, de la plus récente jusqu'à `until`. Un serveur qui ne trouve plus `until` refuse toute la
   * demande (« Transaction … not found ») : la liste est alors demandée sans ce repère et coupée ici, d'après son bloc.
   */
  private async signatures(address: string, until: string | null, onPage?: (part: Sig[]) => void): Promise<Sig[]> {
    const walk = async (ask: string | null, stop: number | null): Promise<Sig[]> => {
      const out: Sig[] = [];
      for (let page = 0, before: string | undefined; page < 100; page++) {
        const part = await this.call<Sig[]>("getSignaturesForAddress", [address, { limit: 1000, ...(before ? { before } : {}), ...(ask ? { until: ask } : {}) }]);
        const at = ask || !until ? -1 : part.findIndex((x) => x.signature === until || (stop != null && x.slot != null && x.slot <= stop));
        const keep = at < 0 ? part : part.slice(0, at);
        out.push(...keep); onPage?.(keep);
        if (at >= 0 || part.length < 1000) break;
        before = part[part.length - 1]!.signature;
      }
      return out;
    };
    if (!until) return walk(null, null);
    if (!this.lostSigs.has(until)) {
      try { return await walk(until, null); } catch (e) { if (!this.lost) throw e; }
      const tx = await this.call<{ slot?: number }>("getTransaction", [until, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" }], undefined, 2).catch(() => null);
      this.lostSigs.set(until, tx?.slot ?? null);
    }
    return walk(null, this.lostSigs.get(until)!);
  }
  /** Raison du dernier refus, dite dans le message de synchro. */
  private why = "";
  /**
   * Rythme ajusté à chaque serveur : un refus coûte 10 s d'attente (mesuré le 22/12/2026 : un tiers du temps perdu en refus).
   * Refus → 30 % plus lent (2,3 s au plus) ; 12 réponses de suite → 5 % plus rapide (1,05 s au moins).
   */
  private pace: Map<string, number>;
  private streak: Map<string, number>;
  private answered(url: string, method: string) {
    const key = `${url}|${method}`, n = (this.streak.get(key) ?? 0) + 1;
    this.streak.set(key, n % 12);
    if (n >= 12 && this.pace.has(key)) this.pace.set(key, Math.max(isKeyed(url) ? 110 : 1050, this.pace.get(key)! * 0.95));
  }
  private async turn(url: string, method: string): Promise<void> {
    const key = `${url}|${method}`, at = Math.max(Date.now(), this.turns.get(key) ?? 0);
    // récompenses : 5 appels par tranche de 10 s seulement, et un appel refusé compte aussi
    this.turns.set(key, at + (/\.solana\.com/.test(url) ? (method === "getInflationReward" ? 2200 : this.pace.get(key) ?? 1050) : /alchemy/.test(url) ? this.pace.get(key) ?? 110 : 60));
    if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  }
  private refused(url: string, method: string, r: Response) {
    const key = `${url}|${method}`;
    // clé Alchemy : limite par seconde, partagée par tous les appels du compte ; ralentir suffit à ne plus être refusé
    this.pace.set(key, isKeyed(url) ? Math.min(1000, (this.pace.get(key) ?? 110) * 1.4) : Math.min(2300, (this.pace.get(key) ?? 1050) * 1.3)); this.streak.set(key, 0);
    const s = Number(r.headers?.get?.("retry-after"));
    const pause = Number.isFinite(s) && s > 0 ? Math.min(s, 60) * 1000 + 300 : /\.solana\.com/.test(url) ? 10_300 : 1500;
    this.turns.set(`${url}|${method}`, Math.max(this.turns.get(`${url}|${method}`) ?? 0, Date.now() + pause));
  }
  /** Prochain serveur libre pour cette méthode. */
  private ready(urls: string[], method: string): string[] {
    return [...urls].sort((a, b) => Math.max(0, (this.turns.get(`${a}|${method}`) ?? 0) - Date.now()) - Math.max(0, (this.turns.get(`${b}|${method}`) ?? 0) - Date.now()));
  }

  validateAddress(a: string): boolean {
    return isSolanaAddress(a);
  }

  /** Appel JSON-RPC (ou lot d'appels), avec bascule de nœud et attente si le nœud limite le débit. */
  private async rpc<T>(body: unknown, only?: string[], tries = 4): Promise<T> {
    let last: unknown = null; this.lost = false;
    // raison de chaque serveur : avant, celle du DERNIER essayé (un serveur public) cachait celle de la clé de l'utilisateur
    const reasons = new Map<string, string>();
    const method = String((body as { method?: string }).method ?? "");
    const every = only ?? this.rpcs;
    for (let attempt = 0; attempt < tries; attempt++) {
      const open = every.filter((u) => (this.barred.get(`${u}|${method}`) ?? 0) < Date.now()), urls = open.length ? open : every;
      if (attempt && !open.length) break; // interdite partout : insister ne sert à rien
      for (const url of attempt || only ? this.ready(urls, method) : urls) {
        try {
          await this.turn(url, method);
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 30_000);
          const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
          if (r.status === 429) { this.refused(url, method, r); last = new Error("trop de requêtes"); reasons.set(url, "trop de requêtes"); continue; }
          // clé : l'utilisateur peut activer le réseau et relancer aussitôt
          if (r.status === 403) this.barred.set(`${url}|${method}`, Date.now() + (isKeyed(url) ? 20_000 : 10 * 60_000));
          if (!r.ok) { last = new Error(`HTTP ${r.status}`); reasons.set(url, isKeyed(url) ? await keyRefusal(r) : r.status === 403 ? "accès refusé" : "pas de réponse"); continue; }
          const j = (await r.json()) as T & { error?: { message?: string; code?: number } };
          if (!Array.isArray(j) && j.error && method === "getSignaturesForAddress" && /not found/i.test(j.error.message ?? "")) { this.lost = true; last = new Error("repère de lecture inconnu du serveur"); reasons.set(url, "repère inconnu"); continue; }
          if (!Array.isArray(j) && j.error) { last = new Error(j.error.message ?? "erreur"); reasons.set(url, /rate|limit|too many/i.test(j.error.message ?? "") ? "trop de requêtes" : `erreur ${Number(j.error.code) || "inconnue"}`); continue; }
          if (!Array.isArray(j) && (j as {result?: unknown}).result == null) { last = new Error("réponse absente"); reasons.set(url, "réponse vide"); continue; }
          return j;
        } catch (e) { last = e; reasons.set(url, "pas de réponse"); }
      }
      if (this.lost && reasons.size) break; // la signature de départ leur est inconnue : insister ne sert à rien, voir `signatures`
      // tous les nœuds ont refusé : on patiente (limite de débit des nœuds publics) avant de réessayer
      if (attempt < tries - 1) await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
    }
    const mine = [...reasons].find(([u]) => isKeyed(u))?.[1], all = [...reasons.values()];
    this.why = mine ? (/Alchemy/.test(mine) ? mine : `Alchemy : ${mine}`) : ["trop de requêtes", "accès refusé"].find((x) => all.includes(x)) ?? "pas de réponse";
    // jamais une signature ni une adresse dans un message
    throw new ConnectorError(`Nœuds Solana injoignables (${((last as Error)?.message ?? "?").replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, "…")})`, true);
  }
  private async call<T>(method: string, params: unknown[], only?: string[], tries?: number): Promise<T> {
    return (await this.rpc<{ result: T }>({ jsonrpc: "2.0", id: 1, method, params }, only, tries)).result;
  }

  /**
   * Récompenses de plusieurs époques en UNE demande groupée (10 au plus) : les serveurs officiels la comptent comme un
   * seul appel (vérifié le 22/12/2026), dix fois plus rapide. null = demande groupée refusée ; élément null = à relire.
   */
  private async rewardBatch(url: string, keys: string[], epochs: number[]): Promise<(EpochReward[] | null)[] | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.turn(url, "getInflationReward");
        const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 30_000);
        const res = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(epochs.map((epoch, id) => ({ jsonrpc: "2.0", id, method: "getInflationReward", params: [keys, { epoch }] }))), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
        if (res.status === 429) { this.refused(url, "getInflationReward", res); continue; }
        const j = res.ok ? ((await res.json()) as { id: number; result?: unknown }[]) : null;
        if (!Array.isArray(j)) return null;
        const by = new Map(j.map((x) => [x.id, x.result]));
        const out = epochs.map((_, id) => { const l = by.get(id); return Array.isArray(l) && l.length === keys.length ? (l as EpochReward[]) : null; });
        if (out.every((x) => !x)) { this.refused(url, "getInflationReward", res); continue; }
        out.forEach((l, k) => l?.forEach((x, i) => rewardCache.set(`${keys[i]}:${epochs[k]}`, x)));
        return out;
      } catch { return null; }
    }
    return null;
  }
  /** Récompenses déjà connues d'une époque pour tous ces comptes, sinon null. */
  private cached(keys: string[], epoch: number): EpochReward[] | null {
    const l = keys.map((k) => rewardCache.get(`${k}:${epoch}`));
    return l.every((x) => x !== undefined) ? (l as EpochReward[]) : null;
  }
  /** Met en mémoire les récompenses d'une suite d'époques, par demandes groupées sur les serveurs officiels. */
  private async preload(keys: string[], epochs: number[], until: number, ctx: SyncContext): Promise<void> {
    const urls = this.rpcs.filter((u) => /\.solana\.com/.test(u)), todo = epochs.filter((e) => !this.cached(keys, e));
    let i = 0;
    await Promise.all(urls.map(async (url) => {
      while (i < todo.length && Date.now() < until && !ctx.signal?.aborted) {
        const part = todo.slice(i, i + 10); i += 10;
        ctx.onProgress?.(`Rewards de staking Solana : ${Math.min(i, todo.length)} / ${todo.length} époques…`);
        if (!(await this.rewardBatch(url, keys, part))) return; // demandes groupées refusées : lecture une par une ensuite
      }
    }));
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

  /** Tes comptes de stake (tu en es l'autorité de stake ou de retrait) : seulement les listes qui manquent encore. */
  private async readStakes(address: string, snap: Snapshot, tries = 2): Promise<void> {
    const out = new Map(snap.stakes.map((x) => [x.pubkey, x]));
    for (const offset of [...snap.stakeLeft]) {
      const list = await this.call<{ pubkey: string; account: StakeAccount }[]>(
        "getProgramAccounts", [STAKE_PROGRAM, { encoding: "jsonParsed", filters: [{ dataSize: 200 }, { memcmp: { offset, bytes: address } }] }], undefined, tries).catch(() => null); // 200 octets : taille de tout compte de stake, recherche plus légère
      if (!Array.isArray(list)) continue;
      let whole = true;
      for (const a of list) {
        if (!a.account.data?.parsed?.info) { whole = false; continue; }
        out.set(a.pubkey, toStake(a.pubkey, a.account));
      }
      if (whole) snap.stakeLeft = snap.stakeLeft.filter((x) => x !== offset);
    }
    snap.stakes = [...out.values()];
    snap.stakeMissing = snap.stakeLeft.length > 0;
  }

  /**
   * Liste des stakings refusée partout : chaque compte déjà connu est relu directement (lecture simple, jamais bridée).
   * Compte fermé, ou qui n'est plus à toi : écarté. Un seul compte illisible : rien n'est conclu.
   */
  private async stakesByKeys(address: string, keys: Iterable<string>, snap: Snapshot): Promise<boolean> {
    const all = [...new Set(keys)], out: StakeAcc[] = [];
    for (let i = 0; i < all.length; i += 100) {
      const part = all.slice(i, i + 100);
      const r = await this.call<{ value: (StakeAccount | null)[] }>("getMultipleAccounts", [part, { encoding: "jsonParsed" }]).catch(() => null);
      if (!Array.isArray(r?.value) || r.value.length !== part.length) return false;
      for (const [k, a] of r.value.entries()) {
        if (!a || (a.owner && a.owner !== STAKE_PROGRAM)) continue;
        const info = a.data?.parsed?.info; if (!info) return false;
        const who = info.meta?.authorized; if (who && who.staker !== address && who.withdrawer !== address) continue;
        out.push(toStake(part[k]!, a));
      }
    }
    snap.stakes = out; snap.stakeLeft = []; snap.stakeMissing = false; snap.byKeys = true;
    return true;
  }

  /**
   * Comptes de stake cherchés dans des transactions données (wallet lu par une ancienne version, ou transactions que
   * l'historique n'a pas pu lire cette fois). Celles que les limites de débit font manquer sont redemandées tant qu'il reste
   * du temps ; ce qui est fouillé ne l'est plus pendant la même utilisation d'Orbit. `left` : transactions toujours illisibles.
   */
  private async digStakes(ctx: SyncContext, upTo: string | null, more: string[], until: number): Promise<{ keys: Set<string>; left: number }> {
    const me = ctx.address, why = this.why, d = this.dug.get(me) ?? { done: new Set<string>(), keys: new Set<string>() };
    this.dug.set(me, d);
    let todo = more;
    try {
      if (upTo) {
        const list = await this.signatures(me, null), at = list.findIndex((x) => x.signature === upTo);
        // après ce repère : déjà lues par l'historique, sauf celles de `more`
        todo = [...new Set([...more, ...(at > 0 ? list.slice(at) : list).filter((x) => !x.err).map((x) => x.signature)])];
      }
      for (let pass = 0; pass < 6; pass++) {
        todo = todo.filter((x) => !d.done.has(x));
        if (!todo.length) break;
        for (let i = 0; i < todo.length; i += 4) {
          if (ctx.signal?.aborted || Date.now() > until) return { keys: d.keys, left: todo.filter((x) => !d.done.has(x)).length };
          ctx.onProgress?.(`Solana : recherche du staking dans l'historique (${i} / ${todo.length})…`);
          await Promise.all(todo.slice(i, i + 4).map(async (sig) => {
            const tx = await this.call<ParsedTx>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" }], undefined, 1).catch(() => null); // un seul essai par passage : un refus a déjà repoussé le prochain tour
            if (tx?.transaction?.message && !unreadStake(tx)) { for (const key of stakeKeysOf(tx, me)) d.keys.add(key); d.done.add(sig); }
          }));
        }
      }
      return { keys: d.keys, left: todo.filter((x) => !d.done.has(x)).length };
    } catch { return { keys: d.keys, left: Math.max(1, todo.length) }; } finally { this.why = why; }
  }

  /** Tes comptes de tokens : seulement les programmes qui manquent encore. */
  private async readTokens(address: string, snap: Snapshot): Promise<void> {
    for (const programId of [...snap.tokensLeft]) {
      const r = await this.call<{ value: { pubkey?: string; account: { data: { parsed?: { info?: { mint: string; tokenAmount?: { amount: string; decimals: number } } } } } }[] }>("getTokenAccountsByOwner", [address, { programId }, { encoding: "jsonParsed" }]).catch(() => null);
      if (!Array.isArray(r?.value)) continue;
      const accs: TokenAcc[] = [], bals: TokenBal[] = [];
      let whole = true;
      for (const a of r.value) {
        const i = a.account.data.parsed?.info;
        if (!i?.tokenAmount) { whole = false; continue; }
        if (a.pubkey) accs.push({ pubkey: a.pubkey, mint: i.mint });
        if (i.tokenAmount.amount !== "0") bals.push({ mint: i.mint, amount: i.tokenAmount.amount, decimals: i.tokenAmount.decimals });
      }
      if (!whole) continue;
      snap.tokenAccounts.push(...accs); snap.tokenBalances.push(...bals);
      snap.tokensLeft = snap.tokensLeft.filter((x) => x !== programId);
    }
    snap.tokensMissing = snap.tokensLeft.length > 0;
  }

  /** Époque en cours et date estimée de sa fin (≈ 2 jours par époque, 0,4 s par slot). */
  private async epochInfo(): Promise<{ epoch: number; endsAt: number } | null> {
    try {
      const e = await this.call<{ epoch: number; slotIndex: number; slotsInEpoch: number }>("getEpochInfo", []);
      return { epoch: e.epoch, endsAt: Date.now() + (e.slotsInEpoch - e.slotIndex) * 400 };
    } catch { return null; }
  }

  /** `reuse` : étape suivante de la même synchro, les listes complètes lues il y a moins de 10 min servent encore. */
  private async snapshot(address: string, reuse = false, known_?: Set<string>): Promise<Snapshot> {
    const known = this.lists.get(address);
    if (reuse && known && Date.now() - known.at < 10 * 60_000) return { ...known.snap, tokenAccounts: [...known.snap.tokenAccounts], tokenBalances: [...known.snap.tokenBalances], stakes: [...known.snap.stakes] };
    const snap: Snapshot = { tokenAccounts: [], tokenBalances: [], stakes: [], ep: null, stakeMissing: true, tokensMissing: true, stakeLeft: [12, 44], tokensLeft: [...TOKEN_PROGRAMS] };
    // comptes déjà connus : un seul essai pour la liste, puis lecture directe
    const stakes = async () => { await this.readStakes(address, snap, known_ ? 1 : 2); if (snap.stakeMissing && known_) await this.stakesByKeys(address, known_, snap); };
    const [ep] = await Promise.all([this.epochInfo(), stakes(), this.readTokens(address, snap)]);
    snap.ep = ep;
    this.remember(address, snap);
    return snap;
  }
  private remember(address: string, snap: Snapshot): void {
    if (!snap.stakeMissing && !snap.tokensMissing && snap.ep) this.lists.set(address, { at: Date.now(), snap });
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
    const accounts = snap.tokenBalances;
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
    const start = readCursor(ctx.cursor);
    const snap = await this.snapshot(ctx.address, ctx.nextStep, start.stakes);
    const warnings: string[] = [];
    // « |A » : lecture qui comprend aussi les comptes de tokens (voir `signatures`) ; sans elle, tout est relu une fois
    const { sig: sigCursor, epoch: rewardEpoch, pending, closed, hole: oldHole } = start;
    // Comptes de tokens ou de stake pas listés : ce qu'ils ont reçu n'est vu nulle part ailleurs. Le repère avance quand
    // même pour le reste, mais on retient d'où reprendre CES comptes (avant, ces mouvements étaient sautés pour toujours).
    const unlisted = snap.stakeMissing || snap.tokensMissing;
    let hole = oldHole;
    if (unlisted && hole === undefined) hole = sigCursor;
    const t0 = Date.now(), budget = ctx.deepBudgetMs ?? 4 * 60_000;
    const rewardsOf = async () => {
      let rw: { transactions: Transaction[]; epoch: number | null } = { transactions: [], epoch: rewardEpoch };
      if (snap.stakeMissing || !(snap.stakes.length || closed.size)) return rw;
      try {
        rw = await this.rewards(ctx, rewardEpoch, Math.max(20_000, budget - (Date.now() - t0)), snap, closed);
        if (!snap.ep || (rw.epoch ?? -1) < snap.ep.epoch - 1) warnings.push("récompenses à compléter");
        else closed.clear(); // anciens stakings : toutes leurs récompenses sont lues
      } catch (e) { if (ctx.signal?.aborted) throw e; warnings.push("récompenses indisponibles"); }
      return rw;
    };
    let h: Awaited<ReturnType<SolanaConnector["history"]>>;
    try {
      h = await this.history({ ...ctx, cursor: sigCursor, deepBudgetMs: budget }, snap, pending, closed, oldHole);
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      return { transactions: [], balances: await this.readBalances(ctx.address, snap), balancesIncomplete: unlisted, stakeUnread: snap.stakeMissing, ...(snap.stakeMissing && !snap.tokensMissing ? { keepAssets: ["sol"] } : {}), cursor: ctx.cursor, unknownDenoms: [], historyError: `historique indisponible (${(e as Error).message})` };
    }
    // l'historique a laissé souffler les serveurs : seules les listes qui manquaient sont redemandées
    if (unlisted && !ctx.signal?.aborted) {
      ctx.onProgress?.("Solana : nouvel essai pour le staking et les tokens…");
      if (snap.stakeMissing) await this.readStakes(ctx.address, snap, 1);
      await this.readTokens(ctx.address, snap);
      snap.ep ??= await this.epochInfo();
      this.remember(ctx.address, snap);
    }
    // Tes comptes de stake connus : liste complète d'un serveur, sinon tous ceux que l'historique cite depuis le début
    let stakes = start.stakes ?? (sigCursor ? undefined : new Set<string>()), part = false;
    if (!snap.stakeMissing && !snap.byKeys) stakes = new Set([...snap.stakes.map((x) => x.pubkey), ...h.mine]);
    else if (!ctx.signal?.aborted) {
      // Seules les transactions qui citent le wallet comptent ici. Avant, une seule illisible, même celle d'un petit token,
      // suffisait à laisser tout le staking de côté : elles sont relues à part, et ce qui est trouvé est montré quand même.
      const until = Math.max(t0 + budget, Date.now() + 60_000), missed = h.partial ? [] : [...h.unread];
      const dug = (!stakes && sigCursor) || missed.length ? await this.digStakes(ctx, stakes ? null : sigCursor, missed, until) : { keys: new Set<string>(), left: 0 };
      const left = h.partial ? h.unread.size : dug.left, whole = (stakes || !dug.left) && !left;
      const all = new Set([...(stakes ?? []), ...dug.keys, ...h.mine]);
      if ((snap.stakeMissing || h.mine.size || dug.keys.size) && (await this.stakesByKeys(ctx.address, all, snap))) {
        if (whole) { stakes = new Set(snap.stakes.map((x) => x.pubkey)); this.remember(ctx.address, snap); }
        else { part = snap.stakes.length > 0; snap.stakeMissing = true; if (left) this.why = `${left} transactions pas encore lues`; }
      }
      // jusqu'au repère enregistré, tout a été vu : ces comptes sont retenus. Sinon, la recherche reprendra
      if (!whole) stakes = stakes ? all : undefined;
    }
    const balancesIncomplete = snap.stakeMissing || snap.tokensMissing;
    const balances = await this.readBalances(ctx.address, snap);
    if (balancesIncomplete) warnings.push(`${[snap.stakeMissing ? "staking" : "", snap.tokensMissing ? "tokens" : ""].filter(Boolean).join(" et ")} à compléter (${this.why || "pas de réponse"})`);
    if (!unlisted && !h.partial && !h.incomplete) hole = undefined;
    if (h.incomplete || (unlisted && !balancesIncomplete)) warnings.push("transactions à relire");
    // historique pas encore complet : d'autres anciens stakings peuvent apparaître — récompenses à l'étape suivante
    const rw = h.partial ? { transactions: [], epoch: rewardEpoch } : await rewardsOf();
    if (h.partial && (snap.stakes.length || closed.size)) warnings.push("récompenses à compléter");
    return { transactions: [...rw.transactions, ...h.transactions], balances, balancesIncomplete, stakeUnread: snap.stakeMissing, ...(part ? { stakePart: true } : {}), ...(snap.stakeMissing && !snap.tokensMissing ? { keepAssets: ["sol"] } : {}),
      ...(warnings.length ? { historyError: "Solana · " + warnings.join(", ") + ". Relance la synchronisation." } : {}), cursor: writeCursor({ sig: h.cursor, epoch: rw.epoch, pending, closed, ...(hole !== undefined ? { hole } : {}), ...(stakes ? { stakes } : {}) }), unknownDenoms: [], tokens: h.tokens, ...(h.oldest ? { oldestSeen: h.oldest } : {}) };
  }

  /**
   * Rewards de staking DATÉS : Solana les verse à chaque époque (≈ 2 jours) directement sur
   * tes comptes de stake, sans transaction. Lus époque par époque (getInflationReward), chacun
   * à la date de son versement : un vrai historique de revenus, comme sur Cosmos.
   */
  private async rewards(ctx: SyncContext, lastEpoch: number | null, budget: number, snap: Snapshot, closed: Map<string, number> = new Map()): Promise<{ transactions: Transaction[]; epoch: number | null }> {
    const { stakes, ep } = snap;
    if (!ep || !(stakes.length || closed.size)) return { transactions: [], epoch: lastEpoch };
    // comptes actuels et anciens comptes de stake (fermés depuis) : leurs rewards ont existé aussi
    const first = Math.min(...stakes.map((s) => s.activationEpoch ?? ep.epoch), ...closed.values());
    const keys = [...new Set([...stakes.map((s) => s.pubkey), ...closed.keys()])];
    const out: Transaction[] = [];
    let done = lastEpoch;
    const t0 = Date.now();
    type Reward = EpochReward;
    // Serveurs officiels : 5 appels par 10 s chacun. publicnode va bien plus vite mais peut avoir oublié d'anciennes
    // époques et répondre « rien » : il n'est cru qu'après une réponse identique à celle d'un serveur officiel sur une
    // époque plus ancienne où il y a eu une récompense, et reste contrôlé une fois par fenêtre.
    const main = this.rpcs.filter((u) => !/publicnode|alchemy/.test(u)), fast = this.rpcs.filter((u) => /publicnode/.test(u));
    const sure = main.length ? main : fast;
    let useFast = main.length > 0 && fast.length > 0, proven = false;
    let back: { epoch: number; count: number; done: number | null } | null = null;
    const full = (l: unknown): Reward[] | null => (Array.isArray(l) && l.length === keys.length ? (l as Reward[]) : null);
    const ask = (e: number) => this.call<Reward[]>("getInflationReward", [keys, { epoch: e }], sure).then(full, () => null);
    const quick = async (e: number): Promise<Reward[] | null> => {
      const url = fast[0]!;
      try {
        await this.turn(url, "getInflationReward");
        const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20_000);
        const res = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getInflationReward", params: [keys, { epoch: e }] }), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
        if (res.status === 429) this.refused(url, "getInflationReward", res);
        return res.ok ? full(((await res.json()) as { result?: unknown }).result) : null;
      } catch { return null; }
    };
    const same = (a: Reward[], b: Reward[]) => a.every((x, i) => (x?.amount ?? 0) === (b[i]?.amount ?? 0) && (!x?.amount || x.effectiveSlot === b[i]?.effectiveSlot));
    let batches = true;
    let e = Math.max(first, (lastEpoch ?? first - 1) + 1);
    while (e < ep.epoch) {
      if (Date.now() - t0 > budget) break;
      if (ctx.signal?.aborted) throw new ConnectorError("lecture annulée", true);
      ctx.onProgress?.(`Rewards de staking Solana : époque ${e} (jusqu'à ${ep.epoch - 1})…`);
      // demandes groupées d'abord (≈ 100 époques d'avance) ; ce qui manque est lu une époque à la fois, comme avant
      if (batches && !this.cached(keys, e)) {
        await this.preload(keys, Array.from({ length: Math.min(100, ep.epoch - e) }, (_, k) => e + k), t0 + budget, ctx);
        if (!this.cached(keys, e)) batches = false;
      }
      const known = this.cached(keys, e);
      const win = known ? Array.from({ length: Math.min(20, ep.epoch - e) }, (_, k) => e + k).filter((x, k, l) => l.slice(0, k + 1).every((y) => this.cached(keys, y))) : Array.from({ length: Math.min(useFast && proven ? 10 : 2 * sure.length, ep.epoch - e) }, (_, k) => e + k);
      let lists: (Reward[] | null)[] = win.map((x) => (known ? this.cached(keys, x) : null));
      if (known) back = null;
      else if (useFast) {
        const [ref, ...quicks] = await Promise.all([ask(win[0]!), ...win.map(quick)]);
        const q0 = quicks[0] ?? null;
        if (ref && q0 && !same(ref, q0)) {
          // déjà cru, puis contredit : sa dernière fenêtre est relue sur les serveurs officiels
          if (proven && back) { out.length = back.count; e = back.epoch; done = back.done; }
          // « rien » alors qu'une récompense existe : époque trop ancienne pour lui, il pourra servir plus loin
          if (proven || q0.some((x) => x && x.amount > 0)) { useFast = false; proven = false; }
          if (!useFast && back) { back = null; continue; }
        }
        else if (ref && q0 && ref.some((x) => x && x.amount > 0)) proven = true;
        if (proven && useFast) back = { epoch: e, count: out.length, done };
        // contrôle impossible cette fois (l'un des deux muet) : cette fenêtre passe par les serveurs officiels
        lists = win.map((_, k) => (k === 0 ? ref ?? null : useFast && proven && ref && q0 ? quicks[k] ?? null : null));
      }
      lists = await Promise.all(lists.map((l, k) => l ?? ask(win[k]!)));
      const times = await Promise.all(lists.map((l) => {
        const slot = l?.find((x) => x && x.amount > 0)?.effectiveSlot;
        return slot == null ? null : this.call<number | null>("getBlockTime", [slot], this.rpcs).catch(() => null);
      }));
      let stop = false;
      for (let k = 0; k < win.length; k++) {
        const epoch = win[k]!;
        const got = (lists[k] ?? []).map((r, i) => (r && r.amount > 0 ? { r, key: keys[i]! } : null)).filter((x): x is { r: NonNullable<Reward>; key: string } => !!x);
        // époque illisible : arrêt avant elle, la suite reprendra ici
        if (!lists[k] || (got.length && !times[k])) { stop = true; break; }
        const ts = got.length ? new Date(times[k]! * 1000).toISOString() : "";
        for (const { r, key } of got) {
          const voter = stakes.find((s) => s.pubkey === key)?.voter;
          out.push({ id: `sol:reward:${epoch}:${key}`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `reward:${epoch}:${key}`, txHash: null, status: "OK", type: "STAKING_REWARD", asset: "sol", quantity: Dec.from(BigInt(r.amount)).div(LAMPORTS).toString(), notes: `Rewards de staking Solana (époque ${epoch}${voter ? `, validateur ${voter.slice(0, 6)}…${voter.slice(-4)}` : ""})` });
        }
        done = epoch;
      }
      if (stop) break;
      e = win[win.length - 1]! + 1;
    }
    return { transactions: out, epoch: done };
  }

  private async history(ctx: SyncContext, snap: Snapshot, pending: Map<string, string | null>, closed: Map<string, number>, hole?: string | null): Promise<{ /** comptes de stake cités par les transactions lues */ mine: Set<string>; /** transactions citant le wallet, pas lues cette fois */ unread: Set<string>; incomplete: boolean; /** il reste des transactions à découvrir */ partial: boolean; transactions: Transaction[]; cursor: string | null; oldest: string | null; tokens: NonNullable<SyncResult["tokens"]> }> {
    const me = ctx.address;
    // 1) signatures, du plus récent jusqu'à la dernière déjà lue (curseur). Un envoi de tokens vers un compte de
    //    tokens déjà ouvert (USDC retiré d'un exchange, ordre exécuté plus tard…) ne cite PAS l'adresse du wallet :
    //    il n'apparaît que dans l'historique du compte de tokens, lu lui aussi.
    const found = new Map<string, Sig>();
    const list = async (address: string, until: string | null, into = found) => {
      ctx.onProgress?.(`Historique Solana : ${found.size} transactions trouvées…`);
      for (const x of await this.signatures(address, until, (p) => ctx.onProgress?.(`Historique Solana : ${found.size + p.length} transactions trouvées…`))) if (!into.has(x.signature)) into.set(x.signature, x);
    };
    await list(me, ctx.cursor);
    const cited = [...found.values()].filter((x) => !x.err).map((x) => x.signature);
    // tokens inconnus (spam) laissés de côté : ils ne sont pas affichés non plus
    const worth = async (accs: TokenAcc[]) => {
      const info = await this.tokenInfo(accs.map((a) => a.mint));
      return accs.filter((a) => { const t = info.get(a.mint); return !!KNOWN_SPL[a.mint] || (!!t && (t.verified || t.usdPrice != null)); });
    };
    const readAccounts = new Set<string>();
    const since = hole === undefined ? ctx.cursor : hole; // comptes pas listés la dernière fois : repris d'avant
    // reprise d'avant : une transaction déjà enregistrée l'a été en entier, son détail n'est pas relu
    const seen = (sig: string) => hole !== undefined && !!ctx.known?.has(sig);
    for (const a of (await worth(snap.tokenAccounts)).slice(0, MAX_TOKEN_ACCOUNTS)) {
      readAccounts.add(a.pubkey);
      const own = new Map<string, Sig>();
      await list(a.pubkey, since, own);
      for (const [k, x] of own) if (!found.has(k) && !seen(k)) found.set(k, x);
    }
    // comptes de stake : créés pour toi par quelqu'un d'autre, ou crédités par un validateur (primes MEV) — ces
    // transactions ne citent pas non plus le wallet
    const t0 = Date.now(), budget = ctx.deepBudgetMs ?? 4 * 60_000;
    const tips = new Map<string, { raw: bigint; at: number }>();
    // primes d'un compte de stake : montant calculé d'après les soldes ; seulement les transactions vues NULLE PART ailleurs
    const tipsOf = async (account: string, own: Map<string, Sig>, since: number) => {
      const out = new Map<string, { raw: bigint; at: number }>(), alone = [...own.values()].filter((x) => !found.has(x.signature) && !x.err && x.slot != null);
      if (alone.length <= 5 || !snap.ep) return out;
      const at = alone.map((x) => Math.floor(x.slot! / SLOTS_PER_EPOCH));
      // compte clôturé : inutile de demander les époques d'après
      const e0 = Math.max(since, Math.min(...at) - 2), e1 = Math.min(snap.ep.epoch - 1, Math.max(...at) + 1);
      const epochs = Array.from({ length: Math.max(0, e1 - e0 + 1) }, (_, k) => e0 + k);
      await this.preload([account], epochs, t0 + budget, ctx);
      const sure = tipsFromBalances(epochs.map((x) => rewardCache.get(`${account}:${x}`) ?? null), [...own.values()].filter((x) => !x.err));
      for (const x of alone) { const raw = sure.get(x.signature); if (raw != null) out.set(x.signature, { raw, at: x.blockTime! }); }
      return out;
    };
    for (const st of snap.stakes.slice(0, MAX_TOKEN_ACCOUNTS)) {
      readAccounts.add(st.pubkey);
      const own = new Map<string, Sig>();
      await list(st.pubkey, since, own);
      for (const [k, x] of await tipsOf(st.pubkey, own, st.activationEpoch ?? 0)) tips.set(k, x);
      for (const [k, x] of own) if (found.has(k)) tips.delete(k); else if (!seen(k)) found.set(k, x); // citée aussi par un autre compte : lue
    }
    const stakeKeys = new Set([...snap.stakes.map((s) => s.pubkey), ...closed.keys()]);
    // 2) détail de chaque transaction, DU PLUS ANCIEN AU PLUS RÉCENT : le curseur avance à
    //    chaque lot lu, si bien qu'une lecture interrompue (limite de débit des nœuds publics,
    //    temps imparti) reprend exactement là où elle s'est arrêtée à la synchro suivante.
    const chrono = [...found.values()].reverse().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const parsed: { sig: string; tx: ParsedTx }[] = [];
    let cursor = ctx.cursor;
    const opts = { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" };
    // Serveurs qui rendent le détail d'une transaction (publicnode répond « vide » pour toutes) : lui en dernier recours.
    const keyed = this.rpcs.some((u) => /alchemy/.test(u)); // clé gratuite de l'utilisateur : ≈ 10 lectures par seconde
    const readers = this.rpcs.filter((u) => !/publicnode/.test(u)), spare = this.rpcs.filter((u) => /publicnode/.test(u));
    const denied = new Set<string>();
    const one = async (sig: string, until: number): Promise<ParsedTx | null | "limit"> => {
      const empty = new Set<string>(), failed = new Map<string, number>();
      for (;;) {
        if (ctx.signal?.aborted) throw new ConnectorError("lecture annulée", true);
        const left = [...this.ready(readers, "getTransaction"), ...spare].filter((u) => !empty.has(u) && !denied.has(u) && (failed.get(u) ?? 0) < 3);
        const url = left[0];
        if (!url) return null;
        if (Date.now() > until) return "limit";
        await this.turn(url, "getTransaction");
        try {
          const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30_000);
          const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, opts] }), signal: ctrl.signal } as never).finally(() => clearTimeout(t));
          if (r.status === 429) { this.refused(url, "getTransaction", r); continue; }
          if (/alchemy/.test(url) && (r.status === 401 || r.status === 403)) { denied.add(url); continue; } // clé refusée : serveurs publics
          if (!r.ok) { failed.set(url, (failed.get(url) ?? 0) + 1); continue; }
          const j = (await r.json()) as { result?: ParsedTx | null; error?: { code?: number } };
          if (j.error?.code === 429) { this.refused(url, "getTransaction", r); continue; }
          this.answered(url, "getTransaction");
          const tx = j.result;
          if (!j.error && tx?.meta?.preBalances && tx.meta.postBalances && tx.transaction?.message?.accountKeys?.length && tx.blockTime) return tx;
          empty.add(url);
        } catch { failed.set(url, (failed.get(url) ?? 0) + 1); }
      }
    };
    // petites fenêtres lancées ensemble (chaque lecture attend son tour), rangées ensuite dans l'ordre
    let i = 0, gap = false;
    const paid: [string, { raw: bigint; at: number }][] = [];
    // retient les comptes de stake vus dans la transaction ; refuse un stake dont on ne sait pas s'il est à toi (liste
    // indisponible) : il passerait pour une sortie de fonds
    const mine = new Set<string>();
    const keep = (g: ParsedTx): boolean => {
      const own = stakeKeysOf(g, me);
      for (const key of own) mine.add(key);
      for (const key of own) if (!stakeKeys.has(key)) { stakeKeys.add(key); closed.set(key, Math.floor((g.slot ?? 0) / SLOTS_PER_EPOCH)); pending.set(key, null); }
      return !(snap.stakeMissing && !own.length && unreadStake(g));
    };
    const rate = keyed ? 8 : Math.max(1, readers.length); // ≈ une lecture par seconde et par serveur
    while (i < chrono.length) {
      if (Date.now() - t0 > budget) break;
      const min = Math.ceil((chrono.length - i) / rate / 60);
      ctx.onProgress?.(`Historique Solana : ${i} / ${chrono.length} transactions lues${chrono.length - i > 60 ? ` (encore ${min} min environ)` : ""}…`);
      const win = chrono.slice(i, i + 8); // un serveur en pause ne bloque pas l'autre
      // échouée : rien n'a bougé pour toi
      const res = await Promise.all(win.map((x) => (x.err || tips.has(x.signature) ? "skip" as const : one(x.signature, t0 + budget))));
      // Une lacune bloque le curseur, jamais les autres opérations lisibles.
      // Les identifiants par signature permettent une relecture sans doublon.
      for (let k = 0; k < win.length; k++) {
        const g = res[k];
        if (!g || g === "limit") { gap = true; continue; }
        if (g !== "skip") {
          if (!keep(g)) { gap = true; continue; }
          parsed.push({ sig: win[k]!.signature, tx: g });
        }
        const tip = g === "skip" ? tips.get(win[k]!.signature) : undefined;
        if (tip) paid.push([win[k]!.signature, tip]);
        // même bloc que la suivante : ordre inconnu entre les deux, le curseur attend la dernière du bloc
        const next = chrono[i + k + 1];
        if (!gap && (!next || next.slot == null || next.slot !== win[k]!.slot)) cursor = win[k]!.signature;
      }
      if (res.includes("limit")) break; // temps écoulé : la suite à l'étape suivante
      i += win.length;
    }
    if (i < chrono.length) ctx.onProgress?.(`Historique Solana : ${chrono.length - i} transactions plus récentes restent à lire (suite à la prochaine synchro)`);
    // Comptes fermés depuis (token revendu en entier, staking retiré) : retrouvés dans les transactions lues, leur
    // historique propre contient les mouvements qui ne citent pas le wallet. Lus un par un ; ce qui reste (`pending` :
    // compte → dernière transaction lue) est retenu dans le curseur et continue à l'étape suivante.
    {
      const old = new Map<string, string>();
      for (const { tx } of parsed) {
        const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
        for (const b of [...(tx.meta?.preTokenBalances ?? []), ...(tx.meta?.postTokenBalances ?? [])]) if (b.owner === me && b.mint !== WSOL && keys[b.accountIndex] && !readAccounts.has(keys[b.accountIndex]!)) old.set(keys[b.accountIndex]!, b.mint);
      }
      // synchro courante : le compte a pu être déjà lu en entier — seulement depuis le curseur
      for (const a of await worth([...old].map(([pubkey, mint]) => ({ pubkey, mint })))) if (!pending.has(a.pubkey)) pending.set(a.pubkey, ctx.cursor);
      const done = new Set(parsed.map((p) => p.sig));
      for (const [address, from] of [...pending]) {
        if (Date.now() - t0 > budget) break;
        const own = new Map<string, Sig>();
        try { await list(address, from, own); } catch (e) { if (ctx.signal?.aborted) throw e; continue; }
        const todo = [...own.values()].reverse();
        // ancien staking : ses primes aussi sont calculées, sans lire des centaines de transactions
        const sums = closed.has(address) ? await tipsOf(address, own, Math.max(0, closed.get(address)! - 1)) : new Map<string, { raw: bigint; at: number }>();
        ctx.onProgress?.(`Historique Solana : ancien compte (${todo.length} transactions, encore ${pending.size})…`);
        let k = 0;
        for (; k < todo.length; k += 8) {
          const win = todo.slice(k, k + 8);
          const res = await Promise.all(win.map((x) => (x.err || done.has(x.signature) || sums.has(x.signature) ? "skip" as const : one(x.signature, t0 + budget))));
          if (res.includes("limit")) break;
          // illisible partout : signalé par `gap`, sans bloquer la suite de ce compte
          res.forEach((g, n) => { if (!g || (typeof g === "object" && !keep(g))) gap = true; else if (g !== "skip" && g !== "limit") { parsed.push({ sig: win[n]!.signature, tx: g }); done.add(win[n]!.signature); } });
          for (const x of win) { const tip = sums.get(x.signature); if (tip && !done.has(x.signature)) { paid.push([x.signature, tip]); done.add(x.signature); } }
          pending.set(address, win[win.length - 1]!.signature);
        }
        if (k >= todo.length) pending.delete(address);
      }
    }
    // 3) ce qui a bougé pour toi dans chaque transaction
    const mints = new Set<string>();
    for (const p of parsed) for (const b of [...(p.tx.meta?.preTokenBalances ?? []), ...(p.tx.meta?.postTokenBalances ?? [])]) if (b.owner === me) mints.add(b.mint);
    const info = await this.tokenInfo([...mints]);
    const out: Transaction[] = [];
    let oldest: string | null = null;
    for (const [sig, x] of paid) {
      const ts = new Date(x.at * 1000).toISOString();
      if (!oldest || ts < oldest) oldest = ts;
      // même identifiant que la prime lue dans sa transaction : jamais de doublon après une relecture
      out.push({ id: `sol:${sig}:mev`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `${sig}:mev`, txHash: sig, status: "OK", type: "STAKING_REWARD", asset: "sol", quantity: Dec.from(x.raw).div(LAMPORTS).toString(), notes: "Prime versée avec le staking (montant calculé d'après le solde du compte de staking)" });
    }
    for (const { sig, tx } of parsed) {
      const ts = new Date((tx.blockTime ?? 0) * 1000).toISOString();
      if (!oldest || ts < oldest) oldest = ts;
      const keys = (tx.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
      const m = tx.meta ?? {};
      let fee = keys[0] === me ? BigInt(m.fee ?? 0) : 0n;
      // SOL : ton compte + tes comptes de stake (stake / déstake = déplacement interne)
      let solDelta = 0n;
      keys.forEach((k, i) => { if (k === me || stakeKeys.has(k)) solDelta += BigInt(m.postBalances?.[i] ?? 0) - BigInt(m.preBalances?.[i] ?? 0); });
      solDelta += fee; // les frais sont comptés à part
      const stakeOp = instructionsOf(tx).some(isStake);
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
      let outs2 = outs.length > 1 ? outs.filter((x) => !solSmall(x)) : outs;
      // prime MEV (Jito) versée par le validateur sur ton compte de stake : un revenu de staking, pas une réception
      // ou un autre versement du validateur (part des frais de priorité…) : petit, sur le compte de stake seul, sans que
      // ton wallet y prenne part — même règle que les primes calculées d'après les soldes
      const regular = !keys.includes(me) && !stakeOp && keys.some((k, i) => stakeKeys.has(k) && (BigInt(m.postBalances?.[i] ?? 0) - BigInt(m.preBalances?.[i] ?? 0)) * 1000n <= BigInt(m.preBalances?.[i] ?? 0) * 3n && BigInt(m.postBalances?.[i] ?? 0) > BigInt(m.preBalances?.[i] ?? 0));
      const mev = fee === 0n && moves.length === 1 && moves[0]!.asset === "sol" && moves[0]!.qty.isPos() && keys.some((k, i) => stakeKeys.has(k) && BigInt(m.postBalances?.[i] ?? 0) > BigInt(m.preBalances?.[i] ?? 0)) && (instructionsOf(tx).some((x) => x.programId === JITO_TIPS) || regular);
      if (mev) { out.push({ id: `sol:${sig}:mev`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `${sig}:mev`, txHash: sig, status: "OK", type: "STAKING_REWARD", asset: "sol", quantity: moves[0]!.qty.toString(), notes: regular && !instructionsOf(tx).some((x) => x.programId === JITO_TIPS) ? "Prime versée avec le staking" : "Prime MEV (Jito) versée avec le staking" }); continue; }
      const ins2 = ins.length > 1 ? ins.filter((x) => !solSmall(x)) : ins;
      const base = (k: string) => ({ id: `sol:${sig}:${k}`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:solana", externalId: `${sig}:${k}`, txHash: sig, status: "OK" as const });
      // échange de token à token avec un petit supplément en SOL (priorité, pourboire du validateur) : ce sont des frais
      const tip = outs.length === 2 && ins2.length === 1 && ins2[0]!.asset !== "sol" ? outs.find((x) => x.asset === "sol" && x.qty.lt("0.02")) : undefined;
      if (tip) { outs2 = outs.filter((x) => x !== tip); fee += BigInt(tip.qty.mul(LAMPORTS).toFixed(0)); }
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
    const partial = i < chrono.length || pending.size > 0;
    const got = new Set(parsed.map((p) => p.sig));
    return { mine, unread: new Set(cited.filter((x) => !got.has(x))), transactions: out, cursor, oldest, tokens, partial, incomplete: gap || partial };
  }
}
