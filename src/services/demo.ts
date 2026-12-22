import { Dec } from "../core/decimal/decimal";
import type { Asset, Transaction } from "../domain/types";
import type { PriceProvider } from "../prices/price-engine";
import { bech32Encode, convertPrefix } from "../blockchain/cosmos/bech32";
import { createMemoryRepositories } from "../database/memory";
import { PortfolioApp, newId } from "./app";

/**
 * MODE DÉMO — données fictives, entièrement hors ligne.
 * Permet d'explorer l'interface avant de connecter de vrais wallets.
 * Rien n'est écrit sur disque.
 */

const DAY = 86400000;
const ASSETS: Asset[] = [
  { id: "atom", symbol: "ATOM", name: "Cosmos Hub", network: "cosmoshub", contractAddress: null, coingeckoId: "cosmos", decimals: 6 },
  { id: "osmo", symbol: "OSMO", name: "Osmosis", network: "osmosis", contractAddress: null, coingeckoId: "osmosis", decimals: 6 },
  { id: "btc", symbol: "BTC", name: "Bitcoin", network: "bitcoin", contractAddress: null, coingeckoId: "bitcoin", decimals: 8 },
  { id: "eth", symbol: "ETH", name: "Ether", network: "ethereum", contractAddress: null, coingeckoId: "ethereum", decimals: 18 },
  { id: "usdc", symbol: "USDC", name: "USD Coin", network: null, contractAddress: null, coingeckoId: "usd-coin", decimals: 6 },
];

/** Courbes de prix synthétiques mais crédibles, déterministes. */
const CURVES: Record<string, { start: number; end: number; vol: number; f: number }> = {
  cosmos: { start: 6.4, end: 3.82, vol: 0.09, f: 1.3 },
  osmosis: { start: 0.62, end: 0.41, vol: 0.12, f: 1.9 },
  bitcoin: { start: 52000, end: 61200, vol: 0.07, f: 0.8 },
  ethereum: { start: 2300, end: 2950, vol: 0.09, f: 1.1 },
  "usd-coin": { start: 0.92, end: 0.92, vol: 0.002, f: 3 },
};

export function demoPrice(id: string, ms: number, nowMs: number): Dec | null {
  const c = CURVES[id];
  if (!c) return null;
  const start = nowMs - 400 * DAY;
  const x = Math.min(1, Math.max(0, (ms - start) / (nowMs - start)));
  const trend = c.start + (c.end - c.start) * x;
  const wave = Math.sin(x * Math.PI * 2 * c.f * 3) * 0.6 + Math.sin(x * 47.3 * c.f) * 0.25 + Math.sin(x * 211 * c.f) * 0.15;
  const damp = 1 - Math.pow(x, 8); // la courbe converge vers le prix « actuel »
  return Dec.from((trend * (1 + c.vol * wave * damp)).toFixed(6));
}

export function demoPriceProvider(now: () => number): PriceProvider {
  return {
    id: "demo",
    async current(ids) {
      const m = new Map<string, { price: Dec; change24h: Dec | null; marketCap: Dec | null }>();
      for (const id of ids) {
        const p = demoPrice(id, now(), now());
        const y = demoPrice(id, now() - DAY, now());
        if (p && y) m.set(id, { price: p, change24h: p.sub(y).div(y).mul(100), marketCap: null });
      }
      return m;
    },
    async range(id, _c, from, to) {
      const out = [];
      const step = to - from > 95 * DAY ? DAY : 3600000;
      for (let t = from - (from % step); t <= to + step; t += step) {
        const p = demoPrice(id, t, now());
        if (p) out.push({ ms: t, price: p });
      }
      return out;
    },
  };
}

export async function createDemoApp(nowMs = Date.now()): Promise<PortfolioApp> {
  const now = () => nowMs;
  const repos = createMemoryRepositories({ assets: ASSETS });
  const offline = async () => new Response("Mode démo : réseau désactivé", { status: 503 });
  const app = new PortfolioApp({ repos, fetchFn: offline, now, priceProviders: () => [demoPriceProvider(now)] });

  const key = Uint8Array.from({ length: 20 }, (_, i) => (i * 37 + 11) & 0xff);
  const hubAddr = bech32Encode("cosmos", key);
  const hub = await app.addWallet({ name: "Main Cosmos", network: "cosmoshub", address: hubAddr });
  const osmo = await app.addWallet({ name: "Osmosis", network: "osmosis", address: convertPrefix(hubAddr, "osmo")! });
  const ledger = await app.addWallet({ name: "Ledger BTC", network: "bitcoin", address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq" });
  const trading = await app.addWallet({ name: "Trading", network: "ethereum", address: "0x52908400098527886E0F7030069857D2E4169EE7" });

  const at = (daysAgo: number, h = 10) => new Date(Math.floor((nowMs - daysAgo * DAY) / DAY) * DAY + h * 3600000).toISOString();
  const px = (id: string, daysAgo: number) => demoPrice(id, Date.parse(at(daysAgo)), nowMs)!;
  const txs: Transaction[] = [];
  const add = (t: Omit<Transaction, "id" | "currency" | "source" | "status"> & Partial<Transaction>) =>
    txs.push({ id: newId("demo"), currency: "EUR", source: "demo", status: "OK", ...t } as Transaction);
  const buy = (wallet: string, asset: string, cg: string, qty: string, daysAgo: number) => {
    const p = px(cg, daysAgo);
    add({ walletId: wallet, timestamp: at(daysAgo), type: "BUY", asset, quantity: qty, priceAtTransaction: p.toFixed(4), fiatValue: Dec.from(qty).mul(p.toFixed(4)).toFixed(2), feeAsset: "EUR", feeAmount: "1.50", feeKind: "TRADING", notes: "Achat Kraken" });
  };

  buy(hub.id, "atom", "cosmos", "1500", 380);
  buy(hub.id, "atom", "cosmos", "1000", 300);
  buy(hub.id, "atom", "cosmos", "1000", 210);
  buy(hub.id, "atom", "cosmos", "500", 120);
  buy(ledger.id, "btc", "bitcoin", "0.15", 360);
  buy(ledger.id, "btc", "bitcoin", "0.12", 170);
  buy(trading.id, "eth", "ethereum", "3.2", 250);

  // Rewards de staking hebdomadaires sur le Hub
  for (let d = 370; d >= 3; d -= 7) {
    const held = d > 300 ? 1500 : d > 210 ? 2500 : d > 120 ? 3500 : 4000;
    const qty = Dec.from(held).mul("0.0028").toFixed(6);
    add({ walletId: hub.id, timestamp: at(d, 18), type: "STAKING_REWARD", asset: "atom", quantity: qty, priceAtTransaction: px("cosmos", d).toFixed(4), fiatValue: Dec.from(qty).mul(px("cosmos", d).toFixed(4)).toFixed(2), txHash: `DEMO${d}`, notes: "Rewards réclamés" });
  }
  // IBC Hub → Osmosis puis swap et rewards OSMO
  add({ walletId: hub.id, counterWalletId: osmo.id, timestamp: at(90), type: "INTERNAL_TRANSFER", asset: "atom", quantity: "300", feeAsset: "atom", feeAmount: "0.005", feeKind: "IBC", txHash: "DEMOIBC" });
  const swapVal = Dec.from(100).mul(px("cosmos", 88).toFixed(4));
  add({ walletId: osmo.id, timestamp: at(88), type: "SWAP", asset: "atom", quantity: "100", counterAsset: "usdc", counterQuantity: swapVal.div("0.92").toFixed(2), fiatValue: swapVal.toFixed(2), feeAsset: "osmo", feeAmount: "0", txHash: "DEMOSWAP" });
  const osmoVal = Dec.from(60).mul(px("cosmos", 80).toFixed(4));
  add({ walletId: osmo.id, timestamp: at(80), type: "SWAP", asset: "atom", quantity: "60", counterAsset: "osmo", counterQuantity: osmoVal.div(px("osmosis", 80)).toFixed(2), fiatValue: osmoVal.toFixed(2), txHash: "DEMOSWAP2" });
  for (let d = 75; d >= 5; d -= 10) {
    add({ walletId: osmo.id, timestamp: at(d, 19), type: "STAKING_REWARD", asset: "osmo", quantity: "4.2", priceAtTransaction: px("osmosis", d).toFixed(4), fiatValue: Dec.from("4.2").mul(px("osmosis", d).toFixed(4)).toFixed(2) });
  }
  // Vente partielle de BTC
  add({ walletId: ledger.id, timestamp: at(45), type: "SELL", asset: "btc", quantity: "0.05", priceAtTransaction: px("bitcoin", 45).toFixed(2), fiatValue: Dec.from("0.05").mul(px("bitcoin", 45).toFixed(2)).toFixed(2), feeAsset: "EUR", feeAmount: "3" });
  // Une transaction à vérifier
  add({ walletId: hub.id, timestamp: at(12), type: "TRANSFER_IN", asset: "atom", quantity: "25", status: "NEEDS_REVIEW", reviewReason: "Réception depuis cosmos1q9…8kx : achat sur exchange, dépôt, airdrop ? Indique le coût d'acquisition.", txHash: "DEMOIN" });

  await repos.transactions.insertMany(txs);
  await repos.settings.set("tax_rewards_mode", "income"); // démo : question déjà répondue (page Fiscalité)
  // soldes « lus sur la chaîne », déduits des opérations fictives : un wallet synchronisé sans solde perdrait ses tokens
  const held = new Map<string, Dec>();
  const move = (w: string | null | undefined, a: string | null | undefined, q: string | null | undefined, sign: 1 | -1) => {
    if (!w || !a || !q) return;
    const k = `${w}|${a}`; held.set(k, (held.get(k) ?? Dec.ZERO)[sign > 0 ? "add" : "sub"](Dec.from(q)));
  };
  for (const t of txs) {
    const inn = t.type === "BUY" || t.type === "STAKING_REWARD" || t.type === "TRANSFER_IN";
    move(t.walletId, t.asset, t.quantity, inn ? 1 : -1);
    if (t.type === "INTERNAL_TRANSFER") move(t.counterWalletId, t.asset, t.quantity, 1);
    if (t.type === "SWAP") move(t.walletId, t.counterAsset, t.counterQuantity, 1);
    if (t.feeAsset && t.feeAsset !== "EUR") move(t.walletId, t.feeAsset, t.feeAmount, -1);
  }
  const STAKED: Record<string, string> = { [`${hub.id}|atom`]: "0.9", [`${osmo.id}|osmo`]: "0.7" };
  for (const w of [hub, osmo, ledger, trading]) {
    const rows = [...held].filter(([k, q]) => k.startsWith(`${w.id}|`) && q.isPos()).map(([k, q]) => {
      const asset = k.split("|")[1]!, part = STAKED[k] ? q.mul(STAKED[k]!) : Dec.ZERO;
      const pending = asset === "atom" ? "3.12" : asset === "osmo" ? "1.85" : "0";
      return { asset_id: asset, liquid: q.sub(part).toString(), staked: part.toString(), unbonding: "0", pending_rewards: pending, detail: "[]" };
    });
    await repos.balances.replaceForWallet(w.id, rows);
    await repos.wallets.markSynced(w.id, null);
  }
  // Historique de prix en cache pour les graphiques
  const pe = await app.priceEngine();
  await pe.prefetch(ASSETS.flatMap((a) => Array.from({ length: 201 }, (_, i) => ({ assetId: a.id, iso: at(400 - i * 2) }))));
  await pe.prefetch(ASSETS.map((a) => ({ assetId: a.id, iso: at(1) })));
  return app;
}
