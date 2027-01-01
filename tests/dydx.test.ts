import { FISCAL } from "./helpers/fiscal";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readDydx } from "../src/blockchain/cosmos/dydx-indexer";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx, eqDec } from "./helpers";
import { Dec } from "../src/core/index";

const ME = "dydx1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vuzrruxy";
const OTHER = "dydx1kffvmypcr6nwnecgmxewmx2e7qferajfxm802g";
const indexer = async (url: string) => {
  const u = new URL(url);
  const j = (o: unknown) => new Response(JSON.stringify(o));
  if (u.pathname === `/v4/addresses/${ME}`) return j({ subaccounts: [{ subaccountNumber: 0, equity: "0.42" }] });
  if (u.pathname === "/v4/historical-pnl") return j({ historicalPnl: [
    { totalPnl: "-6711.48", createdAt: "2025-03-07T01:00:00.000Z" },
    { totalPnl: "-4000", createdAt: "2025-02-03T02:00:00.000Z" },
    { totalPnl: "-3950", createdAt: "2025-02-03T01:00:00.000Z" }, // même jour : seul le dernier point compte
    { totalPnl: "-1000", createdAt: "2025-01-10T00:00:00.000Z" },
  ] });
  if (u.pathname === "/v4/transfers") return j({ transfers: [
    { id: "d1", type: "DEPOSIT", size: "7000", symbol: "USDC", createdAt: "2024-12-28T10:00:00.000Z", sender: { address: ME }, recipient: { address: ME } },
    { id: "t1", type: "TRANSFER_OUT", size: "288.10", symbol: "USDC", createdAt: "2025-03-08T10:00:00.000Z", sender: { address: ME }, recipient: { address: OTHER }, transactionHash: "ABC" },
  ] });
  return new Response("", { status: 404 });
};

describe("dYdX : comptes de trading", () => {
  test("résultat cumulé → pertes quotidiennes ; dépôt interne ignoré ; envoi vers une autre adresse", async () => {
    const r = await readDydx(indexer as never, ME, "w", "EUR");
    const pnl = r.transactions.filter((t) => t.source === "dydx:pnl");
    assert.deepEqual(pnl.map((t) => [t.type, t.quantity, t.timestamp.slice(0, 10)]), [
      ["SELL", "1000", "2025-01-10"], ["SELL", "3000", "2025-02-03"], ["SELL", "2711.48", "2025-03-07"],
    ]);
    eqDec(r.totalPnl, "-6711.48");
    const out = r.transactions.filter((t) => t.source === "dydx:transfer");
    assert.equal(out.length, 1, "le dépôt vers son propre sous-compte n'est pas un envoi");
    assert.match(out[0]!.notes!, new RegExp(OTHER));
    assert.deepEqual(r.balances.map((b) => [b.assetId, b.liquid]), [["usdc", "0.42"]]);
  });

  test("dans l'app : perte réellement encaissée, hors annexe 2086, visible comme produits dérivés", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const w = await app.addWallet({ name: "dYdX", network: "dydx", address: ME });
    const r = await readDydx(indexer as never, ME, w.id, "EUR");
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "usdc", 7000, { walletId: w.id, fiatValue: "6500", timestamp: "2024-12-27T00:00:00.000Z" }), source: "manual" },
      ...r.transactions,
    ]);
    (app as unknown as { changed(): void }).changed();
    const d = await app.dashboard();
    eqDec(d.report.summary.realizedPnl.round(2), Dec.from("-6711.48").mul(6500).div(7000).round(2).toString(), "perte en € au coût des USDC");
    if (!FISCAL) return;
    const tax2025 = await app.taxReport(2025);
    assert.equal(tax2025.lines.length, 0, "pas une vente de crypto (2086)");
    eqDec(tax2025.derivatives.net, "-6711.48");
  });
});

describe("dYdX : indexer géobloqué ou en panne", () => {
  test("la synchro de la chaîne avance (plus de relecture complète à chaque fois) ; USDC du compte lus sur la chaîne", async () => {
    const urls: string[] = [];
    const j = (o: unknown) => new Response(JSON.stringify(o));
    const fetchFn = async (url: string) => {
      urls.push(url);
      const u = new URL(url);
      if (u.host === "indexer.dydx.trade") return new Response(JSON.stringify({ errors: [{ code: "GEOBLOCKED" }] }), { status: 403 });
      if (u.pathname.includes("/blocks/latest")) return j({ block: { header: { height: "1000" } } });
      if (u.pathname.startsWith("/cosmos/bank/v1beta1/balances/")) return j({ balances: [] });
      if (u.pathname === `/dydxprotocol/subaccounts/subaccount/${ME}/0`) return j({ subaccount: { asset_positions: [{ asset_id: 0, quantums: "125500000" }] } });
      if (u.pathname.startsWith("/cosmos/tx/v1beta1/txs")) return j({ tx_responses: [] });
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "dYdX", network: "dydx", address: ME });
    const r1 = await app.syncWallet(w.id);
    assert.equal(r1.historyError, undefined, "l'historique de la chaîne n'est pas en échec");
    assert.match(r1.partialError ?? "", /géoblocage/);
    const ww = (await app.repos.wallets.all()).find((x) => x.id === w.id)!;
    assert.notEqual(ww.syncCursor, null, "progression enregistrée (avant : curseur jamais posé, relecture complète à chaque synchro)");
    assert.notEqual((await app.settings())[`resync_needed:${w.id}`], "1", "plus de relecture complète à la synchro suivante");
    const usdc = (await app.repos.balances.all()).find((b) => b.wallet_id === w.id && b.asset_id === "usdc");
    eqDec(Dec.from(usdc!.liquid), "125.5");
  });
});
