// Diagnostic : API check_d (Cumulo) — réseaux, filtres, nœuds d'archive.
const B = "https://endpoints-api.cumulo.com.es/v1";
const get = async (p: string) => { try { const r = await fetch(B + p); const t = await r.text(); return { s: r.status, t }; } catch (e) { return { s: 0, t: String(e) }; } };
const o = await get("/openapi.json");
console.log("OPENAPI", o.s, o.t.length);
try {
  const j = JSON.parse(o.t) as { paths?: Record<string, Record<string, { parameters?: { name: string; schema?: { enum?: string[] } }[] }>> };
  for (const [p, ms] of Object.entries(j.paths ?? {})) for (const m of Object.values(ms)) console.log("PATH", p, (m.parameters ?? []).map((x) => `${x.name}${x.schema?.enum ? "=" + x.schema.enum.join("|") : ""}`).join(" "));
} catch { console.log(o.t.slice(0, 1500)); }
for (const p of ["/chains", "/cosmos-mainnet/summary"]) {
  const r = await get(p); console.log("GET", p, r.s, r.t.slice(0, 2500));
}

const e = await get("/cosmos-mainnet/rpc/endpoints");
try {
  const j = JSON.parse(e.t) as { endpoints?: Record<string, unknown>[] } | Record<string, unknown>[];
  const list = Array.isArray(j) ? j : j.endpoints ?? [];
  console.log("NB", list.length, "CLES", Object.keys(list[0] ?? {}).join(","));
  for (const x of list) console.log("EP", JSON.stringify(x).slice(0, 400));
} catch { console.log("EPRAW", e.s, e.t.slice(0, 2000)); }
