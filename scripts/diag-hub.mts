// Lecture anonyme des contrats publics Moonkitt (Cosmos Hub) : registre, taux, forme des opérations. Adresses de comptes et hash masqués.
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hide = (s: string) => s.replace(/cosmos(?:valoper|valcons)?1[0-9a-z]{38}(?![0-9a-z])/g, "‹compte›").replace(/\b[0-9A-F]{64}\b/g, "‹hash›");
const N = ["https://cosmos-api.polkachu.com", "https://cosmoshub-api.bryanlabs.net", "https://api.cosmos.cumulo.com.es", "https://rest.cosmos.directory/cosmoshub"];
const get = async (p: string) => { let last: any = null; for (const b of N) { try { const r = await fetch(b + p, { signal: AbortSignal.timeout(15000) }); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* */ } if (r.ok && j) return { ok: true, j }; last = { ok: false, j, t: t.slice(0, 900), s: r.status }; if (r.status === 400 || r.status === 500) { if (/unknown variant|missing field|parsing/i.test(t)) return last; } } catch (e) { last = { ok: false, t: String(e) }; } await wait(300); } return last; };
const smart = (c: string, m: unknown) => get(`/cosmwasm/wasm/v1/contract/${c}/smart/${encodeURIComponent(Buffer.from(JSON.stringify(m)).toString("base64"))}`);
const err = (r: any) => String(r.j?.message ?? r.t ?? "");
const variants = async (c: string) => { const e = err(await smart(c, { orbit_probe: {} })); return { v: [...(/expected (?:one of )?(.+)/.exec(e)?.[1] ?? "").matchAll(/`([a-z0-9_]+)`/g)].map((x) => x[1]!), e }; };
const show = (l: string, o: unknown, n = 1500) => console.log(`${l} ${hide(typeof o === "string" ? o : JSON.stringify(o)).slice(0, n)}`);
const seen = new Map<string, any>();
const describe = async (name: string, c: string, all = true) => {
  const info = (await get(`/cosmwasm/wasm/v1/contract/${c}`)).j?.contract_info; console.log(`\n#### ${name} ${c}`); show("info", { code: info?.code_id, label: info?.label, admin: info?.admin });
  const { v, e } = await variants(c); show("requêtes", v.length ? v.join(", ") : e);
  const out: Record<string, any> = {}; for (const q of v) { const r = await smart(c, { [q]: {} }); if (r.ok) { out[q] = r.j.data; if (all) show(`  ${q} =`, r.j.data, 900); } else if (all) show(`  ${q} ✗`, err(r), 220); await wait(120); }
  seen.set(c, out); return { v, out, info };
};
const F = "cosmos1mkultracv97ee93jcg7xn22xxg6nxm3l4k40g3ukrnqurm753n8s4z5j4n"; console.log("#### Factory");
const mask = (s: string) => s.replace(/(?<![a-z0-9])\d{4,}(?=[a-z]|"|,|\.|$|\s)/g, (n) => "#".repeat(n.length));
const list = (await smart(F, { list_lsds: {} })).j.data as any[];
for (const x of list) for (const q of ["bond", "bond_lots"]) { const r = await smart(x.econ, { [q]: { address: x.creator } }); show(`${q}`, mask(r.ok ? JSON.stringify(r.j.data) : err(r)), 600); }
for (const m of [{ list_lsds: { limit: 2 } }, { list_lsds: { limit: 2, start_after: "cratom" } }]) { const r = await smart(F, m); show("page", r.ok ? r.j.data.map((x: any) => x.subdenom).join() : err(r), 300); }
const kinds = new Set<string>();
for (const x of list) { const r = await get(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`wasm._contract_address='${x.econ}'`)}&order_by=ORDER_BY_DESC&page=1&limit=100`);
  for (const t of r?.j?.tx_responses ?? []) { const k = (t.tx?.body?.messages ?? []).map((m: any) => `${m["@type"].split(".").pop()}${m.msg ? `{${Object.keys(m.msg).join()}}` : ""}`).join("+"); if (t.code || kinds.has(k)) continue; kinds.add(k); show("==", k, 300); const me = t.tx.body.messages[0].sender; const line: string[] = [];
    for (const e of t.events ?? []) { const a = Object.fromEntries((e.attributes ?? []).map((y: any) => [y.key, y.value])); if (/coin_spent|coin_received/.test(e.type) && Object.values(a).includes(me)) line.push(`${e.type} ${mask(String(a.amount)).replaceAll(F, "USINE")}`); else if (e.type === "transfer" && Object.values(a).includes(me)) line.push(`transfer ${mask(JSON.stringify(a)).replaceAll(me, "MOI").replaceAll(F, "USINE")}`); } show("  ", line.join("\n    "), 1500); } }
process.exit(0);
