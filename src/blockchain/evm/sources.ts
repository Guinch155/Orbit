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
const ALCHEMY_HOST: Record<string, string> = { ethereum: "eth", base: "base", arbitrum: "arb", optimism: "opt", scroll: "scroll", unichain: "unichain", solana: "solana" };
/** Service Alchemy d'un réseau (sans la clé, ajoutée par `withKeys`) ; null : réseau non couvert. */
export const alchemyUrl = (network: string): string | null => (ALCHEMY_HOST[network] ? `https://${ALCHEMY_HOST[network]}-mainnet.g.alchemy.com/v2` : null);
export const ALCHEMY_SOLANA = alchemyUrl("solana")!;
/**
 * Historique complet chez Alchemy : seulement là où il donne aussi les ETH reçus d'un contrat (« internal »).
 * Arbitrum, Optimism, Scroll et Unichain : il ne les donne pas — des réceptions manqueraient sans un mot, donc
 * leur historique reste lu chez Blockscout ; la clé Alchemy y sert aux tokens détenus et aux soldes.
 */
const ALCHEMY_HISTORY = new Set(["ethereum", "base"]);
const isAlchemy = (url: string) => /^https:\/\/[a-z]+-mainnet\.g\.alchemy\.com\/(v2$|nft\/v3\/getNFTsForOwner\?)/.test(url);
const ROUTESCAN = "https://api.routescan.io/v2/network/mainnet/evm/1";
/** Clé valable, mais ce réseau n'est pas activé dans le compte Alchemy (réglage par réseau, sur leur site). */
export const KEY_CLOSED = (label: string) => `clé Alchemy sans accès à ${label}`;
export const NEED_KEY = (label: string, which: string) => `${label} demande une clé ${which} gratuite (Réglages → Clés gratuites)`;

/** Ajoute la clé de l'utilisateur aux lectures Blockscout et Alchemy ; tout le reste passe tel quel. */
export function withKeys(fetchFn: FetchFn, keys: () => Promise<EvmKeys>): FetchFn {
  let next = 0;
  return async (url, init) => {
    const scout = Object.values(EVM_CHAINS).find((c) => c.blockscout && url.startsWith(c.blockscout + "/"));
    const alchemy = isAlchemy(url);
    if (!scout && !alchemy) return fetchFn(url, init);
    const k = await keys().catch(() => ({}) as EvmKeys), key = (scout ? k.blockscout : k.alchemy)?.trim();
    if (!key) return alchemy ? new Response("", { status: 401 }) : fetchFn(url, init);
    if (scout) {
      // plan gratuit : 5 lectures par seconde
      const at = Math.max(Date.now(), next); next = at + 220;
      if (at > Date.now()) await sleep(at - Date.now());
    }
    const real = alchemy ? (url.endsWith("/v2") ? url + "/" + encodeURIComponent(key) : url.replace("/nft/v3/", `/nft/v3/${encodeURIComponent(key)}/`))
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

// ───────────── Alchemy (clé gratuite) ─────────────
async function alchemy<T>(fetchFn: FetchFn, network: string, method: string, params: unknown[]): Promise<T> {
  const post: FetchFn = (url, init) => fetchFn(url, { ...init, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await fetchJson<{ result?: T; error?: { message?: string } }>(post, [alchemyUrl(network)!], "", { retries: 4, noBreaker: true });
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
async function alchemyMeta(fetchFn: FetchFn, network: string, contract: string): Promise<AlMeta> {
  // même adresse sur deux réseaux ≠ même token
  const k = `${network}|${contract}`, hit = metaCache.get(k); if (hit) return hit;
  const m = await alchemy<AlMeta>(fetchFn, network, "alchemy_getTokenMetadata", [contract]);
  metaCache.set(k, m); return m;
}
async function alchemyLists(fetchFn: FetchFn, network: string, address: string, since: number): Promise<EvmLists> {
  const all = new Map<string, AlTransfer>(), me = address.toLowerCase();
  for (const side of ["fromAddress", "toAddress"]) {
    let pageKey: string | undefined;
    for (let i = 0; ; i++) {
      if (i >= 1000) throw new Error("historique trop long pour être lu en une fois");
      const r = await alchemy<{ transfers: AlTransfer[]; pageKey?: string }>(fetchFn, network, "alchemy_getAssetTransfers", [{ fromBlock: "0x" + (since + 1).toString(16), toBlock: "latest", [side]: address, category: ["external", "internal", "erc20"], excludeZeroValue: false, withMetadata: true, order: "asc", maxCount: "0x3e8", ...(pageKey ? { pageKey } : {}) }]);
      for (const t of r.transfers) all.set(t.uniqueId, t);
      if (!r.pageKey) break;
      pageKey = r.pageKey;
    }
  }
  const at = (t: AlTransfer) => ({ timestamp: t.metadata.blockTimestamp, block_number: Number(hex(t.blockNum)), from: { hash: t.from }, to: { hash: t.to ?? undefined } });
  const list = [...all.values()], ext = list.filter((t) => t.category === "external");
  // frais, échec et dépôt venu d'Ethereum : seul le reçu de la transaction les donne
  const mine = ext.filter((t) => t.from.toLowerCase() === me);
  const receipts = new Map((await each(mine, 5, (t) => alchemy<{ status?: string; gasUsed: string; effectiveGasPrice?: string; l1Fee?: string; type?: string }>(fetchFn, network, "eth_getTransactionReceipt", [t.hash]))).map((r, k) => [mine[k]!.hash, r]));
  const erc = list.filter((t) => t.category === "erc20" && t.rawContract.address && hex(t.rawContract.value) > 0n);
  const contracts = [...new Set(erc.map((t) => t.rawContract.address!.toLowerCase()))];
  const metas = new Map((await each(contracts, 5, (c) => alchemyMeta(fetchFn, network, c))).map((m, k) => [contracts[k]!, m]));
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
  if (network === "ethereum") try { return await routescanLists(fetchFn, address, since); } catch (e) {
    // les deux services gratuits ont échoué : ta clé Alchemy, s'il y en a une
    try { return await alchemyLists(fetchFn, network, address, since); } catch { throw e; }
  }
  if (ALCHEMY_HISTORY.has(network)) try { return await alchemyLists(fetchFn, network, address, since); } catch (e) { if (/HTTP 401/.test((e as Error).message)) throw new Error(NEED_KEY("Base", "Alchemy")); if (network === "base" && /HTTP 403/.test((e as Error).message)) throw new ConnectorError(KEY_CLOSED("Base"), false); throw e; }
  throw explain(network, why);
}
function explain(network: string, why: Error): Error {
  if (network === "scroll" && Date.now() >= Date.parse("2027-01-06")) return new ConnectorError("Blockscout ne sert plus Scroll depuis le 6 janvier 2027 : historique arrêté à la dernière synchro réussie", false);
  return /HTTP 40[13]/.test(why.message) ? new ConnectorError(NEED_KEY(EVM_CHAINS[network]!.label, "Blockscout"), false) : why;
}

export type TokenHolding = { value: string; token: { address_hash: string; symbol?: string | null; name?: string | null; decimals?: string | null; icon_url?: string | null; type: string; exchange_rate?: string | null; reputation: string } };
/** Tokens détenus, quand Blockscout refuse. Les quantités Ethereum sont ensuite relues sur la blockchain. */
export async function fallbackHoldings(fetchFn: FetchFn, network: string, address: string, why: Error): Promise<TokenHolding[]> {
  if (network !== "ethereum") try { return await alchemyHoldings(fetchFn, network, address); } catch (e) { throw network === "base" ? e : explain(network, why); }
  try { return await routescanHoldings(fetchFn, address); } catch (e) { try { return await alchemyHoldings(fetchFn, network, address); } catch { throw e; } }
}
async function routescanHoldings(fetchFn: FetchFn, address: string): Promise<TokenHolding[]> {
  {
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
}
async function alchemyHoldings(fetchFn: FetchFn, network: string, address: string): Promise<TokenHolding[]> {
  if (!alchemyUrl(network)) throw new Error("réseau non couvert");
  {
    const held: { contractAddress: string; tokenBalance: string | null }[] = [];
    let pageKey: string | undefined;
    do {
      const r: { tokenBalances: typeof held; pageKey?: string } = await alchemy(fetchFn, network, "alchemy_getTokenBalances", [address, "erc20", ...(pageKey ? [{ pageKey }] : [])]);
      held.push(...r.tokenBalances.filter((b) => hex(b.tokenBalance) > 0n)); pageKey = r.pageKey;
    } while (pageKey);
    const metas = await each(held, 5, (b) => alchemyMeta(fetchFn, network, b.contractAddress.toLowerCase()));
    return held.flatMap((b, k) => { const m = metas[k]!; return m.decimals == null ? [] : [{ value: hex(b.tokenBalance).toString(), token: { address_hash: b.contractAddress, symbol: m.symbol, name: m.name, decimals: String(m.decimals), icon_url: m.logo, type: "ERC-20", reputation: rep(b.contractAddress, m.symbol, m.name) } }]; });
  }
}

/** Adresse déjà utilisée sur ce réseau ? null = impossible à dire (Blockscout refuse et pas de clé Alchemy). */
export async function usedOnChain(fetchFn: FetchFn, network: string, address: string): Promise<boolean | null> {
  try {
    const c = await fetchJson<{ transactions_count?: string; token_transfers_count?: string }>(fetchFn, [EVM_CHAINS[network]!.blockscout!], `/api/v2/addresses/${address}/counters`, { retries: 0, timeoutMs: 6000, noBreaker: true });
    return Number(c.transactions_count ?? 0) + Number(c.token_transfers_count ?? 0) > 0;
  } catch (e) { if (/HTTP 404/.test((e as Error).message)) return null; }
  // réseau dont l'historique ne se lirait pas avec cette clé : aucun wallet ajouté
  if (!ALCHEMY_HISTORY.has(network)) return null;
  try {
    for (const side of ["toAddress", "fromAddress"]) {
      const r = await alchemy<{ transfers: unknown[] }>(fetchFn, network, "alchemy_getAssetTransfers", [{ fromBlock: "0x0", toBlock: "latest", [side]: address, category: ["external", "erc20"], maxCount: "0x1" }]);
      if (r.transfers.length) return true;
    }
    return false;
  } catch { return null; }
}

/** NFT d'une adresse par Alchemy, quand l'explorateur refuse (Base sans offre payante…). */
export async function alchemyNfts(fetchFn: FetchFn, network: string, address: string, max: number, signal?: AbortSignal) {
  type N = { contract: { address: string; name?: string | null; symbol?: string | null }; tokenId: string; name?: string | null; image?: { cachedUrl?: string | null; originalUrl?: string | null } | null; raw?: { metadata?: { name?: unknown; image?: unknown } | null } | null };
  const out: N[] = [];
  for (let page = 0, key = ""; page < 6 && out.length < max; page++) {
    const r = await fetchJson<{ ownedNfts?: N[]; pageKey?: string }>(fetchFn, [alchemyUrl(network)!.replace(/\/v2$/, "/nft/v3")], `/getNFTsForOwner?owner=${address}&withMetadata=true&pageSize=100${key && "&pageKey=" + encodeURIComponent(key)}`, { retries: 1, timeoutMs: 12000, noBreaker: true, signal });
    if (!Array.isArray(r.ownedNfts)) throw new Error("Alchemy : réponse inattendue");
    out.push(...r.ownedNfts);
    if (!(key = r.pageKey ?? "")) break;
  }
  return out.slice(0, max);
}

/** Appel à un nœud : serveur public d'abord, ta clé Alchemy s'il ne répond pas. */
export async function evmRpc<T>(fetchFn: FetchFn, network: string, body: unknown, opts: { retries?: number; timeoutMs?: number } = {}): Promise<T> {
  const post: FetchFn = (url, init) => fetchFn(url, { ...init, method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), key = alchemyUrl(network);
  try { return await fetchJson<T>(post, EVM_CHAINS[network]!.rpc, "", opts); }
  catch (e) { if (!key) throw e; try { return await fetchJson<T>(post, [key], "", { ...opts, noBreaker: true }); } catch { throw e; } }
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
  const rpc = async (method: string, params: unknown[]) => (await evmRpc<{ result?: unknown }>(fetchFn, network, { jsonrpc: "2.0", id: 1, method, params }, { retries: 1, timeoutMs: 15000 })).result;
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
