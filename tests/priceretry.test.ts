import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { withTimeout } from "../src/prices/price-engine";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { Dec } from "../src/core/decimal/decimal";

test("prix historiques : une transaction sans prix trouvable est réessayée de plus en plus rarement (plus de synchro sans fin)", async () => {
  let now = Date.parse("2026-11-24T12:00:00Z");
  let asked = 0;
  const provider = { id: "fake", maxHistoryDays: 3650, async current() { return new Map(); }, async range() { asked++; return []; } };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), now: () => now, priceProviders: () => [provider as never] });
  const w = await app.addWallet({ name: "W", network: "cosmoshub", address: bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 3)) });
  await app.repos.transactions.insertMany([{ id: "t1", walletId: w.id, timestamp: "2026-10-01T10:00:00Z", type: "STAKING_REWARD", asset: "atom", quantity: "1", currency: "EUR", source: "manual", externalId: "t1", status: "OK" } as never]);
  const run = async () => { const n = await app.valueMissing(); while (app.valuation) await new Promise((r) => setTimeout(r, 10)); return n; };
  assert.equal(await run(), 1, "premier essai");
  now += 31 * 60000;
  assert.equal(await run(), 0, "30 min plus tard : pas réessayée (prochain essai dans 1 h)");
  now += 40 * 60000;
  assert.equal(await run(), 1, "après 1 h : réessayée");
  now += 2 * 3600000;
  assert.equal(await run(), 0, "puis attend 6 h");
  const r = JSON.parse((await app.settings()).price_retry!);
  assert.equal(r.t1[0], 2);
});

test("prix historiques : un serveur muet ne bloque pas (délai maximal)", async () => {
  const hang = (_u: string, init?: RequestInit) => new Promise<Response>((_, ko) => init?.signal?.addEventListener("abort", () => ko(new Error("aborted"))));
  await assert.rejects(withTimeout(hang as never, "https://x", {}, 50), /pas de réponse/);
});

test("prix historiques : la valorisation demandée par le rapprochement ne le relance pas (plus de boucle sans fin)", async () => {
  const now = Date.parse("2026-11-24T12:00:00Z");
  const provider = { id: "fake", maxHistoryDays: 3650, async current() { return new Map(); }, async range(_ids: unknown, _c: unknown, from: number, to: number) { return [{ ms: (from + to) / 2, price: Dec.from("10") }]; } };
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), now: () => now, priceProviders: () => [provider as never] });
  const w = await app.addWallet({ name: "W", network: "cosmoshub", address: bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 5)) });
  const t = { id: "s1", walletId: w.id, timestamp: "2026-11-20T10:00:00Z", type: "SWAP", asset: "atom", quantity: "1", counterAsset: "osmo", counterQuantity: "20", currency: "EUR", source: "manual", externalId: "s1", status: "OK" } as never;
  await app.repos.transactions.insertMany([t]);
  let rebuilds = 0;
  const orig = app.rebuildReconciliation.bind(app);
  (app as unknown as { rebuildReconciliation: () => Promise<number> }).rebuildReconciliation = async () => { rebuilds++; return orig(); };
  await app.valueInBackground([t], { rebuild: false });
  while (app.valuation) await new Promise((r) => setTimeout(r, 10));
  assert.equal(rebuilds, 0, "pas de nouveau rapprochement");
  assert.ok((await app.repos.transactions.all()).find((x) => x.id === "s1")!.fiatValue, "le prix est bien enregistré");
});
