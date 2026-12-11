// Arc : remonte les logs Transfer (fenêtres de 10 000 blocs) jusqu'à trouver l'activité de l'adresse.
const A = (process.argv[2] ?? "").toLowerCase();
const RPC = "https://rpc.mainnet.arc.io";
const pad = (a: string) => "0x" + a.replace(/^0x/, "").padStart(64, "0");
const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
let calls = 0, limited = 0;
async function rpc(method: string, params: unknown[]): Promise<any> {
  for (let i = 0; i < 10; i++) {
    calls++;
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) });
    const j: any = await r.json();
    if (j.error?.code === -32005) { limited++; await new Promise((r) => setTimeout(r, 250 * 2 ** Math.min(i, 5))); continue; }
    if (j.error) throw new Error(method + " " + JSON.stringify(j.error));
    return j.result;
  }
  throw new Error("rate");
}
const hex = (n: number) => "0x" + n.toString(16);
const latest = parseInt(await rpc("eth_blockNumber", []), 16);
const W = 10000; const t0 = Date.now(); let found = 0;
for (let hi = latest; hi > 0 && Date.now() - t0 < 30 * 60_000; hi -= W) {
  const lo = Math.max(0, hi - W + 1);
  const [o, i] = await Promise.all([rpc("eth_getLogs", [{ fromBlock: hex(lo), toBlock: hex(hi), topics: [T, pad(A)] }]), rpc("eth_getLogs", [{ fromBlock: hex(lo), toBlock: hex(hi), topics: [T, null, pad(A)] }])]).catch((e) => { console.log("err at", hi, (e as Error).message.slice(0, 200)); return [[], []]; });
  for (const l of [...o, ...i]) { found++; const blk = await rpc("eth_getBlockByNumber", [l.blockNumber, false]); console.log("log", parseInt(l.blockNumber, 16), new Date(parseInt(blk.timestamp, 16) * 1000).toISOString(), l.address, l.transactionHash, "from 0x" + l.topics[1].slice(26), "to 0x" + l.topics[2].slice(26), BigInt(l.data).toString()); }
  if ((latest - hi) % 500000 < W) console.log("progress", hi, "calls", calls, "limited", limited, "s", Math.round((Date.now() - t0) / 1000));
  if (found >= 2) { const rc = await rpc("eth_getTransactionReceipt", [o[0]?.transactionHash ?? i[0]?.transactionHash]); if (rc) for (const l of rc.logs) console.log("  rlog", l.address, l.topics[0], l.topics.slice(1).map((t: string) => "0x" + t.slice(26)).join(","), l.data.slice(0, 130)); const tx = await rpc("eth_getTransactionByHash", [rc.transactionHash]); console.log("  tx", tx.from, "->", tx.to, BigInt(tx.value).toString(), tx.input.slice(0, 10)); }
  if (found >= 2 && hi < latest - W * 3) break;
}
console.log("done calls", calls, "limited", limited, "s", Math.round((Date.now() - t0) / 1000));
