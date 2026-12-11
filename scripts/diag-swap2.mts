// Ce que le PARSEUR d'Orbit produit pour les transactions d'une journée (adresses et hash masqués),
// puis l'appariement des swaps. Argument : adresse encodée (base64 à l'envers) | date AAAA-MM-JJ
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { parseCosmosTx } from "../src/blockchain/cosmos/tx-parser";
import { matchCrossChainSwaps } from "../src/services/reconcile";
const [enc, day] = (process.argv[2] ?? "|").split("|") as [string, string];
const ME = Buffer.from(enc, "base64").toString().split("").reverse().join("");
const ep = COSMOS_CHAINS.cosmoshub!.restEndpoints[0]!.replace(/\/$/, "");
const mask = (s: string) => s.replace(/\b[a-z]{2,12}1[02-9ac-hj-np-z]{38,58}\b/g, (a) => (a === ME ? "MOI" : "adr")).replace(/\b[0-9A-F]{64}\b/g, (h) => h.slice(0, 6) + "…");
const seen = new Map<string, any>();
for (const ev of [`message.sender='${ME}'`, `transfer.recipient='${ME}'`, `coin_received.receiver='${ME}'`]) {
  const r = await fetch(`${ep}/cosmos/tx/v1beta1/txs?query=${encodeURIComponent(ev)}&order_by=ORDER_BY_DESC&pagination.limit=30&page=1&limit=30`, { signal: AbortSignal.timeout(20000) });
  for (const x of ((await r.json().catch(() => ({}))) as { tx_responses?: any[] }).tx_responses ?? []) seen.set(x.txhash, x);
}
const list = [...seen.values()].filter((x) => x.timestamp.startsWith(day)).sort((a, b) => a.height.localeCompare(b.height));
const all: any[] = [];
for (const x of list) {
  const p = parseCosmosTx(x, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", ownedAccounts: new Map([[ME, "w"]]), resolveDenom: (d) => ({ assetId: d === "uatom" ? "atom" : /hatom$/.test(d) ? "tf:hatom" : d, exponent: 6 }) as never });
  console.log(`== ${x.timestamp} ${x.txhash.slice(0, 6)}…`);
  for (const t of p.transactions) { console.log(`   ${t.type} ${t.quantity} ${t.asset} ${mask(t.notes ?? "")}`.slice(0, 300)); all.push({ ...t, id: t.id ?? x.txhash + t.type + t.asset, source: "sync:cosmoshub" }); }
}
for (const m of matchCrossChainSwaps(all)) console.log(`APPARIÉ ${m.out.timestamp} ${m.out.quantity} ${m.out.asset} → ${m.in.quantity} ${m.in.asset} exact=${!!m.exact}`);
