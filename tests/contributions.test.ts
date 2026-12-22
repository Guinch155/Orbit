import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";

const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) m.set(i, { price: Dec.from("2"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;

test("Mes versements : rien n'est ajouté au portefeuille ; résultat d'après les versements (exemple inventé)", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov], now: () => Date.parse("2026-06-01T12:00:00Z") });
  const w = await app.addWallet({ name: "Compte", network: "manual", address: "" });
  await app.setExchangeActive(w.id, true);
  await app.repos.transactions.insertMany([{ id: "b1", type: "BUY", asset: "atom", quantity: "100", fiatValue: "150", walletId: w.id, timestamp: "2025-03-01T10:00:00.000Z", currency: "EUR", status: "OK", source: "manual", externalId: "b1" }] as never);
  (app as unknown as { changed(): void }).changed();
  const before = await app.dashboard();
  await app.setContributions([{ date: "2025-02-20", amount: "100", note: "liquide" }, { date: "2026-01-10", amount: "50" }, { date: "mauvaise", amount: "1" }]);
  const after = await app.dashboard();
  assert.equal(after.global.value.toString(), before.global.value.toString(), "valeur inchangée");
  assert.equal(after.global.versed.toString(), before.global.versed.toString(), "« Tu as versé » inchangé");
  const list = await app.contributions();
  assert.equal(list.length, 2, "date invalide ignorée");
  // par défaut : les versements S'AJOUTENT aux achats nets (150 € d'achats + 150 € saisis)
  const add = (await app.contributionReport())!;
  assert.deepEqual([add.net, add.added, add.total, add.result].map(String), ["150", "150", "300", "-100"]);
  assert.deepEqual(add.years.map((y) => [y.year, y.versed.toString()]), [[2025, "250"], [2026, "300"]]);
  const h = await app.dashboardHistory();
  assert.equal(h.points.at(-1)!.netInvested.toString(), "300", "courbe = tableau de bord");
  // liste complète (choix explicite) : elle remplace les achats
  await app.setSetting("contribution_base", "replace");
  const r = (await app.contributionReport())!;
  assert.equal(r.total.toString(), "150");
  assert.equal(r.value.toString(), "200"); // 100 ATOM × 2 €
  assert.equal(r.result.toString(), "50");
  assert.deepEqual(r.years.map((y) => [y.year, y.versed.toString()]), [[2025, "100"], [2026, "150"]]);
  assert.equal(r.years[1]!.result!.toString(), "50");
});

test("tableau de virements (CSV/Excel) → versements : colonnes devinées, formats français", async () => {
  const { gridToContributions } = await import("../src/ui/contributions");
  const grid = [["Mon suivi"], ["Date", "Banque", "Exchange", "Montant (€)"], ["12/01/2025", "Ma banque", "Kraken", "1 500,00"], ["03/02/2025", "Ma banque", "Binance", "250"], ["", "", "", ""]];
  const r = gridToContributions(grid);
  assert.deepEqual(r.map((x) => [x.date, x.amount, x.note]), [["2025-01-12", "1500", "Ma banque"], ["2025-02-03", "250", "Ma banque"]]);
});

test("Tableau de bord : une série de versements reste modifiable et ne crée aucun achat", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const a = { id: "demo-a", date: "2025-03-05", amount: "20" };
  const b = { id: "demo-b", date: "2025-03-06", amount: "10" };
  await app.setContributions([a, b, { ...b, id: "demo-c" }]);
  assert.equal((await app.dashboardContributions())?.total.toString(), "40");
  const history = await app.dashboardHistory();
  assert.equal(history.points[0]?.netInvested.toString(), "20");
  assert.equal(history.points.at(-1)?.netInvested.toString(), "40");
  await app.setContributions([{ ...a, amount: "25" }, b]);
  assert.equal((await app.dashboardHistory()).points.at(-1)?.netInvested.toString(), "35");
  await app.setContributions([]);
  assert.equal(await app.dashboardContributions(), null);
  assert.equal((await app.transactions()).length, 0);
});

test("Versement au début du jour à Paris · la dernière marche est bien celle du jour", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => Date.parse("2026-03-04T23:15:00Z") });
  await app.setContributions([{ date: "2026-03-05", amount: "12" }]);
  const h = await app.dashboardHistory();
  assert.equal(h.points.length, 1);
  assert.equal(h.points[0]?.netInvested.toString(), "12");
  assert.equal(h.points[0]?.value?.toString(), "0");
});

test("Courbe des versements : un jour sans valeur (seulement un versement) ne coupe pas la courbe", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => Date.parse("2026-03-10T12:00:00Z") });
  (app as unknown as { history: () => Promise<unknown> }).history = async () => ({ points: [
    { timestamp: "2026-03-01T12:00:00.000Z", value: Dec.from("100"), netInvested: Dec.ZERO },
    { timestamp: "2026-03-05T12:00:00.000Z", value: Dec.from("140"), netInvested: Dec.ZERO },
  ] });
  await app.setContributions([{ date: "2026-03-03", amount: "50" }]);
  const h = await app.dashboardHistory();
  const mid = h.points.find((p) => p.timestamp.startsWith("2026-03-03"))!;
  assert.equal(mid.value?.toString(), "120", "valeur du segment tracé entre les deux points connus");
  assert.equal(mid.netInvested.toString(), "50");
});

test("Saisir un versement ne remet jamais « Tu as versé » à zéro, même avec l'ancien réglage ; le supprimer rend le chiffre d'avant", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov], now: () => Date.parse("2026-06-01T12:00:00Z") });
  const w = await app.addWallet({ name: "Compte", network: "manual", address: "" });
  await app.setExchangeActive(w.id, true);
  await app.repos.transactions.insertMany([{ id: "b1", type: "BUY", asset: "atom", quantity: "100", fiatValue: "5000", walletId: w.id, timestamp: "2025-03-01T10:00:00.000Z", currency: "EUR", status: "OK", source: "manual", externalId: "b1" }] as never);
  (app as unknown as { changed(): void }).changed();
  for (const old of ["", "auto", "manual"]) {
    await app.setSetting("contribution_mode", old);
    await app.setContributions([{ date: "2026-06-01", amount: "100" }]);
    assert.equal((await app.dashboardContributions())!.total.toString(), "5100", `ancien réglage « ${old} »`);
    await app.setContributions([]);
    assert.equal(await app.dashboardContributions(), null);
    assert.equal((await app.dashboard()).global.versed.toString(), "5000");
  }
  // espèces connues : au plus à hauteur du versement ajouté (pas de faux gain), entières avec une liste complète
  (app as unknown as { exchangeCash: () => Promise<unknown> }).exchangeCash = async () => ({ total: Dec.from("800"), accounts: [{ name: "X", amount: Dec.from("800") }], atYearEnd: () => Dec.from("800") });
  await app.setContributions([{ date: "2026-06-01", amount: "100" }]);
  assert.equal((await app.dashboardContributions())!.cash.toString(), "100");
  await app.setSetting("contribution_base", "replace");
  assert.equal((await app.dashboardContributions())!.cash.toString(), "800");
});
