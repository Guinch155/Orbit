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
const all: { denom: string; amount: string }[] = []; let key = "", pages = 0;
do { const r = await get(`/cosmos/bank/v1beta1/supply?pagination.limit=1000${key ? `&pagination.key=${encodeURIComponent(key)}` : ""}`); all.push(...(r?.j?.supply ?? [])); key = r?.j?.pagination?.next_key ?? ""; pages++; if (!r?.ok) { console.log("arrêt", err(r)); break; } } while (key && pages < 60);
const fac = all.filter((x) => /^factory\/cosmos1[0-9a-z]{58}\//.test(x.denom)); console.log(`#### Factory inventaire : ${all.length} dénominations, ${fac.length} créées par un contrat`);
const by = new Map<string, string[]>(); for (const x of fac) { const [, c, ...r] = x.denom.split("/"); by.set(c!, [...(by.get(c!) ?? []), r.join("/")]); }
const like: string[] = []; const fam = new Map<string, string[]>();
for (const [c, subs] of by) { const info = (await get(`/cosmwasm/wasm/v1/contract/${c}`))?.j?.contract_info; const k = `${info?.code_id} ${info?.label}`; if (/atom/i.test(subs.join()) || /mkultra|lsd|lst|liquid|moon/i.test(k)) like.push(c); show("contrat", `${c} code ${info?.code_id} « ${info?.label} » : ${subs.slice(0, 6).join(", ")}`, 260); }
for (const c of like) {
  const d = await describe("Candidat", c, false); for (const [k, x] of Object.entries(d.out)) if (/^rate$|exchange_rate|config|^state$|^info$|token|meta/.test(k)) show(`  ${k} =`, x, 800);
  for (const sub of by.get(c)!) { const dn = `factory/${c}/${sub}`; const m = await get(`/cosmos/bank/v1beta1/denoms_metadata_by_query_string?denom=${encodeURIComponent(dn)}`); show(`  méta ${sub}`, m?.j?.metadata ?? err(m), 600); }
}
const facs = [...new Set(like.flatMap((c) => long2(seen.get(c))))]; for (const f of facs) { const info = (await get(`/cosmwasm/wasm/v1/contract/${f}`))?.j?.contract_info; if (/factory/i.test(info?.label ?? "")) { await describe("Usine liée", f, false); show("  list_lsds =", seen.get(f)?.list_lsds ?? "?", 5000); } }
function long2(o: unknown) { return [...JSON.stringify(o ?? {}).matchAll(/cosmos1[0-9a-z]{58}/g)].map((m) => m[0]); }
const mask = (s: string) => s.replace(/\d{4,}(?=u?[a-z]|"|,|$|\s)/g, (n) => "#".repeat(n.length)), kinds = new Set<string>();
for (const c of like) {
  const r = await get(`/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`wasm._contract_address='${c}'`)}&order_by=ORDER_BY_DESC&page=1&limit=40`); show(`\nopérations ${c} :`, `${r?.j?.tx_responses?.length ?? err(r)}`);
  for (const t of r?.j?.tx_responses ?? []) { const ms = (t.tx?.body?.messages ?? []).map((m: any) => `${m["@type"].split(".").pop()}${m.msg ? `{${Object.keys(m.msg).join()}}` : ""}`), k = ms.join("+"); if (t.code || kinds.has(k)) continue; kinds.add(k);
    show(`== ${k}`, mask(JSON.stringify((t.tx.body.messages as any[]).map((m) => ({ type: m["@type"], msg: m.msg, funds: m.funds, amount: m.amount })))), 1000);
    const me = t.tx.body.messages[0]?.sender ?? t.tx.body.messages[0]?.delegator_address; const line: string[] = []; for (const e of t.events ?? []) { const a = Object.fromEntries((e.attributes ?? []).map((x: any) => [x.key, x.value])); if (/coin_spent|coin_received|tf_mint|tf_burn|coinbase|^burn$|tokenize|redeem|^delegate|wasm/.test(e.type)) line.push(`${e.type}${Object.entries(a).filter(([q]) => q !== "msg_index").map(([q, v]) => ` ${q}=${v === me ? "MOI" : mask(String(v).slice(0, 110))}`).join("")}`); } show("   ", line.join("\n    "), 5000); }
}
process.exit(0);
