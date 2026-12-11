import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp, vaultDepositSymbol } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const SHARE = "tf:ivusdc", USDC = "erc20:0xa00c59aa0000000000000000000000000000beef";

describe("Performance d'un vault", () => {
  test("déposé, valeur actuelle et gagné, comme l'affiche le vault ; parts sans dépôt connu exclues", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.transactions.insertMany([
      // rewards ATOM → USDC, puis USDC → parts du vault (deux fois)
      { ...tx("STAKING_REWARD", "atom", "80", { walletId: hub.id, timestamp: "2026-09-01T10:00:00.000Z" }), source: "sync:cosmoshub", externalId: "r", txHash: "R" },
      { ...tx("SWAP", "atom", "75", { walletId: hub.id, counterAsset: USDC, counterQuantity: "100", timestamp: "2026-10-01T10:00:00.000Z" }), source: "sync:cosmoshub", externalId: "s1", txHash: "S1" },
      { ...tx("SWAP", USDC, "100", { walletId: hub.id, counterAsset: SHARE, counterQuantity: "98", timestamp: "2026-10-01T10:05:00.000Z" }), source: "sync:cosmoshub", externalId: "d1", txHash: "D1" },
      { ...tx("SWAP", "atom", "5", { walletId: hub.id, counterAsset: USDC, counterQuantity: "9.1785", timestamp: "2026-11-11T10:00:00.000Z" }), source: "sync:cosmoshub", externalId: "s2", txHash: "S2" },
      { ...tx("SWAP", USDC, "9.1785", { walletId: hub.id, counterAsset: SHARE, counterQuantity: "8.8945", timestamp: "2026-11-11T10:05:00.000Z" }), source: "sync:cosmoshub", externalId: "d2", txHash: "D2" },
    ]);
    await app.repos.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Frontier", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: new Date().toISOString() }));
    (app as unknown as { changed(): void }).changed();
    const v = (await app.vaultPerformance(SHARE))!;
    assert.equal(v.knownShares.toFixed(4), "106.8945");
    assert.equal(v.deposited.toFixed(4), "109.1785", "déposé : 100 + 9,1785");
    assert.equal(v.underlyingNow.toFixed(2), "109.95", "106,8945 parts × 1,0286");
    assert.equal(v.earned.toFixed(2), "0.77", "gagné = valeur − déposé");
    assert.equal(v.depositSymbol, "USDC", "nom lisible repris de la part");
    // le coût suit la chaîne : rewards (0 €) → USDC → parts
    const share = (await app.dashboard()).report.positions.find((p) => p.asset === SHARE)!;
    assert.equal(share.costBasis.toFixed(2), "0.00", "parts payées avec des rewards : coût 0 €");
    assert.equal(await app.vaultPerformance("atom"), null, "pas un vault");
  });
  test("nom du token déposé", () => {
    assert.equal(vaultDepositSymbol("ERC20:0XA00C59AA", "ivUSDC"), "USDC");
    assert.equal(vaultDepositSymbol("ATOM", "ivATOM"), "ATOM");
    assert.equal(vaultDepositSymbol("ibc/27394FB092D2ECCD", "mystery"), "ibc/27394FB092D2ECCD");
  });

  test("nom du vault : neutre et juste par défaut, puis celui choisi parmi les appellations Hydro", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
    // le contrat s'intitule « Inflow ATOM Vault »… mais on y dépose de l'USDC
    await app.repos.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Inflow ATOM Vault", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: new Date().toISOString() }));
    (app as unknown as { changed(): void }).changed();
    assert.equal((await app.vaultInfo(SHARE))!.label, "Hydro · USDC", "plus de libellé contradictoire");
    const n = await app.vaultNaming(SHARE);
    assert.deepEqual(n.choices, ["Hydro · Steady (Risk 1)", "Hydro · Balanced (Risk 2)", "Hydro · Frontier (Risk 3)"]);
    assert.equal(n.custom, false);
    await app.setVaultName(SHARE, "Hydro · Frontier (Risk 3)");
    assert.equal((await app.vaultInfo(SHARE))!.label, "Hydro · Frontier (Risk 3)");
    assert.equal((await app.vaultNaming(SHARE)).custom, true);
    await app.setVaultName(SHARE, "");
    assert.equal((await app.vaultInfo(SHARE))!.label, "Hydro · USDC", "retour au nom par défaut");
  });
});
