import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { BinanceKlinesProvider } from "../src/prices/binance-klines";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

describe("Prix historiques au-delà d'un an (Binance)", () => {
  test("paire en euros, sinon USDT convertie avec EUR/USDT", async () => {
    const day = Date.parse("2023-10-31T00:00:00Z");
    const fetchFn = async (url: string) => {
      const sym = new URL(url).searchParams.get("symbol");
      if (sym === "TIAEUR") return new Response('{"code":-1121,"msg":"Invalid symbol."}', { status: 400 });
      if (sym === "TIAUSDT") return new Response(JSON.stringify([[day, "2.1", "2.5", "2", "2.30", "1"]]));
      if (sym === "EURUSDT") return new Response(JSON.stringify([[day, "1.06", "1.06", "1.06", "1.06", "1"]]));
      if (sym === "ATOMEUR") return new Response(JSON.stringify([[day, "7", "7.5", "6.8", "7.20", "1"]]));
      return new Response("", { status: 400 });
    };
    const p = new BinanceKlinesProvider(fetchFn as never);
    const tia = await p.range("celestia", "EUR", day, day + 86400_000);
    assert.equal(tia[0]!.price.toFixed(4), Dec.from("2.30").div("1.06").toFixed(4), "TIA en euros via USDT");
    const atom = await p.range("cosmos", "EUR", day, day + 86400_000);
    assert.equal(atom[0]!.price.toFixed(2), "7.20");
  });
});

describe("stETH : le rendement Lido est du staking", () => {
  test("solde qui grossit sans transaction → rewards, pas « origine inconnue »", async () => {
    const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from(2200), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    const w = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41" });
    await app.repos.wallets.markSynced(w.id, "1");
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "eth", "9.2204", { walletId: w.id, fiatValue: "12000", timestamp: "2025-03-01T00:00:00.000Z" }), source: "manual" },
      { ...tx("SWAP", "eth", "9.2204", { walletId: w.id, counterAsset: "steth", counterQuantity: "9.2202", timestamp: "2025-04-02T08:31:00.000Z" }), source: "import:ledger", externalId: "lido" },
      { ...tx("TRANSFER_OUT", "steth", "4", { walletId: w.id, timestamp: "2025-11-02T09:00:00.000Z" }), source: "import:ledger", externalId: "out" },
    ]);
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "steth", liquid: "5.4176", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    const d = await app.dashboard();
    const rw = d.adjustments.find((t) => t.asset === "steth" && t.source === "adjust");
    assert.equal(rw?.type, "STAKING_REWARD");
    assert.equal(Dec.from(rw!.quantity).toFixed(4), "0.1974", "5,4176 − (9,2202 − 4) = 0,1974 stETH de rendement");
  });
});
