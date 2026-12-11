import type { FetchFn } from "./common/connector";
import { EVM_CHAIN_IDS, type SkipRoute } from "./skip";

/**
 * Squid (échanges Cosmos → EVM via Axelar), suivi SANS clé d'API, avec des données publiques :
 *  1. la transaction de départ (Hub…) donne le paquet IBC envoyé (séquence, canal, chaîne d'arrivée) ;
 *  2. sur la chaîne d'arrivée (Osmosis), la transaction qui reçoit ce paquet contient l'échange et
 *     le renvoi vers Axelar (un relayeur regroupe plusieurs utilisateurs : on prend le renvoi qui
 *     suit NOTRE paquet) ; son « payload » contient l'adresse de destination finale ;
 *  3. Axelarscan (public) donne l'exécution sur la chaîne EVM ;
 *  4. Blockscout dit ce que l'adresse de destination a réellement reçu (token ou ETH natif).
 * Résultat au même format qu'un trajet Skip : la suite du rapprochement est commune.
 */

type Ev = { type: string; attributes: { key: string; value: string }[] };
const attr = (e: Ev | undefined, k: string) => e?.attributes.find((a) => a.key === k)?.value;
const NETWORK_OF_AXELAR: Record<string, string> = { ethereum: "1", arbitrum: "42161", base: "8453" };
const BLOCKSCOUT: Record<string, string> = { ethereum: "https://eth.blockscout.com", arbitrum: "https://arbitrum.blockscout.com", base: "https://base.blockscout.com" };

async function getJson<T>(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<T | null> {
  // 15 s au plus : un serveur qui ne répond pas ne bloque jamais la synchro
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const r = await fetchFn(url, { ...(init ?? {}), signal: ctrl.signal } as never);
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

type TxMsg = { "@type"?: string; receiver?: string; memo?: string };
async function txFull(fetchFn: FetchFn, rest: string[], hash: string): Promise<{ events: Ev[]; msgs: TxMsg[] } | null> {
  for (const ep of rest.slice(0, 3)) {
    const j = await getJson<{ tx_response?: { events?: Ev[] }; tx?: { body?: { messages?: TxMsg[] } } }>(fetchFn, `${ep.replace(/\/$/, "")}/cosmos/tx/v1beta1/txs/${hash}`);
    if (j?.tx_response?.events) return { events: j.tx_response.events, msgs: j.tx?.body?.messages ?? [] };
  }
  return null;
}
async function txEvents(fetchFn: FetchFn, rest: string[], hash: string): Promise<Ev[] | null> {
  return (await txFull(fetchFn, rest, hash))?.events ?? null;
}
/** Contenu d'un paquet : JSON (packet_data) ou, selon la version d'IBC, hexadécimal (packet_data_hex). */
function packetData(e: Ev | undefined): Record<string, unknown> {
  try { const j = attr(e, "packet_data"); if (j) return JSON.parse(j); } catch { /* suite */ }
  try {
    const h = attr(e, "packet_data_hex");
    if (h) return JSON.parse(new TextDecoder().decode(Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)))));
  } catch { /* illisible */ }
  return {};
}

/** Adresses EVM (mots de 32 octets dont les 12 premiers sont nuls) contenues dans un payload ABI. */
export function payloadAddresses(bytes: number[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 32 <= bytes.length; i += 32) {
    const w = bytes.slice(i, i + 32);
    if (w.slice(0, 12).some((b) => b !== 0)) continue;
    const a = w.slice(12);
    if (a.filter((b) => b !== 0).length < 8) continue; // petit nombre, pas une adresse
    out.push("0x" + a.map((b) => b.toString(16).padStart(2, "0")).join(""));
  }
  return [...new Set(out)];
}

export async function squidRoute(fetchFn: FetchFn, srcRest: string[], restForPrefix: (prefix: string) => string[] | null, txHash: string, log: (m: string) => void = () => {}): Promise<SkipRoute | null> {
  // 1) paquet envoyé par la transaction de départ
  const full = await txFull(fetchFn, srcRest, txHash);
  const ev = full?.events;
  log(`départ : ${ev ? ev.length + " événements" : "illisible"} (${srcRest.slice(0, 3).join(", ")})`);
  const sp = ev?.find((e) => e.type === "send_packet");
  const seq = attr(sp, "packet_sequence"), dch = attr(sp, "packet_dst_channel");
  // destinataire et mémo : le message de transfert lui-même, sinon le contenu du paquet
  const msg = full?.msgs.find((m) => (m["@type"] ?? "").endsWith("MsgTransfer"));
  const pd = packetData(sp) as { receiver?: string; memo?: string };
  const pdata = { receiver: msg?.receiver ?? pd.receiver, memo: msg?.memo ?? pd.memo };
  log(`paquet : séquence ${seq} canal ${dch} destinataire ${pdata.receiver} squid=${/squid/i.test(pdata.memo ?? "")}`);
  if (!seq || !dch || !/squid/i.test(pdata.memo ?? "")) return null;
  const prefix = /^([a-z]+)1/.exec(pdata.receiver ?? "")?.[1];
  const rest = prefix ? restForPrefix(prefix) : null;
  if (!rest?.length) return null;
  // 2) réception du paquet sur la chaîne intermédiaire (Osmosis)
  let midHash: string | null = null;
  for (const ep of rest.slice(0, 3)) {
    for (const key of ["query", "events"]) {
      const q = `recv_packet.packet_sequence='${seq}' AND recv_packet.packet_dst_channel='${dch}'`;
      const j = await getJson<{ tx_responses?: { txhash: string }[] }>(fetchFn, `${ep.replace(/\/$/, "")}/cosmos/tx/v1beta1/txs?${key}=${encodeURIComponent(q)}&limit=1`);
      midHash = j?.tx_responses?.[0]?.txhash ?? null;
      if (midHash) break;
    }
    if (midHash) break;
  }
  log(`réception intermédiaire : ${midHash} (${rest.slice(0, 3).join(", ")})`);
  if (!midHash) return { receiveTxHashes: [], destChainId: null, destDenom: null, state: "pending", release: null };
  const mid = await txEvents(fetchFn, rest, midHash);
  if (!mid) return null;
  // notre paquet, puis le premier renvoi qui le suit (avant le paquet d'un autre utilisateur)
  const start = mid.findIndex((e) => e.type === "recv_packet" && attr(e, "packet_sequence") === seq);
  if (start < 0) return null;
  let fwd: Ev | undefined;
  for (let i = start + 1; i < mid.length; i++) {
    if (mid[i]!.type === "recv_packet") break;
    if (mid[i]!.type === "send_packet") { fwd = mid[i]; break; }
  }
  const fdata = packetData(fwd) as { amount?: string; memo?: string };
  let fmemo: { destination_chain?: string; payload?: number[]; fee?: { amount?: string } } = {};
  try { fmemo = JSON.parse(fdata.memo ?? "{}"); } catch { fmemo = {}; }
  const chainId = NETWORK_OF_AXELAR[(fmemo.destination_chain ?? "").toLowerCase()];
  const network = chainId ? EVM_CHAIN_IDS[chainId] : undefined;
  log(`renvoi : ${fdata.amount} vers ${fmemo.destination_chain}, adresses ${payloadAddresses(fmemo.payload ?? []).join(",")}`);
  if (!network || !fdata.amount) return null;
  // ni l'adresse nulle, ni l'adresse symbolique « ETH natif » (0xeeee…)
  const candidates = payloadAddresses(fmemo.payload ?? []).map((a) => a.toLowerCase()).filter((a) => !/^0x(0{40}|e{40})$/.test(a));
  const sent = BigInt(fdata.amount) - BigInt(fmemo.fee?.amount ?? "0");
  // 3) exécution sur la chaîne EVM (Axelarscan) : l'appel dont le montant est le nôtre
  const g = await getJson<{ data?: { status?: string; call?: { returnValues?: { amount?: string; destinationChain?: string } }; executed?: { transactionHash?: string } }[] }>(fetchFn, "https://api.axelarscan.io/gmp/searchGMP", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txHash: midHash }) });
  const gmp = (g?.data ?? []).find((d) => d.call?.returnValues?.amount === sent.toString()) ?? (g?.data ?? []).find((d) => (d.call?.returnValues?.destinationChain ?? "").toLowerCase() === (fmemo.destination_chain ?? "").toLowerCase() && g!.data!.length === 1);
  const exec = gmp?.executed?.transactionHash;
  const status = (gmp?.status ?? "").toLowerCase();
  if (!gmp || !exec) return { receiveTxHashes: [], destChainId: chainId!, destDenom: null, state: status.includes("error") ? "error" : "pending", release: null };
  const route: SkipRoute = { receiveTxHashes: [exec], destChainId: chainId!, destDenom: null, state: status.includes("error") ? "error" : "success", release: null };
  // 4) ce que l'adresse de destination a reçu : un token, sinon de l'ETH natif
  const base = BLOCKSCOUT[network]!;
  const tt = await getJson<{ items?: { from?: { hash?: string }; to?: { hash?: string }; token?: { address_hash?: string; address?: string; symbol?: string; decimals?: string }; total?: { value?: string; decimals?: string } }[] }>(fetchFn, `${base}/api/v2/transactions/${exec}/token-transfers`);
  const tok = (tt?.items ?? []).filter((i) => candidates.includes((i.to?.hash ?? "").toLowerCase())).pop();
  if (tok?.total?.value) {
    route.release = { chainId: chainId!, denom: tok.token?.address_hash ?? tok.token?.address ?? "", amount: tok.total.value };
    route.releaseTo = tok.to!.hash!; route.releaseNetwork = network;
    route.releaseDecimals = Number(tok.total.decimals ?? tok.token?.decimals ?? "") || null; route.releaseSymbol = tok.token?.symbol ?? null;
    return route;
  }
  const it = await getJson<{ items?: { to?: { hash?: string }; value?: string; success?: boolean }[] }>(fetchFn, `${base}/api/v2/transactions/${exec}/internal-transactions`);
  const eth = (it?.items ?? []).filter((i) => i.success !== false && candidates.includes((i.to?.hash ?? "").toLowerCase()) && BigInt(i.value ?? "0") > 0n).pop();
  if (eth) {
    route.release = { chainId: chainId!, denom: "native", amount: eth.value! };
    route.releaseTo = eth.to!.hash!; route.releaseNetwork = network; route.releaseDecimals = 18; route.releaseSymbol = "ETH";
  }
  return route;
}
