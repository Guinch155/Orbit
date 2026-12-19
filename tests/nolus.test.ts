import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fromEtl, fromState, nolusAsset, readNolusLeases } from "../src/blockchain/cosmos/nolus";

// Exemples INVENTÉS, au format de l'indexeur Nolus (ETL) et du contrat de lease
const open = {
  contract: "nolus1leaseouvert", protocol: "SOLANA-METIS-USDC", status: "open", position_type: "long", asset: "SOL",
  opened_at: "2027-03-01T10:00:00Z", open_tx_hash: "AAA",
  down_payment: { amount: "100.000000", ticker: "USDC", usd: "100.00000000" },
  loan: { amount: "400.000000", ticker: "USDC", usd: "400.00000000" },
  leased: { amount: "10.000000000", ticker: "SOL" },
  entry_price: "50", leverage_at_open: "5", repaid_usd: "0", loan_interest_paid_usd: "0", margin_interest_paid_usd: "0", liquidated_usd: "0",
  close: null, valuation: null, position_kind: "lease", history: [],
};
const closed = {
  ...open, contract: "nolus1leaseferme", status: "closed", asset: "CB_BTC", leased: { amount: "0.01000000", ticker: "CB_BTC" },
  down_payment: { amount: "2.000000000", ticker: "SOL", usd: "120.00000000" },
  history: [{ kind: "repay", at: "2027-03-05T10:00:00Z", tx_hash: "RRR", amount: { amount: "50.000000", ticker: "USDC" } }],
  close: { closed_at: "2027-03-10T10:00:00Z", close_type: "market-close", strategy: null, liquidation_cause: null, closing_tx_hash: "CCC", owner_tx_hash: "OOO", cost_basis_usd: "170.00000000", collected_usd: "160.50000000", realized_pnl_usd: "-9.50000000" },
};
const state = { data: { opened: {
  amount: { amount: "10000000000", ticker: "SOL" }, principal_due: { amount: "400000000", ticker: "USDC" },
  due_interest: { amount: "1500000", ticker: "USDC" }, overdue_interest: { amount: "0", ticker: "USDC" }, due_margin: { amount: "500000", ticker: "USDC" }, overdue_margin: { amount: "0", ticker: "USDC" },
} } };

describe("Nolus : leases", () => {
  test("tickers → tokens d'Orbit", () => {
    assert.equal(nolusAsset("SOL"), "sol"); assert.equal(nolusAsset("USDC_NOBLE"), "usdc"); assert.equal(nolusAsset("CB_BTC"), "cbbtc"); assert.equal(nolusAsset("ST_ATOM"), "statom");
  });
  test("position fermée : apport (en SOL), remboursement, résultat réalisé", () => {
    const l = fromEtl(closed as never);
    assert.equal(l.status, "closed"); assert.equal(l.asset, "cbbtc");
    assert.deepEqual(l.downPayment, { asset: "sol", quantity: "2.000000000", usd: "120.00000000" });
    assert.equal(l.repays.length, 1); assert.equal(l.repays[0]!.asset, "usdc");
    assert.equal(l.close!.pnlUsd, "-9.50000000"); assert.equal(l.close!.liquidation, false);
  });
  test("lease ouvert : quantité et dette exactes lues sur le contrat (capital + intérêts dus)", () => {
    const l = fromEtl(open as never);
    const live = fromState(l, state)!;
    assert.equal(live.quantity, "10"); assert.equal(live.debtAsset, "usdc");
    assert.equal(live.debt, "402", "400 de capital + 1,5 + 0,5 d'intérêts"); assert.equal(live.interestDue, "2");
  });
  test("lecture complète : l'ETL puis le contrat ; repli sans contrat", async () => {
    const fetchFn = async (u: string) => {
      if (u.includes("/wallets/")) return new Response(JSON.stringify([open, closed]));
      if (u.includes("nolus1leaseouvert") && u.includes("lcd.ok")) return new Response(JSON.stringify(state));
      return new Response("", { status: 503 });
    };
    const ok = await readNolusLeases(fetchFn as never, "nolus1adresse", ["https://lcd.ko", "https://lcd.ok"]);
    assert.equal(ok.length, 2); assert.equal(ok[0]!.live!.debt, "402");
    const ko = await readNolusLeases(fetchFn as never, "nolus1adresse", ["https://lcd.ko"]);
    assert.equal(ko[0]!.live!.debt, "400", "sans le contrat : emprunt − remboursements");
  });
});

import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { tx } from "./helpers";
import { convertPrefix } from "../src/blockchain/cosmos/bech32";

describe("Nolus dans Orbit : liens, coûts, dette", () => {
  const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) { if (i === "usd-coin") m.set(i, { price: Dec.from("0.9"), change24h: null, marketCap: null }); if (i === "solana") m.set(i, { price: Dec.from("60"), change24h: null, marketCap: null }); } return m; }, async range() { return []; } } as unknown as PriceProvider;
  test("lease fermé relié (apport, retour au bon coût) ; lease ouvert = SOL acheté − dette", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });
    const w = await app.addWallet({ name: "Nolus", network: "nolus", address: convertPrefix("cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu", "nolus")! });
    const leases = [fromEtl(closed as never), { ...fromEtl(open as never), live: fromState(fromEtl(open as never), state) }];
    await app.saveNolusLeases(w.id, leases);
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "usdc", "500", { walletId: w.id, fiatValue: "450", timestamp: "2027-02-01T10:00:00.000Z" }), source: "manual", externalId: "achat" },
      { ...tx("TRANSFER_OUT", "usdc", "100", { walletId: w.id, timestamp: "2027-03-01T10:00:00.000Z", fiatValue: "90" }), source: "sync:nolus", externalId: "o", txHash: "AAA" },
      { ...tx("TRANSFER_IN", "usdc", "160.5", { walletId: w.id, timestamp: "2027-03-10T10:00:01.000Z", fiatValue: "144.45", notes: "[coût manquant] Reçu de l'extérieur" }), source: "sync:nolus", externalId: "c", txHash: "CCC" },
    ] as never);
    await app.repos.balances.replaceForWallet(w.id, [
      { asset_id: "usdc", liquid: "560.5", staked: "0", unbonding: "0", pending_rewards: "0" },
      { asset_id: "nlease-sol", liquid: "10", staked: "0", unbonding: "0", pending_rewards: "0" },
      { asset_id: "ndebt-usdc", liquid: "402", staked: "0", unbonding: "0", pending_rewards: "0" },
    ]);
    await app.repos.wallets.markSynced(w.id, "1");
    (app as unknown as { changed(): void }).changed();
    const shown = await app.transactions();
    const o = shown.find((t) => t.txHash === "AAA")!, c = shown.find((t) => t.txHash === "CCC")!;
    assert.match(o.notes ?? "", /Lease Nolus ouvert \(SOL ×5\) : apport/);
    assert.match(c.notes ?? "", /Lease Nolus fermé .* ce qui t'est revenu/);
    assert.ok(!(c.notes ?? "").includes("coût manquant"));
    assert.equal(Number(c.costBasisOverride).toFixed(2), (144.45 * 170 / 160.5).toFixed(2), "coût = ce qui avait été mis (170 $), au prorata de la valeur reçue");
    assert.equal((await app.missingCost()).has("usdc"), false);
    const d = await app.dashboard();
    const debt = d.global.debts.find((x) => x.asset === "ndebt-usdc");
    assert.ok(debt, "dette du lease déduite");
    assert.equal(debt!.quantity.toString(), "402");
    const lease = d.report.positions.find((p) => p.asset === "nlease-sol");
    assert.ok(lease, "SOL du lease dans les avoirs");
    assert.equal(lease!.quantity.toString(), "10");
  });
});

describe("Nolus : lease fermé dans la valeur au fil du temps (case 212, courbe)", () => {
  test("entrée à l'ouverture (apport + emprunt au cours de l'USDC du jour), sortie à la fermeture", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Nolus", network: "nolus", address: convertPrefix("cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu", "nolus")! });
    await app.repos.prices.save([{ asset_id: "usdc", currency: "EUR", timestamp: "2027-03-01T00:00:00.000Z", price: "0.9", source: "t" }] as never);
    await app.saveNolusLeases(w.id, [fromEtl({ ...closed, asset: "SOL", leased: { amount: "4.000000000", ticker: "SOL" }, down_payment: { amount: "100", ticker: "USDC", usd: "100" }, loan: { amount: "400", ticker: "USDC", usd: "400" } } as never)]);
    const e = await app.closedLeaseEntries();
    assert.deepEqual(e.map((t) => `${t.timestamp.slice(0, 10)} ${t.type} ${t.asset} ${t.quantity}`), ["2027-03-01 TRANSFER_IN nlease-sol 4.000000000", "2027-03-10 WITHDRAWAL nlease-sol 4.000000000"]);
    assert.equal(Number(e[0]!.costBasisOverride).toFixed(2), "450.00", "(100 + 400) $ × 0,90");
  });
});
