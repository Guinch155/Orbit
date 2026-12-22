// Contrôle sur le vrai réseau : wallets PUBLICS pris au hasard dans le programme de staking (aucune adresse en entrée,
// aucune adresse, aucun hash ni aucun montant affichés). Question : l'historique lu explique-t-il les soldes ?
import { SolanaConnector, SOLANA_RPC } from "../src/blockchain/solana/connector";
import { SolanaConnector as Old } from "../src/blockchain/solana/connector-old";
import { Dec } from "../src/core/decimal/decimal";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = async (method: string, params: unknown[]): Promise<any> => {
  for (let n = 0; n < 8; n++) for (const u of SOLANA_RPC) {
    try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); if (r.ok) { const j = await r.json(); if (j.result != null) return j.result; } } catch { /* suivant */ }
    await wait(700 * (n + 1));
  }
  return null;
};
for (const u of SOLANA_RPC) for (const m of ["getProgramAccounts", "getTokenAccountsByOwner", "getInflationReward"]) {
  const p = m === "getProgramAccounts" ? ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 12, bytes: "Stake11111111111111111111111111111111111111" } }] }] : m === "getInflationReward" ? [["Stake11111111111111111111111111111111111111"], {}] : ["Stake11111111111111111111111111111111111111", { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }];
  const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) }).then(async (x) => `${x.status} ${/"result"/.test(await x.clone().text()) ? "répond" : "refuse"}`).catch(() => "injoignable");
  console.log(`serveur ${SOLANA_RPC.indexOf(u) + 1} · ${m} : ${r}`);
}
const pool = new Set<string>();
let before: string | undefined;
for (let k = 0; k < 4 && pool.size < 60; k++) {
  const sigs = (await rpc("getSignaturesForAddress", ["Stake11111111111111111111111111111111111111", { limit: 1000, ...(before ? { before } : {}) }])) ?? [];
  before = sigs.at(-1)?.signature;
  for (const s of sigs.filter((_: unknown, i: number) => i % 25 === 0)) {
    const t = await rpc("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]); await wait(300);
    const ins = t?.transaction?.message?.instructions ?? [];
    if (ins.some((i: any) => i.program === "stake" && /withdraw|delegate|deactivate/.test(i.parsed?.type ?? ""))) pool.add(t.transaction.message.accountKeys[0].pubkey);
  }
}
console.log("wallets candidats :", pool.size);
let done = 0; const good = { old: 0, neu: 0 };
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
  return { bad, line: `soldes expliqués ${n - bad}/${n}${det.length ? ` (${det.slice(0, 4).join(", ")})` : ""} · reçus ${c("TRANSFER_IN")}, envoyés ${c("TRANSFER_OUT")}, échanges ${c("SWAP")}, rewards ${c("STAKING_REWARD")}${r.historyError ? ` · ${r.historyError}` : ""}` };
};
for (const a of pool) {
  if (done >= 10) break;
  const n = ((await rpc("getSignaturesForAddress", [a, { limit: 1000 }])) ?? []).length; await wait(400);
  if (n < 8 || n > 250) continue;
  done++;
  for (const [k, C] of [["old", Old], ["neu", SolanaConnector]] as const) {
    const t0 = Date.now();
    try { const r = await new (C as any)(fetch).sync({ walletId: "w", address: a, cursor: null, ownedAddresses: new Map(), currency: "EUR", deepBudgetMs: 6 * 60_000 }); const x = check(r); if (!x.bad) good[k]++; console.log(`wallet ${done} (${n} tx) ${k === "old" ? "AVANT" : "APRÈS"} : ${x.line} · staké ${Dec.from(r.balances[0].staked).isPos() ? "oui" : "non"} · ${Math.round((Date.now() - t0) / 1000)} s`); }
    catch (e) { console.log(`wallet ${done} ${k} : ERREUR ${(e as Error).message.slice(0, 120)}`); }
    await wait(4000);
  }
}
console.log(`BILAN : tous les soldes expliqués, avant ${good.old}/${done}, après ${good.neu}/${done}`);
