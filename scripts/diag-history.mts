// Diagnostic réel de la lecture d'historique d'une adresse Cosmos (lancé sur GitHub, qui a
// accès à internet) : profondeur de chaque serveur, lecture complète par le VRAI code d'Orbit,
// et dernières transactions brutes, pour comparer avec ce qu'affiche l'app.
// Usage : tsx scripts/diag-history.mts <réseau> <adresse>
import { COSMOS_CHAINS, ARCHIVE_REST, createConnector } from "../src/blockchain/index";
import { probeDepth, latestHeight, registryRestEndpoints } from "../src/blockchain/cosmos/node-scout";

const [network = "cosmoshub", address = ""] = process.argv.slice(2);
const chain = COSMOS_CHAINS[network]!;
const fetchFn = (u: string, i?: RequestInit) => fetch(u, i);
const t0 = Date.now();
const el = () => `${Math.round((Date.now() - t0) / 1000)}s`;

console.log(`== ${network} ${address}`);
const reg = chain.registry ? await registryRestEndpoints(fetchFn, chain.registry).catch(() => []) : [];
const cands = [...new Set([...(ARCHIVE_REST[network] ?? []), ...chain.restEndpoints, ...reg])].slice(0, 16);
console.log("\n== Serveurs (dernier bloc, plus ancienne transaction de l'adresse)");
const probes = await Promise.all(cands.map(async (b) => {
  const [h, p] = await Promise.all([latestHeight(fetchFn, b, 15000).catch(() => null), probeDepth(fetchFn, b, address, 20000).catch((e) => ({ ok: false, oldest: null, error: String(e) }))]);
  return { b, h, ...p };
}));
for (const p of probes) console.log(`${p.ok ? "OK " : "-- "} ${p.b}  bloc=${p.h ?? "?"}  depuis=${p.oldest ?? "?"}  ${"error" in p && p.error ? p.error.slice(0, 80) : ""}`);

console.log("\n== Dernières transactions brutes (archive puis 1er serveur classique)");
for (const b of [...(ARCHIVE_REST[network] ?? []).slice(0, 1), chain.restEndpoints[0]!]) {
  for (const q of [`message.sender='${address}'`, `transfer.recipient='${address}'`]) {
    try {
      const r = await (await fetch(`${b}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(q)}&order_by=ORDER_BY_DESC&page=1&limit=12`, { signal: AbortSignal.timeout(30000) })).json() as { tx_responses?: { txhash: string; height: string; timestamp: string; tx?: { body?: { messages?: { "@type"?: string; msgs?: { "@type"?: string }[] }[] }; auth_info?: { fee?: { payer?: string; granter?: string } } } }[]; message?: string };
      console.log(`-- ${b} ${q.split("=")[0]} : ${r.tx_responses?.length ?? 0} ${r.message ?? ""}`);
      for (const t of r.tx_responses ?? []) {
        const msgs = (t.tx?.body?.messages ?? []).map((m) => (m["@type"] ?? "").split(".").pop() + (m.msgs ? `[${m.msgs.map((x) => (x["@type"] ?? "").split(".").pop()).join(",")}]` : "")).join(",");
        console.log(`   ${t.timestamp} h=${t.height} ${t.txhash.slice(0, 10)} ${msgs}`);
      }
    } catch (e) { console.log(`-- ${b} ${q.split("=")[0]} : ÉCHEC ${(e as Error).message}`); }
  }
}

// Lecture complète, comme l'app (archives d'abord, puis serveurs classiques)
const ordered = probes.filter((p) => p.ok).sort((a, z) => (a.oldest ? Date.parse(a.oldest) : 9e15) - (z.oldest ? Date.parse(z.oldest) : 9e15)).map((p) => p.b);
const endpoints = [...new Set([...ordered.slice(0, 4), ...chain.restEndpoints])];
console.log(`\n== Lecture complète par Orbit (serveurs : ${endpoints.slice(0, 4).join(", ")})`);
const since = process.env.DIAG_SINCE ? Number(process.env.DIAG_SINCE) : 0;
if (since) {
  console.log(`\n== Fenêtre récente brute sur chaque serveur : blocs ${since} → dernier`);
  for (const b of endpoints.slice(0, 4)) for (const q of [`message.sender='${address}'`, `transfer.recipient='${address}'`]) {
    const t1 = Date.now();
    try {
      const r = await (await fetch(`${b}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`${q} AND tx.height>=${since + 1} AND tx.height<=99999999`)}&order_by=ORDER_BY_DESC&page=1&limit=100`, { signal: AbortSignal.timeout(30000) })).json() as { tx_responses?: { height: string; timestamp: string }[]; message?: string };
      const tx = r.tx_responses ?? [];
      console.log(`   ${b} ${q.split("=")[0]} : ${tx.length} tx en ${Date.now() - t1} ms, plus récente ${tx[0]?.timestamp ?? "-"} ${r.message ?? ""}`);
    } catch (e) { console.log(`   ${b} ${q.split("=")[0]} : ÉCHEC ${(e as Error).message}`); }
  }
}
const c = createConnector(network, fetchFn, undefined, endpoints)!;
let last = "";
const res = await c.sync({
  walletId: "w", address, cursor: since ? String(since) : null, ownedAddresses: new Map(), currency: "EUR",
  onProgress: (m) => { if (m !== last && !/Identification/.test(m)) { last = m; if (/pause|bloc|indispo|page/.test(m)) console.log(`   [${el()}] ${m}`); } },
});
const txs = res.transactions;
const byType = new Map<string, number>();
for (const t of txs) byType.set(t.type, (byType.get(t.type) ?? 0) + 1);
const hashes = new Set(txs.map((t) => t.txHash));
console.log(`\nrésultat en ${el()} : ${txs.length} mouvements, ${hashes.size} transactions, erreur=${res.historyError ?? "aucune"}`);
console.log(`plus ancienne : ${txs.map((t) => t.timestamp).sort()[0]}  ·  plus récente : ${txs.map((t) => t.timestamp).sort().pop()}`);
console.log("par type :", JSON.stringify(Object.fromEntries(byType)));
const perYear = new Map<string, number>();
for (const t of txs) perYear.set(t.timestamp.slice(0, 4), (perYear.get(t.timestamp.slice(0, 4)) ?? 0) + 1);
console.log("par année :", JSON.stringify(Object.fromEntries([...perYear].sort())));
console.log("\n15 plus récents :");
for (const t of [...txs].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 15)) console.log(`   ${t.timestamp} ${t.type} ${t.quantity} ${t.asset} frais=${t.feeAmount ?? "-"}(${t.feeKind ?? ""}) ${(t.notes ?? "").slice(0, 70)}`);

// Frais des transactions récentes : qui paie (robot REStake, toi, un « fee granter ») ?
console.log("\n== Frais des 6 dernières transactions reçues (qui paie ?)");
{
  const { decodeEvents } = await import("../src/blockchain/cosmos/tx-parser");
  const b = endpoints[0]!;
  const r = await (await fetch(`${b}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(`transfer.recipient='${address}'`)}&order_by=ORDER_BY_DESC&page=1&limit=6`, { signal: AbortSignal.timeout(30000) })).json() as { tx_responses?: Parameters<typeof decodeEvents>[0] extends infer _ ? any[] : never };
  for (const t of r.tx_responses ?? []) {
    const ev = decodeEvents(t.events);
    const pick = (type: string) => ev.filter((e) => e.type === type).map((e) => JSON.stringify(e.attrs.filter((a: Record<string, string>) => !a.msg_index))).join(" ");
    const spentMe = ev.filter((e) => e.type === "coin_spent").flatMap((e) => e.attrs).filter((a: Record<string, string>) => a.spender === address).map((a: Record<string, string>) => a.amount);
    console.log(`${t.timestamp} ${t.txhash.slice(0, 10)} msgs=${(t.tx?.body?.messages ?? []).map((m: any) => (m["@type"] ?? "").split(".").pop()).join(",")} signer=${(t.tx?.body?.messages ?? [])[0]?.grantee ?? ""}`);
    console.log(`   auth_info.fee=${JSON.stringify(t.tx?.auth_info?.fee)}`);
    console.log(`   tx=${pick("tx")}  use_feegrant=${pick("use_feegrant")}  fee_pay=${pick("fee_pay")}  dépensé par toi=${JSON.stringify(spentMe)}`);
  }
}
