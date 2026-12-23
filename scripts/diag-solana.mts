// Contrôle sur le vrai réseau : wallets PUBLICS pris au hasard dans le programme de staking (aucune adresse en entrée,
// aucune adresse, aucun hash ni aucun montant affichés). Question : l'historique lu explique-t-il les soldes ?
import { SolanaConnector, SOLANA_RPC } from "../src/blockchain/solana/connector";
import { Dec } from "../src/core/decimal/decimal";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method: string, params: unknown[]): Promise<any> => {
  for (let n = 0; n < 4; n++) for (const u of SOLANA_RPC) {
    try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(25000) }); if (r.ok) { const j = await r.json(); if (j.result != null) return j.result; } } catch { /* suivant */ }
    await wait(700 * (n + 1));
  }
  return null;
};
for (const u of SOLANA_RPC) for (const m of ["getProgramAccounts", "getTokenAccountsByOwner", "getInflationReward"]) {
  const p = m === "getProgramAccounts" ? ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 12, bytes: "Stake11111111111111111111111111111111111111" } }] }] : m === "getInflationReward" ? [["Stake11111111111111111111111111111111111111"], {}] : ["Stake11111111111111111111111111111111111111", { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }];
  const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) }).then(async (x) => `${x.status} ${/"result"/.test(await x.clone().text()) ? "répond" : "refuse"}`).catch(() => "injoignable");
  console.log(`serveur ${SOLANA_RPC.indexOf(u) + 1} · ${m} : ${r}`);
}
// wallets qui stakent AUJOURD'HUI chez des validateurs de taille modeste pris au hasard
const pool = new Set<string>();
const epoch = (await rpc("getEpochInfo", []))?.epoch ?? 0;
const votes = ((await rpc("getVoteAccounts", []))?.current ?? []).filter((v: any) => v.activatedStake > 5e13 && v.activatedStake < 4e14).sort(() => Math.random() - 0.5).slice(0, 4);
for (const v of votes) {
  const accs = (await rpc("getProgramAccounts", ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 124, bytes: v.votePubkey } }] }])) ?? [];
  for (const a of accs.sort(() => Math.random() - 0.5).slice(0, 25)) { const w = a.account.data?.parsed?.info?.meta?.authorized?.withdrawer; if (w && Number(a.account.data.parsed.info.stake?.delegation?.activationEpoch ?? 0) > epoch - 150) pool.add(w); }
  await wait(3000);
}
console.log("wallets candidats :", pool.size);
// Débit réel : serveurs publics sans clé, un par un puis par lots de 10 demandes (transactions publiques prises au hasard, jamais affichées)
if (process.env.SONDE) {
  const HOSTS = [...SOLANA_RPC, "https://solana.drpc.org", "https://solana.api.onfinality.io/public", "https://public.rpc.solanavibestation.com", "https://solana.leorpc.com/?api_key=FREE", "https://solana-mainnet.gateway.tatum.io", "https://solana.therpc.io", "https://endpoints.omniatech.io/v1/sol/mainnet/public", "https://rpc.ankr.com/solana"];
  let sigs: string[] = [], acc = "";
  for (const a of pool) {
    const st = (await rpc("getProgramAccounts", ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 44, bytes: a } }] }])) ?? [];
    for (const x of st.slice(0, 3)) { const l = (await rpc("getSignaturesForAddress", [x.pubkey, { limit: 1000 }])) ?? []; await wait(1200); if (l.length > sigs.length) { sigs = l.filter((q: any) => !q.err).map((q: any) => q.signature); acc = x.pubkey; } }
    if (sigs.length >= 60) break;
  }
  const old = sigs.slice(-60);
  console.log(`sonde : ${old.length} transactions`);
  const opts = { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" };
  const post = (u: string, body: unknown) => fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  const valid = (x: any) => !!x?.result?.meta?.postBalances;
  await wait(12000);
  await Promise.all(HOSTS.map(async (u, n) => {
    let ok = 0, vide = 0, refus = 0, autre = 0; const t0 = Date.now();
    await Promise.all(old.slice(0, 30).map(async (sig, k) => { await wait(k * 200); try { const r = await post(u, { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, opts] }); const x: any = r.status === 429 ? null : await r.json().catch(() => null); if (r.status === 429 || x?.error?.code === 429) refus++; else if (valid(x)) ok++; else if (r.ok && x && "result" in x) vide++; else autre++; } catch { autre++; } }));
    console.log(`sonde serveur ${n + 1} unité : ok ${ok}, vide ${vide}, refus ${refus}, autre ${autre}, durée ${Math.round((Date.now() - t0) / 1000)} s`);
    await wait(12000);
    let bok = 0, bv = 0, br = 0, ba = 0;
    for (let k = 0; k < 6; k++) { try { const r = await post(u, old.slice(k * 10, k * 10 + 10).map((sig, id) => ({ jsonrpc: "2.0", id, method: "getTransaction", params: [sig, opts] }))); const x: any = await r.json().catch(() => null); if (Array.isArray(x)) for (const y of x) { if (valid(y)) bok++; else if (y?.error?.code === 429) br++; else if (y && "result" in y) bv++; else ba++; } else if (r.status === 429) br += 10; else ba += 10; } catch { ba += 10; } await wait(1100); }
    console.log(`sonde serveur ${n + 1} lot : ok ${bok}, vide ${bv}, refus ${br}, autre ${ba}, durée 0 s`);
    const ep: number[] = Array.from({ length: 10 }, (_, k) => epoch - 40 - k); let gok = 0, gr = 0, ga = 0;
    try { const r = await post(u, ep.map((e, id) => ({ jsonrpc: "2.0", id, method: "getInflationReward", params: [[acc], { epoch: e }] }))); const x: any = await r.json().catch(() => null); if (Array.isArray(x)) for (const y of x) { if (Array.isArray(y?.result)) gok++; else if (y?.error?.code === 429) gr++; else ga++; } else if (r.status === 429) gr = 10; else ga = 10; } catch { ga = 10; }
    console.log(`sonde serveur ${n + 1} récompenses : ok ${gok}, vide 0, refus ${gr}, autre ${ga}, durée 0 s`);
  }));
}
await wait(15000); // laisser les serveurs oublier la préparation
let done = 0, good = 0;
const check = (r: any) => {
  const sum = new Map<string, Dec>(); const add = (a: string, q: Dec) => sum.set(a, (sum.get(a) ?? Dec.ZERO).add(q));
  for (const t of r.transactions) {
    const q = Dec.from(t.quantity);
    if (t.type === "TRANSFER_IN" || t.type === "STAKING_REWARD") add(t.asset, q); else add(t.asset, q.neg());
    if (t.type === "SWAP") add(t.counterAsset, Dec.from(t.counterQuantity));
    if (t.feeAmount) add(t.feeAsset, Dec.from(t.feeAmount).neg());
  }
  let bad = 0, n = 0; const det: string[] = [];
  for (const b of r.balances) {
    if (b.meta?.spam) continue;
    const have = Dec.from(b.liquid).add(b.staked).add(b.unbonding); if (!have.isPos()) continue;
    n++;
    const gap = have.sub(sum.get(b.assetId) ?? Dec.ZERO), pct = Math.abs(gap.div(have).toNumber()) * 100;
    const ok = pct < 1 || (b.assetId === "sol" && gap.abs().lt("0.05"));
    if (!ok) { bad++; det.push(`${b.assetId === "sol" ? "SOL" : "token"} ${gap.isPos() ? "manque" : "en trop"} ${pct > 100 ? ">100" : pct.toFixed(0)} %`); }
  }
  const c = (k: string) => r.transactions.filter((t: any) => t.type === k).length;
  return { bad, line: `soldes expliqués ${n - bad}/${n}${det.length ? ` (${det.slice(0, 4).join(", ")})` : ""} · reçus ${c("TRANSFER_IN")}, envoyés ${c("TRANSFER_OUT")}, échanges ${c("SWAP")}, rewards ${c("STAKING_REWARD")}${r.historyError ? " · incomplet" : ""}` };
};
for (const a of pool) {
  if (done >= 3) break;
  const n = ((await rpc("getSignaturesForAddress", [a, { limit: 1000 }])) ?? []).length; await wait(1200);
  if (n < 8 || n > 130) continue;
  done++;
  const t0 = Date.now(), all = new Map<string, any>(); let cursor: string | null = null, r: any = null, k = 0;
  // compteurs anonymes : par méthode et par serveur, réponses et refus ; temps passé par étape
  const cnt = new Map<string, number>(), spent = new Map<string, number>(); let phase = "début", since = Date.now(), toRead = 0;
  const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  const counted = async (u: any, init: any) => { let m = "jetons"; try { m = (Array.isArray(JSON.parse(init.body)) ? "groupe" : JSON.parse(init.body).method); } catch { /* autre service */ } const h = SOLANA_RPC.findIndex((x) => String(u).startsWith(x)) + 1; const r = await fetch(u, init); bump(cnt, `${m} s${h} ${r.status === 429 ? "refus" : r.ok ? "ok" : "autre"}`); return r; };
  const c = new SolanaConnector(counted as never);
  const onProgress = (t: string) => { const p = /ancien compte/.test(t) ? "anciens comptes" : /transactions lues/.test(t) ? "transactions" : /Rewards/.test(t) ? "récompenses" : "listes"; const q = /\/ (\d+) transactions lues/.exec(t); if (q) toRead = Math.max(toRead, Number(q[1])); bump(spent, phase, Date.now() - since); phase = p; since = Date.now(); };
  try {
    for (; k < 4; k++) {
      r = await c.sync({ walletId: "w", address: a, cursor, ownedAddresses: new Map(), currency: "EUR", deepBudgetMs: 4 * 60_000, onProgress } as never);
      for (const t of r.transactions) all.set(t.externalId, t);
      if (!r.historyError || r.cursor === cursor) break;
      cursor = r.cursor;
    }
    const x = check({ ...r, transactions: [...all.values()] }); if (!x.bad) good++;
    console.log(`wallet ${done} (${n} tx, ${k + 1} étape(s)) : ${x.line} · staké ${Dec.from(r.balances[0].staked).isPos() ? "oui" : "non"} · ${Math.round((Date.now() - t0) / 1000)} s`);
    bump(spent, phase, Date.now() - since);
    // primes calculées d'après les soldes : comparées à leur vraie transaction
    const tips = [...all.values()].filter((t: any) => /montant calculé/.test(t.notes ?? "")).sort(() => Math.random() - 0.5); let ok = 0, seen = 0, jito = 0;
    for (const t of tips.slice(0, 8)) { const g = await rpc("getTransaction", [t.txHash, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "finalized" }]); await wait(1500); if (!g?.meta) continue; seen++; const raw = BigInt(Dec.from(t.quantity).mul("1000000000").toFixed(0)); if (g.meta.postBalances.some((b: number, i: number) => BigInt(b) - BigInt(g.meta.preBalances[i]) === raw)) ok++; if (g.transaction.message.instructions.some((x: any) => x.programId === "4R3gSG8BpU4t19KYj8CfnbtRpnT8gtk4dvTHxVRwc2r7")) jito++; }
    console.log(`primes ${done} : calculées ${tips.length}, contrôlées ${seen}, justes ${ok}, jito ${jito}`);
    console.log(`mesure ${done} : comptes de staking ${r.balances[0].detail?.length ?? 0}, transactions à lire ${toRead}`);
    for (const [k, v] of spent) console.log(`mesure ${done} : ${k} ${Math.round(v / 1000)} s`);
    for (const [k, v] of [...cnt].sort()) console.log(`mesure ${done} : ${k} ${v} appels`);
  } catch (e) { console.log(`wallet ${done} : ERREUR ${(e as Error).message.slice(0, 120)}`); }
}
console.log(`BILAN : tous les soldes expliqués ${good}/${done}`);
