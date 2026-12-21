import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";
import { Dec, type PriceProvider } from "../src/core/index";

const prov: PriceProvider = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from(i === "cosmos" ? "1.32" : "7.3"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;

describe("Rewards estimés étalés dans le temps (prix de revient)", () => {
  test("échange ATOM → INJ payé avec des rewards anciens non datés : avec la règle, l'INJ coûte presque rien", async () => {
    const NOW = Date.parse("2026-11-05T12:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov], now: () => NOW });
    // ces tests partent de l'ancien comportement (règle « rewards d'abord » token par token) : désactivée par défaut ici
    await app.repos.settings.set("rewards_first_all", "0");
    // réseau SANS serveur d'archive (Akash) : seul cas où des rewards sont encore estimés (Cosmos Hub : relus sur l'archive)
    const hub = await app.addWallet({ name: "Mon Hub", network: "akash", address: "akash1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vuxpqllf" });
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "1000", { walletId: hub.id, fiatValue: "3000", timestamp: "2024-01-01T00:00:00.000Z" }), source: "manual", externalId: "b" },
      // payé avec des rewards… dont l'historique a disparu des serveurs publics
      { ...tx("SWAP", "atom", "100", { walletId: hub.id, counterAsset: "inj", counterQuantity: "40", timestamp: "2026-01-15T00:00:00.000Z" }), source: "sync:akash", externalId: "s" },
    ]);
    // solde réel : 1 000 − 100 + 200 rewards (estimés, sans date) = 1 100 ATOM stakés
    await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "0", staked: "1100", unbonding: "0", pending_rewards: "0" }, { asset_id: "inj", liquid: "40", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.repos.wallets.markSynced(hub.id, "1");
    (app as unknown as { changed(): void }).changed();
    const before = (await app.dashboard()).report.positions.find((p) => p.asset === "inj")!.costBasis;
    await app.setRewardsFirst("atom", true);
    const d = await app.dashboard();
    const inj = d.report.positions.find((p) => p.asset === "inj")!.costBasis;
    // sans la règle : 100 ATOM au coût moyen DU MOMENT, déjà dilué par les rewards accumulés avant l'échange
    assert.ok(before.gt("200") && before.lt("300"), `sans la règle : coût moyen dilué (${before.toFixed(2)} €)`);
    assert.ok(inj.lt("10"), `avec la règle : rewards accumulés AVANT l'échange disponibles → INJ quasi gratuit (${inj.toFixed(2)} €)`);
    assert.equal(d.report.positions.find((p) => p.asset === "atom")!.quantity.toFixed(0), "1100", "quantités inchangées");
    const total = (r: typeof d.report) => r.positions.reduce((a, p) => a + Number(p.costBasis.toFixed(2)), 0);
    assert.equal(total(d.report).toFixed(0), "3000", "le coût total reste 3 000 €");
  });
});
