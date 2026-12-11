// Arc (Circle) : quel explorateur/RPC public répond ? Activité des adresses données.
const addrs = (process.argv[2] ?? "").split(",").filter(Boolean);
async function t(u: string, init?: RequestInit) { const t0 = Date.now(); try { const r = await fetch(u, { ...init, signal: AbortSignal.timeout(15000) }); const b = await r.text(); return `${r.status} ${Date.now() - t0}ms ${b.slice(0, 300).replace(/\s+/g, " ")}`; } catch (e) { return `ERR ${(e as Error).message}`; } }
for (const base of ["https://arcscan.app", "https://www.arcscan.app", "https://explorer.arc.io", "https://mainnet.arcscan.app", "https://arc.blockscout.com", "https://www.arcexplorer.org"]) {
  console.log(`\n== ${base}`);
  console.log("   stats :", await t(`${base}/api/v2/stats`));
  for (const a of addrs) {
    console.log(`   ${a} :`, await t(`${base}/api/v2/addresses/${a}`));
    console.log(`   ${a} tx :`, await t(`${base}/api/v2/addresses/${a}/transactions`));
    console.log(`   ${a} tokens :`, await t(`${base}/api/v2/addresses/${a}/token-transfers?type=ERC-20`));
  }
}
for (const rpc of ["https://rpc.mainnet.arc.io", "https://arc-mainnet.g.alchemy.com/public", "https://rpc.arc.io"]) {
  console.log(`\n== RPC ${rpc}`);
  console.log("   chainId :", await t(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) }));
  for (const a of addrs) console.log(`   ${a} solde :`, await t(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [a, "latest"] }) }));
}
