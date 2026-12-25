import { Dec } from "../../core/decimal/decimal";
import type { FetchFn, SyncContext, SyncResult } from "../common/connector";
import type { Transaction } from "../../domain/types";
import { Reader, bittensorAddress, blake2b, hex } from "./codec";

/**
 * HISTORIQUE BITTENSOR (TAO et alphas) — lu sur les serveurs d'archives publics, sans clé (contrôlés le 25/12/2026).
 * Aucun service ne donne la liste des opérations d'une adresse : elles sont RETROUVÉES d'après ses soldes.
 *   1. Le solde est lu à des dates régulières. S'il diffère entre deux dates, l'intervalle est coupé en deux, encore et
 *      encore, jusqu'au bloc exact du changement.
 *   2. À ce bloc, le solde libre et le staking de chaque sous-réseau sont comparés juste avant et juste après : ce qui
 *      est sorti, ce qui est entré, au milliardième. L'opération signée est relue dans le bloc (hash, autre adresse).
 *   3. Entre deux opérations, le staking grossit : ce sont les récompenses. Une hausse brusque est recherchée à part :
 *      si l'adresse figure dans une opération de ce bloc, c'est une réception, pas une récompense.
 * Rien n'est supposé : un format inconnu ou un serveur muet arrête la lecture là, et la suite est reprise plus tard.
 */
/**
 * Débits mesurés le 25/12/2026 : OnFinality accepte environ 4 lectures par seconde, UNE PAR UNE (les lots sont refusés) ;
 * l'archive officielle ne donne qu'un ancien bloc par minute environ. Elle ne sert donc que si le premier est en panne.
 */
export const BITTENSOR_ARCHIVES = ["https://bittensor-finney.api.onfinality.io/public", "https://archive.chain.opentensor.ai"];

const STORE = {
  account: "26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9",
  now: "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb",
  coldStake: "658faa385070e074c85bf6b568cf0555c09242ffe65c65214c34548e825dd170", // SubtensorModule.TotalColdkeyStake
  subnetTao: "658faa385070e074c85bf6b568cf05557a57dce016211512d1700561066b85a3",
  subnetAlphaIn: "658faa385070e074c85bf6b568cf05552ce12f7007574647d692ac7edf8b7a53",
  subnetMechanism: "658faa385070e074c85bf6b568cf0555306afce653cf1dfd6333a3c30d8d347e",
};
/** Lancement des sous-réseaux à jeton (février 2025) : avant, tout le staking est en TAO. */
const DTAO = 4_920_351;
/** Dates de contrôle : tous les 216 000 blocs (30 jours). */
export const GRID = 216_000;
const DAY = 86_400_000;
/** Bruit d'un bloc : récompense versée au même instant qu'une opération (au plus 0,1 % du staking). */
const NOISE = 1000n;
/** Hausse à examiner entre deux dates : au moins 3 % du staking. */
const jumpOf = (base: bigint) => (base * 3n) / 100n;
const DUST = 1_000_000n; // 0,001 TAO ou alpha
/** Frais d'une opération : au plus 0,02 TAO ; au-delà, c'est une dépense. */
const FEE_MAX = 20_000_000n;
const STEP_MS = 90_000, STEP_MAX_MS = 300_000, LOT = 20;
/** Lectures en même temps, et écart entre deux départs (allongé quand le serveur demande de ralentir). */
const PARALLEL = 4, GAP_MS = 100, GAP_MAX_MS = 1_200;

export type Stakes = Map<number, bigint>;
interface Point { total: bigint; ts: number }
export interface Snapshot { block: number; total: bigint; stakes: Stakes }
/** Où en est la lecture : dernier bloc entièrement traité, ce qu'il contenait, récompenses pas encore inscrites. */
interface State { block: number; total: bigint; stakes: Stakes; pend: Stakes }
type Call = { method: string; params: unknown[] };
class Pause extends Error {}
class RpcError extends Error {}

const abs = (x: bigint) => (x < 0n ? -x : x);
const q9 = (x: bigint) => Dec.from(abs(x)).div(Dec.from(10n ** 9n)).toString();
const get = (m: Stakes, n: number) => m.get(n) ?? 0n;
const nets = (...l: Stakes[]) => [...new Set(l.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
const pack = (m: Stakes) => [...m].filter(([, v]) => v).map(([n, v]) => `${n}:${v}`).join(",");
const unpack = (s: string): Stakes => new Map(s.split(",").filter(Boolean).map((x) => { const [n, v] = x.split(":"); return [Number(n), BigInt(v!)]; }));
export const saveCursor = (s: State) => `tao1|${s.block}|${s.total}|${pack(s.stakes)}|${pack(s.pend)}`;
export function loadCursor(c: string | null): State | null {
  const m = /^tao1\|(\d+)\|(\d+)\|([\d:,]*)\|([\d:,-]*)$/.exec(c ?? "");
  return m ? { block: Number(m[1]), total: BigInt(m[2]!), stakes: unpack(m[3]!), pend: unpack(m[4]!) } : null;
}

/**
 * Staking d'une adresse (code public opentensor/subtensor) : validateur, adresse, réseau, quantité, puis 3 nombres
 * (début 2025) ou 4 (depuis), et oui/non. Un format n'est retenu que si TOUT est lu, sans reste, et si chaque ligne
 * est à cette adresse. `formats` : nombres lus après la quantité.
 */
export function decodeStakes(b: Uint8Array, me: string, formats: readonly number[] = [4]): Stakes {
  for (const extra of formats) {
    try {
      const r = new Reader(b), out: Stakes = new Map();
      for (let n = Number(r.compact()); n > 0; n--) {
        r.bytes(32);
        if (hex(r.bytes(32)) !== me) throw new Error("autre adresse");
        const net = Number(r.compact()), q = r.compact();
        for (let k = 0; k < extra; k++) r.compact();
        if (r.le(1) > 1n || net > 65535) throw new Error("format");
        out.set(net, (out.get(net) ?? 0n) + q);
      }
      r.end();
      return out;
    } catch { /* format suivant */ }
  }
  throw new Error("format inattendu");
}

/** Points déjà lus, gardés tant qu'Orbit est ouvert : une étape interrompue ne redemande rien. */
const memory = new Map<string, Map<number, Point>>();
/** Rythme de chaque serveur : pas avant `free`, puis une lecture tous les `gap` ms. */
const pace = new Map<string, { free: number; gap: number }>();
const paceOf = (url: string) => pace.get(url) ?? pace.set(url, { free: 0, gap: GAP_MS }).get(url)!;
export const forgetHistory = () => { memory.clear(); pace.clear(); };

export class BittensorHistory {
  private servers: { url: string; fails: number }[];
  private readonly key: string;
  private readonly accountKey: string;
  private points: Map<number, Point>;
  private hashes = new Map<number, string>();
  private stakesAt = new Map<number, Stakes>();
  private priceAll = 7_450_000; // avant (février 2026), la liste des cours n'existait pas ; relevé si elle manque plus tard
  private t0: number;
  private advanced = false;
  private why = "";
  txs: Transaction[] = [];
  rates: NonNullable<SyncResult["rates"]> = [];

  constructor(private fetchFn: FetchFn, private me: Uint8Array, private ctx: Pick<SyncContext, "walletId" | "currency" | "signal" | "onProgress">,
    urls: string[] = BITTENSOR_ARCHIVES, private clock: { now: () => number; sleep: (ms: number) => Promise<void> } = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    this.servers = urls.map((url) => ({ url, fails: 0 }));
    this.key = hex(me);
    this.accountKey = `0x${STORE.account}${hex(blake2b(me, 16))}${this.key}`;
    this.points = memory.get(this.key) ?? memory.set(this.key, new Map()).get(this.key)!;
    this.t0 = clock.now();
  }

  // ───────────── Serveurs : une lecture à la fois par demande, rythme adapté à ce que le serveur accepte ─────────────
  private stop() {
    if (this.ctx.signal?.aborted) throw new Pause("arrêtée");
    const spent = this.clock.now() - this.t0;
    if (spent > STEP_MAX_MS || (this.advanced && spent > STEP_MS)) throw new Pause("suite à la prochaine étape");
  }
  /** Une lecture : réponse, refus de la blockchain (`RpcError`), ou null si le serveur demande de ralentir. */
  private async one(url: string, call: Call): Promise<{ v: unknown | RpcError } | null> {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), call.method === "state_call" ? 60_000 : 30_000), cancel = () => ctrl.abort();
    this.ctx.signal?.addEventListener("abort", cancel);
    try {
      const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...call }), signal: ctrl.signal });
      if (r.status === 429) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { result?: unknown; error?: { code?: number; message?: string } } | null, e = j?.error, text = e?.message ?? "";
      if (e && (/rate limit|too many|budget/i.test(text) || [-32004, -32005, -32029, 429].includes(e.code ?? 0))) return null;
      if (e && /discarded|pruned|unknown ?block|header not found|older than/i.test(text)) throw new Error("bloc absent de ce serveur");
      if (!j || (!e && !("result" in j))) throw new Error("réponse inattendue");
      return { v: e ? new RpcError(text || "refusé") : j.result };
    } finally { clearTimeout(timer); this.ctx.signal?.removeEventListener("abort", cancel); }
  }
  /** Réponses dans l'ordre des questions ; une question refusée par la blockchain rend son erreur. */
  private async ask(calls: Call[]): Promise<(unknown | RpcError)[]> {
    const out: (unknown | RpcError)[] = new Array(calls.length), queue = calls.map((_, i) => i); let left = calls.length, halt = false;
    const worker = async () => {
      while (left > 0 && !halt) {
        this.stop();
        const s = this.servers.find((x) => x.fails < 4);
        if (!s) throw new Error(`serveurs d'archives injoignables : ${this.why}`);
        const p = paceOf(s.url), wait = p.free - this.clock.now();
        if (wait > 0) {
          if (wait > 5_000) this.ctx.onProgress?.("Historique TAO : le serveur public demande de ralentir, la lecture reprend dans une minute au plus…");
          await this.clock.sleep(Math.min(wait, 5_000)); continue;
        }
        const i = queue.shift(); if (i === undefined) { await this.clock.sleep(20); continue; } // d'autres lectures sont en route
        p.free = this.clock.now() + p.gap;
        try {
          const r = await this.one(s.url, calls[i]!);
          if (r) { out[i] = r.v; left--; s.fails = 0; continue; }
          queue.unshift(i);
          if (s !== this.servers[0]) this.servers[0]!.fails = Math.min(this.servers[0]!.fails, 3); // secours saturé : le premier serveur est réessayé
          const until = this.clock.now() + 15_000; if (p.free < until - 5_000) { p.free = until; p.gap = Math.min(GAP_MAX_MS, p.gap * 2); }
        } catch (e) {
          queue.unshift(i);
          if (this.ctx.signal?.aborted) throw new Pause("arrêtée");
          this.why = (e as Error).message;
          const now = this.clock.now(); if (p.free <= now + p.gap) { s.fails++; p.free = now + [2_000, 10_000, 30_000, 0][s.fails - 1]!; } // une même panne ne compte qu'une fois
        }
      }
    };
    try { await Promise.all(Array.from({ length: Math.min(PARALLEL, calls.length) }, worker)); } finally { halt = true; }
    return out;
  }
  private async must<T>(calls: Call[]): Promise<T[]> {
    const r = await this.ask(calls);
    for (const x of r) if (x instanceof RpcError) throw x;
    return r as T[];
  }
  private async hash(blocks: number[]) {
    const need = [...new Set(blocks)].filter((b) => !this.hashes.has(b));
    for (let i = 0; i < need.length; i += 100) {
      const part = need.slice(i, i + 100), [list] = await this.must<(string | null)[]>([{ method: "chain_getBlockHash", params: [part] }]);
      part.forEach((b, k) => { const h = list?.[k]; if (!h) throw new Error("bloc introuvable"); this.hashes.set(b, h); });
    }
    return blocks.map((b) => this.hashes.get(b)!);
  }

  /** Dernier bloc lisible sur l'archive, au plus `n` : elle a parfois quelques minutes de retard sur le serveur du solde. */
  private async tip(n: number): Promise<number> {
    const [list] = await this.must<(string | null)[]>([{ method: "chain_getBlockHash", params: [[n]] }]);
    if (list?.[0]) { this.hashes.set(n, list[0]); return n; }
    const [h] = await this.must<string>([{ method: "chain_getFinalizedHead", params: [] }]), [b] = await this.must<{ number?: string } | null>([{ method: "chain_getHeader", params: [h!] }]);
    const last = Number(b?.number); if (!Number.isSafeInteger(last) || last < 1) throw new Error("réponse inattendue");
    return Math.min(n, last);
  }

  // ───────────── Lectures à un bloc donné ─────────────
  private async storage(keys: string[], blocks: number[]): Promise<Map<string, string | null>[]> {
    const h = await this.hash(blocks);
    const r = await this.must<{ changes: [string, string | null][] }[]>(h.map((x) => ({ method: "state_queryStorageAt", params: [keys, x] })));
    const all = r.map((x) => { if (!Array.isArray(x?.[0]?.changes)) throw new Error("réponse inattendue"); return new Map(x[0]!.changes); });
    // clé absente de la réponse : redemandée seule, « rien » n'est retenu que s'il est écrit
    const miss = all.flatMap((m, i) => keys.filter((k) => !m.has(k)).map((k) => ({ m, k, h: h[i]! })));
    const v = miss.length ? await this.must<string | null>(miss.map((x) => ({ method: "state_getStorage", params: [x.k, x.h] }))) : [];
    miss.forEach((x, i) => { if (v[i] !== null && typeof v[i] !== "string") throw new Error("réponse inattendue"); x.m.set(x.k, v[i]!); });
    return all;
  }
  /** TAO libres et réservés, heure du bloc et, avant les sous-réseaux à jeton, total du staking. */
  private async read(blocks: number[], again = false) {
    const need = [...new Set(blocks)].filter((b) => again || !this.points.has(b)).sort((a, b) => a - b), cold = `0x${STORE.coldStake}${this.key}`;
    const one = async (part: number[], keys: string[]) => {
      if (!part.length) return;
      const r = await this.storage(keys, part);
      part.forEach((b, i) => {
        const acc = r[i]!.get(this.accountKey), now = r[i]!.get(STORE.now), staked = r[i]!.get(cold);
        if (!now) throw new Error("heure du bloc absente");
        let total = 0n;
        if (acc) { const x = Reader.of(acc); if (x.b.length !== 48 && x.b.length !== 56) throw new Error("format de compte inconnu"); x.bytes(16); total = x.le(8) + x.le(8); }
        if (keys.includes(cold)) this.stakesAt.set(b, new Map(staked ? [[0, Reader.of(staked).le(8)]] : []));
        this.points.set(b, { total, ts: Number(Reader.of(now).le(8)) });
      });
    };
    await one(need.filter((b) => b < DTAO), [this.accountKey, STORE.now, cold]);
    await one(need.filter((b) => b >= DTAO), [this.accountKey, STORE.now]);
  }
  private async stakes(blocks: number[]): Promise<Stakes[]> {
    const need = [...new Set(blocks)].filter((b) => !this.stakesAt.has(b)), old = need.filter((b) => b < DTAO), recent = need.filter((b) => b >= DTAO);
    // avant les sous-réseaux à jeton : le total tenu par la blockchain, lu en même temps que le solde (rapide)
    await this.read(old, true);
    const h = await this.hash(recent), r = await this.must<string>(h.map((x) => ({ method: "state_call", params: ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${this.key}`, x] })));
    recent.forEach((b, i) => this.stakesAt.set(b, decodeStakes(Reader.of(r[i]!).b, this.key, [4, 3])));
    return blocks.map((b) => this.stakesAt.get(b)!);
  }
  /** Cours de chaque alpha en TAO (× 10⁹) à un bloc ; absent = inconnu, jamais inventé. */
  private async prices(block: number, ids: number[]): Promise<Map<number, bigint>> {
    const out = new Map<number, bigint>(), want = ids.filter((n) => n > 0);
    if (!want.length || block < DTAO) return out;
    const [h] = await this.hash([block]);
    if (block > this.priceAll) {
      const [r] = await this.ask([{ method: "state_call", params: ["SwapRuntimeApi_current_alpha_price_all", "0x", h!] }]);
      if (r instanceof RpcError) this.priceAll = block;
      else { const x = Reader.of(String(r)); for (let n = Number(x.compact()); n > 0; n--) { const id = Number(x.le(2)), p = x.le(8); if (want.includes(id) && p) out.set(id, p); } x.end(); return out; }
    }
    // versions plus anciennes : TAO ÷ alpha de la réserve du sous-réseau (1 pour 1 s'il est « stable »)
    const id = (n: number) => hex(Uint8Array.of(n & 255, n >> 8)), k = (p: string, n: number) => `0x${p}${id(n)}`;
    const [m] = await this.storage(want.flatMap((n) => [k(STORE.subnetTao, n), k(STORE.subnetAlphaIn, n), k(STORE.subnetMechanism, n)]), [block]);
    for (const n of want) {
      const v = (p: string) => { const x = m!.get(k(p, n)); return x ? Reader.of(x) : null; };
      const tao = v(STORE.subnetTao)?.le(8) ?? 0n, alpha = v(STORE.subnetAlphaIn)?.le(8) ?? 0n, mech = v(STORE.subnetMechanism)?.le(2) ?? 0n;
      if (!mech) out.set(n, 10n ** 9n); else if (tao && alpha) out.set(n, (tao * 10n ** 9n) / alpha);
    }
    return out;
  }

  // ───────────── Recherche des blocs où quelque chose change ─────────────
  /** Numéros de blocs des trois prochaines coupes de ]a, b[ : leurs identifiants sont demandés en une seule fois. */
  private ahead(a: number, b: number, depth = 3): number[] {
    if (!depth || b - a < 2) return [];
    const m = Math.floor((a + b) / 2); return [m, ...this.ahead(a, m, depth - 1), ...this.ahead(m, b, depth - 1)];
  }
  /** Premier bloc de ]from, to] où le solde change, sinon null. Les coupes des changements suivants servent plus tard. */
  private async nextChange(from: number, to: number): Promise<number | null> {
    for (;;) {
      const at = [...this.points.keys()].filter((b) => b >= from && b <= to).sort((a, b) => a - b), mids: number[] = [], soon: number[] = [];
      for (let i = 1; i < at.length && mids.length < LOT; i++) {
        const a = at[i - 1]!, b = at[i]!;
        if (this.points.get(a)!.total === this.points.get(b)!.total) continue;
        if (b - a === 1) { if (!mids.length) return b; continue; }
        const m = Math.floor((a + b) / 2); mids.push(m); if (!this.hashes.has(m)) soon.push(...this.ahead(a, b));
      }
      if (!mids.length) return null;
      if (soon.length) await this.hash(soon);
      await this.read(mids);
    }
  }
  /**
   * Premier bloc de ]a, b] où un staking change d'un coup : une baisse, une apparition, ou une hausse d'au moins 3 %. Des
   * récompenses régulières se partagent en deux à chaque coupe ; seule une moitié qui garde 60 % de la hausse est suivie.
   */
  private async nextJump(a: number, sa: Stakes, b: number, sb: Stakes, room: { left: number }, least: Stakes = new Map()): Promise<number | null> {
    const odd = nets(sa, sb).filter((n) => { const x = get(sa, n), d = get(sb, n) - x; return abs(d) > DUST && (d < 0n ? -d > x / NOISE : d >= jumpOf(x) && (!x || d >= get(least, n))); });
    if (!odd.length) return null;
    if (b - a === 1) return b;
    if (room.left-- <= 0) return null; // émissions continues d'un mineur : comptées comme récompenses
    const m = Math.floor((a + b) / 2), next = new Map(odd.map((n) => [n, ((get(sb, n) - get(sa, n)) * 6n) / 10n]));
    if (!this.stakesAt.has(m) && !this.hashes.has(m)) await this.hash(this.ahead(a, b));
    const [sm] = await this.stakes([m]);
    return (await this.nextJump(a, sa, m, sm!, room, next)) ?? this.nextJump(m, sm!, b, sb, room, next);
  }

  // ───────────── Écriture des opérations ─────────────
  private asset = (n: number) => (n ? `tao:sn${n}` : "tao");
  private add(block: number, k: string, ref: { hash: string; at: string } | null, t: Pick<Transaction, "type" | "asset" | "quantity"> & Partial<Transaction>) {
    if (!Dec.from(t.quantity).isPos()) return;
    const id = `${block}:${k}`, ts = this.points.get(block)!.ts - (t.type === "STAKING_REWARD" ? 1000 : 0); // gagnée avant l'opération du même bloc
    this.txs.push({ id: `tao:${this.ctx.walletId}:${id}`, walletId: this.ctx.walletId, timestamp: new Date(ts).toISOString(), currency: this.ctx.currency, source: "sync:bittensor", externalId: `${this.ctx.walletId}:${ref?.at ?? block}:${k}`, txHash: ref?.hash ?? null, status: "OK", ...t });
  }
  private async rate(block: number, ids: number[]) {
    for (const [n, p] of await this.prices(block, ids)) this.rates.push({ assetId: this.asset(n), timestamp: new Date(this.points.get(block)!.ts).toISOString(), of: "tao", rate: q9(p) });
  }
  /** Récompenses accumulées, inscrites à cette date (`only` : seulement ces réseaux). */
  private flush(st: State, block: number, only?: Set<number>) {
    for (const [n, v] of st.pend) {
      if (v <= 0n || (only && !only.has(n))) continue;
      this.add(block, `r${n}`, null, { type: "STAKING_REWARD", asset: this.asset(n), quantity: q9(v), notes: "Récompenses de staking Bittensor (hausse du staking entre deux dates, sans opération de ta part)" });
      st.pend.delete(n);
    }
  }
  private grow(st: State, to: Stakes) {
    for (const n of nets(st.stakes, to)) { const d = get(to, n) - get(st.stakes, n); if (d) st.pend.set(n, get(st.pend, n) + d); }
    st.stakes = to;
  }

  /** Opérations du bloc qui citent l'adresse : signataire, contenu, hash. */
  private async inBlock(block: number) {
    const [h] = await this.hash([block]), [r] = await this.must<{ block?: { extrinsics?: string[] } } | null>([{ method: "chain_getBlock", params: [h!] }]);
    const list = r?.block?.extrinsics; if (!Array.isArray(list)) throw new Error("bloc illisible");
    return list.map((x, index) => ({ x, index })).filter(({ x }) => x.toLowerCase().includes(this.key)).map(({ x, index }) => {
      const rd = Reader.of(x); rd.compact(); const body = rd.b.subarray(rd.i), signed = (body[0]! & 0x80) !== 0;
      const start = signed ? (body[1] === 0 ? 2 : 1) : 0, signer = signed && body.length > start + 32 ? body.slice(start, start + 32) : null;
      return { ref: { hash: `0x${hex(blake2b(rd.b, 32))}`, at: `${block}-${String(index).padStart(4, "0")}` }, signer: signer && { key: hex(signer), address: bittensorAddress(signer) }, call: signer ? body.subarray(start + 32) : body };
    }).sort((a, b) => Number(b.signer?.key === this.key) - Number(a.signer?.key === this.key));
  }
  /** Envois de TAO écrits dans une opération (seule ou groupée) : destinataire et montant. */
  private sends(call: Uint8Array): { to: Uint8Array; amount: bigint }[] {
    const out: { to: Uint8Array; amount: bigint }[] = [];
    for (let i = 0; i + 36 <= call.length; i++) {
      if (call[i] !== 5 || ![0, 3, 7].includes(call[i + 1]!) || call[i + 2] !== 0) continue; // Balances.transfer*
      try { const r = new Reader(call); r.i = i + 35; const amount = r.compact(); out.push({ to: call.slice(i + 3, i + 35), amount }); i = r.i - 1; } catch { /* autre chose */ }
    }
    return out;
  }

  /** Ce qui s'est passé au bloc `n` : `st` = juste avant. */
  private async record(st: State, n: number, after: Stakes, viaJump: boolean): Promise<void> {
    const ops = await this.inBlock(n), total = this.points.get(n)!.total;
    let free = total - st.total;
    const d: Stakes = new Map(nets(st.stakes, after).map((k) => [k, get(after, k) - get(st.stakes, k)]).filter(([, v]) => v) as [number, bigint][]);
    st.stakes = after; st.total = total;
    if (viaJump && !ops.length) { for (const [k, v] of d) st.pend.set(k, get(st.pend, k) + v); return; } // aucune opération : récompense versée d'un coup
    const mine = ops.filter((o) => o.signer?.key === this.key), op = mine[0] ?? ops[0] ?? null, ref = op?.ref ?? null;
    const other = op?.signer && op.signer.key !== this.key ? op.signer.address : null;
    const legs: Parameters<BittensorHistory["add"]>[] = [];
    const put = (k: string, t: Parameters<BittensorHistory["add"]>[3], r = ref) => legs.push([n, k, r, t]);

    // Envois de TAO : montants et destinataires écrits dans l'opération, retenus seulement s'ils expliquent la baisse
    let fee = 0n, sent = false;
    if (free < 0n) {
      const listed = ops.flatMap((o) => this.sends(o.call).filter((s) => hex(s.to) !== this.key).map((s) => ({ ...s, ref: o.ref })));
      const sum = listed.reduce((a, s) => a + s.amount, 0n), rest = -free - sum;
      if (listed.length && rest >= 0n && rest <= FEE_MAX) {
        sent = true; fee = rest; free = 0n;
        listed.forEach((s, i) => put(`o${i}`, { type: "TRANSFER_OUT", asset: "tao", quantity: q9(s.amount), notes: `Vers ${bittensorAddress(s.to)}`, ...(i === 0 && fee ? { feeAsset: "tao", feeAmount: q9(fee), feeKind: "NETWORK" as const } : {}) }, s.ref));
        fee = 0n;
      }
    }
    // « Tout envoyer » : destinataire écrit, montant = tout ce qui est parti (frais compris, ils ne sont pas séparables)
    const all = !sent && free < 0n && !d.size ? mine.map((o) => ({ o, i: o.call.length - 36 })).find(({ o, i }) => i >= 0 && o.call[i] === 5 && o.call[i + 1] === 4 && o.call[i + 2] === 0 && o.call[i + 35]! < 2) : undefined;
    if (all) { sent = true; put("o0", { type: "TRANSFER_OUT", asset: "tao", quantity: q9(free), notes: `Vers ${bittensorAddress(all.o.call.slice(all.i + 3, all.i + 35))} (tout le solde, frais compris)` }, all.o.ref); free = 0n; }
    // Récompense tombée au même bloc que l'opération : au plus 0,1 % du staking, et jamais si elle est la seule contrepartie
    const small = [...d].filter(([k, v]) => v > 0n && v <= (get(after, k) - v) / NOISE), big = [...d].filter(([k, v]) => v > 0n && !small.some(([x]) => x === k));
    const spent = free < -FEE_MAX || [...d].some(([, v]) => v < 0n);
    const lone = !sent && !big.length && spent && small.length ? small.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : -1;
    for (const [k, v] of small) if (k !== lone) { st.pend.set(k, get(st.pend, k) + v); d.delete(k); }

    // Staking de TAO (réseau 0) : même jeton, il reste à toi
    const root = get(d, 0); d.delete(0);
    let tao = free + root;
    const gives = [...d].filter(([, v]) => v < 0n).map(([k, v]) => ({ net: k, q: -v })), takes = [...d].filter(([, v]) => v > 0n).map(([k, v]) => ({ net: k, q: v }));
    if (tao < 0n && -tao <= FEE_MAX && (gives.length || !takes.length)) { fee = -tao; tao = 0n; }
    if (tao < 0n) gives.unshift({ net: 0, q: -tao }); else if (tao > 0n) takes.unshift({ net: 0, q: tao });
    const feeOf = () => { const f = fee; fee = 0n; return f ? { feeAsset: "tao", feeAmount: q9(f), feeKind: "NETWORK" as const } : {}; };

    if (gives.length && takes.length) {
      // Échange (TAO ↔ alpha, alpha ↔ alpha) ; plusieurs à la fois : répartis d'après leur valeur en TAO à ce bloc
      const need = gives.length > 1 || takes.length > 1 ? await this.prices(n, [...gives, ...takes].map((x) => x.net)) : new Map<number, bigint>();
      const worth = (x: { net: number; q: bigint }) => (x.net ? x.q * (need.get(x.net) ?? 0n) : x.q * 10n ** 9n);
      const single = gives.length === 1 && takes.length === 1;
      if (single || [...gives, ...takes].every((x) => worth(x) > 0n)) {
        const G = gives.reduce((a, x) => a + worth(x), 0n), T = takes.reduce((a, x) => a + worth(x), 0n);
        gives.forEach((g, i) => {
          let gLeft = g.q;
          takes.forEach((t, j) => {
            const gq = j === takes.length - 1 ? gLeft : (g.q * worth(t)) / T; gLeft -= gq;
            const before = gives.slice(0, i).reduce((a, x) => a + (t.q * worth(x)) / (G || 1n), 0n), tq = i === gives.length - 1 ? t.q - before : (t.q * worth(g)) / G;
            put(`s${i}_${j}`, { type: "SWAP", asset: this.asset(g.net), quantity: q9(gq), counterAsset: this.asset(t.net), counterQuantity: q9(tq), notes: g.net === 0 ? `TAO placés dans le sous-réseau ${t.net} (échangés contre son alpha)` : t.net === 0 ? `Sortie du sous-réseau ${g.net} : alpha rendus contre des TAO` : `Alpha du sous-réseau ${g.net} passés dans le sous-réseau ${t.net}`, ...feeOf() });
          });
        });
      } else {
        for (const g of gives) put(`g${g.net}`, { type: "TRANSFER_OUT", asset: this.asset(g.net), quantity: q9(g.q), notes: "Échange groupé Bittensor, répartition illisible", ...feeOf() });
        for (const t of takes) put(`t${t.net}`, { type: "TRANSFER_IN", asset: this.asset(t.net), quantity: q9(t.q), notes: "[coût manquant] Échange groupé Bittensor, répartition illisible", costBasisOverride: "0" });
      }
    } else if (takes.length && n === 1) {
      for (const t of takes) put(`t${t.net}`, { type: "TRANSFER_IN", asset: this.asset(t.net), quantity: q9(t.q), costBasisOverride: "0", notes: "[coût manquant] Solde déjà présent au départ de la blockchain Bittensor actuelle (mars 2023), dont l'histoire commence là" });
    } else if (takes.length) {
      for (const t of takes) put(`t${t.net}`, { type: "TRANSFER_IN", asset: this.asset(t.net), quantity: q9(t.q), notes: other ? `Depuis ${other}` : "Réception Bittensor (expéditeur non indiqué dans le bloc)" });
    } else {
      for (const g of gives) {
        const to = g.net ? this.stakeDest(mine) : null;
        put(`g${g.net}`, { type: "TRANSFER_OUT", asset: this.asset(g.net), quantity: q9(g.q), notes: to ? `Vers ${to}` : g.net ? "Alpha sortis de ton adresse" : "TAO dépensés sur Bittensor (enregistrement, sous-réseau ou envoi groupé), frais compris", ...feeOf() });
      }
    }
    if (root && !gives.length && !takes.length) put("d", { type: root > 0n ? "DELEGATE" : "UNDELEGATE", asset: "tao", quantity: q9(root), notes: root > 0n ? "TAO mis en staking" : "TAO retirés du staking", ...feeOf() });
    if (fee) put("f", { type: "FEE", asset: "tao", quantity: q9(fee), notes: "Frais Bittensor" });
    // les récompenses déjà gagnées d'un jeton qui sort sont inscrites avant sa sortie
    const out = new Set([...gives.map((g) => g.net), ...(sent ? [0] : [])]);
    if (out.size) { const had = [...st.pend].filter(([k, v]) => out.has(k) && v > 0n).map(([k]) => k); if (had.length) { await this.rate(n, had); this.flush(st, n, out); } }
    for (const l of legs) this.add(...l);
  }
  /** Destinataire d'un transfert de staking (SubtensorModule.transfer_stake), en fin d'opération. */
  private stakeDest(mine: { call: Uint8Array }[]): string | null {
    for (const { call: c } of mine) { const i = c.length - 78; if (i >= 0 && c[i] === 7 && c[i + 1] === 86) return bittensorAddress(c.slice(i + 2, i + 34)); }
    return null;
  }

  // ───────────── Parcours ─────────────
  /** Dates de contrôle après `from` : tous les 30 jours, et juste avant chaque 1er janvier (récompenses rangées dans la bonne année). */
  private async marks(from: number, to: number, count: number): Promise<number[]> {
    const grid: number[] = []; for (let b = (Math.floor(from / GRID) + 1) * GRID; b < to && grid.length < count; b += GRID) grid.push(b);
    const ends = grid.length < count ? [...grid, to] : grid, edge = [Math.floor(from / GRID) * GRID || 1, ...ends];
    await this.read(edge);
    const out = [...grid];
    for (let i = 1; i < edge.length; i++) {
      const a = edge[i - 1]!, b = edge[i]!, ta = this.points.get(a)!.ts, tb = this.points.get(b)!.ts, year = new Date(tb + 3_600_000).getUTCFullYear();
      if (new Date(ta + 3_600_000).getUTCFullYear() === year) continue;
      const limit = Date.UTC(year, 0, 1) - 3_600_000; // 1er janvier, minuit à Paris
      let g = Math.floor(a + ((limit - 3_600_000 - ta) / (tb - ta)) * (b - a));
      for (let k = 0; k < 4 && g > a && g < b; k++) {
        await this.read([g]);
        const off = this.points.get(g)!.ts - limit;
        if (off < 0 && off > -DAY / 4) break;
        g -= Math.ceil((off + 3_600_000) / 12_000);
      }
      if (g > from && g > a && g < b && this.points.has(g) && this.points.get(g)!.ts < limit) out.push(g);
    }
    return [...new Set(out)].sort((x, y) => x - y);
  }

  /** Lit de `cursor` jusqu'à l'instantané `head` ; s'arrête proprement si le temps manque. */
  async run(cursor: string | null, now: Snapshot): Promise<{ cursor: string | null; error?: string; pending?: Record<string, string> }> {
    let st = loadCursor(cursor), saved = cursor, keepTx = 0, keepRates = 0;
    const save = () => { saved = saveCursor(st!); keepTx = this.txs.length; keepRates = this.rates.length; this.advanced = true; };
    const day = (b: number) => new Date(this.points.get(b)!.ts).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    /** Récompenses pas encore inscrites, jusqu'au solde affiché. */
    const accrued = (at: State) => { const m = new Map(at.pend); for (const n of nets(at.stakes, now.stakes)) m.set(n, get(m, n) + get(now.stakes, n) - get(at.stakes, n)); return Object.fromEntries([...m].filter(([, v]) => v > 0n).map(([n, v]) => [this.asset(n), q9(v)])); };
    /** Rien ne s'est passé entre la fin de l'archive et le solde affiché : tout est expliqué. */
    const close = async (at: State) => {
      const quiet = at.total === now.total && (at.block === now.block || (await this.nextJump(0, at.stakes, 1, now.stakes, { left: 0 })) === null);
      if (!quiet) throw new Error("opération de ces dernières minutes, lue à la prochaine synchro");
      return { cursor: saved, pending: accrued(at) };
    };
    try {
      const tip = await this.tip(now.block), head = { block: tip };
      if (st && st.block >= tip) return await close(st); // archive en retard : rien de nouveau
      if (!st) { await this.read([1]); const [s] = await this.stakes([1]); st = { block: 1, total: 0n, stakes: new Map(), pend: new Map() }; if (this.points.get(1)!.total || s!.size) await this.record(st, 1, s!, false); save(); this.advanced = false; }
      await this.read([st.block, head.block]);
      if (this.points.get(st.block)!.total !== st.total || (tip === now.block && this.points.get(tip)!.total !== now.total)) throw new Error("les serveurs ne donnent pas le même solde");
      if (tip === now.block) this.stakesAt.set(tip, now.stakes);
      while (st.block < head.block) {
        const marks = await this.marks(st.block, head.block, 12), last = !marks.length || marks.at(-1)! + GRID >= head.block, stops = last ? [...marks, head.block] : marks;
        await this.stakes(stops);
        for (const to of stops) {
          this.ctx.onProgress?.(`Historique TAO : ${day(to)}…`);
          for (;;) {
            const change = await this.nextChange(st.block, to), end = change ? change - 1 : to;
            // d'abord les hausses ou baisses brusques du staking avant ce changement
            if (end > st.block) {
              const [s] = await this.stakes([end]), jump = await this.nextJump(st.block, st.stakes, end, s!, { left: 80 });
              if (jump) {
                const [a, b] = await this.stakes([jump - 1, jump]); await this.read([jump - 1, jump]);
                this.grow(st, a!); await this.record(st, jump, b!, true); st.block = jump; save(); continue;
              }
              if (!change && to === head.block) { // jusqu'à maintenant : récompenses du mois en cours, inscrites à la prochaine date
                this.grow(st, s!); st.block = to; st.total = this.points.get(to)!.total; return await close(st);
              }
              this.grow(st, s!); st.block = end; st.total = this.points.get(st.block)?.total ?? st.total;
            }
            if (!change) break;
            const [b] = await this.stakes([change]);
            await this.record(st, change, b!, false); st.block = change; save();
          }
          if (to === head.block) break;
          const [s] = await this.stakes([to]), held = nets(s!).filter((n) => get(s!, n));
          await this.rate(to, held); this.flush(st, to); save();
        }
        if (last) break;
      }
      return await close(st);
    } catch (e) {
      const at = loadCursor(saved);
      const upTo = at && this.points.get(at.block) ? `lu jusqu'au ${new Date(this.points.get(at.block)!.ts).toLocaleDateString("fr-FR")}, ` : "";
      return { cursor: saved, error: `Bittensor · historique à compléter (${upTo}${e instanceof Pause ? "la suite à la prochaine synchro" : (e as Error).message})` };
    } finally { this.txs.length = Math.min(this.txs.length, keepTx); this.rates.length = Math.min(this.rates.length, keepRates); }
  }
}
