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
  const hs = await rpc(ARCH, "chain_getBlockHash", [Array.from({ length: 12 }, () => a + Math.floor(Math.random() * (b - a)))]);
  for (const h of hs) { const r = await post(ARCH, { jsonrpc: "2.0", id: 1, method: "chain_getBlock", params: [h] }); for (const e of (r.j?.result?.block?.extrinsics ?? []) as string[]) { const x = Reader.of(e); x.compact(); const c = x.b.subarray(x.i); if (!(c[0]! & 0x80) || c[1] !== 0) continue; const body = hex(c.subarray(99)), m = /050[037]00([0-9a-f]{64})/.exec(body); if (m || /070[23]|075[4-9a]/.test(body.slice(0, 24))) { keys.set(hex(c.slice(2, 34)), c.slice(2, 34)); if (m) keys.set(m[1]!, Uint8Array.from(Buffer.from(m[1]!, "hex"))); } } }
}
const list = [...keys.values()]; out("comptes vus", list.length);
const some: { key: Uint8Array; n: number; free: number }[] = [];
for (const key of list.sort(() => Math.random() - 0.5)) { if (some.length >= 40) break; const v = await rpc(LIVE, "state_getStorage", [accKey(key), headHash]); if (!v) { some.push({ key, n: 0, free: 0 }); continue; } const r = Reader.of(v), n = Number(r.le(4)); if (n <= 400) some.push({ key, n, free: 1 }); await wait(300); }
// 2. index de Nova
const Q = (a: string, after?: string) => ({ query: `query($a:String!,$c:Cursor){_metadata{lastProcessedHeight targetHeight indexerHealthy} historyElements(first:100,after:$c,orderBy:TIMESTAMP_ASC,filter:{address:{equalTo:$a}}){totalCount pageInfo{hasNextPage endCursor} nodes{id blockNumber extrinsicIdx extrinsicHash timestamp extrinsic transfer assetTransfer swap reward}}}`, variables: { a, c: after ?? null } });
let same = 0, near = 0, tot = 0, first = 1e12, shown = false; const gaps: string[] = [];
for (const [i, s] of some.entries()) {
  const t = Date.now(), nodes: any[] = []; let cur: string | undefined, meta: any = null, fail = "";
  do { const r = await post(NOVA, Q(bittensorAddress(s.key), cur)); const d = r.j?.data; if (!d?.historyElements) { fail = `${r.status} ${r.text.slice(0, 300)}`; break; } if (!shown) { shown = true; out("Nova en-têtes", heads(r.h) || "aucun", "| exemple", JSON.stringify(d.historyElements.nodes[0] ?? null)); } meta = d._metadata; nodes.push(...d.historyElements.nodes); cur = d.historyElements.pageInfo.hasNextPage ? d.historyElements.pageInfo.endCursor : undefined; } while (cur && nodes.length < 1000);
  if (fail) { out("Nova échec", fail); if (i > 2) break; continue; }
  if (!i) out("Nova progression", meta, "tête", head);
  const mine = bittensorAddress(s.key), signed = new Set(nodes.filter((x) => (x.extrinsic || x.transfer?.from === mine) && x.extrinsicIdx != null).map((x) => `${x.blockNumber}-${x.extrinsicIdx}`)).size; tot++;
  if (nodes[0]) first = Math.min(first, nodes[0].blockNumber);
  if (s.n && signed === s.n) same++; else if (s.n && Math.abs(signed - s.n) <= 1) near++; else gaps.push(`${s.n}/${signed}`);
  if (i < 12) out(`compte ${i + 1}: signées ${s.n} index ${signed} lignes ${nodes.length} appels`, [...new Set(nodes.filter((x) => x.extrinsic).map((x) => `${x.extrinsic.module}.${x.extrinsic.call}`))].slice(0, 8).join(","), `${Date.now() - t} ms`);
}
out("Nova : comptes", tot, "identiques", same, "à 1 près", near, "autres (signées/index)", gaps.join(" "), "premier bloc", first);
{ const r = await Promise.all(Array.from({ length: 20 }, (_, i) => post(NOVA, Q(bittensorAddress(some[i % some.length]!.key))))); out("Nova : 20 appels ensemble", r.map((x) => x.status).join(",")); }

// 3. débit des archives
const NOW = "0xf0c365c3cf59d671eb72da0e7a4113c49f1f0515f462cdcf84e0f1d6045dfcbb", K = some[0]!.key;
const pool = await rpc(ARCH, "chain_getBlockHash", [Array.from({ length: 200 }, () => 1_000_000 + Math.floor(Math.random() * 8_000_000))]) as string[]; let next = 0; const h = () => pool[next++ % pool.length]!;
const kinds: Record<string, () => [string, unknown[]]> = { "état, blocs différents": () => ["state_queryStorageAt", [[accKey(K), NOW], h()]], "état, même bloc": () => ["state_queryStorageAt", [[accKey(K), NOW], pool[0]]], "staking": () => ["state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${hex(K)}`, pool[0]]], "contenu de bloc": () => ["chain_getBlock", [h()]], "numéro → hash": () => ["chain_getBlockHash", [[1 + next++, 5_000_000 + next, 7_000_000 + next]]] };
const limited = (r: any) => r.status === 429 || [-32004, -32005, -32029].includes(r.j?.error?.code);
const measure = async (u: string, name: string, until: number) => {
  const k = kinds[name]!, line: string[] = []; let run = 0, state = "ok", since = Date.now(), info = "", other = "";
  while (Date.now() < until) { const [method, params] = k(), r = await post(u, { jsonrpc: "2.0", id: 1, method, params }), lim = limited(r); if (!lim && !(r.j && "result" in r.j)) other = `${r.status} ${JSON.stringify(r.j?.error ?? r.text).slice(0, 160)}`;
    if (lim && !info) info = `${r.status} ${heads(r.h)} ${JSON.stringify(r.j?.error ?? r.text.slice(0, 200))}`;
    const s = lim ? "bloqué" : "ok"; if (s !== state) { line.push(`${state}:${run} en ${Math.round((Date.now() - since) / 1000)}s`); state = s; run = 0; since = Date.now(); } run++; await wait(lim ? 3000 : 250); }
  line.push(`${state}:${run} en ${Math.round((Date.now() - since) / 1000)}s`); out(new URL(u).hostname, "|", name, "|", line.join(" → "), "|", info, other && `| autre ${other}`);
};
for (const n of Object.keys(kinds)) await measure(ARCH, n, Date.now() + (n.startsWith("état, blocs") ? 240_000 : 100_000));
await measure(ONF, "état, blocs différents", Date.now() + 200_000);
for (const u of ["https://archive.minersunion.ai", LIVE, "https://lite.chain.opentensor.ai", "https://bittensor.api.onfinality.io/public", "https://bittensor-public.nodies.app"]) { const r = await post(u, { jsonrpc: "2.0", id: 1, method: "state_queryStorageAt", params: [[NOW], pool[1]] }); out(new URL(u).hostname, r.status, JSON.stringify(r.j ?? r.text).slice(0, 200)); }
out("terminé");
