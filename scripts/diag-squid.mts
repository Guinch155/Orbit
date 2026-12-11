// Diagnostic : suivre un échange Squid (Cosmos → EVM via Axelar) sans Skip.
const H = process.argv[2]!;
const show = async (label: string, url: string, init?: RequestInit) => {
  try { const r = await fetch(url, init); const t = await r.text(); console.log(label, r.status, t.slice(0, 1500)); return r.ok ? t : null; } catch (e) { console.log(label, "ERR", String(e)); return null; }
};
await show("SQUID", `https://v2.api.squidrouter.com/v2/status?transactionId=${H}&fromChainId=cosmoshub-4&toChainId=1`);
await show("SQUID-B", `https://apiplus.squidrouter.com/v2/status?transactionId=${H}&fromChainId=cosmoshub-4&toChainId=1`);
// paquet IBC envoyé : séquence + canal → réception sur Osmosis
const tx = JSON.parse((await show("HUBTX", `https://cosmos-rest.publicnode.com/cosmos/tx/v1beta1/txs/${H}`)) ?? "{}") as { tx_response?: { events?: { type: string; attributes: { key: string; value: string }[] }[] } };
const sp = tx.tx_response?.events?.find((e) => e.type === "send_packet");
const attr = (k: string) => sp?.attributes.find((a) => a.key === k)?.value;
const seq = attr("packet_sequence"), dch = attr("packet_dst_channel");
console.log("PACKET", seq, attr("packet_src_channel"), dch);
const q = `recv_packet.packet_sequence='${seq}' AND recv_packet.packet_dst_channel='${dch}'`;
const ot = JSON.parse((await show("OSMO", `https://osmosis-rest.publicnode.com/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(q)}&limit=1`)) ?? "{}") as { tx_responses?: { txhash: string }[] };
const osmo = ot.tx_responses?.[0]?.txhash;
console.log("OSMOTX", osmo);
const g = await fetch("https://api.axelarscan.io/gmp/searchGMP", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ txHash: osmo }) }).then((r) => r.json()).catch((e) => ({ err: String(e) })) as { data?: Record<string, unknown>[] };
console.log("GMPRAW", JSON.stringify(g).slice(0, 300));
console.log("GMPCOUNT", g.data?.length);
for (const d of g.data ?? []) {
  const c = d.call as { returnValues?: Record<string, unknown>; logIndex?: number } | undefined;
  const ex = d.executed as { transactionHash?: string; receipt?: { status?: number } } | undefined;
  console.log("GMP", c?.logIndex, d.status, JSON.stringify(c?.returnValues ?? {}).slice(0, 300), "exec", ex?.transactionHash, "keys", Object.keys(d).join(","));
}
// événements du paquet : quantité reçue sur Osmosis pour CE paquet
const full = JSON.parse((await (await fetch(`https://osmosis-rest.publicnode.com/cosmos/tx/v1beta1/txs/${osmo}`)).text())) as { tx_response?: { events?: { type: string; attributes: { key: string; value: string }[] }[] } };
const evs = full.tx_response?.events ?? [];
console.log("OSMOEVTYPES", [...new Set(evs.map((e) => e.type))].join(","));
for (const e of evs.filter((x) => x.type === "send_packet" || x.type === "recv_packet" || x.type === "token_swapped")) console.log("PK", e.type, JSON.stringify(e.attributes.filter((a) => /data|sequence|channel|tokens_in|tokens_out/.test(a.key))).slice(0, 900));
for (const e of evs.filter((x) => x.type === "contract_call_with_token" || x.type === "axelar.gmp" || x.type.includes("gmp") || x.type === "wasm-contract_call_with_token")) console.log("EV", e.type, JSON.stringify(e.attributes).slice(0, 500));
