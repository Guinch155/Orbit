// Mesure des serveurs publics Solana (lecture d'une transaction). Aucune adresse ni hash affichés.
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const C = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com", "https://solana.drpc.org", "https://solana.api.onfinality.io/public", "https://endpoints.omniatech.io/v1/sol/mainnet/public", "https://public.rpc.solanavibestation.com", "https://solana.rpc.subquery.network/public", "https://api.mainnet.solana.com", "https://solana.leorpc.com/?api_key=FREE", "https://rpc.ankr.com/solana", "https://solana.lava.build", "https://solana-mainnet.gateway.tatum.io", "https://api.blockeden.xyz/solana/public", "https://solana.therpc.io", "https://sol-protect.rpc.blxrbdn.com", "https://solana-mainnet.public.blastapi.io", "https://mainnet.helius-rpc.com"];
const call = async (u: string, method: string, params: unknown[]) => {
  const t0 = Date.now();
  try {
    const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000) });
    const h = [...r.headers].filter(([k]) => /retry|ratelimit/i.test(k)).map(([k, v]) => `${k}=${v}`).join(" ");
    const x = await r.text(); let j: any = null; try { j = JSON.parse(x); } catch { /* texte */ }
    const res = j?.result;
    return { res, code: r.status !== 200 ? `HTTP ${r.status}` : j?.error ? `erreur ${j.error.code}: ${String(j.error.message).slice(0, 90)}` : res == null ? "vide" : "ok", h, ms: Date.now() - t0 };
  } catch (e) { return { res: null, code: `injoignable (${(e as Error).name})`, h: "", ms: Date.now() - t0 }; }
};
const votes = ((await call(C[0]!, "getVoteAccounts", [])).res?.current ?? []).filter((v: any) => v.activatedStake > 5e13 && v.activatedStake < 4e14).sort(() => Math.random() - 0.5);
const accs = (await call(C[0]!, "getProgramAccounts", ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 124, bytes: votes[0].votePubkey } }] }])).res ?? [];
const sigs: { s: string; t: number }[] = []; let owner = "";
for (const a of accs) {
  if (sigs.length > 120) break;
  const w = a.account.data?.parsed?.info?.meta?.authorized?.withdrawer; if (!w) continue;
  const l = (await call(C[0]!, "getSignaturesForAddress", [w, { limit: 200 }])).res ?? []; await wait(400);
  if (l.length < 150) { owner = w; for (const x of l) if (!x.err) sigs.push({ s: x.signature, t: x.blockTime }); }
}
sigs.sort((a, b) => a.t - b.t);
const age = (t: number) => Math.round((Date.now() / 1000 - t) / 86400 / 30);
console.log(`échantillon : ${sigs.length} transactions, de ${age(sigs[0]!.t)} à ${age(sigs.at(-1)!.t)} mois`);
const opt = { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" };
for (const u of C) {
  const old = await call(u, "getTransaction", [sigs[0]!.s, opt]); await wait(1500);
  const mid = await call(u, "getTransaction", [sigs[Math.floor(sigs.length / 2)]!.s, opt]); await wait(1500);
  const neu = await call(u, "getTransaction", [sigs.at(-1)!.s, opt]); await wait(1500);
  const lst = await call(u, "getSignaturesForAddress", [owner, { limit: 5 }]); await wait(1500);
  const tok = await call(u, "getTokenAccountsByOwner", [owner, { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }]);
  console.log(`${new URL(u).host} | ancienne ${old.code} | milieu ${mid.code} | récente ${neu.code} | liste ${lst.code} | tokens ${tok.code} | ${old.h || mid.h}`);
  if ([old, mid, neu].filter((x) => x.code === "ok").length < 2) continue;
  for (const gap of [1500, 700, 280]) {
    await wait(12000);
    const n = new Map<string, number>(); let h = "", first = -1; const t0 = Date.now(); const ps: Promise<void>[] = [];
    for (let k = 0; k < 30; k++) { ps.push(call(u, "getTransaction", [sigs[(k * 3) % sigs.length]!.s, opt]).then((r) => { n.set(r.code, (n.get(r.code) ?? 0) + 1); if (r.code !== "ok") { if (first < 0) first = k; h ||= r.h; } })); await wait(gap); }
    await Promise.all(ps);
    console.log(`   une toutes les ${gap} ms : ${[...n].map(([k, v]) => `${v}× ${k}`).join(", ")}${first >= 0 ? ` · 1er échec au n° ${first + 1}` : ""} ${h} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
}
