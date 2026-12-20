// Test d'une archive candidate SANS adresse fournie : prend l'expéditeur d'une transaction d'un bloc ancien
// (adresse jamais affichée), puis relit tout son historique avec Orbit sur CE serveur seul.
// Usage : tsx scripts/diag-archprobe.mts "chaine|serveur|hauteur"
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
const [chain, base, h] = (process.argv[2] ?? "").split("|");
let addr = "";
for (let height = Number(h); !addr && height < Number(h) + 400; height += 7) {
  try {
    const r = await fetch(`${base}/cosmos/tx/v1beta1/txs?events=${encodeURIComponent(`tx.height=${height}`)}&pagination.limit=5`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) { console.log(`bloc ${height} : HTTP ${r.status}`); await new Promise((x) => setTimeout(x, 1500)); continue; }
    const j: any = await r.json();
    for (const tx of j.tx_responses ?? []) { const m = tx.tx?.body?.messages?.[0]; const a = m?.from_address ?? m?.delegator_address; if (typeof a === "string" && a.startsWith("cosmos1")) { addr = a; console.log(`adresse prise au bloc ${height} (date ${String(tx.timestamp).slice(0, 10)})`); break; } }
  } catch (e) { console.log(`bloc ${height} : ${(e as Error).message.slice(0, 60)}`); }
}
if (!addr) { console.log("aucune transaction lisible à cette hauteur"); process.exit(0); }
const t0 = Date.now();
try {
  const c = new CosmosConnector(COSMOS_CHAINS[chain!]!, ((u: string, i?: RequestInit) => fetch(u, i)) as never, undefined, [base!]);
  const txs = await c.fetchTxs(addr, 0, { deepBudgetMs: 20 * 60_000, onProgress: (m: string) => console.log("  " + m.replace(/cosmos1[0-9a-z]{38,}/g, "cosmos1…")) } as never);
  const ts = txs.map((t) => t.timestamp).sort();
  console.log(`${chain} | ${base} | ${txs.length} tx | ${ts[0]?.slice(0, 10) ?? "-"} → ${ts.at(-1)?.slice(0, 10) ?? "-"} | arrêt ${c.deepStop ?? "aucun"} | trous ${c.gaps.length} | illisibles ${c.undecodable.length} | ${Math.round((Date.now() - t0) / 1000)} s`);
} catch (e) { console.log(`ÉCHEC ${(e as Error).message.replace(/cosmos1[0-9a-z]{38,}/g, "cosmos1…").slice(0, 160)} | ${Math.round((Date.now() - t0) / 1000)} s`); }
process.exit(0);
