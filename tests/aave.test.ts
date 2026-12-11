// Aave (exemple inventé) : dépôt de USDC (aEthUSDC), intérêts, emprunt (jeton de dette).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp, aggregateBalances } from "../src/services/app";
import { aaveToken, aaveOfAsset } from "../src/core/aave";
import { rewardKind } from "../src/core/staking-income";

const A = "erc20:aethusdc:00a0a0"; // dépôt
const D = "erc20:variabledebtethusdc:00d0d0"; // dette
const now = Date.parse("2026-12-20T12:00:00Z");
const ts = (d: string) => new Date(`${d}T10:00:00.000Z`).toISOString();

describe("Aave : reconnaissance des jetons", () => {
  test("dépôts et dettes d'après le symbole ; aucun faux positif", () => {
    assert.deepEqual(aaveToken("aEthUSDC"), { kind: "supply", underlying: "USDC", coingeckoId: "usd-coin" });
    assert.equal(aaveToken("aArbWETH")?.underlying, "WETH");
    assert.equal(aaveToken("aUSDC")?.kind, "supply", "Aave v2");
    assert.equal(aaveToken("variableDebtBasUSDC")?.kind, "debt");
    for (const s of ["AAVE", "ARB", "ATOM", "aETH", "axlUSDC", "aBasicToken"]) assert.equal(aaveToken(s), null, s);
    assert.equal(aaveOfAsset(A)?.kind, "supply");
    assert.equal(aaveOfAsset(D)?.kind, "debt");
    assert.equal(rewardKind(A), "Intérêts");
  });
});

describe("Aave dans Orbit", () => {
  async function setup() {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("{}", { status: 404 })) as never, priceProviders: () => [], now: () => now });
    const w = await app.addWallet({ name: "MetaMask", network: "ethereum", address: "0x00000000000000000000000000000000000a0e01" });
    await app.repos.wallets.markSynced(w.id, "100");
    for (const [a, sym] of [[A, "aEthUSDC"], [D, "variableDebtEthUSDC"], ["usdc", "USDC"]] as const) await app.repos.assets.ensure(a, sym);
    // 1 000 USDC achetés 900 €, déposés sur Aave ; 300 USDC empruntés (dette créée dans la même transaction)
    await app.repos.transactions.insertMany([
      { id: "b", walletId: w.id, timestamp: ts("2026-10-01"), type: "BUY", asset: "usdc", quantity: "1000", fiatValue: "900", currency: "EUR", source: "manual", status: "OK" },
      { id: "s", walletId: w.id, timestamp: ts("2026-10-02"), type: "SWAP", asset: "usdc", quantity: "1000", counterAsset: A, counterQuantity: "1000", currency: "EUR", source: "sync:ethereum", txHash: "0xd1", status: "OK" },
      { id: "i1", walletId: w.id, timestamp: ts("2026-11-01"), type: "TRANSFER_IN", asset: "usdc", quantity: "300", fiatValue: "270", currency: "EUR", source: "sync:ethereum", txHash: "0xb0", notes: "Depuis 0xpool", status: "OK" },
      { id: "i2", walletId: w.id, timestamp: ts("2026-11-01"), type: "TRANSFER_IN", asset: D, quantity: "300", currency: "EUR", source: "sync:ethereum", txHash: "0xb0", status: "OK" },
    ] as never);
    // soldes on-chain : le dépôt a rapporté 12 USDC d'intérêts ; la dette a grossi de 3 USDC
    await app.repos.balances.replaceForWallet(w.id, aggregateBalances([
      { denom: "a", assetId: A, liquid: "1012", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "d", assetId: D, liquid: "303", staked: "0", unbonding: "0", pendingRewards: "0" },
      { denom: "u", assetId: "usdc", liquid: "300", staked: "0", unbonding: "0", pendingRewards: "0" },
    ]) as never);
    await app.repos.prices.save([A, D, "usdc"].map((a) => ({ asset_id: a, timestamp: new Date(now).toISOString(), price: "0.9", currency: "EUR", source: "mock" })) as never);
    (app as unknown as { changed(): void }).changed();
    return app;
  }

  test("dépôt valorisé comme USDC ; intérêts = revenu (pas une origine à justifier) ; dette déduite", async () => {
    const app = await setup();
    const d = await app.dashboard();
    const pos = (a: string) => d.report.positions.find((p) => p.asset === a);
    assert.equal(pos(A)?.quantity.toFixed(2), "1012.00", "dépôt + intérêts");
    assert.equal(pos(D), undefined, "la dette n'est pas un avoir");
    const interest = d.adjustments.filter((t) => t.asset === A);
    assert.equal(interest.length, 1);
    assert.equal(interest[0]!.type, "STAKING_REWARD");
    assert.equal(interest[0]!.quantity, "12");
    assert.match(interest[0]!.notes ?? "", /Intérêts Aave/);
    assert.ok(!d.adjustments.some((t) => (t.notes ?? "").includes("coût manquant") && (t.asset === A || t.asset === D)), "jamais « coût manquant » pour Aave");
    // emprunt : coût = sa valeur, hors « versé »
    const usdc = pos("usdc")!;
    assert.equal(usdc.quantity.toFixed(2), "300.00");
    assert.equal(usdc.costBasis.toFixed(2), "270.00", "coût de l'emprunt = sa valeur du jour");
    assert.equal(d.global.versed.toFixed(2), "900.00", "l'emprunt ne compte pas dans l'argent versé");
    // dette déduite : (1 012 + 300) × 0,9 − 303 × 0,9
    assert.equal(d.global.debt.toFixed(2), "272.70");
    assert.equal(d.global.value.toFixed(2), ((1012 + 300 - 303) * 0.9).toFixed(2));
    assert.equal(d.global.result.toFixed(2), ((1012 + 300 - 303) * 0.9 - 900).toFixed(2));
    const t = (await app.transactions()).find((x) => x.id === "i1")!;
    assert.match(t.notes ?? "", /emprunt Aave/);
  });
});
