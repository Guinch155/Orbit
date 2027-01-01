/** Case « Ce wallet m'appartient » : un wallet seulement suivi ne compte ni dans le total, ni dans les gains, ni dans l'impôt. */
import { FISCAL } from "./helpers/fiscal";
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { inSheet, NO_GROUP, readSheets, type WalletSheet } from "../src/core/sheet";
import { mineOnly } from "../src/core/ownership";
import { createMemoryRepositories } from "../src/database/memory";
import type { Transaction } from "../src/domain/types";
import { PortfolioApp } from "../src/services/app";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T12:00:00Z") }); // le dossier (zip, PDF) porte l'heure de fabrication
const day = (m: number, d = 10) => `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T10:00:00.000Z`, zero = { liquid: "0", staked: "0", unbonding: "0", pending_rewards: "0" };
const tx = (id: string, walletId: string, type: string, quantity: string, x: object = {}) => ({ id, externalId: id, walletId, type, asset: "atom", quantity, currency: "EUR", status: "OK", source: "sync:cosmoshub", timestamp: day(2), ...x }) as unknown as Transaction;

async function make(other: boolean | null) {
  const repos = createMemoryRepositories(), app = new PortfolioApp({ repos, fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [], now: () => Date.parse("2026-12-30T12:00:00Z") } as never);
  const wallet = (id: string, network: string, isOwned: boolean, address: string | null) => repos.wallets.insert({ id, name: "Suivi-" + id, network, address, isOwned, createdAt: day(1), lastSync: address ? day(12) : null, syncCursor: address ? "1" : null });
  await repos.assets.ensure("atom");
  await wallet("moi", "cosmoshub", true, "cosmos1-invente-a");
  await repos.transactions.insertMany([
    tx("a1", "moi", "BUY", "100", { fiatValue: "400", timestamp: day(1) }), tx("a2", "moi", "TRANSFER_OUT", "10", { txHash: "ENVOI", timestamp: day(3), notes: "Vers cosmos1-invente-b" }),
    tx("a3", "moi", "SELL", "20", { fiatValue: "200", timestamp: day(6) })]);
  await repos.balances.replaceForWallet("moi", [{ ...zero, asset_id: "atom", liquid: "40", staked: "30" }] as never);
  if (other !== null) {
    await wallet("autre", "cosmoshub", other, "cosmos1-invente-b"); await wallet("plateforme", "manual", other, null);
    await repos.transactions.insertMany([
      tx("b1", "autre", "BUY", "500", { fiatValue: "500", timestamp: day(1, 12) }), tx("b2", "autre", "TRANSFER_IN", "10", { txHash: "ENVOI", timestamp: day(3) }),
      tx("b3", "autre", "SELL", "100", { fiatValue: "1000", timestamp: day(7) }), tx("b4", "autre", "STAKING_REWARD", "5", { timestamp: day(8) }),
      tx("p1", "plateforme", "BUY", "7", { fiatValue: "30", timestamp: day(4), source: "import:x" })]);
    await repos.balances.replaceForWallet("autre", [{ ...zero, asset_id: "atom", liquid: "15", staked: "400", pending_rewards: "3" }] as never);
    await app.setSetting("exchange_active:plateforme", "1");
  }
  await repos.prices.save([day(1), day(3), day(6), day(7), day(8), day(12, 30)].map((timestamp) => ({ asset_id: "atom", timestamp: timestamp.replace("T10", "T09"), price: "10", currency: "EUR", source: "mock" })) as never);
  await app.rebuildReconciliation();
  return { app, repos };
}
/** Tout le texte du dossier (CSV, page, README), compressé ou non : sert à y chercher l'adresse d'un autre. */
const dump = (x: any): string => (x instanceof Uint8Array ? Buffer.from(x).toString("utf8") : typeof x === "string" ? x : Array.isArray(x) ? x.map(dump).join("\n") : x && typeof x === "object" ? Object.values(x).map(dump).join("\n") : "").replace(/\d{1,2}[/:h]\d{2}[^\n;]{0,12}/g, "");
/** Tout ce que l'utilisateur lit sur lui-même. */
const picture = async (app: PortfolioApp) => {
  const d = await app.dashboard(), p = d.report.positions.find((x) => x.asset === "atom")!, t = FISCAL ? await app.taxReport(2026) as any : null, files = FISCAL ? (await (await import("../src/fiscal/services/tax-dossier")).buildTaxDossier(app, 2026)) as any : null;
  return JSON.stringify({ qty: p.quantity.toString(), cost: p.costBasis.toString(), realized: p.realizedPnl.toString(), wallets: p.byWallet.map((w) => [w.walletId, w.quantity.toString()]), adj: d.adjustments.map((x) => [x.walletId, x.type, x.quantity]),
    ...(t && { net: t.net.toString(), total: t.totalCessions.toString(), acq: t.acquisitionTotal.toString(), lines: t.lines.length, accounts: [...t.exchanges, ...t.unclassifiedAccounts].map((x: any) => x.id) }),
    income: (await app.stakingIncome()).perAsset.map((x: any) => [x.asset, String(x.quantity ?? "")]), staked: (await app.stakingStatus()).map((x) => [x.asset, x.staked.toString(), x.pending.toString()]),
    active: (await app.activeTransactions()).map((x) => [x.id, x.type, x.walletId, x.counterWalletId ?? null]), history: (await app.history("all" as never)).points.map((x: any) => [x.timestamp.slice(0, 10), String(x.value)]),
    dossier: dump(files) });
};

test("suivre le wallet d'un autre ne change RIEN à mes chiffres : total, prix de revient, gains, staking, impôt, dossier", async () => {
  const alone = await picture((await make(null)).app), followed = await picture((await make(false)).app), mine = await picture((await make(true)).app);
  if (FISCAL) assert.ok(mine.includes("Suivi-autre")); assert.ok(!followed.includes("Suivi-autre")); assert.equal(followed, alone); assert.notEqual(mine, alone);
  assert.equal(JSON.parse(alone).qty, "70"); if (FISCAL) assert.equal(JSON.parse(alone).lines, 1);
});
test("la case changée après coup : même résultat que si elle avait été réglée dès le début, dans les deux sens", async () => {
  const no = await picture((await make(false)).app), yes = await picture((await make(true)).app), { app } = await make(true);
  for (const id of ["autre", "plateforme"]) await app.renameWallet(id, "Suivi-" + id, false);
  assert.equal(await picture(app), no);
  for (const id of ["autre", "plateforme"]) await app.renameWallet(id, "Suivi-" + id, true);
  assert.equal(await picture(app), yes);
});
test("l'envoi vers un wallet qui n'est pas à moi est un envoi ; rien n'est effacé, ses opérations restent consultables", async () => {
  const { app, repos } = await make(false);
  assert.equal((await app.activeTransactions()).find((t) => t.txHash === "ENVOI")!.type, "TRANSFER_OUT");
  assert.equal((await repos.transactions.all()).filter((t) => t.walletId === "autre").length, 4);
  const page = await repos.transactions.page({ limit: 50, offset: 0, excludeWallets: [...(await app.foreignWallets())] }); assert.ok(page.rows.every((t) => t.walletId === "moi")); assert.equal(page.total, 3);
  assert.match(await app.exportCsv("autre", "fr"), /500/);
});
test("transferts internes déjà enregistrés avec un wallet qui n'est pas à moi", () => {
  const f = new Set(["x"]), r = (t: object) => mineOnly([tx("i", "m", "INTERNAL_TRANSFER", "1", { feeAsset: "atom", feeAmount: "1", ...t })], f).map((t) => [t.type, t.walletId, t.counterWalletId, t.feeAmount]);
  assert.deepEqual(r({ counterWalletId: "x" }), [["TRANSFER_OUT", "m", null, "1"]]); assert.deepEqual(r({ walletId: "x", counterWalletId: "m" }), [["TRANSFER_IN", "m", null, null]]);
  assert.deepEqual(r({ walletId: "x", counterWalletId: "x" }), []); assert.deepEqual(r({ walletId: null, counterWalletId: null }), [["INTERNAL_TRANSFER", null, null, "1"]]);
  const same = [tx("z", "m", "BUY", "1")]; assert.equal(mineOnly(same, new Set()), same);
});

test("feuillets : ton tri (groupes entiers, wallets un par un, exclusions) ; la somme redonne le total au centime", async () => {
  const sheet = (x: Partial<WalletSheet>) => ({ id: "s", name: "S", groups: [], wallets: [], except: [], ...x }), of = { a: "g1", b: "g1", c: "g2", d: "disparu" }, known = new Set(["g1", "g2"]), has = (x: Partial<WalletSheet>) => ["a", "b", "c", "d"].filter((w) => inSheet(sheet(x), w, of, known)).join("");
  assert.deepEqual([has({ groups: ["g1"] }), has({ groups: ["g1"], except: ["a"] }), has({ groups: ["g1", "g2"], except: ["b"] }), has({ wallets: ["c"] }), has({ groups: [NO_GROUP] }), has({})], ["ab", "b", "ac", "c", "d", ""]);
  assert.deepEqual([readSheets("illisible"), readSheets('[{"id":1},{"id":"x","name":"Y","groups":[2,"g"]}]')], [[], [{ id: "x", name: "Y", groups: ["g"], wallets: [], except: [] }]]);
  const { app } = await make(true), all = await app.sheetReport(["moi", "autre", "plateforme"]), one = await app.sheetReport(["moi"]), two = await app.sheetReport(["autre", "plateforme"]), d = await app.dashboard();
  assert.equal(all.value.toFixed(2), d.report.summary.currentValue.toFixed(2)); assert.equal(all.cost.toFixed(2), d.report.summary.costBasis.toFixed(2)); assert.equal(one.value.add(two.value).toFixed(2), all.value.toFixed(2)); assert.equal(one.gain.add(two.gain).toFixed(2), all.gain.toFixed(2));
  // wallet qui n'est pas à moi : valeur visible dans son feuillet, sans coût ni gain inventés, et le total ne bouge pas
  const f = (await make(false)).app, x = await f.sheetReport(["autre"]); assert.deepEqual([x.value.toString(), x.othersValue.toString(), x.cost.toString(), x.gain.toString()], ["4150", "4150", "0", "0"]); assert.equal((await f.dashboard()).global.value.toString(), "700");
  await f.saveWalletSheets([sheet({ id: "2" }), sheet({ id: "1", wallets: ["moi"] })]); assert.deepEqual((await f.walletSheets()).map((y) => y.id), ["2", "1"]);
});
test("donnée ancienne sans la case : le wallet reste à moi", async () => {
  const { app, repos } = await make(null); delete ((await repos.wallets.all())[0] as Partial<{ isOwned: boolean }>).isOwned;
  await app.setSetting("x", "1"); assert.equal((await app.foreignWallets()).size, 0); assert.equal((await app.dashboard()).global.value.toString(), "700");
});

test("projection d'un token dans un feuillet : ses wallets seulement, coût au prorata ; la somme des feuillets redonne le total", async () => {
  const { app } = await make(true), all = await app.projectionInputs("atom"), a = await app.projectionInputs("atom", ["moi"]), b = await app.projectionInputs("atom", ["autre", "plateforme"]), report = await app.sheetReport(["moi"]);
  assert.equal(a.quantity.toString(), "70"); assert.equal(a.staked.toString(), "30"); assert.equal(b.staked.toString(), "400");
  assert.equal(a.quantity.add(b.quantity).toString(), all.quantity.toString());
  for (const k of ["costBasis", "known"] as const) assert.ok(a[k].add(b[k]).sub(all[k]).abs().lt("0.000001"), k);
  assert.ok(a.averageCost!.sub(all.averageCost!).abs().lt("0.000001"), "même prix de revient par token");
  const row = report.rows.find((x) => x.asset === "atom")!; assert.equal(row.quantity.toString(), a.quantity.toString()); assert.ok(row.cost!.sub(a.costBasis).abs().lt("0.000001"));
  const foreign = await make(false), other = (await foreign.app.sheetReport(["autre"])).rows.find((x) => x.asset === "atom")!;
  assert.equal(other.others.toString(), other.quantity.toString()); assert.equal((await foreign.app.projectionInputs("atom", ["autre"])).quantity.toString(), "0");
});

test("fichier pour un comptable : sans les opérations des wallets qui ne sont pas à moi ; l'export complet, lui, garde tout", async () => {
  const { app } = await make(false), lines = async (mine: boolean) => (await app.exportCsv(undefined, "fr", mine)).trim().split("\n").slice(1);
  const all = await lines(false), mine = await lines(true), name = (await app.repos.wallets.all()).find((w) => w.id === "autre")!.name, owned = (await make(true)).app;
  assert.ok(mine.length > 0 && mine.length < all.length, `${mine.length} / ${all.length}`);
  assert.ok(all.some((l) => l.includes(name)) && !mine.some((l) => l.includes(name)));
  assert.equal((await owned.exportCsv(undefined, "fr", true)).trim().split("\n").length, (await owned.exportCsv(undefined, "fr")).trim().split("\n").length, "tous à moi : même nombre de lignes");
});
