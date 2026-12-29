// Lecture anonyme : schéma public du contrat d'engagement Moonkitt (mots du programme, requêtes, messages acceptés). Aucune adresse de compte.
import { gunzipSync } from "node:zlib";
const N = ["https://cosmos-api.polkachu.com", "https://api.cosmos.cumulo.com.es", "https://cosmoshub-api.bryanlabs.net", "https://rest.cosmos.directory/cosmoshub"];
const get = async (p: string) => { for (const b of N) { try { const r = await fetch(b + p, { signal: AbortSignal.timeout(60000) }); const t = await r.text(); if (r.ok || r.status === 500 || r.status === 400) return { ok: r.ok, j: JSON.parse(t) }; } catch { /* */ } } return null; };
const smart = (c: string, m: unknown) => get(`/cosmwasm/wasm/v1/contract/${c}/smart/${encodeURIComponent(Buffer.from(JSON.stringify(m)).toString("base64"))}`);
console.log("#### schéma"); const F = "cosmos1mkultracv97ee93jcg7xn22xxg6nxm3l4k40g3ukrnqurm753n8s4z5j4n";
const code = await get("/cosmwasm/wasm/v1/code/915"); let bin = Buffer.from(code?.j?.data ?? "", "base64"); if (bin[0] === 0x1f) bin = gunzipSync(bin); console.log("programme", bin.length, "octets");
const txt = bin.toString("latin1"); const words = [...txt.matchAll(/[ -~]{4,}/g)].map((m) => m[0]);
for (const w of words) for (const m of w.matchAll(/unlock|unbond|bond_units|withdraw_bond|release/gi)) { const a = Math.max(0, m.index! - 160), z = Math.min(w.length, m.index! + 260); console.log("…" + w.slice(a, z).replace(/cosmos1[0-9a-z]+/g, "‹›")); break; }
for (const x of ((await smart(F, { list_lsds: {} }))?.j?.data ?? []) as any[]) { const e = (await smart(x.econ, { economics: {} }))?.j?.data?.commitment, b = (await get(`/cosmos/bank/v1beta1/balances/${x.econ}`))?.j?.balances?.find((y: any) => y.denom === x.denom)?.amount ?? "0"; console.log(`${x.subdenom} : tokens dans le contrat ${b === e?.bond_units ? "= total engagé" : "≠ total engagé"}`); }
process.exit(0);
