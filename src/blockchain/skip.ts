import { orRecord } from "../services/errors";
import type { FetchFn } from "./common/connector";
import { EVM_CHAINS } from "./evm/connector";
import { SOLANA_RPC } from "./solana/connector";

/**
 * Skip:Go — trajet d'un échange ou transfert entre chaînes, à partir de la
 * transaction de départ (API publique, gratuite : /v2/tx/status).
 * On en tire les transactions d'ARRIVÉE (hash) sur la chaîne de destination,
 * pour apparier exactement le départ et l'arrivée dans Orbit.
 * Une transaction ancienne ou passée par une autre interface peut être inconnue :
 * on demande d'abord à Skip de la suivre (/v2/tx/track), puis on relit son état.
 */
const API = "https://api.skip.build";
/** 15 s au plus par requête : un serveur muet ne bloque jamais la synchro. */
const timed = (fetchFn: FetchFn): FetchFn => (async (url: string, init?: RequestInit) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try { return await fetchFn(url, { ...(init ?? {}), signal: ctrl.signal } as never); } finally { clearTimeout(t); }
}) as FetchFn;

export interface SkipRoute {
  /** hashes des transactions d'arrivée (réception IBC, exécution Axelar, réception CCTP…) */
  receiveTxHashes: string[];
  destChainId: string | null;
  destDenom: string | null;
  /** issue du trajet : réussi, échoué (tokens rendus ailleurs, ex. USDC au lieu de stETH), ou en cours */
  state?: "success" | "error" | "pending";
  /** ce que tu as réellement reçu au bout du trajet (quantité en unités de base) */
  release?: { chainId: string; denom: string; amount: string } | null;
  /** EVM : adresse qui a reçu les tokens libérés, son réseau, et le token (lus sur Blockscout) */
  releaseTo?: string | null;
  releaseNetwork?: string | null;
  releaseDecimals?: number | null;
  releaseSymbol?: string | null;
}

/** Réseaux EVM suivis par Orbit, par identifiant de chaîne. */
export const EVM_CHAIN_IDS: Record<string, string> = Object.fromEntries(Object.entries(EVM_CHAINS).map(([net, c]) => [String(c.chainId), net]));

type Collected = { hashes: Set<string>; dest: { chain: string | null; denom: string | null }; release: { chainId: string; denom: string; amount: string } | null };
function collect(o: unknown, out: Collected) {
  if (!o || typeof o !== "object") return;
  if (Array.isArray(o)) { for (const x of o) collect(x, out); return; }
  const rec = o as Record<string, unknown>;
  for (const k of ["receive_tx", "execute_tx"]) {
    const t = rec[k] as { tx_hash?: string } | undefined;
    if (t?.tx_hash) out.hashes.add(t.tx_hash.toUpperCase().replace(/^0X/, "0x"));
  }
  const rel = rec.transfer_asset_release as { chain_id?: string; denom?: string; amount?: string; released?: boolean } | undefined;
  if (rel?.chain_id) {
    out.dest.chain = rel.chain_id; out.dest.denom = rel.denom ?? null;
    if (rel.released !== false && rel.denom && rel.amount) out.release = { chainId: rel.chain_id, denom: rel.denom, amount: rel.amount };
  }
  for (const v of Object.values(rec)) if (v && typeof v === "object") collect(v, out);
}

async function status(fetchFn: FetchFn, chainId: string, txHash: string): Promise<unknown | null> {
  const r = await fetchFn(`${API}/v2/tx/status?tx_hash=${encodeURIComponent(txHash)}&chain_id=${encodeURIComponent(chainId)}`);
  return r.ok ? r.json() : null;
}

export async function skipRoute(rawFetch: FetchFn, chainId: string, txHash: string): Promise<SkipRoute | null> {
  const fetchFn = timed(rawFetch);
  let s = await status(fetchFn, chainId, txHash).catch(orRecord("skip.ts:39", null));
  if (!s) {
    // inconnue de Skip : demander le suivi, puis relire
    await fetchFn(`${API}/v2/tx/track`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx_hash: txHash, chain_id: chainId }) } as never).catch(orRecord("skip.ts:42", null));
    s = await status(fetchFn, chainId, txHash).catch(orRecord("skip.ts:43", null));
  }
  if (!s) return null;
  const out: Collected = { hashes: new Set<string>(), dest: { chain: null, denom: null }, release: null };
  collect(s, out);
  const own = txHash.toUpperCase();
  const receiveTxHashes = [...out.hashes].filter((h) => h.toUpperCase() !== own);
  const st = String((s as { state?: string }).state ?? "");
  const state = st.includes("COMPLETED_SUCCESS") ? "success" : st.includes("COMPLETED_ERROR") || st.includes("ABANDONED") ? "error" : "pending";
  if (!receiveTxHashes.length && !out.release) return state === "pending" ? { receiveTxHashes: [], destChainId: null, destDenom: null, state, release: null } : null;
  const route: SkipRoute = { receiveTxHashes, destChainId: out.dest.chain, destDenom: out.dest.denom, state, release: out.release };
  // arrivée sur un réseau EVM : qui a reçu les tokens ? (dernier transfert de ce token dans les transactions d'arrivée)
  const network = out.release ? EVM_CHAIN_IDS[out.release.chainId] : undefined;
  if (out.release && network && /^0x[0-9a-fA-F]{40}$/.test(out.release.denom)) {
    const base = { ethereum: "https://eth.blockscout.com", arbitrum: "https://arbitrum.blockscout.com", base: "https://base.blockscout.com" }[network]!;
    for (const h of receiveTxHashes.filter((x) => x.startsWith("0x"))) {
      try {
        const r = await fetchFn(`${base}/api/v2/transactions/${h.toLowerCase()}/token-transfers`);
        if (!r.ok) continue;
        const items = ((await r.json()) as { items?: { from?: { hash?: string }; to?: { hash?: string }; token?: { address?: string; address_hash?: string; symbol?: string; decimals?: string }; total?: { value?: string; decimals?: string } }[] }).items ?? [];
        // jamais l'adresse nulle (tokens brûlés par un pont : CCTP, Axelar…)
        const hits = items.filter((i) => (i.token?.address_hash ?? i.token?.address ?? "").toLowerCase() === out.release!.denom.toLowerCase() && i.total?.value === out.release!.amount && !/^0x0{40}$/i.test(i.to?.hash ?? ""));
        // bout de la chaîne : le destinataire qui ne renvoie pas ces tokens plus loin dans la même transaction
        const senders = new Set(hits.map((i) => (i.from?.hash ?? "").toLowerCase()));
        const last = hits.find((i) => !senders.has((i.to?.hash ?? "").toLowerCase())) ?? hits[hits.length - 1];
        if (last?.to?.hash) {
          route.releaseTo = last.to.hash; route.releaseNetwork = network;
          route.releaseDecimals = Number(last.total?.decimals ?? last.token?.decimals ?? "") || null; route.releaseSymbol = last.token?.symbol ?? null;
          break;
        }
      } catch { /* destinataire facultatif */ }
    }
  }
  // arrivée sur Solana (ex. ATOM → SOL) : le compte dont ce token a augmenté de cette quantité
  if (out.release && /^sol/i.test(out.release.chainId) && !route.releaseTo) {
    const mint = out.release.denom;
    for (const h of receiveTxHashes.filter((x) => !x.startsWith("0x"))) {
      for (const url of SOLANA_RPC) {
        try {
          const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [h, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] }) } as never);
          if (!r.ok) continue;
          type B = { mint: string; owner?: string; uiTokenAmount?: { amount?: string; decimals?: number } };
          const m = ((await r.json()) as { result?: { meta?: { preTokenBalances?: B[]; postTokenBalances?: B[] } } }).result?.meta;
          if (!m) continue;
          const pre = new Map((m.preTokenBalances ?? []).filter((b) => b.mint === mint).map((b) => [b.owner ?? "", BigInt(b.uiTokenAmount?.amount ?? "0")]));
          const hit = (m.postTokenBalances ?? []).filter((b) => b.mint === mint && b.owner)
            .map((b) => ({ owner: b.owner!, gain: BigInt(b.uiTokenAmount?.amount ?? "0") - (pre.get(b.owner!) ?? 0n), dec: b.uiTokenAmount?.decimals ?? null }))
            .find((x) => x.gain > 0n && x.gain.toString() === out.release!.amount) ?? null;
          if (hit) { route.releaseTo = hit.owner; route.releaseNetwork = "solana"; route.releaseDecimals = hit.dec; }
          break;
        } catch { /* nœud suivant */ }
      }
      if (route.releaseTo) break;
    }
  }
  return route;
}
