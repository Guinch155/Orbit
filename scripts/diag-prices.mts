// Diagnostic des sources de prix historiques : DefiLlama (identifiants CoinGecko), liste
// CoinGecko des tokens Stride, taux de rachat Stride, Binance ancien.
const j = async (u: string) => { try { const r = await fetch(u); const t = await r.text(); return { s: r.status, t }; } catch (e) { return { s: 0, t: String(e) }; } };
const list = await j("https://api.coingecko.com/api/v3/coins/list");
if (list.s === 200) {
  const all = JSON.parse(list.t) as { id: string; symbol: string; name: string }[];
  console.log("CoinGecko Stride :", all.filter((c) => /stride/i.test(c.id) || /^st[a-z]+$/.test(c.symbol) && /stride/i.test(c.name)).map((c) => `${c.id}=${c.symbol}`).join(" "));
  console.log("CoinGecko elys :", all.filter((c) => /elys/i.test(c.id)).map((c) => c.id).join(" "));
} else console.log("coins/list", list.s);
const ids = process.argv[2]?.split(",") ?? [];
for (const id of ids) {
  const r = await j(`https://coins.llama.fi/chart/coingecko:${id}?start=${Math.floor(Date.parse("2022-06-01") / 1000)}&span=5&period=180d&searchWidth=2d`);
  console.log("llama", id, r.s, r.t.slice(0, 300));
}
for (const id of ["coingecko:euro-coin", "coingecko:tether-eurt"]) {
  const r = await j(`https://coins.llama.fi/chart/${id}?start=${Math.floor(Date.parse("2021-01-01") / 1000)}&span=4&period=365d&searchWidth=5d`);
  console.log("llama", id, r.s, r.t.slice(0, 300));
}
const hz = await j("https://stride-api.polkachu.com/Stride-Labs/stride/stakeibc/host_zone");
console.log("stride host_zone", hz.s, hz.t.slice(0, 200));
if (hz.s === 200) for (const z of (JSON.parse(hz.t).host_zone ?? [])) console.log("  ", z.chain_id, z.host_denom, z.redemption_rate);
const b = await j("https://api.binance.com/api/v3/klines?symbol=ATOMEUR&interval=1d&startTime=1657000000000&limit=2");
console.log("binance ATOMEUR 2022", b.s, b.t.slice(0, 200));
