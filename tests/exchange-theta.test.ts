import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (i === "theta-token") m.set(i, { price: Dec.from("1"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;

describe("Exemple : THETA acheté sur Binance, retiré vers un wallet sans historique, puis envoyé sur OKX", () => {
  test("les THETA sont comptés sur OKX avec leur prix de revient, sans faux écart", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
    const binance = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    const theta = await app.addWallet({ name: "Theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a" });
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    await app.setExchangeActive(okx.id, true);
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "theta", "1290", { walletId: binance.id, fiatValue: "1935", timestamp: "2024-03-01T10:00:00.000Z" }), source: "import:binance", externalId: "1" },
      { ...tx("TRANSFER_OUT", "theta", "1290", { walletId: binance.id, timestamp: "2024-03-02T10:00:00.000Z" }), source: "import:binance", externalId: "2", txHash: "0xW" },
      // saisie manuelle : envoi du wallet Theta vers le compte OKX
      { ...tx("INTERNAL_TRANSFER", "theta", "1290", { walletId: theta.id, counterWalletId: okx.id, timestamp: "2026-11-08T10:00:00.000Z" }), source: "manual", externalId: "3" },
    ]);
    // le wallet Theta est vide sur la chaîne depuis l'envoi
    await app.repos.balances.replaceForWallet(theta.id, []);
    await app.repos.wallets.markSynced(theta.id, "1");
    (app as unknown as { changed(): void }).changed();
    await app.rebuildReconciliation();
    const d = await app.dashboard();
    const p = d.report.positions.find((x) => x.asset === "theta");
    assert.ok(p, "position THETA présente");
    assert.equal(p!.quantity.toFixed(0), "1290", `quantité détenue (${d.adjustments.map((t) => `${t.type} ${t.quantity} ${t.source}`).join(" | ")})`);
    assert.equal(p!.costBasis.toFixed(2), "1935.00", "prix de revient conservé");
    assert.equal(d.global.value.toFixed(2), "1290.00", "comptés dans la valeur");
    const acc = (await app.exchangeAccounts()).find((a) => a.id === okx.id)!;
    assert.equal(acc.rows.find((r) => r.asset === "theta")?.quantity.toFixed(0), "1290", "sur OKX");
  });
});
