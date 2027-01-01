/** Un nouveau cours : mêmes chiffres qu'un calcul complet, sans relire l'historique ni interroger tous les vaults. Données INVENTÉES. */
import { FISCAL } from "./helpers/fiscal";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { thinPrices } from "../src/prices/thin";

const H = 3600_000, D = 24 * H, NOW = Date.parse("2030-06-15T12:00:00.000Z");
const iso = (t: number) => new Date(t).toISOString();
const flat = (o: unknown) => JSON.stringify(o, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : typeof v === "bigint" ? String(v) : v));
const row = (asset: string, t: number, price: number) => ({ asset_id: asset, currency: "EUR", timestamp: iso(t), price: String(price), source: "test" });

test("allègement : récents, opérations, bords de journée et veille du dernier cours gardés", () => {
  const rows = Array.from({ length: 200 * 24 * 4 }, (_, i) => ({ timestamp: iso(NOW - 200 * D + i * H / 4), source: "test" }));
  const op = NOW - 100 * D + 7 * 60_000, kept = thinPrices(rows, [op], NOW), set = new Set(kept.map((r) => r.timestamp));
  assert.ok(kept.length < rows.length / 8, `${kept.length} / ${rows.length}`);
  for (const r of rows) if (Date.parse(r.timestamp) >= NOW - 2 * D) assert.ok(set.has(r.timestamp));
  const at = (l: typeof rows, t: number) => [l.filter((r) => Date.parse(r.timestamp) <= t).at(-1)?.timestamp, l.find((r) => Date.parse(r.timestamp) >= t)?.timestamp];
  assert.deepEqual(at(kept, op), at(rows, op));
  // dernier cours de chaque jour UTC : c'est lui que lit la courbe
  for (let d = 199; d > 0; d--) { const end = Math.floor((NOW - d * D) / D) * D + D - 1; assert.equal(at(kept, end)[0], at(rows, end)[0]); }
  assert.equal(thinPrices(kept, [op], NOW).length, kept.length); // stable
  const old = rows.slice(0, 1000), last = Date.parse(old.at(-1)!.timestamp);
  assert.deepEqual(at(thinPrices(old, [], NOW), last - D), at(old, last - D));
});

test("nouveau cours : résultats égaux à ceux d'un Orbit rouvert, historique lu une seule fois", async () => {
  const repos = createMemoryRepositories();
  let now = NOW;
  const mk = (r: ReturnType<typeof createMemoryRepositories>) => new PortfolioApp({ repos: r, priceProviders: () => [], now: () => now, fetchFn: async () => new Response("", { status: 503 }) });
  const app = mk(repos) as any;
  await repos.assets.ensure("atom"); await repos.assets.ensure("btc");
  const rows = []; for (let i = 0; i < 400 * 6; i++) for (const a of ["atom", "btc"]) rows.push(row(a, NOW - 400 * D + i * 4 * H, (a === "atom" ? 5 : 30000) + (i % 50) / 10));
  await repos.prices.save(rows as any);
  for (let i = 0; i < 60; i++) await app.addTransaction({ type: i % 7 === 6 ? "SELL" : i % 3 === 2 ? "STAKING_REWARD" : "BUY", asset: i % 2 ? "atom" : "btc", quantity: i % 7 === 6 ? "0.01" : "0.5", fiatValue: String(10 + i), currency: "EUR", timestamp: iso(NOW - (380 - i * 6) * D) });
  const results = async (a: any) => flat([(await a.dashboard()).report.positions, (await a.dashboard()).global, await a.history("ALL"), await a.stakingIncome(), FISCAL ? await a.taxReport(2029) : null, await a.findDuplicateWallets()]);
  const before = await results(app);
  const costBefore = await app.transactionCostSteps();
  const gone = await app.thinPricesDaily();
  assert.ok(gone > 1000, String(gone)); assert.equal(await app.thinPricesDaily(), 0);
  app.pricesMoved(); assert.equal(await results(app), before);
  let reads = 0; const all = repos.transactions.all; (repos.transactions as any).all = (...x: []) => { reads++; return all(...x); };
  for (let k = 1; k <= 3; k++) { now += 60_000; await repos.prices.save([row("atom", now, 6 + k)] as any); app.pricesMoved(); await results(app); }
  assert.equal(reads, 0, "l'historique ne doit pas être relu");
  assert.equal(await app.transactionCostSteps(), costBefore, "nouveau cours : aucun rejeu PRU");
  const fresh = createMemoryRepositories(); fresh.load(JSON.parse(JSON.stringify(repos.dump())));
  assert.equal(await results(app), await results(mk(fresh)));
  // une vraie opération, elle, relance tout
  const q0 = (await app.dashboard()).report.positions.find((p: any) => p.asset === "atom").quantity;
  await app.addTransaction({ type: "BUY", asset: "atom", quantity: "2", fiatValue: "14", currency: "EUR", timestamp: iso(now) });
  assert.equal((await app.dashboard()).report.positions.find((p: any) => p.asset === "atom").quantity.sub(q0).toString(), "2");
  assert.notEqual(await app.transactionCostSteps(), costBefore);
});

test("journal des cours : seuls les ajouts sont à écrire ; base entière après un allègement ou un échec", async () => {
  const repos = createMemoryRepositories();
  await repos.assets.ensure("atom");
  await repos.prices.save([row("atom", NOW - D, 5)] as any);
  repos.pricesSaved(true);
  assert.deepEqual(repos.pricesSince(), []);
  await repos.prices.save([row("atom", NOW, 6)] as any);
  assert.deepEqual(repos.pricesSince()!.map((r) => r.price), ["6"]);
  assert.equal(repos.dump({ prices: false }).prices.length, 0); assert.equal(repos.dump().prices.length, 2);
  repos.pricesSaved(false); assert.equal(repos.pricesSince(), null);
  repos.pricesLoaded([row("atom", NOW, 6)] as any); assert.equal(repos.pricesSince()!.length, 1);
});

test("vaults : la part détenue est lue, celle vidée depuis longtemps ne l'est plus à chaque cours", async () => {
  const repos = createMemoryRepositories(), calls: string[] = [];
  const app = new PortfolioApp({ repos, priceProviders: () => [], now: () => NOW, fetchFn: async (u: string) => { calls.push(String(u)); return new Response("", { status: 404 }); } } as any) as any;
  for (const a of ["tf:held", "tf:gone"]) { await repos.assets.ensure(a); await app.addTransaction({ type: "TRANSFER_IN", asset: a, quantity: "3", currency: "EUR", timestamp: iso(NOW - 9 * D) }); }
  await app.addTransaction({ type: "TRANSFER_OUT", asset: "tf:gone", quantity: "3", currency: "EUR", timestamp: iso(NOW - 8 * D) });
  await repos.settings.set("vault_error:tf:gone", JSON.stringify({ at: iso(NOW - H), message: "x" }));
  await app.dashboard();
  assert.deepEqual([...app.vaultsAsked], ["tf:held"]);
  calls.length = 0;
  for (let k = 0; k < 5; k++) { app.pricesMoved(); await app.dashboard(); }
  assert.deepEqual([...app.vaultsAsked], ["tf:held"]);
  assert.equal(calls.filter((u) => /smart|contract/.test(u)).length, 0, "aucune nouvelle lecture de contrat");
});
