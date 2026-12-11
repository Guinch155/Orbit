// Diagnostic : dernier envoi d'ATOM du wallet → trajet Squid / Skip tel qu'Orbit le lit.
import { squidRoute } from "../src/blockchain/squid";
import { skipRoute } from "../src/blockchain/skip";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
const ADDR = process.argv[2]!;
const f = ((u: string, i?: RequestInit) => fetch(u, i)) as never;
const hub = COSMOS_CHAINS.cosmoshub!;
const rest = hub.restEndpoints;
let txs: { txhash: string; timestamp: string; tx?: { body?: { messages?: { "@type": string; token?: { amount: string; denom: string }; receiver?: string; memo?: string }[]; memo?: string } } }[] = [];
for (const ep of rest) {
  for (const key of ["query", "events"]) {
    try {
      const r = await fetch(`${ep}/cosmos/tx/v1beta1/txs?${key}=${encodeURIComponent(`message.sender='${ADDR}'`)}&order_by=ORDER_BY_DESC&limit=6&pagination.limit=6`);
      const j = await r.json() as { tx_responses?: typeof txs };
      if (j.tx_responses?.length) { txs = j.tx_responses; break; }
    } catch { /* suivant */ }
  }
  if (txs.length) { console.log("LCD", ep); break; }
}
for (const t of txs.slice(0, 6)) {
  const m = t.tx?.body?.messages?.[0];
  console.log("TX", t.txhash, t.timestamp, m?.["@type"], m?.token?.amount, m?.token?.denom, "→", m?.receiver, "memo:", (m?.memo ?? "").slice(0, 200));
}
const target = txs.find((t) => (t.tx?.body?.messages?.[0]?.["@type"] ?? "").endsWith("MsgTransfer"));
if (target) {
  const h = target.txhash;
  const restFor = (p: string) => Object.values(COSMOS_CHAINS).find((c) => c.prefix === p)?.restEndpoints ?? null;
  console.log("SQUID", JSON.stringify(await squidRoute(f, rest, restFor, h, (m) => console.log("  squid:", m))));
  console.log("SKIP", JSON.stringify(await skipRoute(f, "cosmoshub-4", h).catch((e) => String(e))));
}
