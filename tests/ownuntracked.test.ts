import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";

test("Envoi vers « un wallet à moi, non suivi » : ni vente ni gain, sorti du suivi à son prix d'achat", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("{}", { status: 404 })) as never, priceProviders: () => [], now: () => Date.parse("2026-12-08T12:00:00Z") });
  const a = await app.addWallet({ name: "Compte", network: "manual", address: "" });
  await app.addTransaction({ walletId: a.id, timestamp: "2026-11-01T10:00:00.000Z", type: "BUY", asset: "usdc", quantity: "200", priceAtTransaction: "0.9", currency: "EUR" });
  const mine = await app.untrackedOwnWallet();
  assert.equal(await app.untrackedOwnWallet(), mine, "un seul wallet « non suivis »");
  await app.addTransaction({ walletId: a.id, timestamp: "2026-12-01T10:00:00.000Z", type: "INTERNAL_TRANSFER", asset: "usdc", quantity: "104", counterWalletId: mine, currency: "EUR" });
  const d = await app.dashboard();
  const pos = d.report.positions.find((p) => p.asset === "usdc")!;
  assert.equal(pos.realizedPnl?.toString() ?? "0", "0", "aucun gain ni perte");
  const w = (await app.repos.wallets.all()).find((x) => x.id === mine)!;
  assert.equal(w.name, "Mes wallets non suivis");
});

test("Adresse EVM active sur Base : wallet « · Base » ajouté tout seul (une fois par jour)", async () => {
  const A = "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41";
  let T = Date.parse("2026-12-08T12:00:00Z");
  const fetchFn = async (url: string) => {
    if (url.includes("/counters")) return new Response(JSON.stringify(url.includes("base.") ? { transactions_count: "3", token_transfers_count: "5" } : { transactions_count: "0", token_transfers_count: "0" }));
    return new Response("{}", { status: 404 });
  };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [], now: () => T });
  await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: A });
  assert.equal(await app.addEvmSiblings(), 1);
  const ws = await app.repos.wallets.all();
  assert.ok(ws.some((w) => w.network === "base" && w.name === "Ethereum 1 · Base"));
  assert.ok(!ws.some((w) => w.network === "arbitrum"), "pas d'activité sur Arbitrum : rien ajouté");
  assert.equal(await app.addEvmSiblings(), 0, "pas deux fois le même jour");
  T += 2 * 86400_000;
  assert.equal(await app.addEvmSiblings(), 0, "déjà là / sans activité : rien de plus");
});
