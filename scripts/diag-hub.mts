// Contrôle anonyme des serveurs publics d'historique du Cosmos Hub : compte pris au hasard dans un bloc récent, jamais affiché.
const T = (ms: number) => AbortSignal.timeout(ms), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hide = (s: string) => s.replace(/[a-z]+1[0-9a-z]{30,}/g, "…").replace(/\s+/g, " ").slice(0, 140);
const get = async (u: string, headers: Record<string, string> = {}, ms = 25000) => { const t0 = Date.now(); try { const r = await fetch(u, { headers, signal: T(ms) }); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status, j, t, ms: Date.now() - t0, srv: r.headers.get("server") ?? "" }; } catch (e) { return { s: 0, j: null, t: String((e as Error).message), ms: Date.now() - t0, srv: "" }; } };
const reg = (await get("https://raw.githubusercontent.com/cosmos/chain-registry/master/cosmoshub/chain.json")).j;
const orbit = ["https://api.cosmoshub-4-archive.citizenweb3.com", "https://rest.cosmoshub-main.ccvalidators.com", "https://cosmos-rest.publicnode.com", "https://cosmoshub-api.bryanlabs.net", "https://rest.cosmos.directory/cosmoshub"];
const bases = [...new Set<string>([...orbit, ...(reg?.apis?.rest ?? []).map((x: any) => String(x.address).replace(/\/$/, ""))])];
let addr = "", tip = 0;
for (const b of bases) { const l = await get(`${b}/cosmos/base/tendermint/v1beta1/blocks/latest`); tip = Math.max(tip, Number(l.j?.block?.header?.height) || 0); }
for (const b of bases) { if (addr) break; for (let h = tip - 50; h > tip - 90 && !addr; h -= 5) { const r = await get(`${b}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`tx.height>=${h - 4} AND tx.height<=${h}`)}&limit=5`); for (const t of r.j?.tx_responses ?? []) { const m = t.tx?.body?.messages?.[0]; const a = m?.from_address ?? m?.delegator_address; if (/^cosmos1/.test(a ?? "")) addr = a; } if (r.s === 403) break; await wait(400); } }
console.log("dernier bloc", tip, "| compte trouvé :", !!addr, "| serveurs :", bases.length);
if (!addr) addr = "cosmos1fl48vsnmsdzcv85q5d2q4z5ajdha8yu34mf0eh"; // module public du protocole (tokens stakés)
const path = (q: string, lo: number, hi: number, n = 100) => `/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`${q} AND tx.height>=${lo} AND tx.height<=${hi}`)}&order_by=ORDER_BY_DESC&page=1&limit=${n}`;
for (const b of bases) {
  const l = await get(`${b}/cosmos/base/tendermint/v1beta1/blocks/latest`), h = Number(l.j?.block?.header?.height) || 0, out: string[] = [];
  for (const [n, q, lo, hi, hd] of [["envoyées récent", `message.sender='${addr}'`, tip - 20000, tip, {}], ["reçues récent", `transfer.recipient='${addr}'`, tip - 20000, tip, {}], ["reçues récent, navigateur", `transfer.recipient='${addr}'`, tip - 20000, tip, { "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36" }], ["reçues récent, origine app", `transfer.recipient='${addr}'`, tip - 20000, tip, { "User-Agent": "tauri-plugin-http/2", Origin: "http://tauri.localhost" }], ["reçues 2023", `transfer.recipient='${addr}'`, 14000000, 14200000, {}], ["bloc 2021", "message.action='/cosmos.bank.v1beta1.MsgSend'", 6000000, 6000003, {}]] as [string, string, number, number, Record<string, string>][]) {
    await wait(700); const r = await get(b + path(q, lo, hi), hd); out.push(`${n}: ${r.s}${r.s === 200 ? ` (${r.j?.tx_responses?.length ?? "?"} op., ${r.ms} ms)` : ` « ${hide(r.t)} » [${r.srv}]`}`);
  }
  console.log(`\n${orbit.includes(b) ? "ORBIT " : ""}${b}\n  état ${l.s}${h ? `, retard ${tip - h} blocs` : ` « ${hide(l.t)} »`}\n  ${out.join("\n  ")}`);
}
process.exit(0);
