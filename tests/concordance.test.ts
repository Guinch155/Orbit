import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { explorerTxUrl, explorerAddressUrl, txNetwork } from "../src/services/explorers";
import { eqDec, tx } from "./helpers";

const prov: PriceProvider = {
  id: "p",
  async current(ids) {
    const m = new Map();
    const p: Record<string, string> = { cosmos: "1.56", "stride-staked-atom": "2.1" };
    for (const i of ids) if (p[i]) m.set(i, { price: Dec.from(p[i]!), change24h: null, marketCap: null });
    return m;
  },
  async range() { return []; },
};
const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [prov] });
const ADDR = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";

describe("Concordance entre les onglets", () => {
  test("le solde on-chain fait foi : dashboard = wallets, sans capital inventé", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
    await app.repos.wallets.markSynced(w.id, "1");
    await app.addTransaction({ walletId: w.id, timestamp: "2024-01-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "10000", fiatValue: "50000", currency: "EUR" });
    await app.repos.balances.replaceForWallet(w.id, [
      { asset_id: "atom", liquid: "0.11", staked: "10228.16", unbonding: "0", pending_rewards: "0" },
      { asset_id: "statom", liquid: "50", staked: "0", unbonding: "0", pending_rewards: "0" },
      { asset_id: "fake:atom:c569", liquid: "54000", staked: "0", unbonding: "0", pending_rewards: "0" },
    ]);
    const d = await app.dashboard();
    const S = d.report.summary;
    eqDec(S.currentValue, Dec.from("10228.27").mul("1.56").add(Dec.from(50).mul("2.1")).toString(), "faux ATOM exclus, stATOM inclus");
    eqDec(S.capitalIn, 50000, "les tokens en plus n'inventent pas de capital");
    eqDec(d.report.positions.find((p) => p.asset === "atom")!.costBasis, 50000);
    assert.equal(d.adjustments.length, 2);
    eqDec(S.currentValue.sub(S.netInvested), S.totalPnl.toString(), "identité comptable préservée");
  });

  test("moins on-chain que dans l'historique : sortie au coût, sans P&L inventé", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
    await app.repos.wallets.markSynced(w.id, "1");
    await app.addTransaction({ walletId: w.id, timestamp: "2024-01-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "500", currency: "EUR" });
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "atom", liquid: "60", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    const S = (await app.dashboard()).report.summary;
    eqDec((await app.dashboard()).report.positions.find((p) => p.asset === "atom")!.quantity, 60);
    eqDec(S.realizedPnl, 0);
  });

  test("option désactivable : on revient à l'historique seul", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
    await app.repos.wallets.markSynced(w.id, "1");
    await app.addTransaction({ walletId: w.id, timestamp: "2024-01-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "500", currency: "EUR" });
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "atom", liquid: "150", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.setSetting("onchain_truth", "0");
    eqDec((await app.dashboard()).report.positions.find((p) => p.asset === "atom")!.quantity, 100);
  });
});

describe("Plus rien « à vérifier »", () => {
  test("classement automatique, raison conservée dans la note", async () => {
    const app = mk();
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "atom", "5", { status: "NEEDS_REVIEW", reviewReason: "Réception depuis cosmos1xyz : achat, airdrop ?", walletId: null }), source: "sync:cosmoshub", externalId: "X" }]);
    assert.equal(await app.needsReviewCount(), 1);
    assert.equal(await app.autoClassify(), 1);
    assert.equal(await app.needsReviewCount(), 0);
    assert.match((await app.transactions())[0]!.notes!, /Classé automatiquement \(Réception depuis cosmos1xyz/);
  });
});

describe("Liens explorateurs", () => {
  test("Mintscan, mempool.space, Etherscan", () => {
    assert.equal(explorerTxUrl("cosmoshub", "ABC"), "https://www.mintscan.io/cosmos/tx/ABC");
    assert.equal(explorerTxUrl("osmosis", "ABC"), "https://www.mintscan.io/osmosis/tx/ABC");
    assert.equal(explorerTxUrl("bitcoin", "ff"), "https://mempool.space/tx/ff");
    assert.equal(explorerAddressUrl("ethereum", "0x1"), "https://etherscan.io/address/0x1");
    assert.equal(txNetwork("sync:celestia"), "celestia");
    assert.equal(explorerTxUrl("manual", "x"), null);
  });
});
