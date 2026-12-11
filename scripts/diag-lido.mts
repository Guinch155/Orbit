// Diagnostic : événements TokenRebased de stETH (Blockscout, API compatible Etherscan) — rendement quotidien réel.
const TOPIC = process.argv[2] || "0xff08c3ef606d198e316ef5b822193c489965899eb4e3c248cea1a4626c3eda50";
const STETH = "0xae7ab96520de3a18e5e111b5eaab095312d7fe84";
for (const base of ["https://eth.blockscout.com/api", "https://eth.blockscout.com/api/v1"]) {
  const u = `${base}?module=logs&action=getLogs&address=${STETH}&topic0=${TOPIC}&fromBlock=17000000&toBlock=latest`;
  const r = await fetch(u); const t = await r.text();
  console.log("URL", u, r.status, t.length);
  try {
    const j = JSON.parse(t) as { result?: { timeStamp?: string; blockNumber?: string; data: string; topics: string[] }[]; message?: string };
    console.log("message", j.message, "n", j.result?.length);
    for (const x of (j.result ?? []).slice(0, 2).concat((j.result ?? []).slice(-2))) {
      const w = x.data.slice(2).match(/.{64}/g)!.map((h) => BigInt("0x" + h));
      const pre = Number(w[2]!) / Number(w[1]!), post = Number(w[4]!) / Number(w[3]!);
      console.log(" ", Number(x.timeStamp), new Date(Number(x.timeStamp) * 1000).toISOString(), x.blockNumber, "words", w.length, "growth", post / pre, "apr≈", ((post / pre - 1) * 365 * 100).toFixed(2));
    }
  } catch (e) { console.log(t.slice(0, 300)); }
}
