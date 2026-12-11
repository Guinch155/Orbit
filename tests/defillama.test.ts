import { test } from "node:test";
import assert from "node:assert/strict";
import { DefiLlamaProvider } from "../src/prices/defillama";

const DAY = 86400_000;
// faux DefiLlama : le token vaut 11 $ chaque jour, l'euro 1,10 $
function fake(calls: string[]) {
  return (async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    const coin = decodeURIComponent(u.pathname.split("/chart/")[1]!);
    const start = Number(u.searchParams.get("start")), span = Number(u.searchParams.get("span"));
    const price = coin.includes("eurt") ? 1.1 : coin === "coingecko:inconnu" ? 0 : 11;
    const prices = price ? [...Array(span).keys()].map((i) => ({ timestamp: start + i * 86400, price })) : [];
    return new Response(JSON.stringify({ coins: prices.length ? { [coin]: { prices } } : {} }), { status: 200 });
  }) as never;
}

test("DefiLlama : cours en dollars convertis en euros, historique ancien", async () => {
  const calls: string[] = [];
  const p = new DefiLlamaProvider(fake(calls));
  const from = Date.parse("2022-07-01"), to = Date.parse("2022-07-10");
  const pts = await p.range("cosmos", "EUR", from, to);
  assert.ok(pts.length >= 10);
  assert.equal(pts[0]!.price.toFixed(2), "10.00"); // 11 $ ÷ 1,10 $/€
  assert.ok(calls.some((c) => c.includes("coingecko:cosmos")));
});

test("DefiLlama : longue période découpée, token inconnu → vide", async () => {
  const calls: string[] = [];
  const p = new DefiLlamaProvider(fake(calls));
  const pts = await p.range("stride", "EUR", Date.parse("2022-01-01"), Date.parse("2022-01-01") + 400 * DAY);
  assert.ok(pts.length >= 400);
  assert.ok(calls.filter((c) => c.includes("coingecko:stride")).length >= 2);
  assert.equal((await p.range("inconnu", "EUR", Date.parse("2022-01-01"), Date.parse("2022-01-05"))).length, 0);
});
