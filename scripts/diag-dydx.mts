// Diagnostic dYdX (lancé sur GitHub) : synchro complète d'Orbit chronométrée, chaque requête réseau
// avec sa durée et son statut. Argument : adresse ENCODÉE (base64 à l'envers) ; toutes les adresses
// sont masquées dans le journal. Usage : tsx scripts/diag-dydx.mts <adresse encodée> [synchros]
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "../tests/sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import type { PriceProvider } from "../src/core/index";

const [enc = "", n = "2"] = process.argv.slice(2);
const ME = Buffer.from(enc, "base64").toString().split("").reverse().join("");
const mask = (s: string) => s.replace(/\b[a-z]{2,12}1[02-9ac-hj-np-z]{38,58}\b/g, (a) => (a === ME ? "MOI" : "adr")).replace(/\b[0-9A-F]{64}\b/g, (h) => h.slice(0, 6) + "…");
const t0 = Date.now();
const el = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
const realFetch = globalThis.fetch;
const stats = new Map<string, { n: number; ms: number; err: number; slow: number }>();
const fetchFn = (async (u: string, i?: RequestInit) => {
  const ts = Date.now();
  const host = new URL(String(u)).host;
  const kind = /txs\?/.test(String(u)) ? "txs" : /blocks\/latest/.test(String(u)) ? "latest" : /indexer/.test(host) ? "indexer" : "autre";
  const k = `${host} ${kind}`;
  const st = stats.get(k) ?? { n: 0, ms: 0, err: 0, slow: 0 };
  stats.set(k, st);
  try {
    const r = await realFetch(u, i);
    const d = Date.now() - ts;
    st.n++; st.ms += d; if (d > 10_000) st.slow++;
    if (!r.ok) { st.err++; const b = await r.clone().text().catch(() => ""); console.log(`   !! [${el()}] HTTP ${r.status} ${d} ms ${mask(String(u)).slice(0, 200)} :: ${mask(b.slice(0, 160)).replace(/\s+/g, " ")}`); }
    else if (d > 10_000) console.log(`   .. [${el()}] lent ${d} ms ${mask(String(u)).slice(0, 200)}`);
    return r;
  } catch (e) {
    st.n++; st.err++; st.ms += Date.now() - ts;
    console.log(`   !! [${el()}] ERREUR ${Date.now() - ts} ms ${mask(String(u)).slice(0, 200)} :: ${(e as Error).message}`);
    throw e;
  }
}) as never;
const prov = { id: "p", async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, priceProviders: () => [prov] });
const w = await app.addWallet({ name: "Diag", network: "dydx", address: ME });
for (let k = 1; k <= Number(n); k++) {
  const ts = Date.now();
  let last = "";
  console.log(`\n== Synchro ${k} (${el()})`);
  try {
    const r = await app.syncWallet(w.id, (m) => { if (m !== last) console.log(`   [${el()}] ${mask(m)}`); last = m; }, undefined, { finalize: true });
    console.log(`   OK : +${r.inserted} ; historyError=${mask(r.historyError ?? "-")} ; ${Math.round((Date.now() - ts) / 1000)} s`);
  } catch (e) { console.log(`   ÉCHEC : ${mask((e as Error).message)} ; ${Math.round((Date.now() - ts) / 1000)} s`); }
}
console.log("\n== Requêtes par serveur (nombre, durée moyenne, erreurs, > 10 s)");
for (const [k, s] of [...stats].sort((a, b) => b[1].ms - a[1].ms)) console.log(`${k} : ${s.n} req, ${Math.round(s.ms / Math.max(1, s.n))} ms moy., ${s.err} err, ${s.slow} lentes, ${Math.round(s.ms / 1000)} s au total`);
process.exit(0);
