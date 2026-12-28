// Contrôle anonyme : profondeur des index publics du Cosmos Hub, limites de l'archive, et refus de recherche sur les autres chaînes. Comptes au hasard, jamais affichés.
const { COSMOS_CHAINS, ARCHIVE_REST } = await import(`${process.env.ORBIT}/src/blockchain/cosmos/chains.ts`);
const T = (ms: number) => AbortSignal.timeout(ms), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hide = (s: string) => s.replace(/[a-z]+1[0-9a-z]{30,}/g, "…").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 110);
const get = async (u: string, ms = 20000) => { const t0 = Date.now(); try { const r = await fetch(u, { signal: T(ms) }); const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status, j, t, ms: Date.now() - t0 }; } catch (e) { return { s: 0, j: null, t: String((e as Error).message), ms: Date.now() - t0 }; } };
const enc = encodeURIComponent, url = (b: string, q: string, n = 100) => `${b}/cosmos/tx/v1beta1/txs?query=${enc(q)}&order_by=ORDER_BY_DESC&page=1&limit=${n}`;
const head = async (b: string) => { const l = await get(`${b}/cosmos/base/tendermint/v1beta1/blocks/latest`, 12000); return Number(l.j?.block?.header?.height ?? l.j?.sdk_block?.header?.height) || 0; };
const registry = async (n: string) => ((await get(`https://raw.githubusercontent.com/cosmos/chain-registry/master/${n}/chain.json`)).j?.apis?.rest ?? []).map((x: any) => String(x.address).replace(/:443(?=\/|$)/, "").replace(/\/+$/, "")).filter((u: string) => u.startsWith("https://")) as string[];
const pickAccount = async (bases: string[], prefix: string) => { for (const b of bases) { const h = await head(b); if (!h) continue; for (let k = 20; k < 120; k += 10) { const r = await get(url(b, `tx.height>=${h - k - 9} AND tx.height<=${h - k}`, 20)); if (r.s >= 400) break; for (const t of r.j?.tx_responses ?? []) { const m = t.tx?.body?.messages?.[0]; const a = m?.from_address ?? m?.delegator_address ?? m?.sender ?? m?.signer; if (typeof a === "string" && a.startsWith(prefix + "1")) return a; } await wait(300); } } return ""; };
const ONLY = (process.env.PART ?? "abc");
const hub = COSMOS_CHAINS.cosmoshub, hubBases = [...new Set<string>([...hub.restEndpoints, "https://api.cosmoshub-4-archive.citizenweb3.com", ...(await registry("cosmoshub"))])];
if (ONLY.includes("a")) {
  console.log("######## A. Cosmos Hub : profondeur de l'index de chaque serveur");
  await Promise.all(hubBases.map(async (b) => {
    const h = await head(b); if (!h) return;
    const has = async (at: number) => { for (let k = 0; k < 2; k++) { const r = await get(url(b, `tx.height>=${at} AND tx.height<=${at + 6}`, 1), 25000); if (r.s === 200) return (r.j?.tx_responses?.length ?? 0) > 0; if (r.s === 400 || r.s === 403) return null; await wait(4000); } return null; };
    const recent = await has(h - 60); if (!recent) { console.log(`✗ ${b} : récent ${recent}`); return; }
    let lo = 5_200_800, hi = h - 60; const deep = await has(lo + 1000); if (deep) hi = lo; else for (let i = 0; i < 16 && hi - lo > 2000; i++) { const mid = Math.floor((lo + hi) / 2); await wait(400); const x = await has(mid); if (x) hi = mid; else lo = mid; }
    const when = (await get(url(b, `tx.height>=${hi} AND tx.height<=${hi + 6}`, 1))).j?.tx_responses?.[0]?.timestamp; console.log(`✓ ${b} : index depuis le bloc ${hi} (${String(when).slice(0, 10)}), ${h - hi} blocs`);
  }));
}
if (ONLY.includes("b")) {
  const b = "https://api.cosmoshub-4-archive.citizenweb3.com", a = await pickAccount(hubBases.filter((x) => /bryanlabs|polkachu|kjnodes/.test(x)), "cosmos"), h = await head(b);
  console.log(`\n######## B. Archive Citizen Web3 : bloc ${h}, compte ${!!a}`);
  for (const at of [h, 30_000_000, 24_000_000, 18_000_000, 12_000_000, 7_000_000]) for (const span of [10000, 10001]) { const r = await get(url(b, `transfer.recipient='${a}' AND tx.height>=${at - span} AND tx.height<=${at}`), 40000); console.log(`bloc ${at}, ${span} : ${r.s} ${r.ms} ms ${r.s === 200 ? (r.j?.tx_responses?.length ?? "?") + " op." : hide(r.t)}`); await wait(600); }
  for (const par of [1, 2, 4, 8, 16]) { let at = 28_000_000; const st: Record<string, number> = {}, ts: number[] = []; const t0 = Date.now(); let n = 0; await Promise.all(Array.from({ length: par }, async () => { while (n < par * 12) { n++; const top = at; at -= 10000; const r = await get(url(b, `transfer.recipient='${a}' AND tx.height>=${top - 9999} AND tx.height<=${top}`), 40000); st[r.s] = (st[r.s] ?? 0) + 1; ts.push(r.ms); } })); ts.sort((x, y) => x - y); console.log(`${par} en parallèle : ${JSON.stringify(st)} médiane ${ts[ts.length >> 1]} ms, ${(ts.length / ((Date.now() - t0) / 1000)).toFixed(1)} demandes/s`); await wait(8000); }
  for (const q of [`message.sender='${a}'`, `transfer.recipient='${a}'`]) { const r = await get(url(b, q, 1), 30000); console.log(`sans bornes : ${r.s} ${hide(r.t)}`); }
}
if (ONLY.includes("c")) {
  console.log("\n######## C. Autres chaînes : la question d'Orbit est-elle acceptée ?");
  for (const c of Object.values(COSMOS_CHAINS) as any[]) {
    if (c.dead || c.network === "cosmoshub") continue;
    const own = [...new Set<string>([...(ARCHIVE_REST[c.network] ?? []), ...c.restEndpoints])], all = [...new Set<string>([...own, ...(await registry(c.registry))])].slice(0, 16), a = await pickAccount(all, c.prefix); const rows: string[] = [];
    await Promise.all(all.map(async (b) => { const h = await head(b); if (!h) { if (own.includes(b)) rows.push(`   ORBIT ✗ ${b} : injoignable`); return; } const out: string[] = []; for (const span of [20000, 2000000]) { let r = await get(url(b, `transfer.recipient='${a || c.prefix + "1x"}' AND tx.height>=${Math.max(1, h - span)} AND tx.height<=${h}`), 25000); if (r.s === 429) { await wait(5000); r = await get(url(b, `transfer.recipient='${a}' AND tx.height>=${Math.max(1, h - span)} AND tx.height<=${h}`), 25000); } out.push(r.s === 200 ? `${r.j?.tx_responses?.length ?? "?"} op.` : `${r.s} ${hide(r.t)}`); await wait(500); } rows.push(`   ${own.includes(b) ? "ORBIT " : ""}${/^\d+ op/.test(out[0]!) ? "✓" : "✗"} ${b} : ${out.join(" | ")}`); }));
    console.log(`## ${c.network} (compte ${a ? "oui" : "NON"})\n${rows.sort().reverse().join("\n")}`);
  }
}
process.exit(0);
