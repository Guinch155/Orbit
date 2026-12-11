import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

test("SAGA : réception d'une adresse non suivie = comptée payée ; reclassée en airdrop = gratuite (la perte devient un gain)", async () => {
  const now = Date.parse("2026-11-24T12:00:00Z");
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), now: () => now, priceProviders: () => [] });
  const w = await app.addWallet({ name: "saga", network: "saga", address: bech32Encode("saga", Uint8Array.from({ length: 20 }, (_, i) => i + 11)) });
  const base = { walletId: w.id, asset: "saga", currency: "EUR", source: "manual", status: "OK" };
  await app.repos.transactions.insertMany([
    { ...base, id: "in", externalId: "in", timestamp: "2024-04-10T10:00:00Z", type: "TRANSFER_IN", quantity: "999.9886", fiatValue: "6045.86" } as never,
    { ...base, id: "out", externalId: "out", timestamp: "2024-06-10T10:00:00Z", type: "TRANSFER_OUT", quantity: "999.9886", fiatValue: "3605.60" } as never,
  ]);
  const pnl = async () => (await app.dashboard()).report.positions.find((p) => p.asset === "saga")!.totalPnl!.toNumber();
  assert.ok(Math.abs((await pnl()) + 2440.26) < 0.5, `avant : ${await pnl()}`);
  const t = (await app.activeTransactions()).find((x) => x.id === "in")!;
  await app.updateTransaction({ ...t, type: "AIRDROP", costBasisOverride: null });
  assert.ok(Math.abs((await pnl()) - 3605.6) < 0.5, `après : ${await pnl()}`);
});
