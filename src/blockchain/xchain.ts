import type { FetchFn } from "./common/connector";
import { EVM_CHAINS } from "./evm/connector";
import type { SkipRoute } from "./skip";

/**
 * ÉCHANGES ET PONTS ENTRE CHAÎNES côté Ethereum / Solana (Cosmos : Skip et Squid) — suivis par les API publiques et gratuites des
 * protocoles, à partir du numéro de la transaction de départ. Formats vérifiés sur de vrais
 * échanges (scripts/diag-xchainprobe.mts). Chaque suivi rend ce qui est RÉELLEMENT arrivé :
 * réseau, adresse, token, quantité, transaction d'arrivée — au même format qu'un trajet Skip,
 * pour que la suite (rapprochement avec l'arrivée sur un de tes wallets) soit commune.
 *   LI.FI      agrégateur (Stargate, Across, Relay, Mayan, CCTP… quand l'échange passe par lui)
 *   Mayan      Solana ↔ EVM
 *   deBridge   EVM ↔ EVM, Solana
 *   Across     EVM ↔ EVM, Solana
 * Les protocoles sans API publique (Relay, NEAR Intents) passent par LI.FI quand c'est lui qui
 * a routé, sinon par le rapprochement de valeur entre tes wallets (départ puis arrivée).
 */

export type XRoute = SkipRoute & { protocol: string };

/** Réseau Orbit d'un identifiant de chaîne (EVM, ou identifiants propres aux protocoles). */
const BY_EVM_ID = new Map(Object.entries(EVM_CHAINS).map(([net, c]) => [String(c.chainId), net]));
const SOLANA_IDS = new Set(["1151111081099710", "7565164", "34268394551451", "solana"]);
export function networkOfChainId(id: string | number | null | undefined): string | null {
  const s = String(id ?? "");
  if (SOLANA_IDS.has(s)) return "solana";
  return BY_EVM_ID.get(s) ?? null;
}
/** Identifiants de chaîne Wormhole (Mayan). */
const WORMHOLE: Record<string, string> = { "1": "solana", "2": "ethereum", "4": "bsc", "5": "polygon", "6": "avalanche", "23": "arbitrum", "24": "optimism", "30": "base", "34": "scroll", "38": "linea", "44": "unichain" };

const ZERO = /^0x0{40}$/i, EEE = /^0xe{40}$/i;
const NATIVE_SOL = "So11111111111111111111111111111111111111112";
/** « natif » (ETH, SOL…) ou adresse du token. */
function denomOf(network: string, address: string | null | undefined): string {
  const a = (address ?? "").trim();
  if (!a || ZERO.test(a) || EEE.test(a) || (network === "solana" && (a === NATIVE_SOL || a === "11111111111111111111111111111111"))) return "native";
  return network === "solana" ? a : a.toLowerCase();
}

async function getJson<T>(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<{ status: number; body: T | null }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetchFn(url, { ...(init ?? {}), signal: ctrl.signal } as never);
    return { status: r.status, body: r.ok ? ((await r.json()) as T) : null };
  } catch { return { status: 0, body: null }; } finally { clearTimeout(timer); }
}

const route = (protocol: string, o: { state: SkipRoute["state"]; network: string | null; to?: string | null; denom?: string | null; amount?: string | null; decimals?: number | null; symbol?: string | null; rx?: string | null }): XRoute => ({
  protocol,
  receiveTxHashes: o.rx ? [o.rx] : [],
  destChainId: o.network ? String(EVM_CHAINS[o.network]?.chainId ?? o.network) : null,
  destDenom: o.denom ?? null,
  state: o.state,
  release: o.network && o.denom && o.amount ? { chainId: String(EVM_CHAINS[o.network]?.chainId ?? o.network), denom: o.denom, amount: o.amount } : null,
  releaseTo: o.to ?? null,
  releaseNetwork: o.network,
  releaseDecimals: o.decimals ?? null,
  releaseSymbol: o.symbol ?? null,
});

/** LI.FI : tout échange routé par LI.FI (Jumper, portefeuilles…), quel que soit le pont. */
export async function lifiRoute(fetchFn: FetchFn, fromChainId: string, txHash: string): Promise<XRoute | null> {
  type Tok = { address?: string; symbol?: string; decimals?: number; chainId?: number };
  const { body } = await getJson<{ status?: string; substatus?: string; toAddress?: string; receiving?: { txHash?: string; amount?: string; token?: Tok; chainId?: number } }>(fetchFn, `https://li.quest/v1/status?txHash=${txHash}&fromChain=${fromChainId}`);
  if (!body || !body.status || body.status === "NOT_FOUND" || body.status === "INVALID") return null;
  const rcv = body.receiving;
  const network = networkOfChainId(rcv?.chainId ?? rcv?.token?.chainId);
  if (body.status === "PENDING" || !rcv?.txHash) return route("LI.FI", { state: "pending", network });
  const refunded = body.substatus === "REFUNDED";
  return route("LI.FI", { state: body.status === "DONE" ? (refunded ? "error" : "success") : "error", network, to: body.toAddress ?? null, denom: network ? denomOf(network, rcv.token?.address) : null, amount: rcv.amount ?? null, decimals: rcv.token?.decimals ?? null, symbol: rcv.token?.symbol ?? null, rx: rcv.txHash });
}

/** Mayan (Solana ↔ EVM) : ce qui est arrivé, en unités du token (toAmount). */
export async function mayanRoute(fetchFn: FetchFn, txHash: string): Promise<XRoute | null> {
  const { body } = await getJson<{ clientStatus?: string; destChain?: string; destAddress?: string; toTokenAddress?: string; toTokenSymbol?: string; toAmount?: string | null; toAmount64?: string | null; fulfillTxHash?: string | null; redeemTxHash?: string | null }>(fetchFn, `https://explorer-api.mayan.finance/v3/swap/trx/${txHash}`);
  if (!body || !body.clientStatus) return null;
  const network = WORMHOLE[String(body.destChain ?? "")] ?? null;
  if (body.clientStatus === "INPROGRESS") return route("Mayan", { state: "pending", network });
  if (body.clientStatus === "REFUNDED") return route("Mayan", { state: "error", network });
  // quantité décimale (toAmount) : convertie en unités entières avec 18 décimales
  const dec = body.toAmount ? toRaw(body.toAmount, 18) : null;
  return route("Mayan", { state: "success", network, to: body.destAddress ?? null, denom: network ? denomOf(network, body.toTokenAddress) : null, amount: dec, decimals: dec ? 18 : null, symbol: body.toTokenSymbol ?? null, rx: body.fulfillTxHash ?? body.redeemTxHash ?? null });
}

/** deBridge (DLN) : l'ordre créé par la transaction, ce qu'il livre et à qui. */
export async function debridgeRoute(fetchFn: FetchFn, txHash: string): Promise<XRoute | null> {
  type V = { stringValue?: string; bigIntegerValue?: number };
  type Offer = { chainId?: V; tokenAddress?: V; amount?: V; finalAmount?: V; metadata?: { decimals?: number; symbol?: string }; decimals?: number; symbol?: string };
  const { body } = await getJson<{ status?: string; state?: string; takeOfferWithMetadata?: Offer; receiverDst?: V; fulfilledDstEventMetadata?: { transactionHash?: V | string } }>(fetchFn, `https://dln-api.debridge.finance/api/Orders/creationTxHash/${txHash}`);
  if (!body) return null;
  const st = String(body.status ?? body.state ?? "");
  const take = body.takeOfferWithMetadata;
  const network = networkOfChainId(take?.chainId?.stringValue ?? take?.chainId?.bigIntegerValue);
  if (!take) return null;
  const done = /Fulfilled|SentUnlock|ClaimedUnlock/i.test(st), cancelled = /Cancel/i.test(st);
  if (!done) return route("deBridge", { state: cancelled ? "error" : "pending", network });
  const rx = body.fulfilledDstEventMetadata?.transactionHash;
  return route("deBridge", { state: "success", network, to: body.receiverDst?.stringValue ?? null, denom: network ? denomOf(network, take.tokenAddress?.stringValue) : null, amount: take.finalAmount?.stringValue ?? take.amount?.stringValue ?? null, decimals: take.metadata?.decimals ?? take.decimals ?? null, symbol: take.metadata?.symbol ?? take.symbol ?? null, rx: typeof rx === "string" ? rx : rx?.stringValue ?? null });
}

/** Across : dépôt sur la chaîne de départ, livraison (fill) sur l'autre. */
export async function acrossRoute(fetchFn: FetchFn, fromChainId: string, txHash: string, depositor: string): Promise<XRoute | null> {
  const { body: st } = await getJson<{ status?: string; destinationChainId?: number; fillTx?: string | null; fillTxnRef?: string | null }>(fetchFn, `https://app.across.to/api/deposit/status?originChainId=${fromChainId}&depositTxHash=${txHash}`);
  if (!st || !st.status) return null;
  const network = networkOfChainId(st.destinationChainId);
  if (st.status === "pending") return route("Across", { state: "pending", network });
  if (st.status !== "filled") return route("Across", { state: "error", network });
  // détail du dépôt (token et quantité livrés, destinataire)
  const { body: list } = await getJson<{ depositTxHash?: string; recipient?: string; outputToken?: string; outputAmount?: string; swapOutputToken?: string | null; swapOutputTokenAmount?: string | null }[]>(fetchFn, `https://app.across.to/api/deposits?depositor=${depositor}&limit=100`);
  const d = (list ?? []).find((x) => (x.depositTxHash ?? "").toLowerCase() === txHash.toLowerCase());
  const token = d?.swapOutputToken ?? d?.outputToken, amount = d?.swapOutputTokenAmount ?? d?.outputAmount;
  const denom = network && token ? denomOf(network, token) : null;
  const decimals = denom === "native" ? 18 : network && denom ? await evmTokenDecimals(fetchFn, network, denom) : null;
  return route("Across", { state: "success", network, to: d?.recipient ?? null, denom, amount: amount ?? null, decimals, symbol: null, rx: st.fillTx ?? st.fillTxnRef ?? null });
}

/** Décimales d'un token EVM (appel decimals() sur le contrat), null si illisible. */
export async function evmTokenDecimals(fetchFn: FetchFn, network: string, token: string): Promise<number | null> {
  for (const url of EVM_CHAINS[network]?.rpc ?? []) {
    const { body } = await getJson<{ result?: string }>(fetchFn, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: token, data: "0x313ce567" }, "latest"] }) });
    if (body?.result && /^0x[0-9a-f]+$/i.test(body.result)) { const d = Number(BigInt(body.result)); if (d >= 0 && d <= 36) return d; }
  }
  return null;
}

/** Quantité décimale → unités entières (« 0.0029 », 18 → « 2900000000000000 »). */
function toRaw(v: string, decimals: number): string | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(v.trim());
  if (!m) return null;
  const frac = (m[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return (BigInt(m[1]!) * 10n ** BigInt(decimals) + BigInt(frac || "0")).toString();
}

/**
 * Suivi d'une sortie EVM ou Solana : chaque protocole est interrogé à tour de rôle, le premier
 * qui reconnaît la transaction donne le trajet. null : aucun ne la connaît (pas un échange
 * entre chaînes, ou un protocole sans API publique → rapprochement de valeur).
 */
export async function crossChainRoute(fetchFn: FetchFn, o: { network: string; txHash: string; from: string }): Promise<XRoute | null> {
  const chainId = o.network === "solana" ? "1151111081099710" : String(EVM_CHAINS[o.network]?.chainId ?? "");
  if (!chainId) return null;
  const tries: (() => Promise<XRoute | null>)[] = [
    () => lifiRoute(fetchFn, chainId, o.txHash),
    () => mayanRoute(fetchFn, o.txHash),
    () => debridgeRoute(fetchFn, o.txHash),
    ...(o.network !== "solana" ? [() => acrossRoute(fetchFn, chainId, o.txHash, o.from)] : []),
  ];
  // tous interrogés EN PARALLÈLE (10 s au plus chacun), le premier de la liste qui reconnaît la transaction l'emporte
  const res = await Promise.all(tries.map((t) => t().catch(() => null)));
  return res.find((r) => !!r) ?? null;
}
