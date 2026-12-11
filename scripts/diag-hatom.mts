// Diagnostic hATOM (LST de Hydro sur le Cosmos Hub) : denom, contrat émetteur, taux de change, sources de prix.
const addr = process.argv[2] ?? "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const LCDS = ["https://cosmos-rest.publicnode.com", "https://rest.cosmos.directory/cosmoshub", "https://cosmoshub-api.lavenderfive.com"];
async function j(url: string) { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); const t = await r.text(); try { return { status: r.status, body: JSON.parse(t) }; } catch { return { status: r.status, body: t.slice(0, 300) }; } }
async function lcd(path: string) { for (const b of LCDS) { try { const r = await j(b + path); if (r.status === 200) return r.body; console.log("  ", b, r.status, JSON.stringify(r.body).slice(0, 200)); } catch (e) { console.log("  ", b, (e as Error).message); } } return null; }
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
const bal = await lcd(`/cosmos/bank/v1beta1/balances/${addr}?pagination.limit=500`);
console.log("== Soldes"); for (const c of bal?.balances ?? []) console.log("  ", c.denom, c.amount);
const cands = (bal?.balances ?? []).map((c: { denom: string }) => c.denom).filter((d: string) => /hatom|factory|cw20/i.test(d));
for (const d of cands) {
  console.log("\n== Denom", d);
  const md = await lcd(`/cosmos/bank/v1beta1/denoms_metadata/${encodeURIComponent(d)}`); console.log("  métadonnées :", JSON.stringify(md?.metadata ?? md).slice(0, 600));
  const sup = await lcd(`/cosmos/bank/v1beta1/supply/by_denom?denom=${encodeURIComponent(d)}`); console.log("  offre :", JSON.stringify(sup?.amount ?? sup));
  const creator = d.startsWith("factory/") ? d.split("/")[1] : null;
  if (creator) {
    const ci = await lcd(`/cosmwasm/wasm/v1/contract/${creator}`); console.log("  contrat :", JSON.stringify(ci?.contract_info ?? ci).slice(0, 500));
    for (const q of [{ config: {} }, { state: {} }, { exchange_rate: {} }, { redemption_rate: {} }, { get_exchange_rate: {} }, { info: {} }, { pool: {} }, { total_assets: {} }, { lst_info: {} }, { get_state: {} }, { "": {} }]) {
      const r = await lcd(`/cosmwasm/wasm/v1/contract/${creator}/smart/${b64(q)}`);
      console.log(`  requête ${JSON.stringify(q)} :`, JSON.stringify(r?.data ?? r).slice(0, 700));
    }
  }
}
// liste des denoms factory/hatom de la chaîne
const all = await lcd(`/cosmos/bank/v1beta1/denoms_metadata?pagination.limit=1000`);
console.log("\n== Métadonnées contenant atom/hydro :"); for (const m of all?.metadatas ?? []) if (/hatom|hydro/i.test(JSON.stringify(m))) console.log("  ", JSON.stringify(m).slice(0, 400));
console.log("\n== CoinGecko recherche");
for (const q of ["hatom", "hydro atom", "stride staked osmo", "elys", "photon atomone", "hava"]) { try { const r = await j(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`); console.log("  ", q, "→", (r.body?.coins ?? []).slice(0, 5).map((c: { id: string; symbol: string }) => `${c.id}(${c.symbol})`).join(", ")); } catch (e) { console.log("  ", q, (e as Error).message); } }
for (const d of cands) { try { const r = await j(`https://coins.llama.fi/prices/current/cosmos:${encodeURIComponent(d)}`); console.log("  DefiLlama", d, JSON.stringify(r.body).slice(0, 200)); } catch { /* */ } }
for (const d of cands) { try { const r = await j(`https://sqs.osmosis.zone/tokens/prices?base=${encodeURIComponent(d)}`); console.log("  Osmosis SQS", d, JSON.stringify(r.body).slice(0, 200)); } catch { /* */ } }
