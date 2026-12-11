import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fetchJson, resetCircuitBreaker } from "../src/blockchain/common/connector";
import "./helpers";

describe("Disjoncteur : un serveur en panne n'est plus retenté à chaque requête", () => {
  test("après 3 échecs, le serveur en panne est mis de côté ; les requêtes vont directement au bon", async () => {
    resetCircuitBreaker();
    const hits = { down: 0, up: 0 };
    const fetchFn = async (url: string) => {
      if (url.startsWith("https://down.example")) { hits.down++; throw new TypeError("Failed to fetch"); } // injoignable
      hits.up++; return new Response(JSON.stringify({ ok: true }));
    };
    for (let i = 0; i < 10; i++) await fetchJson(fetchFn as never, ["https://down.example", "https://up.example"], "/x");
    assert.equal(hits.up, 10, "toutes les requêtes aboutissent");
    assert.equal(hits.down, 3, `le serveur en panne n'est essayé que 3 fois au total (${hits.down})`);
  });

  test("un serveur qui répond par une erreur reste en service (il peut servir d'autres requêtes)", async () => {
    resetCircuitBreaker();
    let calls = 0;
    const fetchFn = async (url: string) => { calls++; return url.includes("/heavy") ? new Response("", { status: 500 }) : new Response(JSON.stringify({ ok: true })); };
    for (let i = 0; i < 5; i++) await fetchJson(fetchFn as never, ["https://node.example"], "/heavy", { retries: 0 }).catch(() => null);
    const r = await fetchJson<{ ok: boolean }>(fetchFn as never, ["https://node.example", "https://other.example"], "/balances");
    assert.equal(r.ok, true, "les soldes passent toujours par ce serveur");
  });

  test("« trop de requêtes » (limite de débit) n'est pas une panne", async () => {
    resetCircuitBreaker();
    let n = 0;
    const fetchFn = async () => (++n % 2 ? new Response("", { status: 429 }) : new Response(JSON.stringify({ ok: true })));
    for (let i = 0; i < 6; i++) await fetchJson(fetchFn as never, ["https://archive.example"], "/x", { retries: 3 });
    assert.ok(n >= 6);
  });

  test("tous les serveurs mis de côté : on les essaie quand même (plus d'échec « undefined » sans requête)", async () => {
    resetCircuitBreaker();
    let down = true, calls = 0;
    const fetchFn = async () => { calls++; if (down) throw new TypeError("Failed to fetch"); return new Response(JSON.stringify({ ok: true })); };
    const eps = ["https://a.example", "https://b.example"];
    for (let i = 0; i < 3; i++) await fetchJson(fetchFn as never, eps, "/x", { retries: 0 }).catch(() => null);
    down = false; calls = 0;
    const r = await fetchJson<{ ok: boolean }>(fetchFn as never, eps, "/x");
    assert.equal(r.ok, true, "la connexion revenue, la requête aboutit");
    assert.ok(calls >= 1);
    down = true;
    resetCircuitBreaker();
    for (let i = 0; i < 3; i++) await fetchJson(fetchFn as never, eps, "/x", { retries: 0 }).catch(() => null);
    const e = await fetchJson(fetchFn as never, eps, "/x", { retries: 0 }).catch((x: Error) => x);
    assert.notEqual((e as Error).message, "undefined");
  });
});
