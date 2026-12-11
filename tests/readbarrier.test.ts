import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildReferenceApp } from "./fixtures/reference";
import "./helpers";

describe("Barrière de lecture pendant un rebuild des rapprochements", () => {
  test("une lecture lancée pendant le rebuild renvoie l'état final, jamais un état intermédiaire", async () => {
    const { app } = await buildReferenceApp();
    const final = (await app.dashboard()).global.value.toFixed(2);
    (app as unknown as { changed(): void }).changed();
    const rebuild = app.rebuildReconciliation();          // pas attendu : la lecture part pendant
    const during = (await app.dashboard()).global.value.toFixed(2);
    await rebuild;
    assert.equal(during, final);
    const txsDuring = app.transactions();
    await app.rebuildReconciliation();
    assert.ok((await txsDuring).length > 0);
  });
  test("deux rebuilds lancés en même temps s'enchaînent (pas d'entrelacement)", async () => {
    const { app } = await buildReferenceApp();
    const [a, b] = await Promise.all([app.rebuildReconciliation(), app.rebuildReconciliation()]);
    assert.equal(typeof a, "number"); assert.equal(typeof b, "number");
    assert.equal((await app.dashboard()).global.value.toFixed(2), "659.92");
  });
});
