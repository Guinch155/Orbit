import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp, looksLikeSecret } from "../src/services/app";
import { bech32Encode, convertPrefix } from "../src/blockchain/cosmos/bech32";
import { Dec, type PriceProvider } from "../src/core/index";
import { parseCsv, findHeaderRow, suggestMapping } from "../src/services/import/importer";
import { eqDec } from "./helpers";

const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 1));
const ME_OSMO = convertPrefix(ME, "osmo")!;
const NOW = Date.parse("2026-10-04T12:00:00Z");

const provider: PriceProvider = {
  id: "fake",
  async current(ids) {
    const m = new Map();
    const p: Record<string, string> = { cosmos: "3.82", osmosis: "0.42", bitcoin: "60000" };
    for (const id of ids) if (p[id]) m.set(id, { price: Dec.from(p[id]!), change24h: Dec.from("2.1"), marketCap: null });
    return m;
  },
  async range(id, _c, from, to) {
    const out = [];
    for (let t = from - (from % 3600000); t <= to; t += 3600000) out.push({ ms: t, price: Dec.from(id === "cosmos" ? "4" : "1") });
    return out;
  },
};

const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
const rewardTx = (h: number, day: number) => ({
  height: String(h),
  txhash: `R${h}`,
  code: 0,
  timestamp: new Date(NOW - day * 86400000).toISOString(),
  tx: { body: { messages: [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }] } },
  events: [ev("coin_received", { receiver: ME, amount: "10000000uatom" }), ev("withdraw_rewards", { amount: "10000000uatom", delegator: ME })],
});
const ibcToOsmo = {
  height: "500",
  txhash: "IBC1",
  code: 0,
  timestamp: new Date(NOW - 2 * 86400000).toISOString(),
  tx: { body: { messages: [{ "@type": "/ibc.applications.transfer.v1.MsgTransfer", sender: ME, receiver: ME_OSMO }] } },
  events: [ev("coin_spent", { spender: ME, amount: "100000000uatom" })],
};

const fetchFn = async (url: string) => {
  const u = new URL(url);
  const j = (o: unknown) => new Response(JSON.stringify(o));
  if (u.pathname.endsWith("/txs")) {
    const q = u.searchParams.get("query") ?? "";
    return j({ tx_responses: q.includes("message.sender") && q.includes(ME) ? [ibcToOsmo, rewardTx(400, 3), rewardTx(300, 4)] : [] });
  }
  if (u.pathname.includes("balances")) return j({ balances: [{ denom: "uatom", amount: "3920000000" }] });
  if (u.pathname.includes("delegations/")) return j({ delegation_responses: [] });
  if (u.pathname.includes("unbonding")) return j({ unbonding_responses: [] });
  if (u.pathname.includes("rewards")) return j({ total: [] });
  return new Response("nf", { status: 404 });
};

function makeApp() {
  return new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, now: () => NOW, priceProviders: () => [provider] });
}

describe("Sécurité", () => {
  test("refuse seed phrases et clés privées", async () => {
    const seed = "abandon ".repeat(23) + "art";
    assert.ok(looksLikeSecret(seed));
    assert.ok(looksLikeSecret("0x" + "ab".repeat(32)));
    assert.ok(!looksLikeSecret(ME));
    const app = makeApp();
    await assert.rejects(app.addWallet({ name: "x", network: "cosmoshub", address: seed }), /phrase secrète/);
    await assert.rejects(app.addWallet({ name: "x", network: "cosmoshub", address: "cosmos1nope" }), /invalide/);
  });
});

describe("Application de bout en bout", () => {
  test("import Excel + sync Cosmos + prix → tableau de bord cohérent", async () => {
    const app = makeApp();
    // scénario historique : tout ce que l'historique attribue est compté (option « adresses uniquement » désactivée)
    await app.setSetting("scope_addresses", "0");
    const hub = await app.addWallet({ name: "Main Cosmos", network: "cosmoshub", address: ME });
    const osmo = await app.addWallet({ name: "Osmosis", network: "osmosis", address: ME_OSMO });

    // 1) Historique perso importé depuis Excel/CSV
    const grid = parseCsv("Date;Token;Nombre de tokens;Montant investi\n01/02/2026;ATOM;4000;20 000\n");
    const header = findHeaderRow(grid);
    const r = await app.commitImport("perso.csv", grid, suggestMapping(grid[header]!).mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: hub.id }, header);
    assert.equal(r.inserted, 1);

    // 2) Synchronisation du wallet Cosmos
    const s = await app.syncWallet(hub.id);
    await app.idle();
    assert.equal(s.inserted, 3);
    assert.equal(s.unpriced, 0);
    const again = await app.syncWallet(hub.id);
    assert.equal(again.inserted, 0, "re-sync idempotente");

    // 3) Tableau de bord
    const d = await app.dashboard();
    const atom = d.report.positions.find((p) => p.asset === "atom")!;
    eqDec(atom.quantity, 4020);
    eqDec(atom.costBasis, 20000);
    eqDec(d.report.summary.capitalIn, 20000);
    eqDec(d.report.summary.staking.totalQuantity, 20);
    eqDec(d.report.summary.staking.totalValueAtReceipt, 80, "rewards valorisés au prix de réception (4 €)");
    eqDec(d.report.summary.currentValue, Dec.from(4020).mul("3.82").toString());
    // IBC Hub → Osmosis : transfert interne, réparti entre wallets
    const byW = Object.fromEntries(atom.byWallet.map((x) => [x.walletId, x.quantity.toString()]));
    assert.deepEqual(byW, { [hub.id]: "3920", [osmo.id]: "100" });

    // 4) Réconciliation avec le solde on-chain : aucun écart
    assert.deepEqual(await app.reconciliation(d.report), []);

    // 5) Historique et exports
    const h = await app.history("1M", { fetchMissing: true });
    assert.ok(h.points.length >= 30);
    assert.ok(h.points[h.points.length - 1]!.value.isPos());
    const csv = await app.exportCsv();
    assert.match(csv, /STAKING_REWARD,atom,10,4,40,0,0,40/);
    const json = JSON.parse(await app.exportJson());
    assert.equal(json.transactions.length, 4);
  });

  test("annulation d'un import : réversible, rien n'est détruit", async () => {
    const app = makeApp();
    const grid = parseCsv("Date,Token,Quantité,Prix\n2026-01-01,BTC,0.1,60000\n2026-01-02,BTC,0.1,61000\n");
    const res = await app.commitImport("a.csv", grid, suggestMapping(grid[0]!).mapping, { currency: "EUR", defaultType: "BUY", defaultWalletId: null }, 0);
    assert.equal((await app.transactions()).length, 2);
    assert.equal(await app.undoImport(res.batchId), 2);
    assert.equal((await app.transactions()).length, 0);
  });

  test("correction manuelle d'une transaction à vérifier", async () => {
    const app = makeApp();
    const t = await app.addTransaction({ walletId: null, timestamp: "2026-05-01T00:00:00.000Z", type: "TRANSFER_IN", asset: "atom", quantity: "50", currency: "EUR", status: "NEEDS_REVIEW", reviewReason: "Origine inconnue" });
    assert.equal((await app.dashboard()).needsReview, 1);
    await app.updateTransaction({ ...t, type: "BUY", fiatValue: "250", status: "OK", reviewReason: null });
    const d = await app.dashboard();
    assert.equal(d.needsReview, 0);
    eqDec(d.report.summary.capitalIn, 250);
  });
});

describe("Tokens inconnus et spam", () => {
  test("réparation d'un token « UNKNOWN:FACTORY », détection spam, masquage", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("nf", { status: 404 }), now: () => NOW, priceProviders: () => [provider] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "10", fiatValue: "40", currency: "EUR" });
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-02T00:00:00.000Z", type: "TRANSFER_IN", asset: "unknown:factory/cosmos1s8qx0zvz8yd6e4x0mqmqf7fr9vvfn6226hkvrq/ustars", quantity: "1271968", currency: "EUR", status: "NEEDS_REVIEW", reviewReason: "Dénomination inconnue factory/…/ustars" });

    assert.equal(await app.repairUnknownAssets(), 1);
    const t = (await app.transactions()).find((x) => x.type === "TRANSFER_IN")!;
    assert.deepEqual([t.asset, t.quantity], ["tf:ustars:6hkvrq", "1.271968"]);
    assert.equal((await app.repos.assets.all()).find((a) => a.id === t.asset)!.symbol, "USTARS");

    const d = await app.dashboard();
    assert.deepEqual(await app.suspectedSpam(d.report), ["tf:ustars:6hkvrq"]);
    assert.equal(d.needsReview, 1);

    await app.setAssetsHidden(["tf:ustars:6hkvrq"], true);
    const d2 = await app.dashboard();
    assert.equal(d2.needsReview, 0, "plus rien à vérifier");
    assert.ok(!d2.report.positions.some((p) => p.asset === "tf:ustars:6hkvrq"), "exclu des calculs");
    assert.ok(d2.report.positions.some((p) => p.asset === "atom"));
    assert.equal((await app.transactions()).length, 2, "rien n'est supprimé");

    // Une part de vault n'est jamais classée spam automatiquement
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-03T00:00:00.000Z", type: "TRANSFER_IN", asset: "tf:inflow_usdc_l3_ushare:etf09u", quantity: "174.917", currency: "EUR", status: "NEEDS_REVIEW" });
    assert.deepEqual(await app.suspectedSpam((await app.dashboard()).report), []);
  });
});
