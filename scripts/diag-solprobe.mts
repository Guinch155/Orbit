// Diagnostic : nœuds Solana publics — quelles méthodes répondent (soldes, tokens, staking, historique).
const A = process.argv[2] || "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const EPS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com", "https://solana.drpc.org", "https://rpc.ankr.com/solana"];
const T = async (u: string, body: unknown) => {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: c.signal }); const txt = await r.text(); return `${r.status} ${txt.slice(0, 400)}`; }
  catch (e) { return `ERR ${String(e).slice(0, 100)}`; } finally { clearTimeout(t); }
};
for (const ep of EPS) {
  console.log(`== ${ep}`);
  console.log("  balance", await T(ep, { jsonrpc: "2.0", id: 1, method: "getBalance", params: [A] }));
  console.log("  tokens", (await T(ep, { jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [A, { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, { encoding: "jsonParsed" }] })).slice(0, 200));
  console.log("  stake", (await T(ep, { jsonrpc: "2.0", id: 1, method: "getProgramAccounts", params: ["Stake11111111111111111111111111111111111111", { encoding: "jsonParsed", filters: [{ memcmp: { offset: 44, bytes: A } }] }] })).slice(0, 200));
  const sigs = await T(ep, { jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: [A, { limit: 3 }] });
  console.log("  sigs", sigs.slice(0, 300));
  const sig = /"signature":"([^"]+)"/.exec(sigs)?.[1];
  if (sig) console.log("  tx", (await T(ep, { jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }] })).slice(0, 300));
  console.log("  batch", (await T(ep, [{ jsonrpc: "2.0", id: 1, method: "getBalance", params: [A] }, { jsonrpc: "2.0", id: 2, method: "getSlot" }])).slice(0, 200));
}
// listes de tokens (symboles, décimales, identifiants CoinGecko)
for (const u of ["https://lite-api.jup.ag/tokens/v2/search?query=JUP", "https://tokens.jup.ag/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"]) {
  const c = new AbortController(); setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(u, { signal: c.signal }); console.log("TOKENLIST", u, r.status, (await r.text()).slice(0, 500)); } catch (e) { console.log("TOKENLIST", u, "ERR", String(e).slice(0, 80)); }
}
