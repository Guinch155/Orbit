// Recherche d'archives : pour chaque chaîne, tous les serveurs REST publics du chain-registry
// (+ quelques candidats connus), testés : en service ? plus ancien bloc disponible (date) ?
// recherche de transactions possible tout en bas ? Usage : tsx scripts/diag-archives.mts chaine1,chaine2
import { ARCHIVE_REST } from "../src/blockchain/cosmos/chains.ts";
const chains = (process.argv[2] ?? "").split(",").filter(Boolean);
const T = (ms: number) => AbortSignal.timeout(ms);
const getJson = async (u: string, ms = 12000) => { const r = await fetch(u, { signal: T(ms) }); const t = await r.text(); let j: unknown = null; try { j = JSON.parse(t); } catch { /* */ } return { ok: r.ok, status: r.status, j: j as any, t }; };
for (const chain of chains) {
  console.log(`\n######## ${chain}`);
  let reg: any = null;
  try { reg = (await getJson(`https://raw.githubusercontent.com/cosmos/chain-registry/master/${chain}/chain.json`)).j; } catch { /* */ }
  const rest: string[] = [...new Set<string>([...(reg?.apis?.rest ?? []).map((x: any) => String(x.address).replace(/\/$/, "")), `https://rest.cosmos.directory/${chain}`, ...(ARCHIVE_REST[chain === "cosmoshub" ? "cosmoshub" : chain] ?? [])])];
  console.log(`genèse/lancement (registry) : ${reg?.genesis?.genesis_url ?? "-"} ; ${rest.length} serveurs`);
  const rows: string[] = [];
  await Promise.all(rest.map(async (base) => {
    try {
      const l = await getJson(`${base}/cosmos/base/tendermint/v1beta1/blocks/latest`);
      if (!l.ok) { rows.push(`  ✗ ${base} (HTTP ${l.status})`); return; }
      const latest = Number(l.j?.block?.header?.height ?? l.j?.sdk_block?.header?.height);
      // bloc 1 → si refusé, le message donne souvent le plus bas disponible
      const b1 = await getJson(`${base}/cosmos/base/tendermint/v1beta1/blocks/1`);
      let low = 1;
      if (!b1.ok) {
        const m = /lowest height is (\d+)/i.exec(b1.t) ?? /(\d+) is not available/i.exec(b1.t);
        if (m && /lowest height is/i.test(b1.t)) low = Number(m[1]);
        else {
          // recherche dichotomique du plus bas bloc lisible
          let lo = 1, hi = latest;
          for (let i = 0; i < 24 && lo < hi; i++) { const mid = Math.floor((lo + hi) / 2); const r = await getJson(`${base}/cosmos/base/tendermint/v1beta1/blocks/${mid}`, 8000).catch(() => ({ ok: false })); if ((r as any).ok) hi = mid; else lo = mid + 1; }
          low = lo;
        }
      }
      const lb = await getJson(`${base}/cosmos/base/tendermint/v1beta1/blocks/${low}`).catch(() => null);
      const lowTime = lb?.j?.block?.header?.time ?? lb?.j?.sdk_block?.header?.time ?? "?";
      const q = encodeURIComponent(`tx.height>=${low} AND tx.height<=${low + 200000}`);
      const tx = await getJson(`${base}/cosmos/tx/v1beta1/txs?query=${q}&pagination.limit=1&limit=1`, 25000).catch((e) => ({ ok: false, status: String(e).slice(0, 40), t: "" }));
      const tx2 = await getJson(`${base}/cosmos/tx/v1beta1/txs?events=${encodeURIComponent(`tx.height=${low + 5}`)}&pagination.limit=1`, 15000).catch(() => ({ ok: false, status: "-", t: "" }));
      rows.push(`  ${low <= 1000 ? "★" : "·"} ${base} : dernier ${latest} ; plus ancien bloc ${low} (${String(lowTime).slice(0, 10)}) ; recherche tx en bas : ${(tx as any).ok ? "OK" : "non " + (tx as any).status}/${(tx2 as any).ok ? "OK" : "non"}`);
    } catch (e) { rows.push(`  ✗ ${base} (${String(e).slice(0, 60)})`); }
  }));
  for (const r of rows.sort()) console.log(r);
}
process.exit(0);
