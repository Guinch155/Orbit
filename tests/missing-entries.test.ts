import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { Dec } from "../src/core/decimal/decimal";

// Tout est inventé. Une plateforme a envoyé 2 ETH vers un coffre, mais ses relevés ne montrent l'achat que de 0,1 ETH.
const now = "2027-01-02T09:00:00Z";
const make = async (active: boolean) => {
  const repos = createMemoryRepositories();
  const quote = { price: "1000", change24h: null, timestamp: now };
  const prov = { id: "p", supports: () => true, async current(ids: string[]) { return new Map(ids.map((i) => [i, quote])); }, async historical() { return []; } };
  const app = new PortfolioApp({ repos, now: () => Date.parse(now), priceProviders: () => [prov as never], fetchFn: async () => new Response("", { status: 503 }) });
  await repos.wallets.insert({ id: "coffre", name: "Coffre", network: "ethereum", address: "0x" + "1a".repeat(20), isOwned: true, lastSync: now, createdAt: now } as never);
  const pf = (await app.addWallet({ name: "Plateforme", network: "manual", address: "" })).id;
  if (active) await app.setSetting(`exchange_active:${pf}`, "1");
  await app.addTransaction({ type: "BUY", asset: "eth", quantity: "0.1", currency: "EUR", timestamp: "2026-01-01T10:00:00.000Z", walletId: pf, fiatValue: "100" } as never);
  await app.addTransaction({ type: "INTERNAL_TRANSFER", asset: "eth", quantity: "2", currency: "EUR", timestamp: "2026-02-01T10:00:00.000Z", walletId: pf, counterWalletId: "coffre" } as never);
  await repos.balances.replaceForWallet("coffre", [{ asset_id: "eth", liquid: "2", staked: "0", unbonding: "0", pending_rewards: "0" }] as never);
  await repos.prices.save([{ asset_id: "eth", currency: "EUR", timestamp: now, price: "1000", source: "test" }] as never);
  return { app, pf };
};

test("achat absent d'un relevé : les ETH du coffre restent tous comptés", async () => {
  for (const active of [false, true]) {
    const { app, pf } = await make(active), d = await app.dashboard(), p = d.report.positions.find((x) => x.asset === "eth")!;
    assert.equal(p.quantity.toString(), "2", "total = ce qui est lu sur la blockchain");
    assert.equal(d.global.value.toString(), "2000");
    assert.deepEqual(p.byWallet.map((b) => [b.walletId, b.quantity.toString()]), [["coffre", "2"]], "jamais de compte négatif");
    // rien d'inventé : le prix d'achat manquant est signalé, et le gain porte sur la seule part connue
    assert.equal(p.unknownQuantity.toString(), "1.9"); assert.equal(p.costBasis.toString(), "100");
    const a = d.adjustments.find((t) => t.id.startsWith("adj:never:"))!;
    assert.deepEqual([a.walletId, a.type, a.quantity, a.timestamp], [pf, "TRANSFER_IN", "1.9", "2026-02-01T09:59:59.000Z"]);
    assert.match(a.notes!, /^\[coût manquant\]/);
  }
});

test("relevé complété ensuite : l'ajustement disparaît", async () => {
  const { app, pf } = await make(false); await app.dashboard();
  await app.addTransaction({ type: "BUY", asset: "eth", quantity: "1.9", currency: "EUR", timestamp: "2026-01-02T10:00:00.000Z", walletId: pf, fiatValue: "1900" } as never);
  const d = await app.dashboard(), p = d.report.positions.find((x) => x.asset === "eth")!;
  assert.deepEqual([p.quantity.toString(), p.costBasis.toString(), p.unknownQuantity.toString()], ["2", "2000", "0"]);
  assert.ok(!d.adjustments.some((t) => t.id.startsWith("adj:never:")));
});

test("total d'un token = soldes lus, quel que soit ce qui manque dans les relevés", async () => {
  for (let seed = 1; seed <= 40; seed++) {
    let x = seed * 7919; const rnd = (n: number) => (x = (x * 1103515245 + 12345) % 2147483648) % n;
    const { app, pf } = await make(seed % 2 === 0);
    for (let i = 0; i < 6; i++) await app.addTransaction({ type: ["SELL", "TRANSFER_OUT", "BUY", "INTERNAL_TRANSFER"][rnd(4)], asset: "eth", quantity: String((rnd(300) + 1) / 100), currency: "EUR", fiatValue: "50", timestamp: `2026-0${3 + i}-1${rnd(9)}T10:00:00.000Z`, walletId: pf, counterWalletId: null } as never);
    const p = (await app.dashboard()).report.positions.find((q) => q.asset === "eth")!;
    const other = Dec.sum(p.byWallet.filter((b) => b.walletId !== "coffre").map((b) => b.quantity));
    assert.ok(p.byWallet.every((b) => !b.quantity.lt("-0.000001")), `compte négatif (${seed})`);
    assert.equal(p.quantity.sub(other).toString(), "2", `coffre entier (${seed})`);
  }
});
