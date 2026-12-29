// Lecture anonyme : logos publics des tokens Moonkitt (métadonnées du token, contrats, site). Aucune adresse de compte.
const N = ["https://cosmos-api.polkachu.com", "https://api.cosmos.cumulo.com.es", "https://cosmoshub-api.bryanlabs.net", "https://rest.cosmos.directory/cosmoshub"];
const get = async (p: string) => { for (const b of N) { try { const r = await fetch(b + p, { signal: AbortSignal.timeout(20000) }); const t = await r.text(); if (r.ok || r.status === 500 || r.status === 400) return JSON.parse(t); } catch { /* */ } } return null; };
const smart = (c: string, m: unknown) => get(`/cosmwasm/wasm/v1/contract/${c}/smart/${encodeURIComponent(Buffer.from(JSON.stringify(m)).toString("base64"))}`);
const hide = (x: unknown) => JSON.stringify(x)?.replace(/cosmos1[0-9a-z]{38}(?![0-9a-z])/g, "‹compte›").slice(0, 1800);
const F = "cosmos1mkultracv97ee93jcg7xn22xxg6nxm3l4k40g3ukrnqurm753n8s4z5j4n";
const list = ((await smart(F, { list_lsds: { limit: 30 } }))?.data ?? []) as any[];
for (const x of list) { console.log("####", x.subdenom, hide(x));
  console.log(" méta", hide((await get(`/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(x.denom)}`))?.metadata));
  for (const q of ["metadata", "token_info", "marketing_info", "info", "profile"]) { const r = await smart(x.address, { [q]: {} }); console.log(" ", q, hide(r?.data ?? r?.message)?.slice(0, 700)); } }
const S = "https://prelaunch.moonkitt.com"; const html = await (await fetch(S + "/explore")).text(); console.log("#### site", html.length, html.slice(0, 1500));
const js = [...html.matchAll(/(?:src|href)="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1]!, S).href);
for (const u of js.slice(0, 40)) { const t = await (await fetch(u)).text().catch(() => ""); console.log("js", u, t.length); const seen = new Set<string>(); for (const m of t.matchAll(/["'`]([^"'`\s]{0,140}(?:logo|\.png|\.svg|\.webp|\/api\/|ipfs|avatar|image)[^"'`\s]{0,140})["'`]/gi)) if (seen.size < 60 && !seen.has(m[1]!)) { seen.add(m[1]!); console.log("   ", m[1]!.replace(/cosmos1[0-9a-z]{38}(?![0-9a-z])/g, "‹compte›")); } }
process.exit(0);
