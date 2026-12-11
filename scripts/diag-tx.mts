// Diagnostic : une transaction brute (événements utiles) et ce qu'Orbit en lit. Usage : tsx scripts/diag-tx.mts <adresse> <hash1,hash2>
const [me = "", hashes = ""] = process.argv.slice(2);
for (const h of hashes.split(",").filter(Boolean)) {
  let r: { tx_response?: { logs?: unknown; events?: { type: string; attributes: { key: string; value: string }[] }[]; tx: { body: { messages: Record<string, unknown>[]; memo: string } } } } | null = null;
  for (const base of ["https://api.cosmoshub-4-archive.citizenweb3.com", "https://cosmos-rest.publicnode.com", "https://rest.cosmos.directory/cosmoshub"]) {
    r = await fetch(`${base}/cosmos/tx/v1beta1/txs/${h}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.tx_response) break;
  }
  const tr = r?.tx_response;
  console.log(`\n== ${h}`);
  if (!tr) { console.log("   introuvable"); continue; }
  console.log("   messages :", tr.tx.body.messages.map((m) => m["@type"]).join(", "), "memo:", tr.tx.body.memo?.slice(0, 80));
  for (const m of tr.tx.body.messages) if (String(m["@type"]).includes("RecvPacket")) { const p = (m as { packet?: { data?: string; source_channel?: string; destination_channel?: string } }).packet; try { console.log("   paquet :", p?.source_channel, "→", p?.destination_channel, Buffer.from(p?.data ?? "", "base64").toString()); } catch { /* */ } }
  for (const e of tr.events ?? []) {
    if (!["fungible_token_packet", "transfer", "coin_received", "recv_packet", "denomination_trace"].includes(e.type)) continue;
    const kv = Object.fromEntries(e.attributes.map((a) => [a.key, a.value.slice(0, 90)]));
    if (e.type === "transfer" && kv.recipient !== me && kv.sender !== me) continue;
    if (e.type === "coin_received" && kv.receiver !== me) continue;
    console.log(`   ${e.type} :`, JSON.stringify(kv).slice(0, 400));
  }
}
process.exit(0);
