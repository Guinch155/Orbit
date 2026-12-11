// Diagnostic : d'où viennent les réceptions « non expliquées » ? Relit plusieurs adresses comme
// l'app (relecture complète sur l'archive), fait le rapprochement entre elles, puis regroupe les
// réceptions restantes par adresse d'origine. Usage : tsx scripts/diag-sources.mts <réseau> <adr1,adr2,…>
import { PortfolioApp, sourceOf } from "../src/services/app";
import { memoryDb } from "../tests/sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import type { PriceProvider } from "../src/core/index";

const [network = "cosmoshub", list = ""] = process.argv.slice(2);
const prov = { id: "p", async current() { return new Map(); }, async range() { return []; } } as unknown as PriceProvider;
const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: ((u: string, i?: RequestInit) => fetch(u, i)) as never, priceProviders: () => [prov] });
const addrs = list.split(",").map((a) => a.trim()).filter(Boolean);
const ids: string[] = [];
for (const [i, a] of addrs.entries()) ids.push((await app.addWallet({ name: `W${i + 1}`, network, address: a })).id);
const t0 = Date.now();
// l'une après l'autre (deux relectures complètes en même temps saturent le serveur d'archive)
for (const [i, id] of ids.entries()) {
  let last = "";
  const r = await app.syncWallet(id, (m) => { const k = m.replace(/[\d\s ]+/g, ""); if (k !== last) console.log(`[${Math.round((Date.now() - t0) / 1000)}s] W${i + 1} ${m}`); last = k; }, undefined, { finalize: i === ids.length - 1, archiveOnly: true });
  console.log(`résultat W${i + 1} : +${r.inserted} ; historyError=${r.historyError ?? "-"}`);
}
const txs = await app.allTransactions();
for (const [i, id] of ids.entries()) {
  const mine = txs.filter((t) => t.walletId === id || t.counterWalletId === id);
  console.log(`\n== W${i + 1} ${addrs[i]} : ${mine.length} transactions, depuis ${mine.map((t) => t.timestamp).sort()[0] ?? "-"}`);
  const types: Record<string, number> = {};
  for (const t of txs.filter((t) => t.walletId === id)) types[t.type] = (types[t.type] ?? 0) + 1;
  console.log("   types :", JSON.stringify(types));
}
// réceptions de tokens d'ATOM non rattachées à un de mes wallets, par adresse d'origine
const groups = new Map<string, { n: number; qty: number; first: string; last: string; assets: Set<string>; to: Set<string> }>();
for (const t of txs) {
  if (t.type !== "TRANSFER_IN" || t.counterWalletId) continue;
  const src = sourceOf(t) ?? (/(swap|ibc|contrat)/i.test(t.notes ?? "") ? `(${(t.notes ?? "").slice(0, 40)})` : "(origine inconnue)");
  const g = groups.get(src) ?? { n: 0, qty: 0, first: t.timestamp, last: t.timestamp, assets: new Set(), to: new Set() };
  g.n++; if (t.asset === "atom") g.qty += Number(t.quantity); g.assets.add(t.asset); g.to.add(`W${ids.indexOf(t.walletId ?? "") + 1}`);
  if (t.timestamp < g.first) g.first = t.timestamp; if (t.timestamp > g.last) g.last = t.timestamp;
  groups.set(src, g);
}
console.log(`\n== Réceptions non rattachées : ${[...groups.values()].reduce((a, g) => a + g.n, 0)} ; ATOM : ${[...groups.values()].reduce((a, g) => a + g.qty, 0).toFixed(2)}`);
for (const [src, g] of [...groups].sort((a, b) => b[1].qty - a[1].qty).slice(0, 40)) {
  console.log(`   ${src.padEnd(66)} ${g.qty.toFixed(2).padStart(11)} ATOM  ${String(g.n).padStart(4)} récep.  ${g.first.slice(0, 10)} → ${g.last.slice(0, 10)}  vers ${[...g.to].join("+")}  ${[...g.assets].slice(0, 4).join(",")}`);
}
process.exit(0);
