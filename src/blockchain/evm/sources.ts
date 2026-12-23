import { fetchJson, sleep, ConnectorError, type FetchFn } from "../common/connector";
import { EVM_CHAINS } from "./connector";
import type { BsInternal, BsTokenTransfer, BsTx } from "./history";

/**
 * SOURCES EVM. Depuis fin 2026, Blockscout refuse les lectures sans clé (403) :
 *   - Ethereum : Routescan, gratuit et sans clé, prend le relais ;
 *   - Arbitrum, Optimism, Scroll, Unichain : clé Blockscout gratuite (celle de l'utilisateur) ;
 *   - Base : hors du plan gratuit de Blockscout → clé Alchemy gratuite.
 * Les clés ne sont ajoutées qu'au dernier moment, par `withKeys` : jamais dans un message d'erreur ni un diagnostic.
 */
export type EvmKeys = { blockscout?: string; alchemy?: string };
export const ALCHEMY_BASE = "https://base-mainnet.g.alchemy.com/v2";
export const ALCHEMY_SOLANA = "https://solana-mainnet.g.alchemy.com/v2";
const ROUTESCAN = "https://api.routescan.io/v2/network/mainnet/evm/1";
export const NEED_KEY = (label: string, which: string) => `${label} demande une clé ${which} gratuite (Réglages → Clés gratuites)`;

/** Ajoute la clé de l'utilisateur aux lectures Blockscout et Alchemy ; tout le reste passe tel quel. */
export function withKeys(fetchFn: FetchFn, keys: () => Promise<EvmKeys>): FetchFn {
  let next = 0;
  return async (url, init) => {
    const scout = Object.values(EVM_CHAINS).find((c) => c.blockscout && url.startsWith(c.blockscout + "/"));
    const alchemy = url === ALCHEMY_BASE || url === ALCHEMY_SOLANA;
    if (!scout && !alchemy) return fetchFn(url, init);
    const k = await keys().catch(() => ({}) as EvmKeys), key = (scout ? k.blockscout : k.alchemy)?.trim();
    if (!key) return alchemy ? new Response("", { status: 401 }) : fetchFn(url, init);
    if (scout) {
      // plan gratuit : 5 lectures par seconde
      const at = Math.max(Date.now(), next); next = at + 220;
      if (at > Date.now()) await sleep(at - Date.now());
    }
    const real = alchemy ? url + "/" + encodeURIComponent(key)
      : `https://api.blockscout.com/${scout!.chainId}${url.slice(scout!.blockscout!.length)}${url.includes("?") ? "&" : "?"}apikey=${encodeURIComponent(key)}`;
    try { return await fetchFn(real, init); }
    catch (e) { if ((e as Error).name === "AbortError") throw e; throw new Error(String((e as Error).message ?? e).split(key).join("•••").split(encodeURIComponent(key)).join("•••")); }
  };
}

export type EvmLists = { txs: BsTx[]; tokens: BsTokenTransfer[]; internals: BsInternal[] };
const hex = (x: string | null | undefined) => BigInt(x && x !== "0x" ? x : "0x0");

// ───────────── Tokens sans réputation connue ─────────────
/** Vrais contrats des tokens les plus imités (Ethereum et Base). */
const REAL: Record<string, string[]> = {
  USDC: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
  USDT: ["0xdac17f958d2ee523a2206206994597c13d831ec7", "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2"],
  WETH: ["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", "0x4200000000000000000000000000000000000006"],
  DAI: ["0x6b175474e89094c44da98b954eedeac495271d0f", "0x50c5725949a6f0c72e6c4a641f24049a917db0cb"],
  ETH: [],
};
/**
 * Token manifestement piégé : adresse de site ou appel à « réclamer » dans le nom, lettres d'un autre alphabet,
 * ou copie d'un token connu. Les autres tokens inconnus sont gardés : jamais écartés en silence.
 */
export function looksFake(contract: string, symbol?: string | null, name?: string | null): boolean {
  const s = (symbol ?? "").trim(), text = `${s} ${name ?? ""}`, real = REAL[s.toUpperCase()];
  if (real?.includes(contract.toLowerCase())) return false;
  return !!real || /https?:|www\.|t\.me|\b[a-z0-9-]+\.(com|org|net|io|xyz|site|app|fi|gift|lat|top|vip|cc|pro|live|online|finance|claims?)\b|\b(claim|visit|airdrop|voucher|reward at)\b/i.test(text)
    || /[\u0370-\u052f\u200b-\u200f\u2060-\u206f\ua4d0-\ua4ff\uff00-\uffef]/.test(text);
}
const rep = (contract: string, symbol?: string | null, name?: string | null) => (looksFake(contract, symbol, name) ? "scam" : "ok");

// ───────────── Routescan (Ethereum, sans clé) ─────────────
type EsRow = { blockNumber: string; timeStamp: string; hash: string; from: string; to: string; value: string; gasUsed?: string; gasPrice?: string; isError?: string; type?: string; contractAddress?: string; tokenName?: string; tokenSymbol?: string; tokenDecimal?: string };
const PAGE = 1000;

/** Une liste entière, du bloc `since` + 1 à aujourd'hui. On avance par bloc : aucune limite de nombre de pages. */
async function routescanList(fetchFn: FetchFn, address: string, action: string, since: number): Promise<EsRow[]> {
  const out: EsRow[] = [];
  let start = since + 1, biggest = 0;
  for (let i = 0; ; i++) {
    if (i >= 1000) throw new Error("historique trop long pour être lu en une fois");
    let rows: EsRow[] | null = null, why = "";
    for (let k = 0; k < 4 && !rows; k++) {
      const j = await fetchJson<{ result?: EsRow[] | string | null; message?: string }>(fetchFn, [ROUTESCAN], `/etherscan/api?module=account&action=${action}&address=${address}&startblock=${start}&endblock=999999999&page=1&offset=${PAGE}&sort=asc`, { retries: 2, timeoutMs: 30000 });
      if (Array.isArray(j.result)) rows = j.result;
      else { why = String(j.result ?? j.message ?? "réponse vide"); if (!/rate|limit|timeout|busy/i.test(why)) break; await sleep(1500 * (k + 1)); }
    }
    if (!rows) throw new Error(`Routescan : ${why.slice(0, 80)}`);
    if (!rows.length) return out;
    const blocks = rows.map((x) => Number(x.blockNumber)), last = blocks[blocks.length - 1]!;
    // ordre ou bloc de départ non respecté : la suite serait fausse, on refuse plutôt que de perdre des opérations
    if (blocks.some((b, k) => !Number.isFinite(b) || b < start || (k > 0 && b < blocks[k - 1]!))) throw new Error("Routescan : réponse désordonnée");
    if (blocks[0] === last) {
      // un seul bloc : lu en entier, sauf si la page est aussi pleine que la plus grande déjà vue
      if (rows.length >= PAGE || (rows.length >= 10 && rows.length === biggest)) throw new Error("Routescan : bloc trop chargé");
      out.push(...rows); start = last + 1;
    } else {
      // le dernier bloc peut être coupé par la page : il est relu avec la suivante
      out.push(...rows.filter((_, k) => blocks[k]! < last)); start = last;
    }
    biggest = Math.max(biggest, rows.length);
  }
}
async function routescanLists(fetchFn: FetchFn, address: string, since: number): Promise<EvmLists> {
  // l'une après l'autre : service gratuit, débit limité
  const tx = await routescanList(fetchFn, address, "txlist", since), tk = await routescanList(fetchFn, address, "tokentx", since), it = await routescanList(fetchFn, address, "txlistinternal", since);
  const at = (x: EsRow) => ({ timestamp: new Date(Number(x.timeStamp) * 1000).toISOString(), block_number: Number(x.blockNumber), from: { hash: x.from }, to: { hash: x.to } });
  // l'appel principal d'une transaction n'est pas un mouvement interne : jamais compté deux fois
  const top = new Set(tx.map((x) => `${x.hash}|${x.from}|${x.to}|${x.value}`.toLowerCase()));
  return {
    txs: tx.map((x) => ({ ...at(x), hash: x.hash, value: x.value, fee: { value: (BigInt(x.gasUsed || "0") * BigInt(x.gasPrice || "0")).toString() }, status: x.isError === "1" ? "error" : "ok" })),
    tokens: tk.map((x) => ({ ...at(x), transaction_hash: x.hash, token: { address_hash: x.contractAddress, symbol: x.tokenSymbol, name: x.tokenName, decimals: x.tokenDecimal, type: "ERC-20", reputation: rep(x.contractAddress ?? "", x.tokenSymbol, x.tokenName) }, total: { value: x.value, decimals: x.tokenDecimal } })),
    internals: it.filter((x) => !top.has(`${x.hash}|${x.from}|${x.to}|${x.value}`.toLowerCase())).map((x) => ({ ...at(x), transaction_hash: x.hash, value: x.value, success: x.isError !== "1", type: x.type })),
  };
}

// ───────────── Alchemy (Base, clé gratuite) ─────────────
async function alchemy<T>(fetchFn: FetchFn, method: string, params: unknown[]): Promise<T> {
  const post: FetchFn = (url, init) => fetchFn(url, { ...init, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await fetchJson<{ result?: T; error?: { message?: string } }>(post, [ALCHEMY_BASE], "", { retries: 4, noBreaker: true });
  if (j.error || j.result == null) throw new Error(`Alchemy : ${(j.error?.message ?? "réponse vide").slice(0, 80)}`);
  return j.result;
}
async function each<A, B>(list: A[], n: number, f: (a: A) => Promise<B>): Promise<B[]> {
  const out: B[] = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await f(list[k]!); } }));
  return out;
}
type AlTransfer = { blockNum: string; uniqueId: string; hash: string; from: string; to: string | null; asset: string | null; category: string; rawContract: { value: string | null; address: string | null; decimal: string | null }; metadata: { blockTimestamp: string } };
type AlMeta = { decimals: number | null; symbol: string | null; name: string | null; logo: string | null };
const metaCache = new Map<string, AlMeta>();
async function alchemyMeta(fetchFn: FetchFn, contract: string): Promise<AlMeta> {
  const hit = metaCache.get(contract); if (hit) return hit;
  const m = await alchemy<AlMeta>(fetchFn, "alchemy_getTokenMetadata", [contract]);
  metaCache.set(contract, m); return m;
}
async function alchemyLists(fetchFn: FetchFn, address: string, since: number): Promise<EvmLists> {
  const all = new Map<string, AlTransfer>(), me = address.toLowerCase();
  for (const side of ["fromAddress", "toAddress"]) {
    let pageKey: string | undefined;
    for (let i = 0; ; i++) {
      if (i >= 1000) throw new Error("historique trop long pour être lu en une fois");
      const r = await alchemy<{ transfers: AlTransfer[]; pageKey?: string }>(fetchFn, "alchemy_getAssetTransfers", [{ fromBlock: "0x" + (since + 1).toString(16), toBlock: "latest", [side]: address, category: ["external", "internal", "erc20"], excludeZeroValue: false, withMetadata: true, order: "asc", maxCount: "0x3e8", ...(pageKey ? { pageKey } : {}) }]);
      for (const t of r.transfers) all.set(t.uniqueId, t);
      if (!r.pageKey) break;
      pageKey = r.pageKey;
    }
  }
  const at = (t: AlTransfer) => ({ timestamp: t.metadata.blockTimestamp, block_number: Number(hex(t.blockNum)), from: { hash: t.from }, to: { hash: t.to ?? undefined } });
  const list = [...all.values()], ext = list.filter((t) => t.category === "external");
  // frais, échec et dépôt venu d'Ethereum : seul le reçu de la transaction les donne
  const mine = ext.filter((t) => t.from.toLowerCase() === me);
  const receipts = new Map((await each(mine, 5, (t) => alchemy<{ status?: string; gasUsed: string; effectiveGasPrice?: string; l1Fee?: string; type?: string }>(fetchFn, "eth_getTransactionReceipt", [t.hash]))).map((r, k) => [mine[k]!.hash, r]));
  const erc = list.filter((t) => t.category === "erc20" && t.rawContract.address && hex(t.rawContract.value) > 0n);
  const contracts = [...new Set(erc.map((t) => t.rawContract.address!.toLowerCase()))];
  const metas = new Map((await each(contracts, 5, (c) => alchemyMeta(fetchFn, c))).map((m, k) => [contracts[k]!, m]));
  return {
    txs: ext.map((t) => {
      const r = receipts.get(t.hash);
      return { ...at(t), hash: t.hash, value: hex(t.rawContract.value).toString(), ...(r ? { type: Number(hex(r.type)), fee: { value: (hex(r.gasUsed) * hex(r.effectiveGasPrice) + hex(r.l1Fee)).toString() }, status: r.status === "0x0" ? "error" : "ok" } : { status: "ok" }) };
    }),
    tokens: erc.map((t) => {
      const c = t.rawContract.address!.toLowerCase(), m = metas.get(c)!, d = t.rawContract.decimal ? Number(hex(t.rawContract.decimal)) : m.decimals;
      if (d == null) return null; // pas un token à décimales connues (NFT mal rangé) : quantité impossible à dire
      const symbol = m.symbol || t.asset || "ERC20";
      return { ...at(t), transaction_hash: t.hash, token: { address_hash: c, symbol, name: m.name ?? undefined, decimals: String(d), type: "ERC-20", reputation: rep(c, symbol, m.name) }, total: { value: hex(t.rawContract.value).toString(), decimals: String(d) } } as BsTokenTransfer;
    }).filter((x): x is BsTokenTransfer => !!x),
    internals: list.filter((t) => t.category === "internal").map((t) => ({ ...at(t), transaction_hash: t.hash, value: hex(t.rawContract.value).toString(), success: true })),
  };
}

/** Relais quand Blockscout refuse ; message clair s'il manque une clé. */
export async function fallbackLists(fetchFn: FetchFn, network: string, address: string, since: number, why: Error): Promise<EvmLists> {
  if (network === "ethereum") return routescanLists(fetchFn, address, since);
  if (network === "base") try { return await alchemyLists(fetchFn, address, since); } catch (e) { if (/HTTP 401/.test((e as Error).message)) throw new Error(NEED_KEY("Base", "Alchemy")); throw e; }
  throw explain(network, why);
}
function explain(network: string, why: Error): Error {
  if (network === "scroll" && Date.now() >= Date.parse("2027-01-06")) return new ConnectorError("Blockscout ne sert plus Scroll depuis le 6 janvier 2027 : historique arrêté à la dernière synchro réussie", false);
  return /HTTP 40[13]/.test(why.message) ? new ConnectorError(NEED_KEY(EVM_CHAINS[network]!.label, "Blockscout"), false) : why;
}

export type TokenHolding = { value: string; token: { address_hash: string; symbol?: string | null; name?: string | null; decimals?: string | null; icon_url?: string | null; type: string; exchange_rate?: string | null; reputation: string } };
/** Tokens détenus, quand Blockscout refuse. Les quantités Ethereum sont ensuite relues sur la blockchain. */
export async function fallbackHoldings(fetchFn: FetchFn, network: string, address: string, why: Error): Promise<TokenHolding[]> {
  if (network === "ethereum") {
    type Row = { tokenAddress: string; tokenName?: string; tokenSymbol?: string; tokenDecimals?: number; tokenQuantity: string; tokenPrice?: string };
    const out: TokenHolding[] = [];
    let next: string | undefined;
    for (let i = 0; i < 100; i++) {
      const r: { items: Row[]; link?: { nextToken?: string } } = await fetchJson(fetchFn, [ROUTESCAN], `/address/${address}/erc20-holdings?limit=100${next ? `&next=${encodeURIComponent(next)}` : ""}`, { retries: 2 });
      if (!Array.isArray(r.items)) throw new Error("Routescan : liste des tokens illisible");
      for (const x of r.items) if (x.tokenDecimals != null && /^\d+$/.test(x.tokenQuantity)) out.push({ value: x.tokenQuantity, token: { address_hash: x.tokenAddress, symbol: x.tokenSymbol, name: x.tokenName, decimals: String(x.tokenDecimals), type: "ERC-20", exchange_rate: x.tokenPrice ?? null, reputation: rep(x.tokenAddress, x.tokenSymbol, x.tokenName) } });
      if (!r.link?.nextToken || r.link.nextToken === next) return out;
      next = r.link.nextToken;
    }
    throw new Error("trop de tokens");
  }
  if (network === "base") {
    const held: { contractAddress: string; tokenBalance: string | null }[] = [];
    let pageKey: string | undefined;
    do {
      const r: { tokenBalances: typeof held; pageKey?: string } = await alchemy(fetchFn, "alchemy_getTokenBalances", [address, "erc20", ...(pageKey ? [{ pageKey }] : [])]);
      held.push(...r.tokenBalances.filter((b) => hex(b.tokenBalance) > 0n)); pageKey = r.pageKey;
    } while (pageKey);
    const metas = await each(held, 5, (b) => alchemyMeta(fetchFn, b.contractAddress.toLowerCase()));
    return held.flatMap((b, k) => { const m = metas[k]!; return m.decimals == null ? [] : [{ value: hex(b.tokenBalance).toString(), token: { address_hash: b.contractAddress, symbol: m.symbol, name: m.name, decimals: String(m.decimals), icon_url: m.logo, type: "ERC-20", reputation: rep(b.contractAddress, m.symbol, m.name) } }]; });
  }
  throw explain(network, why);
}

/**
 * Tokens déplacés par UNE transaction (suivi multi-hop) : Blockscout, sinon le reçu lu sur un nœud public, sans clé,
 * sur tous les réseaux EVM.
 */
export async function txTokenTransfers(fetchFn: FetchFn, network: string, hash: string): Promise<{ from: { hash: string }; to: { hash: string }; token: { address_hash: string; symbol?: string; decimals?: string }; total: { value: string; decimals?: string } }[]> {
  const cfg = EVM_CHAINS[network]!, h = hash.toLowerCase();
  if (cfg.blockscout) try {
    const r = await fetchJson<{ items?: never[] }>(fetchFn, [cfg.blockscout], `/api/v2/transactions/${h}/token-transfers`, { retries: 0, timeoutMs: 15000 });
    if (Array.isArray(r.items)) return r.items;
  } catch { /* nœud public */ }
  const rpc = async (method: string, params: unknown[]) => (await fetchJson<{ result?: unknown }>((u, i) => fetchFn(u, { ...i, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), cfg.rpc, "", { retries: 1, timeoutMs: 15000 })).result;
  const rc = (await rpc("eth_getTransactionReceipt", [h])) as { logs?: { address: string; topics: string[]; data: string }[] } | null;
  const logs = (rc?.logs ?? []).filter((l) => l.topics.length === 3 && l.topics[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef");
  const info = new Map<string, { decimals?: string; symbol?: string }>();
  for (const c of new Set(logs.map((l) => l.address.toLowerCase()))) {
    const d = String((await rpc("eth_call", [{ to: c, data: "0x313ce567" }, "latest"]).catch(() => null)) ?? ""), s = String((await rpc("eth_call", [{ to: c, data: "0x95d89b41" }, "latest"]).catch(() => null)) ?? "");
    info.set(c, { ...(/^0x[0-9a-f]{64}$/i.test(d) ? { decimals: String(Number(BigInt(d))) } : {}), ...(s.length > 130 ? { symbol: abiText(s) } : {}) });
  }
  return logs.map((l) => { const c = l.address.toLowerCase(), i = info.get(c)!; return { from: { hash: "0x" + l.topics[1]!.slice(26) }, to: { hash: "0x" + l.topics[2]!.slice(26) }, token: { address_hash: c, ...i }, total: { value: hex(l.data).toString(), ...(i.decimals ? { decimals: i.decimals } : {}) } }; });
}
/** Texte renvoyé par un contrat (chaîne ABI). */
function abiText(s: string): string {
  const n = Number(BigInt("0x" + s.slice(66, 130)));
  const bytes = (s.slice(130, 130 + Math.min(n, 64) * 2).match(/../g) ?? []).map((x) => parseInt(x, 16));
  return new TextDecoder().decode(new Uint8Array(bytes)).trim();
}
