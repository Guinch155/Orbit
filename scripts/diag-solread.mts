// Diagnostic : lecture des transactions Solana une par une et par lots — erreurs exactes des nœuds publics.
const A = process.argv[2]!;
const EPS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const post = async (u: string, body: unknown) => { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const t = await r.text(); return `${r.status} ${t.slice(0, 260)}`; };
const sigsRaw = await (await fetch(EPS[0]!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [A, { limit: 1000 }] }) })).json() as { result: { signature: string }[] };
const sigs = sigsRaw.result.map((s) => s.signature).reverse();
const opts = { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" };
for (const ep of EPS) {
  console.log(`== ${ep}`);
  for (const n of [2, 5, 10]) console.log(`  lot de ${n}:`, (await post(ep, sigs.slice(30, 30 + n).map((s, k) => ({ jsonrpc: "2.0", id: k, method: "getTransaction", params: [s, opts] })))).slice(0, 200));
  let ok = 0, fail = 0; const errs = new Map<string, number>();
  const t0 = Date.now();
  for (const s of sigs.slice(40, 100)) {
    const r = await post(ep, { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [s, opts] });
    if (/"result":\{/.test(r)) ok++; else { fail++; const k = r.slice(0, 120); errs.set(k, (errs.get(k) ?? 0) + 1); }
  }
  console.log(`  60 une à une : ${ok} ok, ${fail} échecs, ${Math.round((Date.now() - t0) / 1000)} s`);
  for (const [k, v] of errs) console.log(`    ${v}× ${k}`);
}
