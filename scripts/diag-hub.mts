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
show("lsd par nom", (await smart(F, { lsd: { subdenom: "atomh3" } })).j, 900); show("lsd inconnu", err(await smart(F, { lsd: { subdenom: "zzzz" } })), 300); show("contexte", (await smart(F, { lsd_context: { lsd: "cosmos1mkwaq3wk448zy079dzrsfgc48rfwp5unqjxynr8zw5lmsuwv9z2qat0mh3" } })).j, 1200);
const list = (await smart(F, { list_lsds: {} })).j.data as any[]; let one = true;
for (const x of list) { const c = x.address; const { v } = await variants(c); show(`\n#### Token ${x.subdenom}`, one ? v.join(", ") : ""); for (const q of v) { const r = await smart(c, { [q]: {} }); if (one || /^(rate|state)$/.test(q)) show(`  ${q} ${r.ok ? "=" : "✗"}`, mask(r.ok ? JSON.stringify(r.j.data) : err(r)), 1100); } one = false; }
{ const c = list[0].econ, { v } = await variants(c); show("\n#### Engagement (econ)", v.join(", ")); for (const q of v) { const r = await smart(c, { [q]: {} }); show(`  ${q} ${r.ok ? "=" : "✗"}`, mask(r.ok ? JSON.stringify(r.j.data) : err(r)), 900); } }
const kinds = new Set<string>();
for (const c of [...list.map((x) => x.address), "cosmos1v0augkrrz0vvx6wfr8sqmd3h4l7rjecvgu29xuhtrnshzy70htssx4nkga", ...list.map((x) => x.econ)]) {
  const r = await get(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`wasm._contract_address='${c}'`)}&order_by=ORDER_BY_DESC&page=1&limit=100`); show(`\nopérations :`, `${r?.j?.tx_responses?.length ?? err(r)}`);
  for (const t of r?.j?.tx_responses ?? []) { const ms = (t.tx?.body?.messages ?? []).map((m: any) => `${m["@type"].split(".").pop()}${m.msg ? `{${Object.keys(m.msg).join()}${m.msg.route ? ":" + m.msg.route.steps.map((y: any) => Object.keys(y)[0]).join(">") : ""}}` : ""}`), k = ms.join("+"); if (t.code || kinds.has(k)) continue; kinds.add(k);
    show(`== ${k}`, mask(JSON.stringify((t.tx.body.messages as any[]).map((m) => ({ msg: m.msg, funds: m.funds, amount: m.amount })))), 700);
    const who = t.tx.body.messages.map((m: any) => m.sender ?? m.delegator_address).filter(Boolean), me = who[0]; const line: string[] = [];
    for (const e of t.events ?? []) { const a = Object.fromEntries((e.attributes ?? []).map((y: any) => [y.key, y.value])); const mine = Object.values(a).includes(me), acct = e.type === "coin_received" && /^cosmos1[0-9a-z]{38}$/.test(a.receiver ?? "") && !mine; if ((/coin_spent|coin_received|tokenize_shares|redeem_shares|withdraw/.test(e.type) && mine) || e.type === "wasm" || (acct && /factory|\/\d/.test(a.amount ?? ""))) line.push(`${e.type}${Object.entries(a).filter(([q]) => q !== "msg_index").map(([q, y]) => ` ${q}=${y === me ? "MOI" : mask(String(y).slice(0, 110))}`).join("")}`); }
    show("   ", line.join("\n    ").replaceAll(F, "USINE"), 4200); }
}
process.exit(0);
