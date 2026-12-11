// Prix historiques pour les courbes (mode « chart ») : fournisseurs rapides d'abord, cours
// journaliers suffisants, dates sans cours pas redemandées, cache lu d'un bloc.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PriceEngine, type PriceProvider } from "../src/prices/price-engine";
import { Dec } from "../src/core/index";

const NOW = Date.parse("2026-10-04T12:00:00Z");
const DAY = 86400_000;
const ids = (a: string) => ({ atom: "cosmos", xyz: "xyz-token" })[a] ?? null;
const daily = (from: number, to: number) => { const o = []; for (let t = from - (from % DAY) + DAY / 2; t <= to + DAY; t += DAY) o.push({ ms: t, price: Dec.from("4") }); return o; };

function provider(id: string, has: (coin: string) => boolean, log: string[]): PriceProvider {
  return {
    id,
    maxHistoryDays: Number.POSITIVE_INFINITY,
    async current() { return new Map(); },
    async range(coin, _c, from, to) { log.push(`${id}:${coin}`); return has(coin) ? daily(from, to) : []; },
  };
}
const samples = (asset: string, days: number) => Array.from({ length: days / 7 }, (_, i) => ({ assetId: asset, iso: new Date(NOW - (days - i * 7) * DAY).toISOString() }));

describe("Prix historiques des courbes", () => {
  test("Binance / DefiLlama avant CoinGecko ; cours journaliers récents acceptés ; une seule fois", async () => {
    const repos = createRepositories(memoryDb());
    const log: string[] = [];
    const cg = provider("coingecko", () => true, log), bn = provider("binance", (c) => c === "cosmos", log);
    const e = new PriceEngine(repos.prices, [cg, bn], ids, "EUR", { now: () => NOW });
    await e.prefetch(samples("atom", 300), undefined, "chart");
    assert.deepEqual(log, ["binance:cosmos"], "Binance (sans limite stricte) d'abord, une seule fenêtre d'un an");
    log.length = 0;
    // cours journaliers déjà connus, y compris sur les 90 derniers jours : rien à redemander
    await new PriceEngine(repos.prices, [cg, bn], ids, "EUR", { now: () => NOW }).prefetch(samples("atom", 300), undefined, "chart");
    assert.deepEqual(log, []);
  });

  test("token sans cours nulle part : pas redemandé à chaque ouverture (6 h)", async () => {
    const repos = createRepositories(memoryDb());
    const log: string[] = [];
    let now = NOW;
    const mk = () => new PriceEngine(repos.prices, [provider("coingecko", () => false, log), provider("binance", () => false, log)], ids, "EUR", { now: () => now });
    await mk().prefetch(samples("xyz", 70), undefined, "chart");
    assert.equal(log.length, 2);
    await mk().prefetch(samples("xyz", 70), undefined, "chart");
    assert.equal(log.length, 2, "pas de nouvelle requête");
    now += 7 * 3600_000;
    await mk().prefetch(samples("xyz", 70), undefined, "chart");
    assert.equal(log.length, 4, "réessayé après 6 h");
  });

  test("mode exact (valeur des transactions, fiscalité) inchangé : CoinGecko d'abord", async () => {
    const repos = createRepositories(memoryDb());
    const log: string[] = [];
    const e = new PriceEngine(repos.prices, [provider("coingecko", () => true, log), provider("binance", () => true, log)], ids, "EUR", { now: () => NOW });
    await e.prefetch([{ assetId: "atom", iso: new Date(NOW - 10 * DAY).toISOString() }]);
    assert.deepEqual(log, ["coingecko:cosmos"]);
  });
});
