// Diagnostic : la synchro d'Orbit telle que l'app la fait (PortfolioApp complet, vrais serveurs),
// enchaînée plusieurs fois comme le ferait l'utilisateur. Usage : tsx scripts/diag-app.mts <réseau> <adresse> [n]
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "../tests/sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import type { PriceProvider } from "../src/core/index";

const [network = "cosmoshub", address = "", n = "4"] = process.argv.slice(2);
const prov = { id: "p", async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: ((u: string, i?: RequestInit) => fetch(u, i)) as never, priceProviders: () => [prov] });
const t0 = Date.now();
const el = () => `${Math.round((Date.now() - t0) / 1000)}s`;
const w = await app.addWallet({ name: "Diag", network, address });
const rk = await app.nodeRanking(network, address).catch((e) => ({ err: String(e) }));
console.log("classement des serveurs :", JSON.stringify(rk).slice(0, 1500));
// toutes les réponses d'erreur des serveurs (statut + début du corps), pour comprendre un échec
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string, i?: RequestInit) => {
  const r = await realFetch(u, i);
  if (!r.ok && process.env.DIAG_HTTP) { const b = await r.clone().text().catch(() => ""); console.log(`   !! HTTP ${r.status} ${String(u).slice(0, 220)} :: ${b.slice(0, 200).replace(/\s+/g, " ")}`); }
  return r;
}) as typeof fetch;
for (let k = 1; k <= Number(n); k++) {
  const ts = Date.now();
  let lastMsg = "";
  console.log(`\n== Synchro ${k} (${el()})`);
  try {
    const r = await app.syncWallet(w.id, (m) => { if (m !== lastMsg && !/blocs \d/.test(m)) console.log(`   [${el()}] ${m}`); lastMsg = m; }, undefined, { finalize: true, archiveOnly: k === 1 && process.env.DIAG_ARCHIVE === "1" });
    console.log(`   OK : +${r.inserted} ; historyError=${r.historyError ?? "-"} ; ${Math.round((Date.now() - ts) / 1000)} s`);
  } catch (e) { console.log(`   ÉCHEC : ${(e as Error).message} ; ${Math.round((Date.now() - ts) / 1000)} s`); }
  const s = await app.settings();
  const txs = (await app.repos.transactions.all()).filter((t) => t.walletId === w.id).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  console.log(`   total ${txs.length} ; plus ancienne ${txs[0]?.timestamp ?? "-"} ; plus récente ${txs.at(-1)?.timestamp ?? "-"}`);
  console.log(`   deep_from=${s[`deep_from:${w.id}`] ?? ""} gaps=${s[`deep_gaps:${w.id}`] ?? ""} resync=${s[`resync_needed:${w.id}`] ?? ""} statut=${s[`sync_status:${w.id}`] ?? ""}`);
  const byYear: Record<string, number> = {};
  for (const t of txs) byYear[t.timestamp.slice(0, 4)] = (byYear[t.timestamp.slice(0, 4)] ?? 0) + 1;
  console.log(`   par année ${JSON.stringify(byYear)}`);
  for (const t of txs.slice(-6)) console.log(`     ${t.timestamp} ${t.type} ${t.quantity} ${t.asset} frais=${t.feeAmount ?? "-"} ${t.notes ?? ""}`.slice(0, 200));
}
// transactions les plus récentes, telles qu'Orbit les enregistre (DIAG_SINCE)
if (process.env.DIAG_SINCE || true) {
  const since = process.env.DIAG_SINCE ?? new Date(Date.now() - 6 * 3600_000).toISOString();
  const recent = (await app.allTransactions()).filter((t) => t.timestamp >= since).sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
  console.log(`\n== Transactions depuis ${since} : ${recent.length}`);
  for (const t of recent.slice(0, 20)) console.log(`   ${t.timestamp.slice(0, 19)} ${t.type} ${t.quantity} ${t.asset.slice(0, 40)}${t.counterAsset ? ` → ${t.counterQuantity} ${t.counterAsset.slice(0, 40)}` : ""} ${t.status} ${(t.txHash ?? "").slice(0, 10)} ${(t.notes ?? "").slice(0, 60)}`);
}
// bilan ATOM / token natif : rewards lus, solde selon l'historique, solde réel
{
  const txs = (await app.repos.transactions.all()).filter((t) => t.walletId === w.id);
  const asset = (process.env.DIAG_ASSET ?? "atom");
  let rw = 0, n = 0, bal = 0; const byType: Record<string, number> = {};
  for (const t of txs) {
    const q = Number(t.quantity);
    if (t.type === "STAKING_REWARD" && t.asset === asset) { rw += q; n++; }
    let d = 0;
    if (t.asset === asset) d += ["TRANSFER_IN", "BUY", "STAKING_REWARD", "AIRDROP", "DEPOSIT"].includes(t.type) ? q : ["TRANSFER_OUT", "SELL", "WITHDRAWAL", "SWAP", "FEE"].includes(t.type) ? -q : 0;
    if (t.counterAsset === asset && t.counterQuantity) d += Number(t.counterQuantity);
    if (t.feeAsset === asset && t.feeAmount && t.type !== "FEE") d -= Number(t.feeAmount);
    byType[t.type] = (byType[t.type] ?? 0) + d;
    bal += d;
  }
  const b = (await app.repos.balances.all()).filter((x) => x.asset_id === asset);
  console.log(`\n== Bilan ${asset} : rewards lus ${rw.toFixed(6)} (${n}) ; solde selon l'historique ${bal.toFixed(6)} ; par type ${JSON.stringify(Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, Number(v.toFixed(4))])))}`);
  console.log("   soldes réels :", JSON.stringify(b).slice(0, 600));
}
process.exit(0);
