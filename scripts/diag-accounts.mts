// Diagnostic : nature de quelques adresses (compte ordinaire, module, compte inter-chaînes d'un protocole…)
const addrs = (process.argv[2] ?? "").split(",").filter(Boolean);
const base = "https://cosmos-rest.publicnode.com";
for (const a of addrs) {
  const acc = await fetch(`${base}/cosmos/auth/v1beta1/accounts/${a}`).then((r) => r.text()).catch((e) => String(e));
  const sent = await fetch(`${base}/cosmos/tx/v1beta1/txs?query=message.sender%3D'${a}'&pagination.limit=1&pagination.count_total=true&order_by=ORDER_BY_DESC`).then((r) => r.json()).catch(() => null) as { total?: string; pagination?: { total?: string }; tx_responses?: { height: string; timestamp: string; tx: { body: { memo: string; messages: { "@type": string }[] } } }[] } | null;
  const bal = await fetch(`${base}/cosmos/bank/v1beta1/balances/${a}`).then((r) => r.text()).catch((e) => String(e));
  console.log(`\n== ${a}\n   compte : ${acc.replace(/\s+/g, " ").slice(0, 600)}\n   envois : ${sent?.total ?? sent?.pagination?.total ?? "?"} ; dernier : ${sent?.tx_responses?.[0]?.timestamp ?? "-"} ${sent?.tx_responses?.[0]?.tx.body.messages.map((m) => m["@type"]).join(",") ?? ""} memo=${sent?.tx_responses?.[0]?.tx.body.memo?.slice(0, 80) ?? ""}\n   solde : ${bal.replace(/\s+/g, " ").slice(0, 300)}`);
}
process.exit(0);
