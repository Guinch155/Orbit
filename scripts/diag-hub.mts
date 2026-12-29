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
const F = "cosmos1vhkk8tjffvkct34drdzvm666rrp7qazaxm0c24gh0d3z8wvjts2syqrlj5", L = "cosmos1t4cw09zjaxh27q7cqaamy9exgw4302nj2esp37pj3sc7y3pwwcdqp6xd69", R = "cosmos1tps3zfmnl0kfme4saw3p0ks8h8tugm802m0sy8kq097h3s9pswxs2auqmv";
await describe("Factory", F); await describe("Lens", L); const rt = await describe("Router", R);
const byCode = async (id: number) => (await get(`/cosmwasm/wasm/v1/code/${id}/contracts?pagination.limit=200`)).j?.contracts ?? [];
for (const id of [914, 920, 921, 922]) show(`code ${id} :`, await byCode(id), 4000);
const long = (o: unknown) => [...new Set([...JSON.stringify(o ?? {}).matchAll(/cosmos1[0-9a-z]{58}/g)].map((m) => m[0]))];
const adapters = [...new Set<string>([...long(rt.out), ...(await byCode(920)), ...(await byCode(921)), ...(await byCode(922))])].filter((x) => ![F, L, R].includes(x));
for (const a of adapters) await describe("Adaptateur ou LST", a);
const ext = [...new Set(adapters.flatMap((a) => long(seen.get(a))))].filter((x) => ![F, L, R, ...adapters].includes(x)); for (const x of ext) await describe("LST externe", x);
const tokens: string[] = await byCode(914); let first = true;
for (const c of tokens) {
  const d = await describe("Token Moonkitt", c, first); if (!first) for (const [k, x] of Object.entries(d.out)) if (/rate|config|state|info|denom|meta/.test(k)) show(`  ${k} =`, x, 700); first = false;
  const den = (await get(`/osmosis/tokenfactory/v1beta1/denoms_from_creator/${c}`)).j ?? (await get(`/cosmos/tokenfactory/v1beta1/denoms_from_creator/${c}`)).j; show("  denoms", den ?? "?");
}
for (const c of [...tokens.slice(0, 12), ...ext]) {
  const o = seen.get(c), ds = [...new Set([...JSON.stringify(o).matchAll(/factory\/cosmos1[0-9a-z]+\/[A-Za-z0-9._-]+/g)].map((m) => m[0]))]; for (const d of ds) { const m = await get(`/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(d)}`); show(`méta ${d}`, m.j?.metadata ?? err(m), 700); const s = await get(`/cosmos/bank/v1beta1/supply/by_denom?denom=${encodeURIComponent(d)}`); show("  offre", s.j?.amount ?? "?"); }
}
const kinds = new Set<string>();
for (const c of [R, ...tokens.slice(0, 15), ...ext]) {
  const r = await get(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`wasm._contract_address='${c}'`)}&order_by=ORDER_BY_DESC&page=1&limit=20`); show(`\nopérations ${c} :`, `${r.j?.tx_responses?.length ?? err(r)}`);
  for (const t of r.j?.tx_responses ?? []) { const ms = (t.tx?.body?.messages ?? []).map((m: any) => `${m["@type"].split(".").pop()}${m.msg ? `{${Object.keys(m.msg).join()}}` : ""}`), k = c === R ? "R" + ms.join("+") : ms.join("+"); if (t.code || kinds.has(k)) continue; kinds.add(k);
    show(`== ${k}`, (t.tx.body.messages as any[]).map((m) => ({ type: m["@type"], msg: m.msg, funds: m.funds, amount: m.amount })), 1400);
    const me = t.tx.body.messages[0]?.sender ?? t.tx.body.messages[0]?.delegator_address; const line: string[] = []; for (const e of t.events ?? []) { const a = Object.fromEntries((e.attributes ?? []).map((x: any) => [x.key, x.value])); if (/coin_spent|coin_received|tf_mint|tf_burn|coinbase|^burn$|tokenize|redeem|delegate|wasm/.test(e.type)) line.push(`${e.type}${Object.entries(a).filter(([q]) => q !== "msg_index").map(([q, v]) => ` ${q}=${v === me ? "MOI" : String(v).slice(0, 110)}`).join("")}`); } show("   ", line.join("\n    "), 7000); }
}
process.exit(0);
