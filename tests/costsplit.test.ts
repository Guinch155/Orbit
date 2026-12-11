import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { costSplit } from "../src/core/cost";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

describe("Prix d'achat moyen et prix de revient", () => {
  test("100 ATOM achetés à 5 € + 12 ATOM de rewards : achat 5 €, revient 4,46 €, −10,7 %", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [], now: () => Date.parse("2026-08-01T00:00:00Z") });
    const rows = [{ ...tx("BUY", "atom", 100, { fiatValue: "500", timestamp: "2026-01-05T00:00:00.000Z" }), source: "manual" }];
    for (let m = 2; m <= 7; m++) rows.push({ ...tx("STAKING_REWARD", "atom", 2, { timestamp: `2026-0${m}-15T00:00:00.000Z` }), source: "manual" });
    await app.repos.transactions.insertMany(rows);
    (app as unknown as { changed(): void }).changed();
    const p = (await app.dashboard()).report.positions.find((x) => x.asset === "atom")!;
    const c = costSplit(p);
    assert.equal(c.achat!.toFixed(2), "5.00");
    assert.equal(c.revient!.toFixed(4), (500 / 112).toFixed(4));
    assert.equal(c.baisse!.mul(100).toFixed(1), "10.7");
    const rev = (await app.costHistory("atom")).filter((x) => x.revient).map((x) => x.revient!.toNumber());
    assert.ok(rev.length >= 6 && rev.every((v, i) => i === 0 || v <= rev[i - 1]! + 1e-9), rev.map((v) => v.toFixed(2)).join(" → "));
  });
});
