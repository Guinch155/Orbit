import { COSMOS_CHAINS } from "../blockchain/cosmos/chains";
import { Dec } from "../core/decimal/decimal";
import { readBallots, tallyVotes, type Ballot, type VoteTally } from "../core/workshop-vote";
import type { WorkshopItem, WorkshopVote } from "../core/workshop";

/**
 * Lecture du vote de l'Atelier sur le Cosmos Hub : envois reçus par l'adresse des votes et détenteurs du token. Rien de
 * l'utilisateur n'est envoyé (ni adresse, ni choix). Certains serveurs oublient les envois anciens SANS le dire : plusieurs
 * sont lus et réunis ; `sure` = au moins deux ont répondu en entier.
 */
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export interface VoteState extends VoteTally { holders: ReadonlyMap<string, Dec>; sure: boolean; at: number }
const PAGES = 10, LIMIT = 100;

async function json(f: Fetch, url: string): Promise<Record<string, unknown>> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12_000);
  try { const r = await f(url, { signal: c.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json()) as Record<string, unknown>; } finally { clearTimeout(t); }
}
async function ballotsOf(f: Fetch, base: string, v: WorkshopVote): Promise<{ list: Ballot[]; whole: boolean }> {
  const q = encodeURIComponent(`transfer.recipient='${v.address}' AND tx.height>=${v.fromHeight}`), list: Ballot[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const j = await json(f, `${base}/cosmos/tx/v1beta1/txs?query=${q}&order_by=2&limit=${LIMIT}&page=${page}`);
    if (!Array.isArray(j.txs) || !Array.isArray(j.tx_responses)) throw new Error("réponse inattendue");
    list.push(...readBallots(j, v.address));
    if (j.txs.length < LIMIT) return { list, whole: true };
  }
  return { list, whole: false };
}
async function holdersOf(f: Fetch, base: string, denom: string): Promise<Map<string, Dec>> {
  const out = new Map<string, Dec>(); let key = "";
  for (let page = 0; page < 50; page++) {
    const j = await json(f, `${base}/cosmos/bank/v1beta1/denom_owners/${encodeURIComponent(denom)}?pagination.limit=${LIMIT}${key ? `&pagination.key=${encodeURIComponent(key)}` : ""}`);
    if (!Array.isArray(j.denom_owners)) throw new Error("réponse inattendue");
    for (const o of j.denom_owners as { address?: string; balance?: { amount?: string } }[]) if (o.address && /^\d+$/.test(o.balance?.amount ?? "")) out.set(o.address, Dec.from(o.balance!.amount!).div(1_000_000));
    key = (j.pagination as { next_key?: string | null } | undefined)?.next_key ?? "";
    if (!key) return out;
  }
  throw new Error("liste trop longue");
}
export async function readVote(f: Fetch, v: WorkshopVote, items: readonly WorkshopItem[], now = Date.now()): Promise<VoteState> {
  const eps = COSMOS_CHAINS.cosmoshub!.restEndpoints;
  const first = async () => { for (const e of eps) { try { return await holdersOf(f, e, v.denom); } catch { /* serveur suivant */ } } throw new Error("Vote illisible pour l'instant : aucun serveur du Cosmos Hub ne répond."); };
  const [holders, reads] = await Promise.all([first(), Promise.allSettled(eps.map((e) => ballotsOf(f, e, v)))]);
  const ok = reads.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!ok.length) throw new Error("Vote illisible pour l'instant : aucun serveur du Cosmos Hub ne répond.");
  return { ...tallyVotes(ok.flatMap((r) => r.list), holders, v, items), holders, sure: ok.filter((r) => r.whole).length >= 2, at: now };
}
