// Diagnostic Nolus (leases) : prend UNE adresse publique au hasard qui a des leases (via l'ETL
// Nolus), montre la forme des réponses (ETL, contrats Leaser / Lease) et ce que la synchro d'Orbit
// en lit. Les adresses sont masquées dans le journal. Usage : tsx scripts/diag-nolus.mts [adresse]
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "../tests/sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import type { PriceProvider } from "../src/core/index";

const ETL = "https://etl.nolus.network/api/v2";
const LCD = ["https://lcd.nolus.network", "https://nolus-api.polkachu.com"];
const mask = (s: string) => s.replace(/nolus1[02-9ac-hj-np-z]{30,}/g, (a) => `nolus1…${a.slice(-4)}`);
const show = (label: string, v: unknown, max = 2500) => console.log(`\n### ${label}\n` + mask(JSON.stringify(v, null, 1)).slice(0, max));
async function get(u: string) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t.slice(0, 300) }; } }
  catch (e) { return { status: 0, body: String(e) }; }
}
async function smart(contract: string, q: unknown) {
  const b64 = Buffer.from(JSON.stringify(q)).toString("base64");
  for (const base of LCD) { const r = await get(`${base}/cosmwasm/wasm/v1/contract/${contract}/smart/${b64}`); if (r.status === 200) return r.body; console.log(`(${base} → ${r.status})`); }
  return null;
}

// 1. une adresse avec des leases
let owner = process.argv[2] === "auto" ? "" : (process.argv[2] ?? "");
const all = await get(`${ETL}/positions?status=all`);
const list: Record<string, unknown>[] = Array.isArray(all.body) ? all.body : (all.body?.data ?? all.body?.positions ?? all.body?.items ?? []);
console.log(`positions (3 derniers mois) : HTTP ${all.status}, ${Array.isArray(list) ? list.length : "?"} lignes ; clés racine : ${all.body && typeof all.body === "object" && !Array.isArray(all.body) ? Object.keys(all.body).join(",") : "(tableau)"}`);
if (Array.isArray(list) && list.length) {
  const byStatus: Record<string, number> = {}, byProto: Record<string, number> = {}, byNet: Record<string, number> = {};
  for (const p of list) { byStatus[String(p.status)] = (byStatus[String(p.status)] ?? 0) + 1; byProto[String(p.protocol)] = (byProto[String(p.protocol)] ?? 0) + 1; byNet[String(p.network)] = (byNet[String(p.network)] ?? 0) + 1; }
  console.log("statuts :", JSON.stringify(byStatus)); console.log("protocoles :", JSON.stringify(byProto)); console.log("réseaux :", JSON.stringify(byNet));
  show("exemple de position (open de préférence)", list.find((p) => p.status === "open") ?? list[0], 4000);
  show("exemple de position fermée", list.find((p) => p.status === "closed"), 4000);
  if (!owner) owner = String((list.find((p) => p.status === "open") ?? list[0]).owner ?? "");
}
if (!owner) { console.log("aucune adresse trouvée"); process.exit(0); }
console.log(`\nadresse retenue : ${mask(owner)}`);

// 2. l'ETL pour ce wallet
const wp = await get(`${ETL}/wallets/${owner}/positions`); show(`wallets/…/positions (HTTP ${wp.status})`, wp.body, 6000);
const ws = await get(`${ETL}/wallets/${owner}/stats`); show(`wallets/…/stats (HTTP ${ws.status})`, ws.body);
const wt = await get(`${ETL}/wallets/${owner}/transactions?limit=5`); show(`wallets/…/transactions (HTTP ${wt.status})`, wt.body, 4000);
const old = await get(`https://etl.nolus.network/api/leases?address=${owner}`); show(`ancienne route /api/leases (HTTP ${old.status})`, old.body, 2000);
const cur = await get(`${ETL}/currencies?active=true`); show(`currencies (HTTP ${cur.status})`, Array.isArray(cur.body) ? cur.body.slice(0, 3) : cur.body, 1500);

// 3. les contrats (protocoles, leaser, lease)
const ADMIN = "nolus1gurgpv8savnfw66lckwzn4zk7fp394lpe667dhu7aw48u40lj6jsqxf8nd";
const protos = await smart(ADMIN, { protocols: {} }); show("admin protocols", protos);
const names: string[] = (protos?.data ?? []) as string[];
for (const n of names) {
  const p = await smart(ADMIN, { protocol: n }); const leaser = p?.data?.contracts?.leaser ?? p?.data?.leaser;
  if (n === names[0]) show(`protocol ${n}`, p);
  if (!leaser) continue;
  const ls = await smart(leaser, { leases: { owner } });
  const arr: string[] = ls?.data ?? [];
  console.log(`\n${n} : ${arr.length} lease(s)`);
  for (const c of arr.slice(0, 2)) show(`état du lease (${n})`, await smart(c, { state: {} }), 3000);
}

// 4. ce que la synchro d'Orbit lit sur cette adresse
const prov = { id: "p", async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: ((u: string, i?: RequestInit) => fetch(u, i)) as never, priceProviders: () => [prov] } as never);
const w = await app.addWallet({ name: "N", network: "nolus", address: owner });
try {
  const r = await app.syncWallet(w.id, () => {});
  console.log(`\nsynchro Orbit : +${r.inserted} ; historyError=${r.historyError ?? "-"}`);
  const txs = (await app.allTransactions()).filter((t) => t.walletId === w.id);
  const types: Record<string, number> = {}; for (const t of txs) types[`${t.type}${t.asset ? ":" + t.asset : ""}`] = (types[`${t.type}${t.asset ? ":" + t.asset : ""}`] ?? 0) + 1;
  console.log("types :", JSON.stringify(types));
  for (const t of txs.filter((t) => /lease|wasm|contract/i.test(JSON.stringify(t))).slice(0, 4)) show("transaction liée à un contrat", { type: t.type, asset: t.asset, note: (t as { note?: string }).note, memo: (t as { memo?: string }).memo, meta: (t as { meta?: unknown }).meta }, 1200);
} catch (e) { console.log("synchro Orbit : erreur", String(e)); }
