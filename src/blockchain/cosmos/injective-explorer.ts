/**
 * INJECTIVE — historique complet par l'indexeur officiel (« explorer » d'Injective Labs).
 *
 * Les nœuds publics d'Injective gardent très peu d'historique (quelques semaines) et beaucoup
 * refusent la recherche de transactions. L'indexeur officiel, lui, garde tout depuis le lancement
 * du réseau (2021) et donne pour chaque transaction ses messages ET ses événements (montants
 * dépensés / reçus) — exactement ce que lit l'analyse Cosmos d'Orbit. On convertit donc chaque
 * transaction au format des nœuds (TxResponse) et le reste d'Orbit ne change pas.
 *
 * Pagination : du plus récent au plus ancien, 100 par page (« skip ») ; au-delà de la limite de
 * l'indexeur (5 000 par recherche), on repart sous le plus ancien bloc vu (« before »).
 */
import type { FetchFn } from "../common/connector";
import type { TxResponse } from "./tx-parser";

export const INJECTIVE_EXPLORERS = ["https://sentry.explorer.grpc-web.injective.network", "https://k8s.global.mainnet.explorer.grpc-web.injective.network"];
const PAGE = 100;
const SKIP_MAX = 5000;

interface ExplorerTx {
  block_number: number;
  block_timestamp?: string;
  block_unix_timestamp?: number;
  hash: string;
  code: number;
  memo?: string;
  gas_fee?: { amount?: { denom: string; amount: string }[]; payer?: string; granter?: string };
  messages?: { type: string; value?: Record<string, unknown> | string }[] | string;
  logs?: { msg_index?: string; events?: { type: string; attributes: { key: string; value?: string }[] }[] }[] | string;
}
interface ExplorerPage { paging?: { total?: number }; data?: ExplorerTx[] }

const parseMaybe = <T>(v: T | string | undefined): T | undefined => {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v) as T; } catch { return undefined; }
};

/** Une transaction de l'indexeur → format des nœuds Cosmos (/cosmos/tx/v1beta1/txs). */
export function explorerToTxResponse(t: ExplorerTx): TxResponse {
  const msgs = parseMaybe(t.messages) ?? [];
  const logs = parseMaybe(t.logs) ?? [];
  const when = t.block_unix_timestamp ? new Date(t.block_unix_timestamp) : new Date(String(t.block_timestamp ?? "").replace(" +0000 UTC", "Z").replace(" ", "T"));
  return {
    height: String(t.block_number),
    txhash: String(t.hash).replace(/^0x/i, "").toUpperCase(),
    code: Number(t.code) || 0,
    timestamp: isNaN(when.getTime()) ? new Date(0).toISOString() : when.toISOString().replace(/\.\d{3}Z$/, "Z"),
    tx: {
      body: {
        messages: msgs.map((m) => ({ "@type": m.type, ...((parseMaybe(m.value) ?? {}) as Record<string, unknown>) })),
        memo: t.memo ?? "",
      },
      auth_info: { fee: { amount: t.gas_fee?.amount ?? [], payer: t.gas_fee?.payer ?? "" } },
    },
    events: logs.flatMap((l) => (l.events ?? []).map((e) => ({ type: e.type, attributes: e.attributes.map((a) => ({ key: a.key, value: a.value ?? "" })) }))),
  };
}

async function getPage(fetchFn: FetchFn, path: string, signal?: AbortSignal): Promise<ExplorerPage> {
  let last: unknown;
  for (const host of INJECTIVE_EXPLORERS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const stop = () => ctl?.abort();
      signal?.addEventListener("abort", stop);
      const timer = setTimeout(stop, 25000);
      try {
        const r = await fetchFn(host + path, ctl ? { signal: ctl.signal } : undefined);
        if (r.status === 429 || r.status >= 500) { last = new Error(`indexeur Injective : HTTP ${r.status}`); await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1))); continue; }
        if (!r.ok) { last = new Error(`indexeur Injective : HTTP ${r.status}`); break; }
        const j = (await r.json().catch(() => null)) as ExplorerPage | null;
        // réponse qui n'a pas le format de l'indexeur (proxy, page d'erreur…) : erreur → lecture sur les nœuds
        if (!j || typeof j !== "object" || !Array.isArray(j.data) && !j.paging) { last = new Error("indexeur Injective : réponse inattendue"); break; }
        return { ...j, data: Array.isArray(j.data) ? j.data : [] };
      } catch (e) {
        if (signal?.aborted) throw e;
        last = e;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
      }
    }
  }
  throw last instanceof Error ? last : new Error("indexeur Injective injoignable");
}

/** Contrat ERC-20 de l'INJ sur Ethereum : un dépôt de ce contrat crédite des INJ natifs. */
const INJ_ERC20 = "0xe28b3b32b6c345a34ff64674606124dd5aceca30";

/**
 * Dépôts Ethereum → Injective (pont Peggy) : les jetons sont crédités en fin de bloc, une fois que
 * assez de validateurs ont voté (MsgDepositClaim) — AUCUNE transaction ne porte le crédit lui-même.
 * On reconstitue donc une réception par dépôt (event_nonce) : montant et jeton du vote, date et bloc
 * du dernier vote vu. Les votes eux-mêmes (transactions des validateurs) ne te coûtent rien : retirés.
 */
export function peggyDeposits(txs: TxResponse[], address: string): TxResponse[] {
  const deposits = new Map<string, TxResponse>();
  const out: TxResponse[] = [];
  for (const t of txs) {
    const claims = (t.tx?.body?.messages ?? []).filter((m) => /MsgDepositClaim$/.test(m["@type"]) && m.cosmos_receiver === address && t.code === 0);
    if (!claims.length) { out.push(t); continue; }
    for (const c of claims) {
      const nonce = String(c.event_nonce ?? "");
      const contract = String(c.token_contract ?? "");
      const denom = contract.toLowerCase() === INJ_ERC20 ? "inj" : `peggy${contract}`;
      const prev = deposits.get(nonce);
      if (prev && Number(prev.height) >= Number(t.height)) continue;
      deposits.set(nonce, {
        height: t.height,
        txhash: `PEGGY-DEPOT-${nonce}`,
        code: 0,
        timestamp: t.timestamp,
        tx: { body: { messages: [{ "@type": "/injective.peggy.v1.MsgDepositClaim", cosmos_receiver: address, ethereum_sender: c.ethereum_sender, token_contract: contract, amount: c.amount, event_nonce: nonce }], memo: "Dépôt depuis Ethereum (pont Peggy)" }, auth_info: { fee: { amount: [], payer: "" } } },
        events: [
          { type: "coin_received", attributes: [{ key: "receiver", value: address }, { key: "amount", value: `${c.amount}${denom}` }] },
          { type: "transfer", attributes: [{ key: "recipient", value: address }, { key: "sender", value: "peggy" }, { key: "amount", value: `${c.amount}${denom}` }] },
        ],
      });
    }
  }
  return [...out, ...deposits.values()].sort((a, b) => Number(a.height) - Number(b.height));
}

/**
 * Toutes les transactions de l'adresse plus récentes que le bloc `since` (0 : tout l'historique),
 * du plus ancien au plus récent.
 */
export async function readInjectiveHistory(fetchFn: FetchFn, address: string, since: number, opts: { signal?: AbortSignal; onProgress?: (m: string) => void } = {}): Promise<TxResponse[]> {
  const byHash = new Map<string, TxResponse>();
  let before: number | null = null;
  let skip = 0;
  for (let pages = 0; pages < 600; pages++) {
    const q = `limit=${PAGE}&skip=${skip}${before ? `&before=${before}` : ""}`;
    const page = await getPage(fetchFn, `/api/explorer/v1/accountTxs/${address}?${q}`, opts.signal);
    const data = page.data ?? [];
    let reachedSince = false;
    for (const t of data) {
      if (Number(t.block_number) <= since) { reachedSince = true; continue; }
      const r = explorerToTxResponse(t);
      byHash.set(r.txhash, r);
    }
    opts.onProgress?.(`Injective : ${byHash.size} transaction(s) lue(s) sur l'indexeur officiel…`);
    if (reachedSince || data.length < PAGE) break;
    skip += PAGE;
    if (skip >= SKIP_MAX) {
      // limite de l'indexeur : on repart du plus ancien bloc vu (inclus : les doublons sont écartés par hash)
      const oldest = Math.min(...data.map((t) => Number(t.block_number)));
      if (!(oldest > 0) || oldest + 1 === before) break;
      before = oldest + 1;
      skip = 0;
    }
  }
  return peggyDeposits([...byHash.values()].sort((a, b) => Number(a.height) - Number(b.height)), address);
}
