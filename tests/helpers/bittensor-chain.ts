/** Blockchain Bittensor simulée : soldes, staking, récompenses, blocs et formats d'époque. Tout est INVENTÉ. */
import { blake2b, bittensorAddress } from "../../src/blockchain/bittensor/codec";

export const TAO = 1_000_000_000n;
export const KEY = "d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d"; // « Alice », exemple public de Substrate
export const VAL = "11".repeat(32), BOB = "22".repeat(32), EVE = "33".repeat(32);
export const addr = (k: string) => bittensorAddress(Uint8Array.from(Buffer.from(k, "hex")));
export const le = (n: bigint | number, size: number) => { let x = BigInt(n), o = ""; for (let i = 0; i < size; i++) { o += Number(x & 255n).toString(16).padStart(2, "0"); x >>= 8n; } return o; };
export const compact = (v: bigint | number) => { const n = BigInt(v); if (n < 64n) return le(n << 2n, 1); if (n < 16384n) return le((n << 2n) | 1n, 2); if (n < 1n << 30n) return le((n << 2n) | 2n, 4); let s = 4; while (n >> BigInt(8 * s)) s++; return le(((s - 4) << 2) | 3, 1) + le(n, s); };
const u16 = (n: number) => le(n, 2);
export const signed = (who: string, call: string) => { const b = "84" + "00" + who + "01" + "ab".repeat(64) + "00" + "04" + "00" + call; return "0x" + compact(b.length / 2) + b; };
export const hashOf = (x: string) => "0x" + Buffer.from(blake2b(Uint8Array.from(Buffer.from(x.slice(2), "hex")), 32)).toString("hex");
export const call = {
  transfer: (to: string, q: bigint) => "0503" + "00" + to + compact(q),
  batch: (...l: string[]) => "0b02" + compact(l.length) + l.join(""),
  addStake: (net: number, q: bigint) => "0702" + VAL + u16(net) + le(q, 8), removeStake: (net: number, q: bigint) => "0703" + VAL + u16(net) + le(q, 8),
  swapStake: (a: number, b: number, q: bigint) => "0757" + VAL + u16(a) + u16(b) + le(q, 8),
  transferStake: (to: string, net: number, q: bigint) => "0756" + to + VAL + u16(net) + u16(net) + le(q, 8),
  weights: () => "0700" + u16(1) + "0400" + "00",
};
/** Changement à un bloc : solde libre, staking par sous-réseau, opérations écrites dans le bloc. */
export interface Move { block: number; free?: bigint; stake?: Record<number, bigint>; ext?: string[] }
export const DTAO = 4_920_351;
const T0 = Date.UTC(2023, 2, 20, 12), H = (b: number) => "0x" + b.toString(16).padStart(64, "0");
export const timeOf = (b: number) => new Date(T0 + b * 12_000);
export const blockAt = (iso: string) => Math.round((Date.parse(iso) - T0) / 12_000);

export function chain(moves: Move[], o: { head: number; /** hausse par période de 360 blocs, en millionièmes du staking */ yield?: Record<number, bigint>; prices?: Record<number, bigint>; limit?: number; down?: RegExp; /** blocs de retard des archives, au départ */ late?: number; /** clés vides oubliées dans les réponses groupées */ sparse?: boolean; tweak?: (method: string, params: any[], result: unknown) => unknown } = { head: 9_000_000 }) {
  const list = [...moves].sort((a, b) => a.block - b.block), seen: { url: string; calls: number }[] = [];
  let clock = Date.UTC(2026, 11, 1), spent = new Map<string, { at: number; n: number }>();
  const state = (block: number) => {
    let free = 0n, at = 0; const s = new Map<number, bigint>();
    const grow = (to: number) => { const n = BigInt(Math.floor(to / 360) - Math.floor(at / 360)); for (const [k, v] of s) s.set(k, v + ((v * (o.yield?.[k] ?? 0n)) / 1_000_000n) * n); at = to; };
    for (const m of list) { if (m.block > block) break; grow(m.block); free += m.free ?? 0n; for (const [k, v] of Object.entries(m.stake ?? {})) s.set(Number(k), (s.get(Number(k)) ?? 0n) + v); }
    grow(block); for (const [k, v] of s) if (!v) s.delete(k);
    if (free < 0n || [...s.values()].some((v) => v < 0n)) throw new Error(`scénario impossible au bloc ${block}`);
    return { free, s };
  };
  const cache = new Map<number, ReturnType<typeof state>>(), st = (b: number) => cache.get(b) ?? cache.set(b, state(b)).get(b)!;
  const price = (n: number) => (n ? o.prices?.[n] ?? 50_000_000n : TAO);
  const stakes = (b: number, form: string) => {
    const vec = form.length === 68; if (b < 1_130_000 || (b < DTAO) !== vec) throw new Error("Execution failed: method is not found");
    const rows = [...st(b).s].map(([n, q]) => VAL + KEY + (b < DTAO ? compact(q) : compact(n) + compact(q) + compact(0) + compact(77) + compact(0) + (b < DTAO + 40_000 ? "" : compact(0)) + "01")), raw = compact(rows.length) + rows.join("");
    return "0x" + (vec ? compact(raw.length / 2) + raw : raw);
  };
  const answer = (method: string, p: any[], url: string): unknown => {
    const at = () => parseInt(String(p.at(-1)).slice(2), 16);
    if (method === "chain_getFinalizedHead") return H(/archive|onfinality/.test(url) ? o.head - (o.late ?? 0) : o.head);
    if (method === "chain_getHeader") return { number: "0x" + at().toString(16) };
    if (method === "chain_getBlockHash") return p[0].map((b: number) => (b > o.head - (o.late ?? 0) ? null : H(b)));
    if (method === "chain_getBlock") { const b = at(); return { block: { extrinsics: ["0x280402000b" + "00".repeat(6), signed(EVE, call.transfer(BOB, 5n * TAO)), ...list.filter((m) => m.block === b).flatMap((m) => m.ext ?? [])] } }; }
    const one = (k: string, b: number): string | null => {
      if (k.startsWith("0xf0c365")) return "0x" + le(timeOf(b).getTime(), 8);
      if (k.startsWith("0x26aa")) { const f = st(b).free; return f ? "0x" + le(5, 4) + le(0, 4) + le(1, 4) + le(0, 4) + le(f, 8) + le(0, 8) + le(0, 8) + le(0, b < 3_000_000 ? 8 : 16) : null; }
      if (k.includes("c09242ffe65c")) { const v = [...st(b).s.values()].reduce((a, x) => a + x, 0n); return v ? "0x" + le(v, 8) : null; }
      const n = Buffer.from(k.slice(-4), "hex").readUInt16LE();
      if (k.includes("7a57dce016")) return "0x" + le(price(n) * 1000n, 8);
      if (k.includes("2ce12f7007")) return "0x" + le(TAO * 1000n, 8);
      if (k.includes("306afce653")) return "0x" + u16(n ? 1 : 0);
      return null;
    };
    if (method === "state_getStorage") return one(p[0], at());
    if (method === "state_queryStorageAt") { const b = at(); return [{ block: p[1], changes: p[0].map((k: string) => [k, one(k, b)]).filter((x: any[]) => !o.sparse || x[1] !== null) }]; }
    if (method === "state_call") {
      const b = at();
      if (p[0].startsWith("StakeInfo")) return stakes(b, p[1]);
      if (b < 7_500_000 && b !== o.head) throw new Error("Execution failed: method is not found");
      return "0x" + compact(3) + [0, 64, 9].map((n) => u16(n) + le(price(n), 8)).join("");
    }
    throw new Error("Method not found");
  };
  const fetchFn = async (url: string, rq?: RequestInit) => {
    if (!rq?.body || !/opentensor|onfinality|blockmachine/.test(url)) return new Response("", { status: 503 });
    if (o.down?.test(url)) return new Response("", { status: 503 });
    const body = JSON.parse(String(rq.body)), all = Array.isArray(body) ? body : [body]; seen.push({ url, calls: all.length }); clock += 200;
    const out = all.map((b: any) => {
      if (Array.isArray(body) && /onfinality/.test(url)) return { jsonrpc: "2.0", id: b.id, error: { code: -32029, message: "Too Many Requests" } }; // lots refusés, comme en vrai
      if (o.limit && /archive|onfinality/.test(url)) {
        const w = spent.get(url); if (!w || clock - w.at > 60_000) spent.set(url, { at: clock, n: 0 });
        if (++spent.get(url)!.n > o.limit) return { jsonrpc: "2.0", id: b.id, error: { code: -32004, message: "Historical work rate limit exceeded" } };
      }
      try { const r = answer(b.method, b.params, url); return { jsonrpc: "2.0", id: b.id, result: o.tweak ? o.tweak(b.method, b.params, r) : r }; } catch (e) { return { jsonrpc: "2.0", id: b.id, error: { code: 4003, message: (e as Error).message } }; }
    });
    return Response.json(Array.isArray(body) ? out : out[0]);
  };
  return { fetchFn: fetchFn as never, seen, state: st, clock: { now: () => clock, sleep: async (ms: number) => { clock += ms; } }, requests: () => seen.reduce((a, x) => a + x.calls, 0) };
}
