// Test réel d'une archive : l'historique complet d'une adresse lu par Orbit sur CE serveur seul.
// Usage : tsx scripts/diag-archtest.mts "chaine|adresse|serveur;chaine|adresse|serveur…"
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
const jobs = (process.argv[2] ?? "").split(";").filter(Boolean).map((j) => j.split("|"));
await Promise.all(jobs.map(async ([chain, addr, base]) => {
  const t0 = Date.now();
  try {
    const c = new CosmosConnector(COSMOS_CHAINS[chain!]!, ((u: string, i?: RequestInit) => fetch(u, i)) as never, undefined, [base!]);
    const txs = await c.fetchTxs(addr!, 0, { deepBudgetMs: 20 * 60_000 } as never);
    const ts = txs.map((t) => t.timestamp).sort();
    console.log(`${chain} | ${base} | ${txs.length} tx | ${ts[0]?.slice(0, 10) ?? "-"} → ${ts.at(-1)?.slice(0, 10) ?? "-"} | arrêt ${c.deepStop ?? "aucun"} | trous ${c.gaps.length} | illisibles ${c.undecodable.length} | ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) { console.log(`${chain} | ${base} | ÉCHEC ${(e as Error).message.slice(0, 120)} | ${Math.round((Date.now() - t0) / 1000)} s`); }
}));
process.exit(0);
