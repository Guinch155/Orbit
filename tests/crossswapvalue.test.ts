import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

// cours historiques : OSMO 0,10 €, ATOM 3,90 € le jour de l'échange
const prov: PriceProvider = {
  id: "p",
  maxHistoryDays: Number.POSITIVE_INFINITY,
  async current(ids: string[]) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from(i === "osmosis" ? "0.037" : "1.32"), change24h: null, marketCap: null }); return m; },
  async range(id: string, _cur: string, from: number, to: number) {
    const p = id === "osmosis" ? "0.10" : "3.90";
    const out = [];
    for (let t = from; t <= to; t += 3600000) out.push({ ms: t, price: Dec.from(p) });
    return out;
  },
} as unknown as PriceProvider;

/** Attend la fin de la valorisation en arrière-plan ET des rapprochements qui suivent. */
async function settle(app: PortfolioApp) {
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 25));
    const act = await app.activeTransactions();
    if (act.some((t) => t.type === "SWAP") || (act.every((t) => t.fiatValue) && !(app as unknown as { valuation: unknown }).valuation && i > 20)) return;
  }
}

describe("Échange entre deux wallets reconnu une fois les prix connus", () => {
  test("OSMO envoyé depuis Osmosis, ATOM reçu sur la Hub 2 min après : un échange, pas une vente à perte", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
    const osmo = await app.addWallet({ name: "Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp" });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.transactions.insertMany([
      // l'OSMO avait été acheté 0,30 € : vendu au cours (0,10 €), ce serait une perte de 45 €
      { ...tx("BUY", "osmo", "224.79", { walletId: osmo.id, fiatValue: "67.44", timestamp: "2025-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      { ...tx("TRANSFER_OUT", "osmo", "224.79", { walletId: osmo.id, timestamp: "2025-12-20T15:02:10.000Z", notes: "Vers osmo1skipentrypoint" }), source: "sync:osmosis", externalId: "o", txHash: "2E5C" },
      { ...tx("TRANSFER_IN", "atom", "5.65", { walletId: hub.id, timestamp: "2025-12-20T15:04:05.000Z", notes: "Depuis cosmos1skipexit" }), source: "sync:cosmoshub", externalId: "i", txHash: "9F01" },
    ]);
    (app as unknown as { changed(): void }).changed();
    await app.rebuildReconciliation(); // avant les prix : rien à rapprocher
    await app.valueMissing();
    await settle(app);
    const act = await app.activeTransactions();
    const swap = act.find((t) => t.type === "SWAP" && t.asset === "osmo");
    assert.ok(swap, `échange reconnu : ${act.map((t) => t.type + " " + t.asset).join(", ")}`);
    assert.equal(swap!.counterAsset, "atom");
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === "osmo")!.realizedPnl.toFixed(2), "0.00", "aucune perte « encaissée » sur l'OSMO");
    assert.equal(d.report.positions.find((p) => p.asset === "atom")!.costBasis.toFixed(2), "67.44", "le coût de l'OSMO passe à l'ATOM (report du coût)");
  });
});
