/**
 * Banc d'essai §45 : 10 wallets, 100+ actifs, 100 000 transactions.
 * Lancer : npm run bench
 */
import { computePortfolio, computeHistory, dailyPoints, Dec, type Transaction, type TxType } from "../../src/core/index";

const N = 100_000;
const assets = Array.from({ length: 120 }, (_, i) => `asset${i}`);
const wallets = Array.from({ length: 10 }, (_, i) => `w${i}`);
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const start = Date.parse("2022-01-01T00:00:00Z");
const txs: Transaction[] = [];
for (let i = 0; i < N; i++) {
  const r = rnd();
  const type: TxType = r < 0.35 ? "BUY" : r < 0.75 ? "STAKING_REWARD" : r < 0.85 ? "SELL" : r < 0.92 ? "SWAP" : "INTERNAL_TRANSFER";
  const a = assets[Math.floor(rnd() * assets.length)]!;
  txs.push({
    id: `b${i}`,
    walletId: wallets[i % 10]!,
    counterWalletId: wallets[(i + 1) % 10]!,
    timestamp: new Date(start + i * 1500_000).toISOString(),
    type,
    asset: a,
    quantity: type === "BUY" ? "50" : type === "STAKING_REWARD" ? "0.37" : "1",
    fiatValue: (1 + rnd() * 100).toFixed(2),
    counterAsset: type === "SWAP" ? assets[(assets.indexOf(a) + 1) % assets.length]! : null,
    counterQuantity: type === "SWAP" ? "2" : null,
    currency: "EUR",
    source: "bench",
    status: "OK",
  });
}
const prices = new Map(assets.map((a, i) => [a, Dec.from(1 + (i % 17))]));

let t = performance.now();
const r = computePortfolio(txs, prices);
const full = performance.now() - t;
t = performance.now();
const pts = dailyPoints(new Date(start + 70 * 86400000 * 0).toISOString(), txs[txs.length - 1]!.timestamp).filter((_, i, a) => i % Math.ceil(a.length / 365) === 0);
computeHistory(txs, pts, (a) => prices.get(a) ?? null);
const hist = performance.now() - t;
console.log(`${N.toLocaleString("fr-FR")} transactions, ${assets.length} actifs, ${wallets.length} wallets`);
console.log(`  recalcul complet du portefeuille : ${full.toFixed(0)} ms (valeur ${r.summary.currentValue.toFixed(0)} €)`);
console.log(`  historique ${pts.length} points       : ${hist.toFixed(0)} ms`);
