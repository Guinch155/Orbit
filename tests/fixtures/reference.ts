/**
 * JEU DE DONNÉES DE RÉFÉRENCE (déterministe, sans réseau).
 * Résultats attendus calculés à la main : docs/refonte/JEU_DE_DONNEES.md.
 * Ne pas modifier sans mettre à jour ce document ET l'instantané de caractérisation.
 */
import { PortfolioApp } from "../../src/services/app";
import { memoryDb } from "../sqlite-driver";
import { createRepositories } from "../../src/database/repositories";
import { Dec, type PriceProvider } from "../../src/core/index";
import type { Transaction } from "../../src/domain/types";

/** « Maintenant » figé : tous les calculs relatifs au temps sont reproductibles. */
export const NOW = Date.parse("2026-11-06T12:00:00.000Z");

/** Cours actuels (EUR), par identifiant CoinGecko. TOKENX : aucun cours. */
export const CURRENT_EUR: Record<string, string> = { cosmos: "8", ethereum: "2000", binancecoin: "300", osmosis: "0.5" };

/** Cours historiques (EUR) au 01/08/2023, jour de la cession (valeur globale du portefeuille). */
export const HIST_2023_08_01: Record<string, string> = { atom: "9", eth: "1800", bnb: "230", osmo: "0.4" };

export const ADDR = {
  hub: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn",
  osmo: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp",
};

const provider: PriceProvider = {
  id: "mock",
  async current(ids: string[]) {
    const m = new Map();
    for (const id of ids) if (CURRENT_EUR[id]) m.set(id, { price: Dec.from(CURRENT_EUR[id]!), change24h: null, marketCap: null });
    return m;
  },
  async range() { return []; },
} as unknown as PriceProvider;

const base = (o: Partial<Transaction> & Pick<Transaction, "id" | "walletId" | "timestamp" | "type" | "asset" | "quantity" | "source">): Transaction =>
  ({ currency: "EUR", status: "OK", externalId: o.id, ...o }) as Transaction;

export async function buildReferenceApp(): Promise<{ app: PortfolioApp; ids: { binance: string; hub: string; osmo: string } }> {
  const app = new PortfolioApp({
    repos: createRepositories(memoryDb()),
    fetchFn: (async () => new Response("", { status: 503 })) as never, // aucun réseau
    priceProviders: () => [provider],
    now: () => NOW,
  });
  const binance = (await app.addWallet({ name: "Binance", network: "manual", address: "" })).id;
  const hub = (await app.addWallet({ name: "Keplr Hub", network: "cosmoshub", address: ADDR.hub })).id;
  const osmo = (await app.addWallet({ name: "Keplr Osmosis", network: "osmosis", address: ADDR.osmo })).id;

  const txs: Transaction[] = [
    base({ id: "r01", walletId: binance, timestamp: "2023-01-10T10:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "1000", feeAsset: "EUR", feeAmount: "5", source: "import:binance" }),
    base({ id: "r02", walletId: binance, timestamp: "2023-01-15T10:00:00.000Z", type: "BUY", asset: "bnb", quantity: "0.05", fiatValue: "12.5", source: "import:binance" }),
    base({ id: "r03", walletId: binance, timestamp: "2023-02-01T10:00:00.000Z", type: "BUY", asset: "eth", quantity: "1", fiatValue: "1500", feeAsset: "bnb", feeAmount: "0.01", source: "import:binance" }),
    // retrait Binance → Keplr : 60 ATOM sortis (dont 0,01 de frais), 59,99 arrivés (même hash)
    base({ id: "r04", walletId: binance, timestamp: "2023-03-01T10:00:00.000Z", type: "TRANSFER_OUT", asset: "atom", quantity: "59.99", feeAsset: "atom", feeAmount: "0.01", source: "import:binance", txHash: "H_WITHDRAW" }),
    base({ id: "r05", walletId: hub, timestamp: "2023-03-01T10:05:00.000Z", type: "TRANSFER_IN", asset: "atom", quantity: "59.99", source: "sync:cosmoshub", txHash: "H_WITHDRAW" }),
    base({ id: "r06", walletId: hub, timestamp: "2023-04-01T10:00:00.000Z", type: "STAKING_REWARD", asset: "atom", quantity: "2", fiatValue: "20", source: "sync:cosmoshub", txHash: "H_RW1" }),
    base({ id: "r07", walletId: hub, timestamp: "2023-05-01T10:00:00.000Z", type: "STAKING_REWARD", asset: "atom", quantity: "3", fiatValue: "27", source: "sync:cosmoshub", txHash: "H_RW2" }),
    // IBC Hub → Osmosis entre mes wallets
    base({ id: "r08", walletId: hub, timestamp: "2023-06-01T10:00:00.000Z", type: "TRANSFER_OUT", asset: "atom", quantity: "10", source: "sync:cosmoshub", txHash: "H_IBC_SEND" }),
    base({ id: "r09", walletId: osmo, timestamp: "2023-06-01T10:01:00.000Z", type: "TRANSFER_IN", asset: "atom", quantity: "10", source: "sync:osmosis", txHash: "H_IBC_RECV" }),
    // échange crypto → crypto (non imposable)
    base({ id: "r10", walletId: osmo, timestamp: "2023-07-01T10:00:00.000Z", type: "SWAP", asset: "atom", quantity: "10", counterAsset: "osmo", counterQuantity: "200", source: "sync:osmosis", txHash: "H_SWAP" }),
    // cession imposable : 0,5 ETH vendus 1 000 €, 1 € de frais
    base({ id: "r11", walletId: binance, timestamp: "2023-08-01T10:00:00.000Z", type: "SELL", asset: "eth", quantity: "0.5", fiatValue: "1000", feeAsset: "EUR", feeAmount: "1", source: "import:binance" }),
    // airdrop sans cours connu
    base({ id: "r12", walletId: hub, timestamp: "2023-09-01T10:00:00.000Z", type: "AIRDROP", asset: "tokenx", quantity: "50", source: "sync:cosmoshub", txHash: "H_AIRDROP" }),
  ];
  await app.repos.assets.upsert({ id: "tokenx", symbol: "TOKENX", name: "Token X", decimals: 6, coingeckoId: null } as never).catch(() => undefined);
  await app.repos.transactions.insertMany(txs);
  // cours historiques du jour de la cession
  await app.repos.prices.save(Object.entries(HIST_2023_08_01).map(([asset_id, price]) => ({ asset_id, currency: "EUR", timestamp: "2023-08-01T00:00:00.000Z", price, source: "mock" })) as never);
  // soldes lus « sur la chaîne » aujourd'hui : 15 ATOM de plus que l'historique (achat non saisi)
  await app.repos.balances.replaceForWallet(hub, [
    { asset_id: "atom", liquid: "0", staked: "69.99", unbonding: "0", pending_rewards: "0.5" },
    { asset_id: "tokenx", liquid: "50", staked: "0", unbonding: "0", pending_rewards: "0" },
  ]);
  await app.repos.balances.replaceForWallet(osmo, [{ asset_id: "osmo", liquid: "200", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  for (const w of [hub, osmo]) await app.repos.wallets.markSynced(w, "1");
  (app as unknown as { changed(): void }).changed();
  await app.rebuildReconciliation();
  return { app, ids: { binance, hub, osmo } };
}
