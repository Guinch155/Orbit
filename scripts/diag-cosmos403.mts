// Serveurs publics Cosmos : lesquels gardent l'ancien historique, et qu'est-ce qui déclenche un refus ? Aucune adresse en entrée :
// l'expéditeur d'essai est pris au hasard dans un bloc récent, jamais affiché. Sortie : nom du serveur et codes seulement.
import { ARCHIVE_REST } from "../src/blockchain/cosmos/chains.ts";
const OLD: Record<string, number> = { cosmoshub: 5_300_000, osmosis: 100_000 };
const EXTRA: Record<string, string[]> = { cosmoshub: ["https://cosmoshub-api.bryanlabs.net", "https://cosmoshub.api.pocket.network"], osmosis: ["https://osmosis-api.bryanlabs.net", "https://osmosis.api.pocket.network"] };
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const get = async (u: string, headers: Record<string, string> = {}, ms = 20000) => { try { const r = await fetch(u, { headers, signal: AbortSignal.timeout(ms) }); const j: any = await r.json().catch(() => null); return { s: String(r.status), j }; } catch { return { s: "err", j: null as any }; } };
const mark = (r: { s: string; j: any }) => r.s + (r.s === "200" ? ((r.j?.tx_responses ?? []).length ? "+" : "-") : "");
const ADDR = /^[a-z]{2,12}1[02-9ac-hj-np-z]{38}$/;
for (const chain of Object.keys(OLD)) {
  const reg: any = (await get(`https://raw.githubusercontent.com/cosmos/chain-registry/master/${chain}/chain.json`)).j;
  const bases = [...new Set<string>([...(ARCHIVE_REST[chain] ?? []), ...EXTRA[chain]!, ...(reg?.apis?.rest ?? []).map((x: any) => String(x.address).replace(/\/+$/, ""))])].filter((b) => /^https:\/\/[a-z0-9.\-/]+$/.test(b));
  let who = "", top = 0;
  for (const b of bases) { const l = await get(`${b}/cosmos/base/tendermint/v1beta1/blocks/latest`, {}, 8000); const h = Number(l.j?.block?.header?.height ?? 0); if (!h) continue; top = Math.max(top, h);
    for (let k = 20; k < 60 && !who; k += 5) { const r = await get(`${b}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`tx.height=${h - k}`)}&limit=20&page=1`, {}, 10000); for (const t of r.j?.tx_responses ?? []) { const m = t.tx?.body?.messages?.[0]; const a = m?.from_address ?? m?.delegator_address ?? m?.sender; if (typeof a === "string" && ADDR.test(a)) { who = a; break; } } await wait(300); } if (who) break; }
  console.log(`cosmos ${chain} : ${bases.length} serveurs, expéditeur d'essai ${who ? "trouvé" : "absent"}`);
  const test = async (b: string) => {
    const p = "/cosmos/tx/v1beta1/txs", lo = OLD[chain]!, q = (x: string, k = "query", h = {}) => get(`${b}${p}?${k}=${encodeURIComponent(x)}&order_by=ORDER_BY_DESC&page=1&limit=1`, h);
    const out: string[] = []; const add = async (n: string, f: () => Promise<{ s: string; j: any }>) => { out.push(`${n} ${mark(await f())}`); await wait(700); };
    await add("ancien", () => q(`tx.height>=${lo} AND tx.height<=${lo + 400}`)); await add("ancienev", () => q(`tx.height=${lo + 7}`, "events"));
    await add("recent", () => q(`tx.height>=${top - 400} AND tx.height<=${top - 50}`));
    if (who) { const s = `message.sender='${who}'`, z = `${s} AND tx.height>=${top - 2_000_000} AND tx.height<=${top}`; await add("seul", () => q(s)); await add("orbit", () => q(z)); await add("events", () => q(s, "events")); await add("navigateur", () => q(z, "query", { "user-agent": UA, accept: "application/json" })); await add("tauri", () => q(z, "query", { "user-agent": "tauri-plugin-http/2", origin: "http://tauri.localhost" })); }
    console.log(`cosmos ${chain} ${b.slice(8)} : ${out.join(", ")}`);
  };
  for (let i = 0; i < bases.length; i += 6) await Promise.all(bases.slice(i, i + 6).map(test));
}
process.exit(0);
