/** Contrôle anonyme : le vrai code d'Orbit lit l'historique Bittensor de comptes pris AU HASARD. Rien qui identifie un compte n'est affiché. */
const ROOT = process.env.ORBIT ?? "/home/claude/orbit";
const { BittensorConnector } = await import(`${ROOT}/src/blockchain/bittensor/connector.ts`);
const { bittensorAddress, blake2b, Reader } = await import(`${ROOT}/src/blockchain/bittensor/codec.ts`);
const { BITTENSOR_ARCHIVES } = await import(`${ROOT}/src/blockchain/bittensor/history.ts`);
const { Dec } = await import(`${ROOT}/src/core/index.ts`);
const T0 = Date.now(), LIMIT = Number(process.env.MINUTES ?? 45) * 60_000;
const out = (...a: unknown[]) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, a.join(" ").replace(/(0x)?[0-9a-fA-F]{24,}|\b[1-9A-HJ-NP-Za-km-z]{40,}\b/g, "…").slice(0, 900));
let http = 0, lectures = 0, sim: any = null;
if (process.env.SIM) { const h = await import(`${ROOT}/tests/helpers/bittensor-chain.ts`); sim = h.chain([{ block: 2_000_000, free: 9n * h.TAO, ext: [h.signed(h.BOB, h.call.transfer(h.KEY, 9n * h.TAO))] }, { block: 7_000_000, free: -h.TAO, stake: { 64: 20n * h.TAO }, ext: [h.signed(h.KEY, h.call.addStake(64, h.TAO))] }], { head: 9_000_000, yield: { 64: 40n } }); }
const f = (async (u: string, q: any) => { http++; const b = JSON.parse(q.body); lectures += Array.isArray(b) ? b.length : 1; if (sim) return sim.fetchFn(u, q); const t = Date.now(), k = `${new URL(u).hostname.split(".")[0]} ${b.method}${b.method === "state_call" ? ` ${String(b.params[0]).split("_").slice(1).join("_").slice(0, 22)}` : ""}`, m = stats[k] ??= { n: 0, ms: 0, max: 0, bad: {} }; const bad = (x: string) => { m.bad[x] = (m.bad[x] ?? 0) + 1; }; try { const r = await fetch(u, q), text = await r.text(), d = Date.now() - t; m.n++; m.ms += d; m.max = Math.max(m.max, d); if (!r.ok) bad(`HTTP ${r.status}`); else { const e = JSON.parse(text)?.error; if (e) bad(`${e.code} ${String(e.message).slice(0, 90)}`); } return new Response(text, { status: r.status }); } catch (e) { bad(`${(e as Error).name} ${Math.round((Date.now() - t) / 1000)}s`); throw e; } }) as any;
const stats: Record<string, { n: number; ms: number; max: number; bad: Record<string, number> }> = {};
const report = () => { for (const [k, m] of Object.entries(stats)) { out("  ·", k, "n", m.n, "moy", Math.round(m.ms / (m.n || 1)), "ms max", m.max, JSON.stringify(m.bad)); delete stats[k]; } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method: string, params: unknown[]): Promise<any> => { for (let k = 0; ; k++) { for (const u of BITTENSOR_ARCHIVES) { try { const r = await f(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); if (r.ok) { const j = await r.json(); if ("result" in j) return j.result; } } catch { /* suivant */ } } if (k > 5) throw new Error(`${method} sans réponse`); await wait(20_000); } };
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const headHash = await rpc("chain_getFinalizedHead", []), head = Number((await rpc("chain_getHeader", [headHash])).number); out("dernier bloc", head);
const lot = async (urls: string[], calls: [string, unknown[]][]): Promise<any[]> => { const res: any[] = []; for (const [method, params] of calls) { let ok = false; for (let k = 0; !ok; k++) { if (k > 12) throw new Error("sans réponse"); const u = urls[k % urls.length]!; try { const r = await f(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), j = r.ok ? await r.json() : null; if (j && "result" in j) { res.push(j.result); ok = true; } } catch { /* suivant */ } await wait(ok ? 200 : 4_000); } } return res; };
const LIVE = ["https://entrypoint-finney.opentensor.ai", "https://lite.chain.opentensor.ai", "https://bittensor-finney.api.onfinality.io/public"];
const accKey = (k: Uint8Array) => `0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9${hex(blake2b(k, 16))}${hex(k)}`;
const picked: { key: Uint8Array; n: number; era: string }[] = [], seen = new Set<string>(), t0 = Date.now();
// signataires et destinataires d'envois ou de staking, dans des blocs tirés au hasard à plusieurs époques ; peu actifs aujourd'hui
for (const [era, a, b, want] of [["2023", 1_200_000, 2_100_000, 1], ["2024", 2_300_000, 4_800_000, 2], ["2025", 5_000_000, 7_000_000, 3], ["2026", 7_300_000, head - 1000, 2]] as [string, number, number, number][]) {
  let got = 0;
  for (let t = 0; !sim && t < 6 && got < want; t++) {
    const blocks = Array.from({ length: 15 }, () => a + Math.floor(Math.random() * (b - a))), hs = await rpc("chain_getBlockHash", [blocks]), found = new Map<string, Uint8Array>();
    for (const x of await lot(BITTENSOR_ARCHIVES.slice(0, 1), hs.map((h: string) => ["chain_getBlock", [h]]))) for (const e of (x?.block?.extrinsics ?? []) as string[]) {
      const r = Reader.of(e); r.compact(); const c = r.b.subarray(r.i); if (!(c[0]! & 0x80) || c[1] !== 0) continue;
      const body = hex(c.subarray(99)), m = /050[037]00([0-9a-f]{64})/.exec(body), stake = /070[23]|075[4-9a]/.test(body.slice(0, 24)); if (!m && !stake) continue;
      for (const k of [c.slice(2, 34), ...(m ? [Uint8Array.from(Buffer.from(m[1]!, "hex"))] : [])]) if (!seen.has(hex(k))) { seen.add(hex(k)); found.set(hex(k), k); }
    }
    const list = [...found.values()], acc = await lot(LIVE, list.map((k) => ["state_getStorage", [accKey(k), headHash]]));
    const good = list.map((key, i) => ({ key, era, n: acc[i] ? Number(Reader.of(acc[i]).le(4)) : 0 })).filter((x) => x.n >= 2 && x.n <= 30).sort(() => Math.random() - 0.5);
    for (const g of good.slice(0, want - got)) { picked.push(g); got++; }
  }
}
out("sélection", Math.round((Date.now() - t0) / 1000) + "s");
if (sim) { picked.length = 0; picked.push({ key: Uint8Array.from(Buffer.from("d43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d", "hex")), n: 5, era: "simulé" }); }
report();
out("comptes choisis", picked.length, "sur", seen.size, "regardés");
let bad = 0;
for (const [i, p] of picked.entries()) {
  if (Date.now() - T0 > LIMIT) { out("temps écoulé, comptes restants :", picked.length - i); break; }
  const t = Date.now(), h0 = http, l0 = lectures, con = new BittensorConnector(f), txs: any[] = []; let cursor: string | null = null, steps = 0, r: any, rates = 0;
  try {
    do { const was = cursor; r = await con.sync({ walletId: "w", address: bittensorAddress(p.key), cursor, ownedAddresses: new Map(), currency: "EUR" }); txs.push(...r.transactions); rates += r.rates?.length ?? 0; cursor = r.cursor; steps++; if (cursor === was) break; } while (r.historyError && Date.now() - T0 < LIMIT && Date.now() - t < 7_200_000);
    const q = new Map<string, any>(), add = (a: string, x: any, s = 1) => q.set(a, (q.get(a) ?? Dec.ZERO).add(s > 0 ? Dec.from(x) : Dec.from(x).neg()));
    for (const x of txs) { if (["TRANSFER_IN", "STAKING_REWARD"].includes(x.type)) add(x.asset, x.quantity); if (["TRANSFER_OUT", "FEE", "SWAP"].includes(x.type)) add(x.asset, x.quantity, -1); if (x.type === "SWAP") add(x.counterAsset, x.counterQuantity); if (x.feeAmount) add(x.feeAsset, x.feeAmount, -1); }
    for (const [a, x] of Object.entries(r.accrued ?? {})) add(a, x);
    const real = new Map(r.balances.map((b: any) => [b.assetId, Dec.from(b.liquid).add(b.staked)])), all = new Set([...q.keys(), ...real.keys()]) as Set<string>, off = [...all].filter((a) => (q.get(a) ?? Dec.ZERO).sub((real.get(a) as any) ?? Dec.ZERO).abs().gt("0.00000001"));
    const kinds: Record<string, number> = {}; for (const x of txs) { const k = x.type + (/coût manquant/.test(x.notes) ? "(coût?)" : "") + (/dépensés/.test(x.notes) ? "(dépense)" : "") + (/non indiqué/.test(x.notes) ? "(sans expéditeur)" : ""); kinds[k] = (kinds[k] ?? 0) + 1; }
    const signedOps = new Set(txs.filter((x) => x.txHash && !/^Depuis/.test(x.notes)).map((x) => x.txHash)).size;
    const spent: Record<string, number> = {}; for (const x of txs.filter((x) => /dépensés/.test(x.notes)).slice(0, 25)) { const id = x.externalId.split(":")[1], [bl, ix] = id.split("-"); if (!ix) { spent["sans opération"] = (spent["sans opération"] ?? 0) + 1; continue; } try { const [hh] = await rpc("chain_getBlockHash", [[Number(bl)]]), e = (await rpc("chain_getBlock", [hh])).block.extrinsics[Number(ix)], rr = Reader.of(e); rr.compact(); const c = rr.b.subarray(rr.i + 99), me = hex(rr.b.subarray(rr.i + 2, rr.i + 34)) === hex(p.key), k = `${me ? "moi" : "autre"} ${hex(c.subarray(0, 9)).slice(4)}`; spent[k] = (spent[k] ?? 0) + 1; } catch { /* mesure seulement */ } }
    if (Object.keys(spent).length) out("  dépenses :", JSON.stringify(spent));
    if (off.length || (r.historyError && !/la suite à la prochaine synchro/.test(r.historyError))) bad++;
    out(`compte ${i + 1} (${p.era}) :`, r.historyError ? `INCOMPLET ${r.historyError}` : off.length ? `ÉCART sur ${off.length} jeton(s)` : "TOTAL EXACT", "| signées", p.n, "retrouvées", signedOps, "|", JSON.stringify(kinds), "| jetons", all.size, "cours", rates, "| étapes", steps, "requêtes", http - h0, "lectures", lectures - l0, "durée", Math.round((Date.now() - t) / 1000) + "s");
  } catch (e) { bad++; out(`compte ${i + 1} : ERREUR`, (e as Error).message); }
  report();
}
out("terminé, en défaut :", bad, picked.length < 4 ? "TROP PEU DE COMPTES" : "");
if (bad || picked.length < 4) process.exit(1);
