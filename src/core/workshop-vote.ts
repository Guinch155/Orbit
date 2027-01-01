import { Dec } from "./decimal/decimal";
import type { WorkshopItem, WorkshopVote } from "./workshop";

/**
 * VOTE DE L'ATELIER — un détenteur envoie un montant minuscule à l'adresse des votes, avec le numéro de l'idée en mémo.
 * L'envoi prouve que le wallet est à lui : Orbit ne se connecte à rien et ne demande aucune clé. 1 token = 1 voix, d'après ce que
 * le wallet détient MAINTENANT : des tokens déplacés vers un autre wallet ne comptent donc jamais deux fois. Dernier envoi
 * valable d'un wallet = son vote. Tout le monde peut refaire ce compte.
 */
export interface Ballot { hash: string; height: number; time: string; from: string; memo: string }
export interface VoteRow { id: string; n: number; votes: Dec; voters: number; share: Dec }
export interface VoteTally { rows: VoteRow[]; total: Dec; voters: number; /** wallet → idée choisie (votes valables) */ choice: ReadonlyMap<string, string> }

type Json = Record<string, unknown>;
const obj = (x: unknown): Json => (x && typeof x === "object" ? (x as Json) : {});

/** Envois valables vers l'adresse des votes dans une réponse de serveur (transaction réussie, envoi simple, expéditeur = signataire). */
export function readBallots(page: unknown, address: string): Ballot[] {
  const p = obj(page), txs = Array.isArray(p.txs) ? p.txs : [], rs = Array.isArray(p.tx_responses) ? p.tx_responses : [], out: Ballot[] = [];
  txs.forEach((t, i) => {
    const r = obj(rs[i]), body = obj(obj(t).body), time = Date.parse(String(r.timestamp ?? "")), height = Number(r.height);
    if (Number(r.code) !== 0 || typeof r.txhash !== "string" || !Number.isFinite(time) || !Number.isInteger(height)) return;
    for (const m of Array.isArray(body.messages) ? body.messages : []) {
      const x = obj(m);
      if (x["@type"] === "/cosmos.bank.v1beta1.MsgSend" && x.to_address === address && typeof x.from_address === "string") out.push({ hash: r.txhash, height, time: new Date(time).toISOString(), from: x.from_address, memo: typeof body.memo === "string" ? body.memo : "" });
    }
  });
  return out;
}

/** Numéro lu dans un mémo : « 2 », « #2 », « n° 2 » ; tout autre texte n'est pas un vote. */
export const voteNumber = (memo: string): number | null => { const m = /^\s*(?:#|n°)?\s*(\d{1,3})\s*$/i.exec(memo); return m ? Number(m[1]) : null; };

export function tallyVotes(ballots: readonly Ballot[], holders: ReadonlyMap<string, Dec>, vote: WorkshopVote, items: readonly WorkshopItem[]): VoteTally {
  const open = items.filter((i) => i.n && i.status === "idea"), byN = new Map(open.map((i) => [i.n!, i.id])), from = Date.parse(vote.opens), to = Date.parse(vote.closes);
  const choice = new Map<string, string>(), seen = new Set<string>();
  for (const b of [...ballots].sort((a, c) => a.height - c.height || (a.hash < c.hash ? -1 : 1))) {
    if (seen.has(b.hash + b.from)) continue; seen.add(b.hash + b.from);
    const t = Date.parse(b.time), id = byN.get(voteNumber(b.memo) ?? -1);
    if (b.from !== vote.address && t >= from && t <= to && id && holders.get(b.from)?.isPos()) choice.set(b.from, id);
  }
  const sum = new Map(open.map((i) => [i.id, { votes: Dec.ZERO, voters: 0 }]));
  for (const [w, id] of choice) { const s = sum.get(id)!; s.votes = s.votes.add(holders.get(w)!); s.voters++; }
  return { ...rank(open, (id) => sum.get(id)!), voters: choice.size, choice };
}
/** Décompte final publié : mêmes lignes, sans rien relire. */
export function finalTally(vote: WorkshopVote, items: readonly WorkshopItem[]): VoteTally {
  return { ...rank(items.filter((i) => i.n && vote.result?.[i.id] != null), (id) => ({ votes: Dec.from(vote.result![id]!), voters: 0 })), voters: 0, choice: new Map() };
}
function rank(items: readonly WorkshopItem[], of: (id: string) => { votes: Dec; voters: number }): { rows: VoteRow[]; total: Dec } {
  const total = Dec.sum(items.map((i) => of(i.id).votes));
  // à égalité : l'ordre de la liste, jamais le hasard
  const rows = items.map((i) => ({ id: i.id, n: i.n!, ...of(i.id), share: total.isPos() ? of(i.id).votes.div(total) : Dec.ZERO })).sort((a, b) => b.votes.cmp(a.votes));
  return { rows, total };
}
