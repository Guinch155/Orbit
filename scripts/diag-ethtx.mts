// Diagnostic : transferts de tokens d'une transaction Ethereum (Blockscout).
for (const h of (process.argv[2] ?? "").split(",")) {
  const j = await fetch(`https://eth.blockscout.com/api/v2/transactions/${h}/token-transfers`).then((q) => q.json()).catch((e) => ({ e: String(e) })) as { items?: { from?: { hash?: string }; to?: { hash?: string }; token?: { symbol?: string }; total?: { value?: string } }[] };
  console.log("ETHTX", h);
  for (const it of j.items ?? []) console.log("   XFER", it.token?.symbol, it.total?.value, it.from?.hash, "->", it.to?.hash);
}
