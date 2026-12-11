import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { monthKey, monthStart, yearBounds, yearEnd, yearOf } from "../src/core/dates";
import { splitResult } from "../src/core/result";
import { Dec } from "../src/core/index";

describe("core/dates : heure de Paris", () => {
  test("année fiscale : le 31/12 à 23 h 30 à Paris appartient à l'année qui se termine… et 00 h 30 le 1er janvier à la suivante", () => {
    assert.equal(yearOf("2023-12-31T22:30:00.000Z"), 2023, "23 h 30 à Paris (UTC+1)");
    assert.equal(yearOf("2023-12-31T23:30:00.000Z"), 2024, "00 h 30 le 1er janvier à Paris");
    assert.deepEqual(yearBounds(2024), { start: "2023-12-31T23:00:00.000Z", end: "2024-12-31T23:00:00.000Z" });
    assert.equal(yearEnd(2023), "2023-12-31T22:59:59.000Z");
  });
  test("mois à l'heure de Paris, été comme hiver ; mois précédent", () => {
    assert.equal(monthKey("2026-10-31T23:30:00.000Z"), "2026-11", "00 h 30 le 1er novembre à Paris (UTC+1)");
    assert.equal(monthKey("2026-07-31T22:30:00.000Z"), "2026-08", "00 h 30 le 1er août à Paris (UTC+2, heure d'été)");
    assert.equal(monthKey(monthStart(Date.parse("2026-01-15T00:00:00Z"), -1)), "2025-12");
    assert.equal(monthStart(Date.parse("2026-07-15T00:00:00Z")).toISOString(), "2026-06-30T22:00:00.000Z", "minuit le 1er juillet à Paris");
  });
});

describe("core/result : décomposition du résultat", () => {
  test("les trois parts s'additionnent exactement au résultat", () => {
    const d = (x: string) => Dec.from(x);
    const positions = [
      { quantity: d("10"), price: d("8"), unrealizedPnl: d("-15.5") },
      { quantity: d("0"), price: d("2000"), unrealizedPnl: d("0") },          // plus détenu : exclu
      { quantity: d("50"), price: null, unrealizedPnl: null },               // sans cours : exclu
    ];
    const r = splitResult(d("-858.58"), positions, d("-6029.32"));
    assert.equal(r.current.toFixed(2), "-15.50");
    assert.equal(r.current.add(r.perps).add(r.rest).toFixed(2), "-858.58");
  });
});
