import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";

const PRICES: Record<string, string> = { "theta-token": "1", bittensor: "300", cosmos: "5" };
const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (PRICES[i]) m.set(i, { price: Dec.from(PRICES[i]!), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;
const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });

describe("Opérations sur un compte, wallet TAO, doublons avec un import", () => {
  test("OKX : THETA reçus, échange THETA → TAO, puis achat de TAO en euros — tout en « j'ai donné / j'ai reçu »", async () => {
    const app = mk();
    const theta = await app.addWallet({ name: "Theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a" });
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    await app.setExchangeActive(okx.id, true);
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "theta", "1000", { walletId: theta.id, fiatValue: "1500", timestamp: "2024-01-01T10:00:00.000Z" }), source: "manual", externalId: "t0" },
      { ...tx("INTERNAL_TRANSFER", "theta", "1000", { walletId: theta.id, counterWalletId: okx.id, timestamp: "2026-11-08T10:00:00.000Z" }), source: "manual", externalId: "t1" },
    ]);
    await app.repos.balances.replaceForWallet(theta.id, []); await app.repos.wallets.markSynced(theta.id, "1");
    await app.addAccountOperation({ walletId: okx.id, timestamp: "2026-11-09T10:00:00.000Z", given: { quantity: "600", asset: "THETA" }, received: { quantity: "2", asset: "TAO" } });
    await app.addAccountOperation({ walletId: okx.id, timestamp: "2026-11-09T11:00:00.000Z", given: { quantity: "200", asset: "€" }, received: { quantity: "0,65", asset: "tao" } });
    await app.ensurePriceIds();
    const d = await app.dashboard();
    const tao = d.report.positions.find((p) => p.asset === "tao")!;
    assert.equal(tao.quantity.toFixed(2), "2.65");
    assert.equal(tao.costBasis.toFixed(2), "1100.00", "600 THETA à 1,50 € (report du coût) + 200 €");
    assert.equal(d.report.positions.find((p) => p.asset === "theta")!.quantity.toFixed(0), "400");
    assert.equal(d.global.versed.toFixed(2), "1700.00", "1 500 € + 200 €");
    assert.equal(d.global.value.toFixed(2), "1195.00", "400 THETA × 1 € + 2,65 TAO × 300 €");
    await assert.rejects(app.addAccountOperation({ walletId: okx.id, timestamp: "2026-11-09T12:00:00.000Z", given: { quantity: "0", asset: "THETA" }, received: { quantity: "1", asset: "TAO" } }));
  });

  test("wallet TAO : adresse validée ; jamais lu : compte calculé et actif", async () => {
    const app = mk();
    await assert.rejects(app.addWallet({ name: "TAO", network: "bittensor", address: "0x123" }), /Bittensor/);
    const w = await app.addWallet({ name: "Wallet TAO", network: "bittensor", address: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" });
    await app.addAccountOperation({ walletId: w.id, timestamp: "2026-11-09T10:00:00.000Z", given: { quantity: "300", asset: "EUR" }, received: { quantity: "1", asset: "TAO" } });
    await app.ensurePriceIds();
    const acc = (await app.exchangeAccounts()).find((a) => a.id === w.id)!;
    assert.equal(acc.active, true);
    assert.equal(acc.rows[0]!.quantity.toFixed(0), "1");
    assert.equal((await app.dashboard()).global.value.toFixed(2), "300.00");
    // serveurs en panne : échec dit, saisies toujours comptées
    await assert.rejects(app.syncWallet(w.id), /Bittensor/);
    assert.equal((await app.dashboard()).global.value.toFixed(2), "300.00");
  });

  test("saisie manuelle puis import de la même opération : aucun doublon", async () => {
    const app = mk();
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    await app.setExchangeActive(okx.id, true);
    await app.addAccountOperation({ walletId: okx.id, timestamp: "2026-11-09T10:00:00.000Z", given: { quantity: "200", asset: "EUR" }, received: { quantity: "40", asset: "ATOM" } });
    // plus tard : le relevé importé contient le même achat (heure et quantité légèrement différentes)
    await app.repos.transactions.insertMany([{ ...tx("BUY", "atom", "39.9", { walletId: okx.id, fiatValue: "200", timestamp: "2026-11-09T14:30:00.000Z" }), source: "import:okx", externalId: "okx-1" }]);
    (app as unknown as { changed(): void }).changed();
    await app.rebuildReconciliation();
    const buys = (await app.activeTransactions()).filter((t) => t.type === "BUY");
    assert.equal(buys.length, 1, "la saisie s'efface au profit de l'import");
    assert.equal(buys[0]!.source, "import:okx");
    assert.equal((await app.dashboard()).global.versed.toFixed(2), "200.00", "200 € comptés une seule fois");
  });

  test("transfert saisi depuis un wallet vers le compte : les tokens restent à moi ; modifiable et supprimable", async () => {
    const app = mk();
    const theta = await app.addWallet({ name: "Theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a" });
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    await app.setExchangeActive(okx.id, true);
    await app.repos.transactions.insertMany([{ ...tx("BUY", "theta", "1000", { walletId: theta.id, fiatValue: "1500", timestamp: "2024-01-01T10:00:00.000Z" }), source: "manual", externalId: "t0" }]);
    await app.repos.balances.replaceForWallet(theta.id, []); await app.repos.wallets.markSynced(theta.id, "1");
    await app.addAccountTransfer({ accountId: okx.id, otherWalletId: theta.id, direction: "in", quantity: "1000", asset: "THETA", timestamp: "2026-11-08T10:00:00.000Z" });
    await app.ensurePriceIds();
    let d = await app.dashboard();
    assert.equal(d.global.value.toFixed(2), "1000.00", "1 000 THETA sur OKX × 1 €");
    assert.equal(d.report.positions.find((p) => p.asset === "theta")!.costBasis.toFixed(2), "1500.00");
    const ops = await app.manualOperations(okx.id);
    assert.equal(ops.length, 1);
    await app.updateTransaction({ ...ops[0]!, quantity: "990" });
    assert.equal((await app.exchangeAccounts()).find((a) => a.id === okx.id)!.rows[0]!.quantity.toFixed(0), "990", "modifié");
    await app.deleteTransaction(ops[0]!.id);
    assert.equal((await app.manualOperations(okx.id)).length, 0, "supprimé");
    await assert.rejects(app.addAccountTransfer({ accountId: okx.id, otherWalletId: okx.id, direction: "in", quantity: "1", asset: "atom", timestamp: "2026-11-08T10:00:00.000Z" }));
  });
  test("réception venue de MON compte OKX (retrait) : transfert interne, prix de revient de l'achat OKX, retraits suivants reconnus", async () => {
    const app = mk();
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    await app.setExchangeActive(okx.id, true);
    const HOT = "cosmos1lpl6l5ckgau9d8ztl46hmkxgyua8fxt7w526al";
    await app.addAccountOperation({ walletId: okx.id, timestamp: "2026-11-24T10:00:00.000Z", given: { quantity: "800", asset: "€" }, received: { quantity: "141.718091", asset: "ATOM" } });
    await app.repos.transactions.insertMany([
      { ...tx("TRANSFER_IN", "atom", "10", { walletId: hub.id, timestamp: "2026-11-24T19:40:00.000Z", notes: `Depuis ${HOT}` }), source: "sync:cosmoshub", externalId: "r1", txHash: "6F0C62" },
      { ...tx("TRANSFER_IN", "atom", "131.718091", { walletId: hub.id, timestamp: "2026-11-24T19:50:00.000Z", notes: `Depuis ${HOT}` }), source: "sync:cosmoshub", externalId: "r2", txHash: "5380A8" },
    ]);
    await app.repos.balances.replaceForWallet(hub.id, [{ wallet_id: hub.id, asset_id: "atom", liquid: "141.718091", staked: "0", unbonding: "0", pending_rewards: "0" } as never]);
    await app.repos.wallets.markSynced(hub.id, "34032472");
    const first = (await app.repos.transactions.all()).find((t) => t.externalId === "r1")!;
    await app.markReceivedFromOwnAccount(first.id, okx.id, true);
    const all = await app.repos.transactions.all();
    const moved = all.filter((t) => t.externalId === "r1" || t.externalId === "r2");
    assert.deepEqual(moved.map((t) => t.type), ["INTERNAL_TRANSFER", "INTERNAL_TRANSFER"], "les deux retraits (le 2e par l'adresse mémorisée)");
    assert.ok(moved.every((t) => t.walletId === okx.id && t.counterWalletId === hub.id));
    await app.ensurePriceIds();
    const d = await app.dashboard();
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    assert.equal(atom.quantity.toFixed(6), "141.718091");
    assert.equal(atom.costBasis.toFixed(2), "800.00", "prix de revient = achat sur OKX, pas un nouvel achat");
    await app.unmarkReceivedFromOwnAccount(first.id, true);
    assert.equal((await app.repos.transactions.all()).filter((t) => (t.externalId === "r1" || t.externalId === "r2") && t.type === "TRANSFER_IN").length, 2, "annulation : redeviennent des réceptions");
  });
  test("wallet archivé à l'historique incomplet : aligné sur son dernier solde lu, plus de quantité négative", async () => {
    const app = mk();
    const hub = await app.addWallet({ name: "Principal", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    const old = await app.addWallet({ name: "Ancien", network: "cosmoshub", address: "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz" });
    await app.repos.transactions.insertMany([
      { ...tx("TRANSFER_OUT", "atom", "221.91", { walletId: old.id, timestamp: "2023-05-01T10:00:00.000Z", notes: "Vers cosmos1zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz" }), source: "sync:cosmoshub", externalId: "o1" },
      { ...tx("BUY", "atom", "100", { walletId: hub.id, fiatValue: "1000", timestamp: "2023-01-01T10:00:00.000Z" }), source: "manual", externalId: "h1" },
    ]);
    await app.repos.balances.replaceForWallet(old.id, [{ wallet_id: old.id, asset_id: "atom", liquid: "0.000005", staked: "0", unbonding: "0", pending_rewards: "0" } as never]);
    await app.repos.balances.replaceForWallet(hub.id, [{ wallet_id: hub.id, asset_id: "atom", liquid: "100", staked: "0", unbonding: "0", pending_rewards: "0" } as never]);
    await app.repos.wallets.markSynced(old.id, "1"); await app.repos.wallets.markSynced(hub.id, "1");
    await app.archiveWallet(old.id);
    await app.ensurePriceIds();
    const d = await app.dashboard();
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    const inOld = atom.byWallet.find((b) => b.walletId === old.id)?.quantity;
    assert.ok(!inOld || !inOld.isNeg(), `pas de négatif sur le wallet archivé (${inOld})`);
    assert.equal(atom.quantity.toFixed(2), "100.00", "total juste : les 221,91 ATOM ne sont plus retranchés");
  });
});
