/** Contrôle anonyme : le vrai code d'Orbit lit l'historique Bittensor de comptes pris AU HASARD. Rien qui identifie un compte n'est affiché. */
const ROOT = process.env.ORBIT ?? "/home/claude/orbit";
const { BittensorConnector } = await import(`${ROOT}/src/blockchain/bittensor/connector.ts`);
const { bittensorAddress, blake2b, Reader } = await import(`${ROOT}/src/blockchain/bittensor/codec.ts`);
const { BITTENSOR_ARCHIVES } = await import(`${ROOT}/src/blockchain/bittensor/history.ts`);
const { Dec } = await import(`${ROOT}/src/core/index.ts`);
const T0 = Date.now(), LIMIT = Number(process.env.MINUTES ?? 40) * 60_000;
const out = (...a: unknown[]) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, a.join(" ").replace(/(0x)?[0-9a-fA-F]{24,}|\b[1-9A-HJ-NP-Za-km-z]{40,}\b/g, "…").slice(0, 900));
let http = 0, lectures = 0, sim: any = null;
if (process.env.SIM) { const h = await import(`${ROOT}/tests/helpers/bittensor-chain.ts`); sim = h.chain([{ block: 2_000_000, free: 9n * h.TAO, ext: [h.signed(h.BOB, h.call.transfer(h.KEY, 9n * h.TAO))] }, { block: 7_000_000, free: -h.TAO, stake: { 64: 20n * h.TAO }, ext: [h.signed(h.KEY, h.call.addStake(64, h.TAO))] }], { head: 9_000_000, yield: { 64: 40n } }); }
const f = (async (u: string, q: any) => { http++; const b = JSON.parse(q.body); lectures += Array.isArray(b) ? b.length : 1; return sim ? sim.fetchFn(u, q) : fetch(u, q); }) as any;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method: string, params: unknown[]) => { for (let k = 0; ; k++) { for (const u of BITTENSOR_ARCHIVES) { try { const r = await f(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); if (r.ok) { const j = await r.json(); if ("result" in j) return j.result; } } catch { /* suivant */ } } if (k > 5) throw new Error(`${method} sans réponse`); await wait(20_000); } };
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const headHash = await rpc("chain_getFinalizedHead", []), head = Number((await rpc("chain_getHeader", [headHash])).number); out("dernier bloc", head);
const nonce = async (k: Uint8Array) => { const v = await rpc("state_getStorage", [`0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9${hex(blake2b(k, 16))}${hex(k)}`, headHash]); return v ? Number(Reader.of(v).le(4)) : 0; };
// signataires de blocs tirés au hasard à plusieurs époques, encore peu actifs aujourd'hui
const picked: { key: Uint8Array; n: number; era: string }[] = [], seen = new Set<string>();
for (const [era, a, b] of [["2023", 1_200_000, 2_100_000], ["2024", 2_300_000, 4_400_000], ["2025", 5_000_000, 7_000_000], ["2026", 7_300_000, head - 1000], ["2024", 2_300_000, 4_800_000], ["2025", 5_000_000, 7_000_000]] as [string, number, number][]) {
  for (let t = 0, ok = false; t < 14 && !ok; t++) {
    const [h] = await rpc("chain_getBlockHash", [[a + Math.floor(Math.random() * (b - a))]]), x = (await rpc("chain_getBlock", [h]))?.block?.extrinsics ?? [];
    for (const e of x as string[]) {
      const r = Reader.of(e); r.compact(); const c = r.b.subarray(r.i); if (!(c[0]! & 0x80) || c[1] !== 0) continue;
      const key = c.slice(2, 34), id = hex(key); if (seen.has(id) || seen.size > 90) continue; seen.add(id);
      const n = await nonce(key); if (n >= 3 && n <= 30) { picked.push({ key, n, era }); ok = true; break; }
    }
  }
}
if (sim) { picked.length = 0; picked.push({ key: Uint8Array.from(Buffer.from("d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d", "hex")), n: 5, era: "simulé" }); }
out("comptes choisis", picked.length, "sur", seen.size, "regardés");
let bad = 0;
for (const [i, p] of picked.entries()) {
  if (Date.now() - T0 > LIMIT) { out("temps écoulé, comptes restants :", picked.length - i); break; }
  const t = Date.now(), h0 = http, l0 = lectures, con = new BittensorConnector(f), txs: any[] = []; let cursor: string | null = null, steps = 0, r: any, rates = 0;
  try {
    do { const was = cursor; r = await con.sync({ walletId: "w", address: bittensorAddress(p.key), cursor, ownedAddresses: new Map(), currency: "EUR" }); txs.push(...r.transactions); rates += r.rates?.length ?? 0; cursor = r.cursor; steps++; if (cursor === was) break; } while (r.historyError && Date.now() - T0 < LIMIT);
    const q = new Map<string, any>(), add = (a: string, x: any, s = 1) => q.set(a, (q.get(a) ?? Dec.ZERO).add(s > 0 ? Dec.from(x) : Dec.from(x).neg()));
    for (const x of txs) { if (["TRANSFER_IN", "STAKING_REWARD"].includes(x.type)) add(x.asset, x.quantity); if (["TRANSFER_OUT", "FEE", "SWAP"].includes(x.type)) add(x.asset, x.quantity, -1); if (x.type === "SWAP") add(x.counterAsset, x.counterQuantity); if (x.feeAmount) add(x.feeAsset, x.feeAmount, -1); }
    for (const [a, x] of Object.entries(r.accrued ?? {})) add(a, x);
    const real = new Map(r.balances.map((b: any) => [b.assetId, Dec.from(b.liquid).add(b.staked)])), all = new Set([...q.keys(), ...real.keys()]) as Set<string>, off = [...all].filter((a) => (q.get(a) ?? Dec.ZERO).sub((real.get(a) as any) ?? Dec.ZERO).abs().gt("0.00000001"));
    const kinds: Record<string, number> = {}; for (const x of txs) { const k = x.type + (/coût manquant/.test(x.notes) ? "(coût?)" : "") + (/dépensés/.test(x.notes) ? "(dépense)" : "") + (/non indiqué/.test(x.notes) ? "(sans expéditeur)" : ""); kinds[k] = (kinds[k] ?? 0) + 1; }
    const signedOps = new Set(txs.filter((x) => x.txHash && !/^Depuis/.test(x.notes)).map((x) => x.txHash)).size;
    if (off.length || r.historyError) bad++;
    out(`compte ${i + 1} (${p.era}) :`, r.historyError ? `INCOMPLET ${r.historyError}` : off.length ? `ÉCART sur ${off.length} jeton(s)` : "TOTAL EXACT", "| signées", p.n, "retrouvées", signedOps, "|", JSON.stringify(kinds), "| jetons", all.size, "cours", rates, "| étapes", steps, "requêtes", http - h0, "lectures", lectures - l0, "durée", Math.round((Date.now() - t) / 1000) + "s");
  } catch (e) { bad++; out(`compte ${i + 1} : ERREUR`, (e as Error).message); }
}
out("terminé, en défaut :", bad, picked.length < 4 ? "TROP PEU DE COMPTES" : "");
if (bad || picked.length < 4) process.exit(1);
