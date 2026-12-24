import { fetchJson, type FetchFn } from "./common/connector";
import { alchemyNfts, alchemyUrl } from "./evm/sources";

/**
 * NFT détenus par une adresse, lus en lecture seule.
 *
 *  - Stargaze (CosmWasm) : on retrouve les collections reçues dans l'historique de
 *    l'adresse (événements « transfer_nft », « send_nft », « mint »), puis chaque
 *    collection dit elle-même, sur la blockchain, quels jetons l'adresse détient
 *    AUJOURD'HUI (requête CW721 « tokens »). Le prix payé est lu dans la transaction
 *    d'arrivée (STARS dépensés par l'adresse dans cette même transaction).
 *  - EVM (Ethereum, Base, Arbitrum) : l'indexeur public Blockscout, déjà utilisé pour
 *    les soldes (aucune clé).
 *
 * Aucune valeur n'est inventée : pas de « prix plancher » sans source fiable.
 */

export interface NftItem {
  chain: string; // stargaze, cosmoshub, ethereum, base, arbitrum
  collection: string; // adresse du contrat
  collectionName: string;
  tokenId: string;
  name: string;
  image: string | null;
  /** page publique de ce NFT (place de marché ou explorateur) */
  url: string;
  /** prix payé, si lu dans la transaction d'arrivée */
  paid?: { amount: string; symbol: string; at: string } | null;
  /** arrivé par mint (création) plutôt que par achat ou transfert */
  minted?: boolean;
  /** caractéristiques (traits) lues dans les métadonnées */
  traits?: { type: string; value: string }[];
  description?: string;
  /** NFT qui t'a appartenu et qui est maintenant déposé dans un contrat (mis en vente,
   *  staké dans un DAO…) : probablement toujours à toi, mais pas dans ton wallet */
  held?: { by: string; label: string };
  /** adresse d'origine de l'image (ipfs://…) : la page essaie plusieurs passerelles */
  imageUri?: string;
  /** fiche du NFT restée injoignable pendant la lecture : la page la relit à l'affichage */
  metaUri?: string;
  /** pourquoi la fiche du NFT n'a pas pu être lue (message du contrat) */
  metaError?: string;
}

/** Exécute `fn` sur chaque élément, `n` à la fois (lecture rapide sans saturer les serveurs). */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]!); }
  }));
  return out;
}

/** fetch avec délai maximal (un serveur lent ne bloque pas toute la lecture). */
async function fetchWithin(fetchFn: FetchFn, url: string, ms: number, init?: RequestInit, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  signal?.addEventListener("abort", () => ctrl.abort());
  try { return await fetchFn(url, { ...(init ?? {}), signal: ctrl.signal }); } finally { clearTimeout(t); }
}

/** Passerelles IPFS, essayées l'une après l'autre (une passerelle lente ou saturée n'efface plus l'image). */
const IPFS_GATEWAYS = ["https://ipfs-gw.stargaze-apis.com/ipfs/", "https://nftstorage.link/ipfs/", "https://ipfs.io/ipfs/", "https://dweb.link/ipfs/", "https://gateway.pinata.cloud/ipfs/"];

/** Toutes les adresses web possibles d'un fichier (une par passerelle IPFS, ou l'adresse telle quelle). */
export function ipfsCandidates(uri: string | null | undefined): string[] {
  if (!uri) return [];
  const first = ipfsToHttp(uri);
  if (!first) return [];
  if (uri.trim().startsWith("ar://")) return AR_GATEWAYS.map((_, i) => ipfsToHttp(uri, i)!);
  // adresse web d'une passerelle Arweave connue : les autres en secours
  const viaAr = /^https:\/\/(?:arweave\.net|ar-io\.net|permagate\.io)\/(.+)$/.exec(uri.trim());
  if (viaAr) return AR_GATEWAYS.map((g) => g + viaAr[1]);
  const isIpfs = uri.trim().startsWith("ipfs://") || /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})/.test(uri.trim());
  // adresse web d'une passerelle connue : les autres passerelles en secours
  const viaGw = /\/ipfs\/(.+)$/.exec(uri.trim());
  if (!isIpfs && viaGw && /^https?:\/\//.test(uri)) return [uri.trim(), ...IPFS_GATEWAYS.map((g) => g + viaGw[1]).filter((x) => x !== uri.trim())];
  return isIpfs ? IPFS_GATEWAYS.map((_, i) => ipfsToHttp(uri, i)!) : [first];
}

export interface NftMeta { name?: string; image?: string; description?: string; traits: { type: string; value: string }[] }
const readTraits = (a: unknown) => Array.isArray(a) ? a.map((t: { trait_type?: string; value?: unknown }) => ({ type: String(t?.trait_type ?? ""), value: String(t?.value ?? "") })).filter((t) => t.type || t.value) : [];

/** Fiche (métadonnées JSON) d'un NFT, essayée sur plusieurs passerelles. null si aucune ne répond. */
export async function fetchNftMeta(fetchFn: FetchFn, uri: string, signal?: AbortSignal, perTryMs = 7000): Promise<NftMeta | null> {
  for (const url of ipfsCandidates(uri).slice(0, 4)) {
    try {
      const res = await fetchWithin(fetchFn, url, perTryMs, undefined, signal);
      if (!res.ok) continue;
      // le lien de la fiche pointe directement vers l'image (pas de fiche JSON)
      if (/^(image|video)\//.test(res.headers.get("content-type") ?? "")) return { image: uri, traits: [] };
      const j = JSON.parse(await res.text()) as { name?: string; image?: string; image_url?: string; media?: string; description?: string; attributes?: unknown };
      return { name: j.name, image: j.image || j.image_url || j.media, description: j.description, traits: readTraits(j.attributes) };
    } catch { /* passerelle suivante */ }
  }
  return null;
}

/** ipfs://… → adresse web lisible par le navigateur */
/** Passerelles Arweave (stockage permanent des collections Stargaze récentes : ar://…). */
const AR_GATEWAYS = ["https://arweave.net/", "https://ar-io.net/", "https://permagate.io/"];

export function ipfsToHttp(uri: string | null | undefined, gateway = 0): string | null {
  if (!uri) return null;
  const u = uri.trim();
  if (u.startsWith("ar://")) return AR_GATEWAYS[gateway % AR_GATEWAYS.length] + u.slice(5);
  if (u.startsWith("ipfs://")) return IPFS_GATEWAYS[gateway % IPFS_GATEWAYS.length] + u.slice(7).replace(/^ipfs\//, "");
  if (/^https?:\/\//.test(u) || u.startsWith("data:")) return u;
  if (/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})/.test(u)) return IPFS_GATEWAYS[gateway % IPFS_GATEWAYS.length] + u;
  return null;
}

/** nœuds dans un ordre décalé selon `i` : beaucoup de requêtes réparties sur tous les nœuds publics (moins de refus « trop de requêtes ») */
const rot = (eps: string[], i: number) => eps.length < 2 ? eps : [...eps.slice(i % eps.length), ...eps.slice(0, i % eps.length)];

const b64 = (o: unknown) => btoa(JSON.stringify(o)); // requêtes en ASCII : btoa suffit (navigateur, Node ≥ 16)

interface Ev { type: string; attributes: { key: string; value: string }[] }
interface TxR { txhash: string; timestamp?: string; code?: number; events?: Ev[]; logs?: { events?: Ev[] }[] }

const attr = (e: Ev, k: string) => e.attributes.find((a) => a.key === k)?.value;

/** Collections reçues par l'adresse, d'après son historique (+ prix payé par transaction). */
async function stargazeReceived(fetchFn: FetchFn, endpoints: string[], address: string, signal?: AbortSignal, denom = "ustars") {
  const found = new Map<string, { contract: string; tokenId: string; tx: string; at: string; minted: boolean; paidU: bigint }>();
  const contracts = new Set<string>();
  /** NFT que l'adresse a touchés (reçus, mis en vente, stakés…) : à retrouver s'ils sont dans un contrat */
  const touched = new Set<string>();
  // recherches en parallèle, quelques pages au plus : l'historique ancien est de toute
  // façon effacé par les nœuds publics (l'indexeur Stargaze prend le relais)
  await Promise.all([`wasm.recipient='${address}'`, `wasm.owner='${address}'`, `wasm.sender='${address}'`, `wasm.seller='${address}'`, `message.sender='${address}'`].map(async (q) => {
    for (let page = 1; page <= (q.startsWith("message") ? 2 : 3); page++) {
      let res: { tx_responses?: TxR[] } | null = null;
      for (const param of ["query", "events"]) {
        try {
          res = await fetchJson<{ tx_responses?: TxR[] }>(fetchFn, endpoints.slice(0, 2), `/cosmos/tx/v1beta1/txs?${param}=${encodeURIComponent(q)}&order_by=ORDER_BY_DESC&page=${page}&limit=50`, { retries: 0, timeoutMs: 10000, signal });
          break;
        } catch { /* autre syntaxe, ou nœud sans recherche */ }
      }
      const txs = res?.tx_responses ?? [];
      for (const t of txs) {
        if (t.code) continue;
        const evs = [...(t.events ?? []), ...(t.logs ?? []).flatMap((l) => l.events ?? [])];
        // STARS dépensés par l'adresse dans cette transaction (achat)
        let paid = 0n;
        // frais de réseau payés par l'adresse : à retirer, ce n'est pas le prix du NFT
        for (const e of evs) {
          if (e.type !== "tx" || attr(e, "fee_payer") !== address) continue;
          const m = new RegExp(`^(\\d+)${denom}$`).exec(attr(e, "fee") ?? "");
          if (m) paid -= BigInt(m[1]!);
        }
        for (const e of evs) {
          if (e.type !== "coin_spent" || attr(e, "spender") !== address) continue;
          const m = new RegExp(`^(\\d+)${denom}$`).exec(attr(e, "amount") ?? "");
          if (m) paid += BigInt(m[1]!);
        }
        for (const e of evs) {
          if (e.type !== "wasm") continue;
          const action = attr(e, "action");
          const contract = attr(e, "_contract_address");
          const tokenId = attr(e, "token_id");
          if (!contract || !tokenId) continue;
          if (e.attributes.some((a) => a.value === address) || q.startsWith("message")) touched.add(`${contract}#${tokenId}`);
          const toMe = (action === "transfer_nft" || action === "send_nft") ? attr(e, "recipient") === address : action === "mint" ? attr(e, "owner") === address : false;
          if (!toMe) continue;
          contracts.add(contract);
          const key = `${contract}#${tokenId}`;
          if (!found.has(key)) found.set(key, { contract, tokenId, tx: t.txhash, at: t.timestamp ?? "", minted: action === "mint", paidU: paid });
        }
      }
      if (txs.length < 50) break;
    }
  }));
  return { contracts, found, touched };
}

/** Adresse de contrat (32 octets) plutôt que de compte (20 octets) : partie après « 1 » bien plus longue. */
const isContractAddr = (a: string) => a.length - a.lastIndexOf("1") - 1 > 50;

/**
 * Requête à un contrat. Essaie jusqu'à 3 nœuds ; une erreur garde le MESSAGE du contrat
 * (« unknown variant… », « out of gas »…) au lieu d'un simple « HTTP 500 », pour comprendre.
 */
async function smart<T>(fetchFn: FetchFn, endpoints: string[], contract: string, msg: unknown, signal?: AbortSignal): Promise<T> {
  const path = `/cosmwasm/wasm/v1/contract/${contract}/smart/${b64(msg)}`;
  let last = "aucun nœud";
  // 3 nœuds au plus ; avec un seul nœud, un second essai (serveur momentanément saturé)
  const tries = endpoints.length > 1 ? endpoints.slice(0, 3) : [...endpoints, ...endpoints];
  for (const base of tries) {
    try {
      const res = await fetchWithin(fetchFn, base.replace(/\/$/, "") + path, 8000, undefined, signal);
      if (res.ok) return ((await res.json()) as { data: T }).data;
      let why = `HTTP ${res.status}`;
      try {
        const t = await res.text();
        const m = (JSON.parse(t) as { message?: string }).message ?? t;
        if (m) why += ` : ${m.replace(/\s+/g, " ").replace(/^.*?(query wasm contract failed|Error parsing into type|unknown variant|out of gas|not found)/i, "$1").slice(0, 140)}`;
      } catch { /* corps illisible */ }
      last = why;
      if (res.status === 429) await new Promise((r) => setTimeout(r, 800));
    } catch (e) { last = (e as Error).message; }
  }
  throw new Error(last);
}

/**
 * Fiche d'un NFT : « nft_info », sinon « all_nft_info » (certaines versions de contrat
 * refusent l'une ou l'autre).
 */
async function nftInfo<T>(fetchFn: FetchFn, endpoints: string[], contract: string, tokenId: string, signal?: AbortSignal): Promise<T> {
  try { return await smart<T>(fetchFn, endpoints, contract, { nft_info: { token_id: tokenId } }, signal); }
  catch (e) {
    try { return (await smart<{ info: T }>(fetchFn, endpoints, contract, { all_nft_info: { token_id: tokenId } }, signal)).info; }
    catch { throw e; }
  }
}

/** NFT d'une adresse dans une collection : limite 100, sinon 30, sinon sans limite (selon la version du contrat). */
async function ownedTokens(fetchFn: FetchFn, endpoints: string[], contract: string, owner: string, signal?: AbortSignal): Promise<string[]> {
  let first: Error | null = null;
  for (const q of [{ tokens: { owner, limit: 100 } }, { tokens: { owner, limit: 30 } }, { tokens: { owner } }]) {
    try { return (await smart<{ tokens: string[] }>(fetchFn, endpoints, contract, q, signal)).tokens ?? []; }
    catch (e) { first ??= e as Error; if (!/^HTTP (4|5)\d\d : /.test((e as Error).message)) break; } // nœuds injoignables : inutile d'insister
  }
  throw first!;
}

const STARGAZE_GRAPHQL = "https://graphql.mainnet.stargaze-apis.com/graphql";

/**
 * Collections où l'adresse a des NFT, d'après l'indexeur de Stargaze (celui du site
 * stargaze.zone). Il voit aussi les NFT anciens, que les nœuds publics ont oubliés.
 * Sert seulement à TROUVER les collections : la détention est toujours vérifiée sur la
 * blockchain. Indisponible (accès, format) : liste vide, sans erreur.
 */
async function stargazeIndexed(fetchFn: FetchFn, address: string, signal?: AbortSignal): Promise<Set<string>> {
  const out = new Set<string>();
  const queries = [
    `query($o: String!) { tokens(ownerAddrOrName: $o, limit: 100) { tokens { tokenId collection { contractAddress } } } }`,
    `query($o: String!) { tokens(owner: $o, limit: 100) { tokens { tokenId collection { contractAddress } } } }`,
  ];
  for (const query of queries) {
    try {
      const res = await fetchWithin(fetchFn, STARGAZE_GRAPHQL, 8000, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables: { o: address } }) }, signal);
      if (!res.ok) continue;
      const j = (await res.json()) as { data?: { tokens?: { tokens?: { collection?: { contractAddress?: string } }[] } } };
      for (const t of j.data?.tokens?.tokens ?? []) if (t.collection?.contractAddress && t.collection.contractAddress.startsWith(address.slice(0, address.indexOf("1") + 1))) out.add(t.collection.contractAddress);
      if (j.data?.tokens) break;
    } catch { /* indexeur injoignable */ }
  }
  return out;
}

/**
 * Nom court d'une collection (celui des liens stargaze.zone/m/<nom>/<numéro>) → adresse de
 * son contrat, via l'indexeur Stargaze. null si l'indexeur ne répond pas ou ne connaît pas le nom.
 */
export async function resolveStargazeSlug(fetchFn: FetchFn, slug: string): Promise<string | null> {
  for (const query of [
    `query($a: String!) { collection(address: $a) { contractAddress } }`,
    `query($a: String!) { collection(slug: $a) { contractAddress } }`,
  ]) {
    try {
      const res = await fetchWithin(fetchFn, STARGAZE_GRAPHQL, 8000, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables: { a: slug } }) });
      if (!res.ok) continue;
      const j = (await res.json()) as { data?: { collection?: { contractAddress?: string } | null } };
      const a = j.data?.collection?.contractAddress;
      if (a && /^(stars|cosmos)1[0-9a-z]{38,}$/.test(a)) return a;
    } catch { /* indexeur injoignable */ }
  }
  return null;
}

/**
 * Mémoire du recensement des collections NFT d'une chaîne CosmWasm (Cosmos Hub) :
 * `codes` = programme (code id) → 1 s'il s'agit de collections NFT (CW721), 0 sinon ;
 * `contracts` = collections NFT connues ; `at` = date du dernier recensement complet.
 */
export interface Cw721Census { codes: Record<string, 0 | 1>; contracts: string[]; at: number }

interface PageResp { pagination?: { next_key?: string | null } | null }

async function listAll<T>(fetchFn: FetchFn, endpoints: string[], path: string, pick: (r: unknown) => T[], signal?: AbortSignal, maxPages = 20): Promise<T[]> {
  const out: T[] = [];
  let key: string | null | undefined = null;
  for (let page = 0; page < maxPages; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const r: PageResp = await fetchJson<PageResp>(fetchFn, endpoints, `${path}${sep}pagination.limit=1000${key ? `&pagination.key=${encodeURIComponent(key)}` : ""}`, { retries: 1, timeoutMs: 15000, signal });
    out.push(...pick(r));
    key = r.pagination?.next_key;
    if (!key) break;
  }
  return out;
}

/**
 * Recense TOUTES les collections NFT (CW721) d'une chaîne CosmWasm, sans indexeur :
 * liste des programmes déployés → un contrat de chaque programme est interrogé
 * (« num_tokens » ne répond que pour une collection NFT) → tous les contrats des
 * programmes NFT. Les programmes déjà classés ne sont pas réinterrogés (`prev`).
 * C'est ce qui permet de trouver les NFT Stargaze migrés sur le Cosmos Hub, même
 * ceux distribués d'office (aucune trace dans l'historique de l'adresse).
 */
export async function censusCw721(fetchFn: FetchFn, endpoints: string[], prev: Cw721Census | null, signal?: AbortSignal,
  opts: { onProgress?: (done: number, total: number) => void; budgetMs?: number } = {}): Promise<Cw721Census & { partial?: boolean }> {
  const codes = { ...(prev?.codes ?? {}) };
  const ids = await listAll<string>(fetchFn, endpoints, "/cosmwasm/wasm/v1/code", (r) => ((r as { code_infos?: { code_id: string }[] }).code_infos ?? []).map((c) => String(c.code_id)), signal);
  const todo = ids.filter((id) => codes[id] === undefined);
  // temps limité : les programmes non classés le seront à la lecture suivante (rien n'est perdu)
  const stopAt = Date.now() + (opts.budgetMs ?? 120000);
  let k = 0, done = 0, partial = false;
  opts.onProgress?.(0, todo.length);
  await pool(todo, 8, async (id) => {
    if (Date.now() > stopAt) { partial = true; return; }
    const eps = rot(endpoints, k++);
    try {
      const list = (await fetchJson<{ contracts?: string[] }>(fetchFn, eps, `/cosmwasm/wasm/v1/code/${id}/contracts?pagination.limit=3`, { retries: 1, timeoutMs: 10000, signal })).contracts ?? [];
      if (list.length) {
        let nft: 0 | 1 = 0;
        for (const c of list.slice(0, 2)) {
          try {
            const r = await fetchJson<{ data?: { count?: number | string } }>(fetchFn, eps.slice(0, 2), `/cosmwasm/wasm/v1/contract/${c}/smart/${b64({ num_tokens: {} })}`, { retries: 0, timeoutMs: 8000, signal });
            if (r.data && r.data.count !== undefined) { nft = 1; break; }
          } catch { /* pas une collection NFT (ou contrat en panne : on essaie le suivant) */ }
        }
        codes[id] = nft;
      } // programme sans contrat : reclassé au prochain recensement
    } catch { /* nœud en difficulté : programme reclassé au prochain recensement */ }
    if (++done % 10 === 0 || done === todo.length) opts.onProgress?.(done, todo.length);
  });
  const contracts = new Set<string>();
  let n = 0;
  await pool(ids.filter((id) => codes[id] === 1), 6, async (id) => {
    try {
      const list = await listAll<string>(fetchFn, rot(endpoints, n++), `/cosmwasm/wasm/v1/code/${id}/contracts`, (r) => (r as { contracts?: string[] }).contracts ?? [], signal);
      for (const c of list) contracts.add(c);
    } catch { for (const c of prev?.contracts ?? []) contracts.add(c); }
  });
  return { codes, contracts: [...contracts], at: Date.now(), ...(partial ? { partial: true } : {}) };
}

/** Ce que la lecture Stargaze a trouvé, pour l'expliquer à l'utilisateur. */
export interface StargazeReadInfo { fromHistory: number; fromIndexer: number; fromManual: number; checked: number; fromCensus?: number; retried?: number; failed?: number; held?: number }

/**
 * NFT détenus aujourd'hui par l'adresse sur une chaîne CosmWasm : Stargaze (ancienne
 * chaîne) ou Cosmos Hub (où Stargaze a migré ses collections en 2026).
 * `extraCollections` : collections ajoutées à la main (seules celles de cette chaîne servent).
 */
export async function readStargazeNfts(fetchFn: FetchFn, allEndpoints: string[], address: string, opts: {
  maxTokens?: number; signal?: AbortSignal; extraCollections?: string[]; info?: StargazeReadInfo;
  /** réseau Orbit (stargaze, cosmoshub, osmosis, juno, neutron…) */
  chain?: string;
  /** jeton de la chaîne, pour le prix payé (par défaut STARS) */
  denom?: string; symbol?: string; exponent?: number;
  /** interroger aussi l'indexeur Stargaze (Stargaze et Cosmos Hub seulement) */
  indexer?: boolean;
  /** page d'explorateur d'une adresse (…/address/) : lien des NFT hors Stargaze */
  explorer?: string | null;
  /** collections NFT recensées sur la chaîne (censusCw721) : toutes vérifiées */
  census?: string[];
  /** appelé après chaque collection vérifiée (progression) */
  onChecked?: () => void;
  /** appelé dès qu'une collection a donné ses NFT (affichage au fil de l'eau) */
  onItems?: (items: NftItem[]) => void;
  /** collection restée sans réponse après deux essais */
  onFailed?: (contract: string, why: string) => void } = {}): Promise<NftItem[]> {
  const chain = opts.chain ?? "stargaze";
  const isStargaze = chain === "stargaze" || chain === "cosmoshub";
  const denom = opts.denom ?? (chain === "cosmoshub" ? "uatom" : "ustars");
  const symbol = opts.symbol ?? (chain === "cosmoshub" ? "ATOM" : "STARS");
  const unit = 10 ** (opts.exponent ?? 6);
  const prefix = address.slice(0, address.lastIndexOf("1"));
  const useIndexer = opts.indexer ?? isStargaze;
  const [hist, indexed] = await Promise.all([stargazeReceived(fetchFn, allEndpoints, address, opts.signal, denom), useIndexer ? stargazeIndexed(fetchFn, address, opts.signal) : Promise.resolve(new Set<string>())]);
  const { found, touched } = hist;
  const manual = (opts.extraCollections ?? []).filter((c) => new RegExp(`^${prefix}1[0-9a-z]{38,}$`).test(c));
  const census = (opts.census ?? []).filter((c) => c.startsWith(prefix + "1"));
  const contracts = new Set([...hist.contracts, ...indexed, ...manual, ...census]);
  if (opts.info) Object.assign(opts.info, { fromHistory: hist.contracts.size, fromIndexer: indexed.size, fromManual: manual.length, fromCensus: census.length, checked: contracts.size });
  const max = opts.maxTokens ?? 120;
  // collections en parallèle (4 à la fois), puis jetons en parallèle (8 à la fois)
  const list = [...contracts];
  const failed: string[] = [];
  // collections connues comme NFT (recensées, ajoutées à la main) : une absence de réponse est une panne, pas un « non »
  const mustAnswer = new Set([...census, ...manual]);
  const names = new Map<string, Promise<string>>();
  const nameOf = (contract: string, endpoints: string[]) => {
    if (!names.has(contract)) names.set(contract, smart<{ name?: string }>(fetchFn, endpoints, contract, { contract_info: {} }, opts.signal).then((r) => r.name || contract.slice(0, 12) + "…", () => contract.slice(0, 12) + "…"));
    return names.get(contract)!;
  };
  const describe = async (contract: string, endpoints: string[], tokenId: string, collectionName: string, held?: NftItem["held"]): Promise<NftItem> => {
    let name = `${collectionName} #${tokenId}`, image: string | null = null, description: string | undefined;
    let imageUri: string | undefined, metaUri: string | undefined, metaError: string | undefined;
    let traits: { type: string; value: string }[] = [];
    try {
      const info = await nftInfo<{ token_uri?: string | null; extension?: { image?: string; name?: string; description?: string; attributes?: unknown } | null }>(fetchFn, endpoints, contract, tokenId, opts.signal);
      if (info.extension?.image) { image = ipfsToHttp(info.extension.image); imageUri = info.extension.image; }
      if (info.extension?.name) name = info.extension.name;
      if (info.extension?.description) description = info.extension.description;
      traits = readTraits(info.extension?.attributes);
      if (info.token_uri && (!image || !traits.length)) {
        const j = await fetchNftMeta(fetchFn, info.token_uri, opts.signal, 6000);
        if (j) {
          if (j.name) name = j.name;
          if (!image && j.image) { image = ipfsToHttp(j.image); imageUri = j.image; }
          if (j.description && !description) description = j.description;
          if (!traits.length) traits = j.traits;
        } else if (!image) metaUri = info.token_uri; // fiche injoignable : la page la relira à l'affichage
      }
    } catch (e) { metaError = (e as Error).message; }
    const f = found.get(`${contract}#${tokenId}`);
    return {
      chain, collection: contract, collectionName, tokenId, name, image,
      url: isStargaze || !opts.explorer ? `https://www.stargaze.zone/m/${contract}/${encodeURIComponent(tokenId)}` : `${opts.explorer}${contract}`,
      minted: f?.minted,
      paid: f && Number(f.paidU) / unit > 0.01 ? { amount: (Number(f.paidU) / unit).toString(), symbol, at: f.at } : null,
      ...(traits.length ? { traits: traits.slice(0, 30) } : {}),
      ...(description ? { description: description.slice(0, 600) } : {}),
      ...(held ? { held } : {}),
      ...(imageUri ? { imageUri } : {}),
      ...(metaUri ? { metaUri } : {}),
      ...(metaError ? { metaError } : {}),
    };
  };
  let failedFinal = 0;
  const check = async (contract: string, i: number, retry: boolean): Promise<NftItem[]> => {
    const endpoints = rot(allEndpoints, i + (retry ? 1 : 0));
    let owned: string[] = [];
    try { owned = await ownedTokens(fetchFn, endpoints, contract, address, opts.signal); opts.onChecked?.(); }
    catch (e) {
      // collection recensée qui ne répond pas (serveur saturé…) : réessayée, puis signalée — jamais comptée « vérifiée » en silence
      if (mustAnswer.has(contract)) { if (!retry) failed.push(contract); else { failedFinal++; opts.onFailed?.(contract, (e as Error).message); } }
      return [];
    }
    if (!owned.length) return [];
    const collectionName = await nameOf(contract, endpoints);
    const items = await pool(owned.slice(0, max), 8, (tokenId) => describe(contract, endpoints, tokenId, collectionName));
    opts.onItems?.(items);
    return items;
  };
  const perCollection = await pool(list.map((c, i) => [c, i] as const), census.length > 50 ? 8 : 4, ([contract, i]) => check(contract, i, false));
  // deuxième passage, plus doux, pour les collections qui n'ont pas répondu
  if (failed.length) {
    if (opts.info) opts.info.retried = failed.length;
    await new Promise((r) => setTimeout(r, 1500));
    perCollection.push(...await pool(failed.map((c, i) => [c, i] as const), 3, ([contract, i]) => check(contract, i, true)));
    if (opts.info) opts.info.failed = failedFinal;
  }
  // NFT que tu as eus et qui sont maintenant dans un contrat (vente, staking DAO…)
  const ownedKeys = new Set(perCollection.flat().map((n) => `${n.collection}#${n.tokenId}`));
  const lost = [...touched].filter((k) => !ownedKeys.has(k)).slice(0, 60);
  const labels = new Map<string, Promise<string>>();
  const labelOf = (addr: string) => {
    if (!labels.has(addr)) labels.set(addr, fetchJson<{ contract_info?: { label?: string } }>(fetchFn, allEndpoints, `/cosmwasm/wasm/v1/contract/${addr}`, { retries: 1, timeoutMs: 8000, signal: opts.signal }).then((r) => r.contract_info?.label || "contrat", () => "contrat"));
    return labels.get(addr)!;
  };
  const heldItems = (await pool(lost, 6, async (k): Promise<NftItem | null> => {
    const [contract, tokenId] = k.split("#") as [string, string];
    try {
      const o = await smart<{ owner?: string }>(fetchFn, allEndpoints, contract, { owner_of: { token_id: tokenId } }, opts.signal);
      if (!o.owner || o.owner === address || !isContractAddr(o.owner)) return null; // vendu ou donné à quelqu'un
      const item = await describe(contract, allEndpoints, tokenId, await nameOf(contract, allEndpoints), { by: o.owner, label: await labelOf(o.owner) });
      opts.onItems?.([item]);
      return item;
    } catch { return null; } // NFT brûlé, ou contrat injoignable
  })).filter((x): x is NftItem => !!x);
  if (opts.info) opts.info.held = heldItems.length;
  const out = [...perCollection.flat(), ...heldItems].slice(0, max);
  return out;
}

interface BsCollection {
  token: { address_hash?: string; address?: string; name?: string | null; symbol?: string | null; type?: string };
  token_instances: { id: string; image_url?: string | null; metadata?: { name?: string; image?: string } | null }[];
}

/** NFT d'une adresse EVM, via Blockscout (Ethereum, Base, Arbitrum). */
const OPENSEA: Record<string, string> = { ethereum: "ethereum", base: "base", arbitrum: "arbitrum" };

/** Explorateur d'abord ; s'il refuse, ta clé Alchemy (sans clé : l'erreur d'origine reste). */
export async function readEvmNfts(fetchFn: FetchFn, blockscout: string, chain: string, address: string, opts: { maxTokens?: number; signal?: AbortSignal } = {}): Promise<NftItem[]> {
  try { return await blockscoutNfts(fetchFn, blockscout, chain, address, opts); } catch (why) {
    if (opts.signal?.aborted || !alchemyUrl(chain)) throw why;
    const got = await alchemyNfts(fetchFn, chain, address, opts.maxTokens ?? 120, opts.signal).catch(() => { throw why; });
    return got.map((t) => {
      const contract = t.contract.address.toLowerCase(), collectionName = t.contract.name || t.contract.symbol || contract.slice(0, 10) + "…", m = t.raw?.metadata;
      const text = (x: unknown) => (typeof x === "string" && x ? x : null);
      return {
        chain, collection: contract, collectionName, tokenId: String(t.tokenId),
        name: t.name || text(m?.name) || `${collectionName} #${t.tokenId}`,
        image: ipfsToHttp(t.image?.cachedUrl) ?? ipfsToHttp(t.image?.originalUrl) ?? ipfsToHttp(text(m?.image)),
        url: nftUrl(blockscout, chain, contract, String(t.tokenId)), paid: null,
      };
    });
  }
}
const nftUrl = (blockscout: string, chain: string, contract: string, id: string) => (OPENSEA[chain] ? `https://opensea.io/assets/${OPENSEA[chain]}/${contract}/${encodeURIComponent(id)}` : `${blockscout}/token/${contract}/instance/${encodeURIComponent(id)}`);
async function blockscoutNfts(fetchFn: FetchFn, blockscout: string, chain: string, address: string, opts: { maxTokens?: number; signal?: AbortSignal } = {}): Promise<NftItem[]> {
  const out: NftItem[] = [];
  const max = opts.maxTokens ?? 120;
  let params = "";
  for (let page = 0; page < 6 && out.length < max; page++) {
    const r = await fetchJson<{ items?: BsCollection[]; next_page_params?: Record<string, string | number> | null }>(fetchFn, [blockscout], `/api/v2/addresses/${address}/nft/collections?type=ERC-721,ERC-1155${params}`, { retries: 0, timeoutMs: 10000, signal: opts.signal });
    for (const c of r.items ?? []) {
      const contract = (c.token.address_hash ?? c.token.address ?? "").toLowerCase();
      const collectionName = c.token.name || c.token.symbol || contract.slice(0, 10) + "…";
      for (const t of c.token_instances ?? []) {
        if (out.length >= max) break;
        out.push({
          chain, collection: contract, collectionName, tokenId: String(t.id),
          name: t.metadata?.name || `${collectionName} #${t.id}`,
          image: ipfsToHttp(t.image_url) ?? ipfsToHttp(t.metadata?.image),
          // place de marché où le voir (OpenSea), sinon l'explorateur
          url: nftUrl(blockscout, chain, contract, String(t.id)),
          paid: null,
        });
      }
    }
    if (!r.next_page_params) break;
    params = "&" + Object.entries(r.next_page_params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
  }
  return out;
}
