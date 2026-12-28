// Contrôle anonyme : rythme de l'archive du Cosmos Hub, puis lecture réelle avec Orbit. Comptes au hasard, jamais affichés.
const O = process.env.ORBIT; const { CosmosConnector } = await import(`${O}/src/blockchain/cosmos/connector.ts`), { COSMOS_CHAINS, ARCHIVE_REST } = await import(`${O}/src/blockchain/cosmos/chains.ts`), { rankEndpoints } = await import(`${O}/src/blockchain/cosmos/node-scout.ts`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), enc = encodeURIComponent, hide = (s: string) => s.replace(/[a-z]+1[0-9a-z]{30,}/g, "…").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 130);
const get = async (u: string, h: Record<string, string> = {}, ms = 15000) => { const t0 = Date.now(); try { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(ms) }); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status, j, t, ms: Date.now() - t0, h: r.headers }; } catch (e) { return { s: 0, j: null, t: String(e), ms: Date.now() - t0, h: new Headers() }; } };
const A = "https://api.cosmoshub-4-archive.citizenweb3.com", url = (b: string, q: string, n = 100) => `${b}/cosmos/tx/v1beta1/txs?query=${enc(q)}&order_by=ORDER_BY_DESC&page=1&limit=${n}`;
const head = async (b: string) => Number((await get(`${b}/cosmos/base/tendermint/v1beta1/blocks/latest`)).j?.block?.header?.height) || 0;
const pick = async (b: string, h: number, p: string, skip = 0) => { for (let k = 0; k < 200; k += 10) { const r = await get(url(b, `tx.height>=${h + k} AND tx.height<=${h + k + 9}`, 30)); for (const t of r.j?.tx_responses ?? []) { const m = t.tx?.body?.messages?.[0]; const a = m?.from_address ?? m?.delegator_address ?? m?.sender; if (typeof a === "string" && a.startsWith(p + "1") && skip-- <= 0) return a; } await wait(700); } return ""; };
const part = process.env.PART ?? "ab", t00 = Date.now(), log = (s: string) => console.log(`[${Math.round((Date.now() - t00) / 1000)} s] ${s}`);
const P = "https://cosmos-api.polkachu.com";
if (part.includes("a")) {
  const old = await pick(A, 9_000_000, "cosmos"); log(`compte ancien ${!!old}`);
  for (const h of [34_000_000, 20_000_000, 12_000_000, 8_000_000, 5_300_000]) { const r = await get(`${A}/cosmos/auth/v1beta1/accounts/${old}`, { "x-cosmos-block-height": String(h) }); log(`état au bloc ${h} : ${r.s} ${r.s === 200 ? "existe" : hide(r.t)} ${r.ms} ms`); await wait(800); }
  await wait(10000);
  for (const gap of [1000, 500, 250]) { let at = 28_000_000; const st: Record<string, number> = {}; let first = -1, ra = ""; const t0 = Date.now(); for (let n = 0; Date.now() - t0 < 30000; n++) { const t1 = Date.now(); const r = await get(url(A, `transfer.recipient='${old}' AND tx.height>=${at - 9999} AND tx.height<=${at}`)); at -= 10000; st[r.s] = (st[r.s] ?? 0) + 1; if (r.s === 429 && first < 0) { first = n; ra = [...r.h].filter(([k]) => /retry|limit|remain/i.test(k)).map((x) => x.join("=")).join(" ") + " " + hide(r.t); } await wait(Math.max(0, gap - (Date.now() - t1))); } log(`toutes les ${gap} ms : ${JSON.stringify(st)}, premier 429 à la demande ${first} ${ra}`); await wait(12000); }
}
if (part.includes("b")) for (const [net, src] of [["cosmoshub", P], ["osmosis", "https://osmosis-api.polkachu.com"], ["celestia", "https://public-celestia-lcd.numia.xyz"], ["akash", "https://akash-api.polkachu.com"], ["dydx", "https://dydx-api.polkachu.com"], ["juno", "https://juno-api.polkachu.com"]] as const) {
  const c = COSMOS_CHAINS[net]!, h = await head(src), a = await pick(src, h - 600, c.prefix, 1); if (!a) { log(`${net} : pas de compte`); continue; }
  const known = ARCHIVE_REST[net] ?? [], t0 = Date.now(), rank = await rankEndpoints(fetch as never, [...known, ...c.restEndpoints], a, Date.now(), new Set(known)); log(`${net} classement ${Date.now() - t0} ms : ${rank.probes.map((p: any) => `${new URL(p.base).host.slice(0, 26)} ${p.ok ? "ok " + (p.oldest ?? "?").slice(0, 10) : "non " + p.error}`).join(" ; ")}`);
  for (const back of [2000, 100000, 700000]) for (const [n, eps] of [["comme l'app", [...known, ...rank.endpoints.slice(0, 4), ...c.restEndpoints]], ["sans archive", [...c.restEndpoints]]] as const) {
    const k = new CosmosConnector(c, fetch as never, undefined, [...new Set(eps)]); k.archiveEndpoints = new Set(known); k.ordinaryEndpoints = c.restEndpoints; const t1 = Date.now();
    try { const txs = await k.fetchTxs(a, h - back, {}); log(`${net} depuis ${back} blocs, ${n} : ${txs.length} op., trous ${JSON.stringify(k.gaps.map(([x, y]: number[]) => y! - x! + 1))}, arrêt ${k.deepStop}, coupé ${k.budgetCut}, ${Date.now() - t1} ms`); } catch (e) { log(`${net} depuis ${back} blocs, ${n} : ÉCHEC ${hide((e as Error).message)} ${Date.now() - t1} ms`); }
  }
}
process.exit(0);
