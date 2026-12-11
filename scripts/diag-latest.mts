// Dernières transactions d'une adresse Cosmos, vues par chaque serveur : lequel est en retard ?
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
const [net, addr] = (process.argv[2] ?? "cosmoshub|cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn").split("|") as [string, string];
const eps = COSMOS_CHAINS[net]!.restEndpoints.slice(0, 1);
for (const ep of eps) {
  const out: string[] = [];
  for (const ev of [`message.sender='${addr}'`, `transfer.recipient='${addr}'`]) {
    const t0 = Date.now();
    try {
      const u = `${ep.replace(/\/$/, "")}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(ev)}&order_by=ORDER_BY_DESC&pagination.limit=3&page=1&limit=3`;
      const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
      const j = (await r.json().catch(() => ({}))) as { tx_responses?: { height: string; timestamp: string; txhash: string; tx?: { body?: { messages?: { "@type": string; msgs?: { "@type": string }[] }[] } }; logs?: unknown; events?: { type: string; attributes: { key: string; value: string }[] }[] }[]; message?: string };
      for (const x of j.tx_responses ?? []) {
        const msgs = (x.tx?.body?.messages ?? []).map((m) => m["@type"].split(".").pop() + (m.msgs ? "[" + m.msgs.map((n) => n["@type"].split(".").pop()).join(",") + "]" : "")).join(",");
        const moves = (x.events ?? []).filter((e) => e.type === "transfer" || e.type === "coin_received").flatMap((e) => e.attributes.filter((a) => a.key === "amount" || a.key === "recipient").map((a) => a.value)).filter((v) => v === addr || /\d/.test(v)).slice(0, 12).join(" ");
        out.push(`   ${x.timestamp.slice(0, 19)} ${x.txhash.slice(0, 10)} ${msgs} :: ${moves.slice(0, 400)}`);
      }
      const lat = await fetch(`${ep.replace(/\/$/, "")}/cosmos/base/tendermint/v1beta1/blocks/latest`, { signal: AbortSignal.timeout(8000) }).then((x) => x.json()).then((x: { block?: { header?: { height?: string; time?: string } } }) => `${x.block?.header?.height} ${x.block?.header?.time?.slice(0, 19)}`).catch(() => "?");
      out.push(`${ev.split(".")[0]}: ${r.status} ${Date.now() - t0}ms ${(j.tx_responses ?? []).map((x) => `${x.timestamp.slice(0, 19)}(${x.height})`).join(" ") || (j.message ?? "").slice(0, 80)} | dernier bloc ${lat}`);
    } catch (e) { out.push(`${ev.split(".")[0]}: ${(e as Error).message}`); }
  }
  console.log(`${ep}\n   ${out.join("\n   ")}`);
}
