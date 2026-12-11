import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { detectSnapshot, findHeaderRow, buildSnapshotPreview, suggestMapping, type Cell } from "../src/services/import/importer";
import { computePortfolio, Dec } from "../src/core/index";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { eqDec, prices } from "./helpers";

// Même structure qu'un tableur de positions réel (données fictives) :
// unités dans les en-têtes, apostrophe typographique, colonne « date de mise
// à jour », positions soldées, totaux et notes libres.
const GRID: Cell[][] = [
  ["Nom de la crypto", "Nombre d\u2019actifs", "Prix unitaire moyen (€)", "Valeur cumulée par actif (€)", "Prix actuel", "Valeur en euros", "Date de mise à jour"],
  ["BITCOIN", 0, 20000, 0, 90000, 0, 20250622],
  ["ATOM", 1000, 5, 5000, 4, 4000, null],
  ["LINK", 10, 20, 200, 22, 220, null],
  ["OSMO", 0, 0.4, 0, 0.5, 0, null],
  [null, null, null, "Total cumulé des actifs", null, null, null],
  [null, null, null, 5000, null, null, null],
  ["NOTE", null, null, null, null, null, null],
  ["Une longue note libre écrite dans la première colonne du tableur", null, null, null, null, null, null],
];

describe("Import d'un tableau de positions", () => {
  test("détecté comme instantané, la date de mise à jour n'est pas une date de transaction", () => {
    const h = findHeaderRow(GRID);
    assert.deepEqual(detectSnapshot(GRID[h]!), { asset: 0, quantity: 1, avgCost: 2, cost: 3 });
    assert.equal(suggestMapping(GRID[h]!).mapping.date, undefined);
  });

  test("positions ouvertes importées au coût, soldées et notes ignorées", () => {
    const p = buildSnapshotPreview(GRID, 0, detectSnapshot(GRID[0]!)!, { date: "2025-11-02T23:59:59.000Z", currency: "EUR", walletId: null, costOverrides: { atom: "4990" } });
    assert.deepEqual(p.transactions.map((t) => [t.asset, t.type, t.quantity, t.costBasisOverride]), [["atom", "DEPOSIT", "1000", "4990"], ["link", "DEPOSIT", "10", "200"]]);
    assert.equal(p.rows.filter((r) => r.status === "closed").length, 2);
    const r = computePortfolio(p.transactions, prices({ atom: 4, link: 22 }));
    eqDec(r.summary.capitalIn, 5190);
    eqDec(r.positions.find((x) => x.asset === "atom")!.averageCost, "4.99");
  });

  test("après import, la synchro ignore l'historique antérieur (pas de double comptage)", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 3));
    const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
    const reward = (h: number, ts: string) => ({ height: String(h), txhash: `R${h}`, code: 0, timestamp: ts, tx: { body: { messages: [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }] } }, events: [ev("coin_received", { receiver: ME, amount: "5000000uatom" }), ev("withdraw_rewards", { amount: "5000000uatom", delegator: ME })] });
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      const j = (o: unknown) => new Response(JSON.stringify(o));
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: (u.searchParams.get("query") ?? "").includes("message.sender") ? [reward(900, "2026-01-10T00:00:00Z"), reward(100, "2025-05-01T00:00:00Z")] : [] });
      if (u.pathname.includes("balances")) return j({ balances: [] });
      return j({});
    };
    const provider = { id: "p", async current() { return new Map(); }, async range(_i: string, _c: string, f: number, t: number) { return [{ ms: f, price: Dec.from(4) }, { ms: t, price: Dec.from(4) }]; } };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, priceProviders: () => [provider] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.commitSnapshot("positions.ods", GRID, 0, detectSnapshot(GRID[0]!)!, { date: "2025-11-02T23:59:59.000Z", currency: "EUR", walletId: w.id });
    assert.equal((await app.settings()).history_start, "2025-11-02T23:59:59.000Z");
    const s = await app.syncWallet(w.id);
    await app.idle();
    assert.equal(s.inserted, 2, "les deux rewards sont enregistrés…");
    assert.equal(s.skipped, 1, "…dont l'ancien, hors calcul");
    const old = (await app.transactions()).find((t) => t.timestamp < "2025-11-02")!;
    assert.equal(old.excluded, true);
    assert.match(old.notes!, /Hors calcul : antérieure au solde d'ouverture/);
    assert.ok((await app.repos.transactions.page({ walletId: w.id })).rows.some((t) => t.excluded), "visible dans la page Transactions");
    const atom = computePortfolio(await app.activeTransactions(), prices({ atom: 4 })).positions.find((p) => p.asset === "atom")!;
    eqDec(atom.quantity, 1005);
    eqDec(atom.costBasis, 5000);
  });
});
