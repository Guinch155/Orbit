/** Mesures anonymes : index public de Nova et débit des archives Bittensor. Comptes au hasard, jamais affichés. */
const ROOT = process.env.ORBIT ?? "/home/claude/orbit";
const { bittensorAddress, blake2b, Reader } = await import(`${ROOT}/src/blockchain/bittensor/codec.ts`);
const T0 = Date.now(), sec = () => Math.round((Date.now() - T0) / 1000), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mask = (s: string) => s.replace(/(0x)?[0-9a-fA-F]{24,}|\b[1-9A-HJ-NP-Za-km-z]{40,}\b/g, "…");
const out = (...a: unknown[]) => console.log(`[${String(sec()).padStart(5)}s]`, mask(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")).slice(0, 1200));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const ARCH = "https://archive.chain.opentensor.ai", ONF = "https://bittensor-finney.api.onfinality.io/public", LIVE = "https://entrypoint-finney.opentensor.ai", NOVA = "https://subquery-history-bittensor-prod.novasama-tech.org";
const post = async (u: string, body: unknown, ms = 20_000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: c.signal }), text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { /* texte */ } return { status: r.status, h: r.headers, j, text }; } catch (e) { return { status: 0, h: new Headers(), j: null, text: (e as Error).message }; } finally { clearTimeout(t); } };
const rpc = async (u: string, method: string, params: unknown[]) => { for (let k = 0; k < 6; k++) { const r = await post(u, { jsonrpc: "2.0", id: 1, method, params }); if (r.j && "result" in r.j) return r.j.result; await wait(3000); } throw new Error(method); };
const heads = (h: Headers) => [...h].filter(([k]) => /limit|retry|remaining|reset|access-control-allow-origin/i.test(k)).map(([k, v]) => `${k}=${v}`).join(" ");
const headHash = await rpc(LIVE, "chain_getFinalizedHead", []), head = Number((await rpc(LIVE, "chain_getHeader", [headHash])).number);
const accKey = (k: Uint8Array) => `0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9${hex(blake2b(k, 16))}${hex(k)}`;

// 1. comptes au hasard : signataires de blocs anciens et récents
const keys = new Map<string, Uint8Array>();
for (const [a, b] of [[1_300_000, 2_000_000], [2_400_000, 4_700_000], [5_000_000, 7_000_000], [7_300_000, head - 1000]] as const) {
  const hs = await rpc(ONF, "chain_getBlockHash", [Array.from({ length: 8 }, () => a + Math.floor(Math.random() * (b - a)))]);
  for (const h of hs) { const r = await post(ONF, { jsonrpc: "2.0", id: 1, method: "chain_getBlock", params: [h] }); await wait(300); for (const e of (r.j?.result?.block?.extrinsics ?? []) as string[]) { const x = Reader.of(e); x.compact(); const c = x.b.subarray(x.i); if (!(c[0]! & 0x80) || c[1] !== 0) continue; const body = hex(c.subarray(99)), m = /050[037]00([0-9a-f]{64})/.exec(body); if (m || /070[23]|075[4-9a]/.test(body.slice(0, 24))) { keys.set(hex(c.slice(2, 34)), c.slice(2, 34)); if (m) keys.set(m[1]!, Uint8Array.from(Buffer.from(m[1]!, "hex"))); } } }
}
const list = [...keys.values()]; out("comptes vus", list.length);
let odds = 0; const some: { key: Uint8Array; n: number; free: number }[] = [];
for (const key of list.sort(() => Math.random() - 0.5)) { if (some.length >= 30) break; let v: any = null; for (const u of [LIVE, "https://lite.chain.opentensor.ai", "https://rpc.blockmachine.io", LIVE]) { const r = await post(u, { jsonrpc: "2.0", id: 1, method: "state_getStorage", params: [accKey(key)] }); if (r.j && "result" in r.j) { v = r.j.result; break; } if (!odds++) out("lecture du solde actuel refusée", new URL(u).hostname, r.status, heads(r.h), r.text.slice(0, 200)); await wait(1000); } if (!v) continue; const r = Reader.of(v), n = Number(r.le(4)); if (n >= 3 && n <= 60) some.push({ key, n, free: 1 }); await wait(300); }
// 2. index de Nova
const Q = (a: string, after?: string) => ({ query: `query($a:String!,$c:Cursor){_metadata{lastProcessedHeight targetHeight indexerHealthy} historyElements(first:100,after:$c,orderBy:TIMESTAMP_ASC,filter:{address:{equalTo:$a}}){totalCount pageInfo{hasNextPage endCursor} nodes{id blockNumber extrinsicIdx extrinsicHash timestamp extrinsic transfer assetTransfer swap reward}}}`, variables: { a, c: after ?? null } });
let same = 0, near = 0, tot = 0, first = 1e12, shown = false; const gaps: string[] = [];
for (const [i, s] of some.entries()) {
  const t = Date.now(), nodes: any[] = []; let cur: string | undefined, meta: any = null, fail = "";
  do { const r = await post(NOVA, Q(bittensorAddress(s.key), cur)); const d = r.j?.data; if (!d?.historyElements) { fail = `${r.status} ${r.text.slice(0, 300)}`; break; } if (!shown) { shown = true; out("Nova en-têtes", heads(r.h) || "aucun", "| exemple", JSON.stringify(d.historyElements.nodes[0] ?? null)); } meta = d._metadata; nodes.push(...d.historyElements.nodes); cur = d.historyElements.pageInfo.hasNextPage ? d.historyElements.pageInfo.endCursor : undefined; } while (cur && nodes.length < 600);
  if (fail) { out("Nova échec", fail); if (i > 6) break; continue; }
  if (!i) out("Nova progression", meta, "tête", head);
  const mine = bittensorAddress(s.key), signed = new Set(nodes.filter((x) => (x.extrinsic || x.transfer?.from === mine) && x.extrinsicIdx != null).map((x) => `${x.blockNumber}-${x.extrinsicIdx}`)).size; tot++;
  if (nodes[0]) first = Math.min(first, nodes[0].blockNumber);
  if (s.n && signed === s.n) same++; else if (s.n && Math.abs(signed - s.n) <= 1) near++; else gaps.push(`${s.n}/${signed}`);
  if (i < 30) out(`compte ${i + 1}: signées ${s.n} index ${signed} lignes ${nodes.length} appels`, [...new Set(nodes.filter((x) => x.extrinsic).map((x) => `${x.extrinsic.module}.${x.extrinsic.call}`))].slice(0, 8).join(","), `${Date.now() - t} ms`);
}
out("Nova : comptes", tot, "identiques", same, "à 1 près", near, "autres (signées/index)", gaps.join(" "), "premier bloc", first);
{ const r = await Promise.all(Array.from({ length: 20 }, (_, i) => post(NOVA, Q(bittensorAddress(some[i % some.length]!.key))))); out("Nova : 20 appels ensemble", r.map((x) => x.status).join(",")); }

// 3. débit d'OnFinality dans les conditions d'une vraie lecture (blocs toujours différents), puis de l'archive officielle
const NOW = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb", K = some[0]!.key;
const fresh: string[] = []; for (let i = 0; i < 6; i++) fresh.push(...(await rpc(ONF, "chain_getBlockHash", [Array.from({ length: 100 }, () => 5_000_000 + Math.floor(Math.random() * 4_700_000))])) as string[]);
let next = 0; const h = () => fresh[next++ % fresh.length]!;
const state = () => ["state_queryStorageAt", [[accKey(K), NOW], h()]] as const, single = () => ["state_getStorage", [accKey(K), h()]] as const, stake = () => ["state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${hex(K)}`, h()]] as const, block = () => ["chain_getBlock", [h()]] as const;
const bench = async (u: string, name: string, make: () => readonly [string, unknown[]], workers: number, gap: number, seconds: number) => {
  const until = Date.now() + seconds * 1000, log: string[] = []; let ok = 0, lim = 0, info = "", odd = ""; const slots = new Map<number, [number, number]>(), start = Date.now();
  await Promise.all(Array.from({ length: workers }, async () => { while (Date.now() < until) { const [method, params] = make(), r = await post(u, { jsonrpc: "2.0", id: 1, method, params }), k = Math.floor((Date.now() - start) / 10_000), c = slots.get(k) ?? slots.set(k, [0, 0]).get(k)!; const L = r.status === 429 || [-32004, -32005, -32029].includes(r.j?.error?.code); if (L) { lim++; c[1]++; info ||= `${r.status} ${heads(r.h)} ${JSON.stringify(r.j?.error ?? r.text.slice(0, 200))}`; await wait(2000); } else if (r.j && "result" in r.j) { ok++; c[0]++; } else odd ||= `${r.status} ${JSON.stringify(r.j?.error ?? r.text).slice(0, 160)}`; await wait(gap); } }));
  out(new URL(u).hostname, "|", name, `${workers}×, ${gap} ms`, "| ok", ok, "refus", lim, "| par 10 s :", [...slots].map(([, c]) => `${c[0]}/${c[1]}`).join(" "), "|", info, odd && `| autre ${odd}`);
};
await bench(ONF, "solde (requête groupée)", state, 1, 250, 60);
await bench(ONF, "solde (simple)", single, 1, 250, 40);
await bench(ONF, "staking", stake, 1, 250, 60);
await bench(ONF, "bloc", block, 1, 250, 40);
await bench(ONF, "solde (requête groupée)", state, 4, 450, 60);
await bench(ONF, "solde (requête groupée)", state, 1, 1000, 90);
await bench(ONF, "staking", stake, 1, 1500, 60);
await bench(ONF, "solde (requête groupée)", state, 1, 250, 120);
out("terminé");
