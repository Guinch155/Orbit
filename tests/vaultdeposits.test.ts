import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const SHARE = "tf:ivusdc", USDC = "erc20:0xa00c59aa0000000000000000000000000000beef";
// Dépôts relevés sur l'interface du vault (USDC) — exemple inventé
const DEPOSITS = `2026-07-14 Deposit 6.40 USDC
2026-07-22 Deposit 12.85 USDC
2026-07-30 Deposit 10.10 USDC
2026-08-07 Deposit 5.95 USDC
2026-08-15 Deposit 21.30 USDC
2026-08-24 Deposit 8.75 USDC
2026-09-02 Deposit 11.60 USDC
2026-09-11 Deposit 7.45 USDC
2026-09-19 Deposit 14.20 USDC
2026-10-03 Deposit 9.90 USDC
2026-10-17 Deposit 6.85 USDC
2026-11-11 Deposit 9.18 USDC`;

async function setup() {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
  const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
  await app.repos.transactions.insertMany([
    { ...tx("BUY", "atom", "1000", { walletId: hub.id, fiatValue: "2500", timestamp: "2024-01-01T10:00:00.000Z" }), source: "manual", externalId: "b" },
    // seul le dernier dépôt est encore visible sur les serveurs : ATOM → USDC → parts
    { ...tx("SWAP", "atom", "5", { walletId: hub.id, counterAsset: USDC, counterQuantity: "9.1785", timestamp: "2026-11-11T09:00:00.000Z" }), source: "sync:cosmoshub", externalId: "s", txHash: "S" },
    { ...tx("SWAP", USDC, "9.1785", { walletId: hub.id, counterAsset: SHARE, counterQuantity: "8.8945", timestamp: "2026-11-11T09:05:00.000Z" }), source: "sync:cosmoshub", externalId: "d", txHash: "D" },
  ]);
  // solde lu sur la chaîne : 122,9000 parts
  await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "0", staked: "995", unbonding: "0", pending_rewards: "0" }, { asset_id: SHARE, liquid: "122.9000", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.repos.wallets.markSynced(hub.id, "1");
  await app.repos.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Frontier", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: new Date().toISOString() }));
  await app.repos.prices.save([{ asset_id: SHARE, timestamp: new Date().toISOString(), price: "0.917", currency: "EUR", source: "vault" }, { asset_id: "atom", timestamp: new Date().toISOString(), price: "1.28", currency: "EUR", source: "mock" }] as never);
  (app as unknown as { changed(): void }).changed();
  return { app, hub };
}

describe("Dépôts d'un vault déclarés par l'utilisateur", () => {
  test("12 dépôts collés : 1 déjà connu, 11 ajoutés, toutes les parts expliquées ; déposé = 124,53 USDC", async () => {
    const { app } = await setup();
    const r = await app.declareVaultDeposits(SHARE, DEPOSITS);
    assert.deepEqual([r.declared, r.known, r.added], [12, 1, 11]);
    const v = (await app.vaultPerformance(SHARE))!;
    assert.equal(v.knownShares.toFixed(4), "122.9000", "toutes les parts du solde réel sont expliquées");
    assert.equal(v.deposited.toFixed(2), "124.53", "124,53 relevés (le dernier dépôt à sa valeur exacte)");
    assert.equal(v.underlyingNow.toFixed(2), "126.41", "comme « Your position » sur l'interface du vault");
    assert.equal(v.earned.toFixed(2), "1.89", "≈ « Earned to date »");
    assert.equal((await app.missingCost()).has(SHARE), false, "plus de parts à coût manquant");
    // recoller la même liste n'ajoute rien
    const again = await app.declareVaultDeposits(SHARE, DEPOSITS);
    assert.equal(again.added, 0, "aucun doublon");
  });

  test("« payés avec mes rewards » : les parts coûtent 0 €, le coût reste sur l'ATOM", async () => {
    const { app } = await setup();
    await app.declareVaultDeposits(SHARE, DEPOSITS);
    const before = await app.dashboard();
    const shareBefore = before.report.positions.find((p) => p.asset === SHARE)!.costBasis;
    assert.ok(shareBefore.isPos(), `sans la règle, le dépôt connu hérite du coût de l'ATOM (${shareBefore.toFixed(2)} €)`);
    await app.setRewardFunded(SHARE, true);
    assert.equal(await app.isRewardFunded(SHARE), true);
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === SHARE)!.costBasis.toFixed(2), "0.00", "parts à 0 €");
    assert.equal(d.report.positions.find((p) => p.asset === "atom")!.costBasis.toFixed(2), "2500.00", "le coût reste entièrement sur l'ATOM");
    assert.equal(d.global.versed.toFixed(2), before.global.versed.toFixed(2), "« Tu as versé » ne change pas");
    assert.equal(d.global.value.toFixed(2), before.global.value.toFixed(2), "la valeur ne change pas");
  });

  test("après la date du dernier dépôt de rewards, un dépôt payé en euros coûte ses euros", async () => {
    const { app, hub } = await setup();
    await app.declareVaultDeposits(SHARE, DEPOSITS);
    await app.setRewardFunded(SHARE, true);
    assert.equal((await app.rewardFundedUntil(SHARE))!.slice(0, 10), "2026-11-11", "jusqu'au dernier dépôt connu");
    const before = await app.dashboard();
    // plus tard : 200 € → USDC (on-ramp), puis USDC → parts du vault
    await app.repos.transactions.insertMany([
      { ...tx("BUY", USDC, "200", { walletId: hub.id, fiatValue: "200", timestamp: "2026-12-01T10:00:00.000Z" }), source: "manual", externalId: "onramp" },
      { ...tx("SWAP", USDC, "200", { walletId: hub.id, counterAsset: SHARE, counterQuantity: "194.2", timestamp: "2026-12-01T10:05:00.000Z" }), source: "manual", externalId: "dep-eur" },
    ]);
    await app.repos.balances.replaceForWallet(hub.id, [{ asset_id: "atom", liquid: "0", staked: "995", unbonding: "0", pending_rewards: "0" }, { asset_id: SHARE, liquid: "317.1000", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    (app as unknown as { changed(): void }).changed();
    const d = await app.dashboard();
    assert.equal(d.report.positions.find((p) => p.asset === SHARE)!.costBasis.toFixed(2), "200.00", "les parts payées en euros coûtent 200 €, celles des rewards 0 €");
    assert.equal(d.global.versed.sub(before.global.versed).toFixed(2), "200.00", "« Tu as versé » augmente de 200 €");
    // un nouveau dépôt de rewards plus tard : on avance la date
    await app.setRewardFundedUntil(SHARE, "2026-12-31");
    assert.equal((await app.rewardFundedUntil(SHARE))!.slice(0, 10), "2026-12-31");
  });
});
