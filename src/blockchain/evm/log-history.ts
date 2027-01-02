import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { ConnectorError, pause, type FetchFn, type SyncContext } from "../common/connector";
import { knownToken, tokenAssetId } from "./connector";
import { emitEvmTransactions, type TxGroups } from "./history";

/**
 * HISTORIQUE EVM SANS INDEXEUR (Arc) : reconstruit à partir des journaux d'événements du RPC public.
 *
 * eth_getLogs « Transfer » où l'adresse est l'expéditeur, puis le destinataire, par tranches de
 * 10 000 blocs (limite du RPC d'Arc, ≈ 1 h 25 de chaîne). Les nouveaux blocs d'abord, puis le
 * passé, du plus récent au plus ancien, dans le temps accordé : la lecture reprend où elle s'était
 * arrêtée à la synchro suivante (`deepFrom`), jusqu'à l'ouverture publique du réseau.
 *
 * Arc : l'USDC est le jeton natif (18 décimales) ET un ERC-20 (0x3600…, 6 décimales). Chaque
 * mouvement d'USDC est journalisé par l'émetteur système 0xfff…fffe (18 décimales), et en double
 * par le contrat ERC-20 quand il passe par lui : seul l'émetteur système est compté.
 * Les frais ne sont connus que des transactions envoyées par l'adresse elle-même (reçu de la
 * transaction) ; une transaction payée par un relais (compte intelligent) n'en a pas.
 */

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ARC_EMITTER = "0xfffffffffffffffffffffffffffffffffffffffe";
const ARC_USDC = "0x3600000000000000000000000000000000000000";
const WINDOW = 10_000;
/** durée moyenne d'un bloc d'Arc (s), pour situer la lecture dans le temps (affichage seulement) */
const BLOCK_S = 0.51;

interface Log { address: string; topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string }
type Token = { assetId: string; symbol: string; name: string; decimals: number; contract: string };

const hex = (n: number) => "0x" + n.toString(16);
const lc = (s?: string | null) => (s ?? "").toLowerCase();
const topicOf = (a: string) => "0x" + lc(a).replace(/^0x/, "").padStart(64, "0");
const addrOf = (t: string) => "0x" + lc(t).slice(26);

/** Appel JSON-RPC ; « trop de requêtes » (fréquent sur le RPC public) → nouvel essai après une attente. */
export async function rpcCall<T>(fetchFn: FetchFn, urls: readonly string[], method: string, params: unknown[], signal?: AbortSignal): Promise<T> {
  let last = "";
  for (let i = 0; i < 7; i++) {
    if (signal?.aborted) throw new ConnectorError("Synchronisation annulée", false);
    const url = urls[i % urls.length]!;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    const stop = () => ctrl.abort();
    signal?.addEventListener("abort", stop);
    try {
      const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctrl.signal });
      const j = (await r.json().catch(() => ({}))) as { result?: T; error?: { code?: number; message?: string } };
      if (j.error?.code === -32005 || r.status === 429) { last = "trop de requêtes"; await pause(300 * 2 ** Math.min(i, 4)); continue; }
      if (j.error) throw new ConnectorError(`${method} : ${j.error.message ?? j.error.code}`, false);
      if (!r.ok) { last = `HTTP ${r.status}`; await pause(500); continue; }
      return j.result as T;
    } catch (e) {
      if (e instanceof ConnectorError) throw e;
      if (signal?.aborted) throw new ConnectorError("Synchronisation annulée", false);
      last = (e as Error).message || "injoignable";
      await pause(500);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
  }
  throw new ConnectorError(`${method} : ${last}`, true);
}

/** Un serveur public et son rythme : espacé après un refus, resserré tant qu'il répond. */
interface Pace { url: string; gap: number }
type Span = [number, number];
/** Tranches demandées d'un coup : assez pour occuper tous les serveurs, assez peu pour s'arrêter à l'heure. */
const BATCH = 24;

/**
 * Journaux de plusieurs tranches, répartis entre les serveurs publics, chacun à son rythme (ils rendent les mêmes journaux ;
 * ensemble ils lisent une dizaine de fois plus vite qu'un seul). Une tranche refusée par tous est coupée en deux (trop de
 * journaux), puis rendue dans `failed` : jamais prise pour vide.
 */
async function readSpans(fetchFn: FetchFn, paces: readonly Pace[], me: string, spans: readonly Span[], stopAt: number, signal?: AbortSignal): Promise<{ logs: Log[]; failed: Span[] }> {
  const logs: Log[] = [], failed: Span[] = [];
  type Job = { span: Span; side: 0 | 1; refused: Set<string>; busy: number; state: { got: Log[]; left: number; dead: boolean } };
  const queue: Job[] = [];
  const add = (span: Span) => { const state = { got: [], left: 2, dead: false }; for (const side of [0, 1] as const) queue.push({ span, side, refused: new Set(), busy: 0, state }); };
  spans.forEach(add);
  let open = spans.length;
  const close = (j: Job, again: boolean) => {
    if (j.state.dead) return;
    j.state.dead = true; open--;
    const [lo, hi] = j.span;
    if (again && hi - lo > 200) { const mid = (lo + hi) >> 1; open += 2; add([lo, mid]); add([mid + 1, hi]); } else failed.push(j.span);
  };
  const ask = async (url: string, j: Job): Promise<Log[] | "busy" | "refused"> => {
    const ctrl = new AbortController(), stop = () => ctrl.abort(), timer = setTimeout(stop, 20_000);
    signal?.addEventListener("abort", stop);
    try {
      const params = [{ fromBlock: hex(j.span[0]), toBlock: hex(j.span[1]), topics: j.side ? [TRANSFER, null, topicOf(me)] : [TRANSFER, topicOf(me)] }];
      const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getLogs", params }), signal: ctrl.signal });
      const body = (await r.json().catch(() => ({}))) as { result?: Log[]; error?: { code?: number; message?: string } };
      if (Array.isArray(body.result)) return body.result;
      return r.status === 429 || r.status >= 500 || !body.error || body.error.code === -32005 || /rate limit|too many/i.test(body.error.message ?? "") ? "busy" : "refused";
    } catch { return "busy"; } finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); }
  };
  await Promise.all(paces.map(async (pace) => {
    while (open > 0) {
      if (signal?.aborted) return;
      if (Date.now() > stopAt) { for (const j of queue.splice(0)) close(j, false); return; }
      const k = queue.findIndex((j) => !j.refused.has(pace.url)), j = k < 0 ? null : queue.splice(k, 1)[0]!;
      if (!j) { await pause(25); continue; }
      if (j.state.dead) continue;
      const got = await ask(pace.url, j);
      if (Array.isArray(got)) {
        pace.gap = Math.max(40, pace.gap * 0.93); j.state.got.push(...got);
        if (--j.state.left === 0 && !j.state.dead) { j.state.dead = true; open--; logs.push(...j.state.got); }
      } else if (got === "refused") {
        j.refused.add(pace.url); if (j.refused.size >= paces.length) close(j, true); else queue.unshift(j);
      } else {
        pace.gap = Math.min(2500, pace.gap * 1.8); if (++j.busy >= 12) close(j, false); else queue.unshift(j);
      }
      if (open > 0) await pause(pace.gap);
    }
  }));
  if (signal?.aborted) throw new ConnectorError("Synchronisation annulée", false);
  return { logs, failed };
}

export async function readLogHistory(
  fetchFn: FetchFn,
  rpc: readonly string[],
  network: string,
  logsFrom: number,
  ctx: SyncContext,
): Promise<{ transactions: Transaction[]; cursor: string; tokens: Token[]; deepFrom: number | null; gaps: [number, number][] }> {
  const me = lc(ctx.address);
  const call = <T>(m: string, p: unknown[]) => rpcCall<T>(fetchFn, rpc, m, p, ctx.signal);
  const head = await call<{ number: string; timestamp: string }>("eth_getBlockByNumber", ["latest", false]);
  const latest = parseInt(head.number, 16);
  const headTs = parseInt(head.timestamp, 16);
  const deadline = Date.now() + (ctx.deepBudgetMs ?? 90_000);
  const when = (b: number) => new Date((headTs - (latest - b) * BLOCK_S) * 1000).toLocaleDateString("fr-FR");

  const logs: Log[] = [];
  const gaps: [number, number][] = [];
  const paces: Pace[] = [...new Set(rpc)].map((url) => ({ url, gap: 60 }));
  const read = async (spans: readonly Span[]) => {
    const r = await readSpans(fetchFn, paces, me, spans, Math.max(Date.now(), deadline) + 30_000, ctx.signal);
    logs.push(...r.logs); gaps.push(...r.failed); // tranche refusée : réessayée à la prochaine synchro
  };

  // 1) tranches refusées lors des synchros précédentes
  const before = [...(ctx.gaps ?? [])];
  while (before.length && Date.now() < deadline) await read(before.splice(0, BATCH));
  gaps.push(...before);

  // 2) nouveaux blocs depuis la dernière synchro (le curseur n'avance que sur ce qui a été lu)
  const first = !ctx.cursor;
  let cursor = first ? latest : Number(ctx.cursor);
  while (cursor < latest && Date.now() < deadline) {
    const spans: Span[] = [];
    while (cursor < latest && spans.length < BATCH) { const hi = Math.min(latest, cursor + WINDOW); spans.push([cursor + 1, hi]); cursor = hi; }
    ctx.onProgress?.(`Historique ${network === "arc" ? "Arc" : network} : nouveaux blocs (${when(cursor)})…`);
    await read(spans);
  }

  // 3) le passé, du plus récent au plus ancien, dans le temps restant
  let deep: number | null = first ? latest : ctx.deepFrom ?? null;
  while (deep !== null && deep > logsFrom && Date.now() < deadline) {
    const spans: Span[] = [];
    while (deep > logsFrom && spans.length < BATCH) { const lo = Math.max(logsFrom, deep - WINDOW + 1); spans.push([lo, deep]); deep = lo - 1; }
    ctx.onProgress?.(`Historique Arc : remonte au ${when(deep)}…`);
    await read(spans);
  }
  if (deep !== null && deep <= logsFrom) deep = null;

  // Regroupement par transaction
  const seen = new Set<string>();
  const uniq = logs.filter((l) => l.topics.length === 3 && l.topics[0] === TRANSFER && !seen.has(`${lc(l.transactionHash)}:${l.logIndex}`) && seen.add(`${lc(l.transactionHash)}:${l.logIndex}`));
  const viaEmitter = new Set(uniq.filter((l) => lc(l.address) === ARC_EMITTER).map((l) => lc(l.transactionHash)));
  const tokens = new Map<string, Token>();
  const tokenOf = async (contract: string): Promise<Token | null> => {
    if (tokens.has(contract)) return tokens.get(contract)!;
    const k = knownToken(network, contract);
    let t: Token | null = k ? { assetId: k.assetId, symbol: k.symbol, name: k.name, decimals: k.decimals, contract } : null;
    if (!t) {
      try {
        const [sym, dec] = await Promise.all([call<string>("eth_call", [{ to: contract, data: "0x95d89b41" }, "latest"]), call<string>("eth_call", [{ to: contract, data: "0x313ce567" }, "latest"])]);
        const full = decodeString(sym) || "ERC20";
        const symbol = full.slice(0, 16);
        t = { assetId: tokenAssetId(network, contract, full), symbol, name: full, decimals: Number(BigInt(dec || "0x12")), contract };
      } catch {
        return null; // pas un token lisible : ignoré
      }
    }
    tokens.set(contract, t);
    return t;
  };
  const blockTs = new Map<string, string>();
  const byHash: TxGroups = new Map();
  for (const l of uniq) {
    const hash = lc(l.transactionHash);
    const addr = lc(l.address);
    const raw = BigInt(l.data === "0x" ? 0 : l.data);
    if (raw === 0n) continue; // transferts de 0 : empoisonnement d'adresse
    let asset: string, decimals: number;
    if (addr === ARC_EMITTER) { asset = "usdc"; decimals = 18; }
    else if (addr === ARC_USDC) { if (viaEmitter.has(hash)) continue; asset = "usdc"; decimals = 6; }
    else { const t = await tokenOf(addr); if (!t) continue; asset = t.assetId; decimals = t.decimals; }
    if (!blockTs.has(l.blockNumber)) blockTs.set(l.blockNumber, new Date(parseInt((await call<{ timestamp: string }>("eth_getBlockByNumber", [l.blockNumber, false])).timestamp, 16) * 1000).toISOString());
    const e = byHash.get(hash) ?? { ts: blockTs.get(l.blockNumber)!, block: parseInt(l.blockNumber, 16), outs: [], ins: [], fee: Dec.ZERO, failed: false };
    byHash.set(hash, e);
    const qty = Dec.from(raw).div(Dec.from(10n ** BigInt(decimals)));
    const from = addrOf(l.topics[1]!), to = addrOf(l.topics[2]!);
    if (from === me) e.outs.push({ asset, qty, other: to });
    if (to === me) e.ins.push({ asset, qty, other: from });
  }
  // frais : seulement les transactions signées par l'adresse elle-même
  for (const [hash, e] of byHash) {
    if (!e.outs.length) continue;
    const r = await call<{ from: string; gasUsed: string; effectiveGasPrice?: string; status?: string } | null>("eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r && lc(r.from) === me && r.effectiveGasPrice) e.fee = Dec.fromRaw(BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice));
  }
  return {
    transactions: emitEvmTransactions(network, ctx, byHash),
    cursor: String(cursor),
    tokens: [...tokens.values()],
    deepFrom: deep,
    gaps,
  };
}

/** Chaîne renvoyée par un eth_call (ABI string, ou bytes32 des vieux tokens). */
function decodeString(h: string): string {
  const b = h.replace(/^0x/, "");
  const bytes = (x: string) => new TextDecoder().decode(Uint8Array.from(x.match(/../g) ?? [], (p) => parseInt(p, 16))).replace(/\0/g, "").trim();
  if (b.length >= 128) { const len = parseInt(b.slice(64, 128), 16); return bytes(b.slice(128, 128 + len * 2)); }
  return bytes(b.slice(0, 64));
}
