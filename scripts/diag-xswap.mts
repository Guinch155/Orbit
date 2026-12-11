// Diagnostic d'un échange inter-chaînes récent : départ Cosmos, trajet Skip, arrivée sur Ethereum.
const [addr, ...eths] = (process.argv[2] ?? "").split(",");
const ep = "https://cosmos-rest.publicnode.com";
const r = await fetch(`${ep}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`message.sender='${addr}'`)}&order_by=ORDER_BY_DESC&limit=1&page=1`);
const j = await r.json() as { tx_responses?: { txhash: string; timestamp: string; code: number; tx: { body: { messages: Record<string, unknown>[]; memo?: string } } }[] };
for (const x of j.tx_responses ?? []) {
  console.log("TX", x.timestamp, x.code, x.txhash, "memo:", (x.tx.body.memo ?? "").slice(0, 120));
  console.log("   MSG", JSON.stringify(x.tx.body.messages).slice(0, 6000));
  const s = await fetch(`https://api.skip.build/v2/tx/status?tx_hash=${x.txhash}&chain_id=cosmoshub-4`).then(async (q) => await q.text()).catch((e) => String(e));
  for (let k = 0; k < s.length; k += 1500) console.log("   SKIP", k, s.slice(k, k + 1500));
}
for (const e of eths) {
  const t = await fetch(`https://eth.blockscout.com/api/v2/addresses/${e}/token-transfers?type=ERC-20`).then((q) => q.json()).catch(() => null) as { items?: { timestamp: string; transaction_hash: string; from?: { hash?: string }; token?: { symbol?: string }; total?: { value?: string; decimals?: string } }[] } | null;
  for (const it of (t?.items ?? []).slice(0, 5)) console.log("ETH", e.slice(0, 8), it.timestamp, it.token?.symbol, it.total?.value, it.total?.decimals, "from", it.from?.hash, it.transaction_hash);
}
