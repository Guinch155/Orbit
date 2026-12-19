import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PriceEngine, CoinGeckoProvider, RateLimiter, type PriceProvider } from "../src/prices/price-engine";
import { Dec } from "../src/core/index";
import { tx } from "./helpers";

const NOW = Date.parse("2026-10-04T12:00:00Z");
const ids = (a: string) => ({ atom: "cosmos", btc: "bitcoin" })[a] ?? null;

function fakeProvider(opts: { fail?: boolean } = {}) {
  const calls = { current: 0, range: 0 };
  const p: PriceProvider = {
    id: "fake",
    async current(list) {
      calls.current++;
      if (opts.fail) throw new Error("offline");
      const m = new Map();
      if (list.includes("cosmos")) m.set("cosmos", { price: Dec.from("3.82"), change24h: Dec.from("-1.2"), marketCap: null });
      return m;
    },
    async range(_id, _c, from, to) {
      calls.range++;
      if (opts.fail) throw new Error("offline");
      const out = [];
      for (let t = from - (from % 3600_000); t <= to; t += 3600_000) out.push({ ms: t, price: Dec.from("4") });
      return out;
    },
  };
  return { p, calls };
}

describe("Price Engine", () => {
  test("prix actuel mis en cache, pas de requête répétée dans le TTL", async () => {
    const repos = createRepositories(memoryDb());
    const { p, calls } = fakeProvider();
    let now = NOW;
    const e = new PriceEngine(repos.prices, [p], ids, "EUR", { now: () => now });
    const a = await e.current(["atom"]);
    assert.equal(a.get("atom")!.price.toString(), "3.82");
    await e.current(["atom"]);
    assert.equal(calls.current, 1);
    now += 10 * 60_000;
    await e.current(["atom"]);
    assert.equal(calls.current, 2, "TTL expiré → rafraîchi");
  });

  test("API indisponible : dernier prix connu marqué périmé, pas d'exception", async () => {
    const repos = createRepositories(memoryDb());
    await repos.prices.save([{ asset_id: "atom", timestamp: "2026-10-03T12:00:00.000Z", price: "3.9", currency: "EUR", source: "coingecko" }]);
    const { p } = fakeProvider({ fail: true });
    const e = new PriceEngine(repos.prices, [p], ids, "EUR", { now: () => NOW });
    const r = await e.current(["atom", "unknowncoin"]);
    assert.equal(r.get("atom")!.stale, true);
    assert.equal(r.get("atom")!.price.toString(), "3.9");
    assert.equal(r.get("unknowncoin"), null);
  });

  test("fallback vers le fournisseur suivant", async () => {
    const repos = createRepositories(memoryDb());
    const bad = fakeProvider({ fail: true });
    const good = fakeProvider();
    const e = new PriceEngine(repos.prices, [bad.p, good.p], ids, "EUR", { now: () => NOW });
    assert.equal((await e.current(["atom"])).get("atom")!.price.toString(), "3.82");
  });

  test("valorisation des rewards au prix de réception, requêtes regroupées", async () => {
    const repos = createRepositories(memoryDb());
    const { p, calls } = fakeProvider();
    const e = new PriceEngine(repos.prices, [p], ids, "EUR", { now: () => NOW });
    const rewards = Array.from({ length: 60 }, (_, i) =>
      tx("STAKING_REWARD", "atom", "10", { timestamp: new Date(NOW - (i + 1) * 86400_000).toISOString() }),
    );
    const buy = tx("BUY", "atom", 5, { fiatValue: "25" });
    const { updated, missing } = await e.valueTransactions([...rewards, buy]);
    assert.equal(updated.length, 60);
    assert.equal(missing, 0);
    assert.equal(updated[0]!.fiatValue, "40");
    assert.equal(calls.range, 1, "60 rewards → 1 seule requête historique");
    assert.ok(!updated.some((t) => t.id === buy.id), "une valeur saisie n'est jamais écrasée");
  });

  test("au-delà de l'historique du fournisseur (~1 an) : aucune requête inutile", async () => {
    const repos = createRepositories(memoryDb());
    const { p, calls } = fakeProvider();
    const e = new PriceEngine(repos.prices, [p], ids, "EUR", { now: () => NOW });
    const { missing } = await e.valueTransactions([tx("STAKING_REWARD", "atom", 1, { timestamp: "2023-01-01T00:00:00.000Z" })]);
    assert.equal(calls.range, 0);
    assert.equal(missing, 1);
  });

  test("historique ancien regroupé : une requête par an au lieu d'une par trimestre", async () => {
    const repos = createRepositories(memoryDb());
    const { p, calls } = fakeProvider();
    const e = new PriceEngine(repos.prices, [p], ids, "EUR", { now: () => NOW, maxHistoryDays: 365 * 5 });
    const old = Array.from({ length: 300 }, (_, i) => tx("STAKING_REWARD", "atom", 1, { timestamp: new Date(NOW - (400 + i * 4) * 86400_000).toISOString() }));
    await e.valueTransactions(old);
    assert.ok(calls.range <= 4, `${calls.range} requêtes`);
  });

  test("prix historique introuvable : compté comme manquant", async () => {
    const repos = createRepositories(memoryDb());
    const e = new PriceEngine(repos.prices, [fakeProvider({ fail: true }).p], ids, "EUR", { now: () => NOW });
    const { missing } = await e.valueTransactions([tx("STAKING_REWARD", "atom", 1, { timestamp: "2026-09-01T00:00:00.000Z" })]);
    assert.equal(missing, 1);
  });

  test("CoinGecko : format de requête, en-tête de clé, retry 429", async () => {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    let n = 0;
    const fetchFn = async (url: string, init?: RequestInit) => {
      seen.push({ url, headers: init?.headers as Record<string, string> });
      if (n++ === 0) return new Response("", { status: 429 });
      return new Response(JSON.stringify({ cosmos: { eur: 3.82, eur_24h_change: 1.5, eur_market_cap: 1e9 } }));
    };
    const cg = new CoinGeckoProvider(fetchFn, { apiKey: "demo-key" }, new RateLimiter(1000));
    const m = await cg.current(["cosmos"], "EUR");
    assert.equal(m.get("cosmos")!.price.toString(), "3.82");
    assert.ok(seen[1]!.url.includes("/simple/price?ids=cosmos&vs_currencies=eur"));
    assert.equal(seen[1]!.headers["x-cg-demo-api-key"], "demo-key");
  });

  test("rate limiter : attend quand le seau est vide", async () => {
    let t = 0;
    const waits: number[] = [];
    const rl = new RateLimiter(2, () => t, async (ms) => { waits.push(ms); t += ms; });
    await rl.take();
    await rl.take();
    await rl.take();
    assert.equal(waits.length, 1);
    assert.equal(waits[0], 30000);
  });
});

test("variation sur 24 h : calculée d'après le cours d'il y a 24 h quand le service ne la donne pas, jamais effacée ensuite", async () => {
  const { PriceEngine } = await import("../src/prices/price-engine");
  const { Dec: D } = await import("../src/core/decimal/decimal");
  const rows: { asset_id: string; timestamp: string; price: string; currency: string; source: string }[] = [
    { asset_id: "atom", timestamp: "2026-03-09T10:00:00.000Z", price: "4", currency: "EUR", source: "hist" },
  ];
  const store = {
    async save(r: typeof rows) { rows.push(...r); },
    async latest(a: string) { const l = rows.filter((x) => x.asset_id === a).sort((x, y) => (x.timestamp < y.timestamp ? -1 : 1)); return l.at(-1) ?? null; },
    async nearest(a: string, _c: string, ts: string, w: number) { const t = Date.parse(ts); const l = rows.filter((x) => x.asset_id === a && Math.abs(Date.parse(x.timestamp) - t) <= w).sort((x, y) => Math.abs(Date.parse(x.timestamp) - t) - Math.abs(Date.parse(y.timestamp) - t)); return l[0] ?? null; },
  };
  let withChange = true;
  const prov = { id: "p", async current() { return new Map([["cosmos", { price: D.from("5"), change24h: withChange ? D.from("20") : null, marketCap: null }]]); }, async range() { return []; } };
  const now = Date.parse("2026-03-10T10:00:00.000Z");
  const pe = new PriceEngine(store as never, [prov as never], (a: string) => (a === "atom" ? "cosmos" : null), "EUR", { now: () => now });
  const a = await pe.current(["atom"], true);
  assert.equal(a.get("atom")!.change24h!.toString(), "20", "celle du service");
  withChange = false; // service de secours sans variation
  const b = await pe.current(["atom"], true);
  assert.equal(b.get("atom")!.change24h!.toString(), "25", "5 € contre 4 € il y a 24 h : +25 %, pas effacée");
});
