import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { fetchJson, type FetchFn, type SyncContext } from "../common/connector";
import { knownToken, tokenAssetId, EVM_CHAINS } from "./connector";
import { fallbackLists } from "./sources";

/**
 * HISTORIQUE EVM (Ethereum, Arbitrum, Base…) via l'explorateur public Blockscout,
 * gratuit et sans clé :
 *   /api/v2/addresses/{a}/transactions           ETH envoyés / reçus, frais payés
 *   /api/v2/addresses/{a}/token-transfers        tokens ERC-20 envoyés / reçus
 *   /api/v2/addresses/{a}/internal-transactions  ETH reçus d'un contrat (ex. retrait Lido)
 * Une sortie et une entrée de tokens différents dans la même transaction = un échange
 * (ETH → stETH chez Lido, swap Uniswap…). Transferts de 0 (empoisonnement d'adresse)
 * et tokens signalés comme spam ignorés. Incrémental : on s'arrête au dernier bloc lu.
 */

type Page<T> = { items?: T[]; next_page_params?: Record<string, string | number> | null };
export interface BsTx { /** type de transaction (126 : dépôt venu d'Ethereum sur Optimism, Base… ; 100 : sur Arbitrum) */ type?: number; hash: string; timestamp: string; block_number?: number; block?: number; from?: { hash?: string }; to?: { hash?: string } | null; value?: string; fee?: { value?: string }; status?: string; result?: string }
export interface BsTokenTransfer { transaction_hash?: string; tx_hash?: string; timestamp: string; block_number?: number; from?: { hash?: string }; to?: { hash?: string }; token?: { address?: string; address_hash?: string; symbol?: string; name?: string; decimals?: string; type?: string; reputation?: string }; total?: { value?: string; decimals?: string } }
export interface BsInternal { transaction_hash?: string; timestamp: string; block_number?: number; from?: { hash?: string }; to?: { hash?: string }; value?: string; success?: boolean; /** call, create, delegatecall… */ type?: string }

const WEI = 10n ** 18n;
/** Délai laissé à l'indexeur pour ranger tous les mouvements d'une transaction. */
const SETTLE_MS = 30 * 60_000;
const WETH9 = "0x4200000000000000000000000000000000000006";
/**
 * ETH emballés (WETH) : ce contrat n'émet pas de « Transfer » quand on convertit de l'ETH en WETH ou l'inverse. Un indexeur
 * qui ne lit que les transferts montre alors un ETH parti sans rien en face, et le WETH détenu reste inexpliqué.
 * Arbitrum et Scroll : leur WETH émet un transfert normal, rien à ajouter.
 */
const WRAPPED: Record<string, string> = { ethereum: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", base: WETH9, optimism: WETH9, unichain: WETH9 };
const lc = (s?: string | null) => (s ?? "").toLowerCase();
const blockOf = (x: { block_number?: number; block?: number }) => Number(x.block_number ?? x.block ?? 0);

async function pages<T extends { block_number?: number; block?: number }>(fetchFn: FetchFn, base: string, path: string, stopAtBlock: number, maxPages = 1000): Promise<T[]> {
  const out: T[] = [];
  let params: Record<string, string | number> | null = null;
  for (let i = 0; ; i++) {
    // jamais d'historique tronqué en silence : le curseur avancerait et l'ancien ne serait plus relu
    if (i >= maxPages) throw new Error("historique trop long pour être lu en une fois");
    const q: string = params ? (path.includes("?") ? "&" : "?") + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString() : "";
    const r: Page<T> = await fetchJson<Page<T>>(fetchFn, [base], path + q, { retries: 1 });
    const items = r.items ?? [];
    out.push(...items);
    // les résultats arrivent du plus récent au plus ancien : on s'arrête au dernier bloc déjà lu
    if (!items.length || !r.next_page_params || items.some((x: T) => blockOf(x) && blockOf(x) <= stopAtBlock)) break;
    params = r.next_page_params;
  }
  return out.filter((x) => !blockOf(x) || blockOf(x) > stopAtBlock);
}

export async function readEvmHistory(fetchFn: FetchFn, base: string, network: string, ctx: SyncContext): Promise<{ transactions: Transaction[]; cursor: string | null; tokens: { assetId: string; symbol: string; name: string; decimals: number; contract: string }[] }> {
  const me = lc(ctx.address);
  const since = Number(ctx.cursor ?? 0) || 0;
  const native = EVM_CHAINS[network]?.native ?? "eth";
  ctx.onProgress?.("Historique : transactions…");
  const { txs, tokens, internals } = await Promise.all([
    pages<BsTx>(fetchFn, base, `/api/v2/addresses/${ctx.address}/transactions`, since),
    pages<BsTokenTransfer>(fetchFn, base, `/api/v2/addresses/${ctx.address}/token-transfers?type=ERC-20`, since),
    pages<BsInternal>(fetchFn, base, `/api/v2/addresses/${ctx.address}/internal-transactions`, since), // en échec : tout est relu plus tard, sinon l'ETH reçu d'un contrat serait perdu
  ]).then(([txs, tokens, internals]) => ({ txs, tokens, internals }), (e: Error) => fallbackLists(fetchFn, network, ctx.address, since, e));

  // Regroupement par transaction : ce qui sort, ce qui entre, les frais payés
  const byHash: TxGroups = new Map();
  const slot = (hash: string, ts: string, block: number) => {
    const k = lc(hash);
    const e = byHash.get(k) ?? { ts, block, outs: [], ins: [], fee: Dec.ZERO, failed: false };
    byHash.set(k, e);
    return e;
  };
  for (const t of txs) {
    const e = slot(t.hash, t.timestamp, blockOf(t));
    const failed = (t.status && t.status !== "ok") || (t.result && t.result !== "success");
    if (lc(t.from?.hash) === me && t.fee?.value) e.fee = e.fee.add(Dec.from(BigInt(t.fee.value)).div(Dec.from(WEI)));
    if (failed) { e.failed = true; continue; }
    const v = t.value ? BigInt(t.value) : 0n;
    if (v > 0n) {
      const q = Dec.from(v).div(Dec.from(WEI));
      // dépôt venu d'Ethereum : l'expéditeur affiché est toi, mais les ETH sont créés à l'arrivée — une réception seule
      const minted = (t.type === 126 || t.type === 100) && lc(t.from?.hash) === me;
      if (lc(t.from?.hash) === me && !minted) e.outs.push({ asset: native, qty: q, other: lc(t.to?.hash) });
      if (lc(t.to?.hash) === me) e.ins.push({ asset: native, qty: q, other: lc(t.from?.hash) });
    }
  }
  const tokensSeen = new Map<string, { assetId: string; symbol: string; name: string; decimals: number; contract: string }>();
  for (const t of tokens) {
    const hash = t.transaction_hash ?? t.tx_hash;
    const contract = lc(t.token?.address_hash ?? t.token?.address);
    const raw = t.total?.value ? BigInt(t.total.value) : 0n;
    if (!hash || !contract || raw === 0n) continue; // transferts de 0 : empoisonnement d'adresse
    const known = knownToken(network, contract);
    if (!known && t.token?.reputation && t.token.reputation !== "ok") continue; // spam signalé
    const dec = known?.decimals ?? Number(t.total?.decimals ?? t.token?.decimals ?? 18);
    const q = Dec.from(raw).div(Dec.from(10n ** BigInt(dec)));
    const asset = tokenAssetId(network, contract, known?.symbol ?? (t.token?.symbol || "ERC20"));
    if (!tokensSeen.has(contract)) tokensSeen.set(contract, { assetId: asset, symbol: (known?.symbol ?? t.token?.symbol ?? "ERC20").slice(0, 16), name: (t.token as { name?: string } | undefined)?.name ?? known?.name ?? t.token?.symbol ?? "ERC20", decimals: dec, contract });
    const e = slot(hash, t.timestamp, blockOf(t));
    if (lc(t.from?.hash) === me) e.outs.push({ asset, qty: q, other: lc(t.to?.hash) });
    if (lc(t.to?.hash) === me) e.ins.push({ asset, qty: q, other: lc(t.from?.hash) });
  }
  // transaction échouée : tout est annulé, même les mouvements internes que l'indexeur affiche encore comme réussis
  const undone = new Set([...byHash].filter(([, e]) => e.failed).map(([h]) => h));
  for (const t of internals) {
    const hash = t.transaction_hash;
    const v = t.value ? BigInt(t.value) : 0n;
    if (!hash || v === 0n || undone.has(lc(hash)) || t.success === false || /delegate|static|callcode/i.test(t.type ?? "")) continue; // delegatecall : montant affiché, rien ne bouge
    const from = lc(t.from?.hash) === me, to = lc(t.to?.hash) === me, q = Dec.from(v).div(Dec.from(WEI));
    if (from === to) continue;
    // ETH envoyés par ton compte depuis un contrat : compte « intelligent » (EIP-7702, wallet à contrat), sinon le solde paraîtrait trop haut
    if (from) slot(hash, t.timestamp, blockOf(t)).outs.push({ asset: native, qty: q, other: lc(t.to?.hash) });
    else slot(hash, t.timestamp, blockOf(t)).ins.push({ asset: native, qty: q, other: lc(t.from?.hash) });
  }

  // Conversion ETH ↔ WETH : le contrat crédite toujours celui qui lui envoie l'ETH, et ne rend l'ETH qu'à celui qui convertit.
  // La quantité est donc exactement celle de l'ETH. Conversion déjà donnée par l'indexeur : jamais comptée deux fois.
  const weth = WRAPPED[network];
  if (weth) {
    const asset = tokenAssetId(network, weth, "WETH"), empty = new Set(["", "0x" + "0".repeat(40), weth]);
    const given = new Set<string>();
    for (const t of tokens) if (lc(t.token?.address_hash ?? t.token?.address) === weth) {
      const h = lc(t.transaction_hash ?? t.tx_hash);
      if (lc(t.to?.hash) === me && empty.has(lc(t.from?.hash))) given.add(h + ":in");
      if (lc(t.from?.hash) === me && empty.has(lc(t.to?.hash))) given.add(h + ":out");
    }
    const wrap = (hash: string, ts: string, block: number, side: "in" | "out", v: bigint) => {
      if (v <= 0n || given.has(`${lc(hash)}:${side}`)) return;
      slot(hash, ts, block)[side === "in" ? "ins" : "outs"].push({ asset, qty: Dec.from(v).div(Dec.from(WEI)), other: weth });
      if (!tokensSeen.has(weth)) tokensSeen.set(weth, { assetId: asset, symbol: "WETH", name: "Wrapped Ether", decimals: 18, contract: weth });
    };
    for (const t of txs) if (lc(t.from?.hash) === me && lc(t.to?.hash) === weth && !(t.status && t.status !== "ok") && !(t.result && t.result !== "success")) wrap(t.hash, t.timestamp, blockOf(t), "in", BigInt(t.value || "0"));
    for (const t of internals) {
      if (!t.transaction_hash || undone.has(lc(t.transaction_hash)) || t.success === false || /delegate|static|callcode/i.test(t.type ?? "")) continue;
      const from = lc(t.from?.hash), to = lc(t.to?.hash);
      if (from === me && to === weth) wrap(t.transaction_hash, t.timestamp, blockOf(t), "in", BigInt(t.value || "0"));
      if (from === weth && to === me) wrap(t.transaction_hash, t.timestamp, blockOf(t), "out", BigInt(t.value || "0"));
    }
  }

  // curseur = dernier bloc VU, spam et transferts ignorés compris : avant, les tokens de spam reçus
  // après ta dernière vraie transaction étaient relus à CHAQUE synchro (jusqu'à 40 pages par liste —
  // la synchro Ethereum semblait ne jamais finir)
  let maxBlock = Math.max(since, ...[...txs, ...tokens, ...internals].map(blockOf));
  for (const e of byHash.values()) maxBlock = Math.max(maxBlock, e.block);
  // Un indexeur range les transferts et les mouvements internes APRÈS la transaction, parfois plusieurs minutes plus tard :
  // la dernière demi-heure est relue à la synchro suivante, sinon un mouvement arrivé en retard serait oublié pour toujours.
  const fresh = [...txs, ...tokens, ...internals].filter((t) => blockOf(t) && Date.parse(t.timestamp) > Date.now() - SETTLE_MS).map(blockOf);
  if (fresh.length) maxBlock = Math.min(maxBlock, Math.max(since, Math.min(...fresh) - 1));
  const out = emitEvmTransactions(network, ctx, byHash);
  return { transactions: out, cursor: maxBlock > since ? String(maxBlock) : ctx.cursor, tokens: [...tokensSeen.values()] };
}

export type EvmMove = { asset: string; qty: Dec; other: string };
/** Mouvements d'une adresse regroupés par transaction (hash en minuscules). */
export type TxGroups = Map<string, { ts: string; block: number; outs: EvmMove[]; ins: EvmMove[]; fee: Dec; failed: boolean }>;

/**
 * Transactions Orbit à partir des mouvements regroupés : une sortie + une entrée de tokens
 * différents = échange ; sinon envois / réceptions ; une transaction sans mouvement = frais seuls.
 */
export function emitEvmTransactions(network: string, ctx: Pick<SyncContext, "walletId" | "currency">, byHash: TxGroups): Transaction[] {
  const native = EVM_CHAINS[network]?.native ?? "eth";
  const label = EVM_CHAINS[network]?.label ?? network;
  const out: Transaction[] = [];
  for (const [hash, e] of byHash) {
    const base = (k: string) => ({ id: `evm:${network}:${hash}:${k}`, walletId: ctx.walletId, timestamp: new Date(e.ts).toISOString(), currency: ctx.currency, source: `sync:${network}`, externalId: `${hash}:${k}`, txHash: hash, status: "OK" as const });
    const fee = e.fee.isPos() ? { feeAsset: native, feeAmount: e.fee.toString() } : {};
    // même token entrant et sortant dans une transaction (rare) : seul le solde net compte
    const net = new Map<string, Dec>();
    for (const m of e.outs) net.set(m.asset, (net.get(m.asset) ?? Dec.ZERO).sub(m.qty));
    for (const m of e.ins) net.set(m.asset, (net.get(m.asset) ?? Dec.ZERO).add(m.qty));
    const outs = [...net].filter(([, q]) => q.isNeg()).map(([asset, q]) => ({ asset, qty: q.neg() }));
    const ins = [...net].filter(([, q]) => q.isPos()).map(([asset, q]) => ({ asset, qty: q }));
    const other = (list: EvmMove[]) => list.find((m) => m.other)?.other ?? "";
    if (outs.length === 1 && ins.length === 1) {
      out.push({ ...base("swap"), type: "SWAP", asset: outs[0]!.asset, quantity: outs[0]!.qty.toString(), counterAsset: ins[0]!.asset, counterQuantity: ins[0]!.qty.toString(), ...fee, notes: `Échange sur ${label} (même transaction)` });
      continue;
    }
    let feeUsed = false;
    const takeFee = () => (feeUsed ? {} : ((feeUsed = true), fee));
    outs.forEach((m, i) => out.push({ ...base(`out:${i}`), type: "TRANSFER_OUT", asset: m.asset, quantity: m.qty.toString(), ...takeFee(), notes: other(e.outs) ? `Vers ${other(e.outs)}` : null }));
    ins.forEach((m, i) => out.push({ ...base(`in:${i}`), type: "TRANSFER_IN", asset: m.asset, quantity: m.qty.toString(), notes: other(e.ins) ? `Depuis ${other(e.ins)}` : null }));
    // transaction sans mouvement pour toi (approbation, échec, vote…) : seuls les frais
    if (!feeUsed && e.fee.isPos()) out.push({ ...base("fee"), type: "FEE", asset: native, quantity: e.fee.toString(), notes: e.failed ? "Frais d'une transaction échouée" : "Frais de réseau" });
  }
  return out;
}
