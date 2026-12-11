import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

test("diagnostic : chaque token détenu avec ses comptes et l'origine de ses mouvements, sans adresse", async () => {
  const now = Date.parse("2026-11-24T12:00:00Z");
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), now: () => now, priceProviders: () => [] });
  const w = await app.addWallet({ name: "Keplr", network: "cosmoshub", address: bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 9)) });
  const id = w.id;
  await app.repos.transactions.insertMany([
    { id: "b1", walletId: id, timestamp: "2026-06-01T10:00:00Z", type: "BUY", asset: "usdc", quantity: "1000", fiatValue: "900", currency: "EUR", source: "import:okx", externalId: "b1", status: "OK" } as never,
  ]);
  await app.repos.prices.save([{ asset_id: "usdc", timestamp: new Date(now).toISOString(), price: "0.91", currency: "EUR", source: "test" }]).catch(() => undefined);
  const txt = await app.appDiagnostic();
  assert.match(txt, /DÉTENU/);
  assert.match(txt, /BUY \[import:okx\] : 1 fois, \+1000/);
  assert.ok(!/cosmos1|0x[0-9a-f]{40}/i.test(txt), "aucune adresse");
});
