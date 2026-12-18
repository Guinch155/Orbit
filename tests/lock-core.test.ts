import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPassword, isIdle, isPin, makeLock } from "../src/ui/lock-core";

test("code : empreinte vérifiée, jamais gardée en clair", async () => {
  const c = await makeLock("4821", 5, true, 1000);
  assert.equal(JSON.stringify(c).includes("4821"), false);
  assert.equal(await checkPassword(c, "4821"), true);
  assert.equal(await checkPassword(c, "4822"), false);
  const c2 = await makeLock("4821", 5, true, 1000);
  assert.notEqual(c.hash, c2.hash); // sel aléatoire
});

test("code à 4 chiffres et inactivité", () => {
  assert.equal(isPin("0007"), true);
  assert.equal(isPin("123"), false);
  assert.equal(isPin("12a4"), false);
  const cfg = { v: 1 as const, salt: "", iter: 1, hash: "", minutes: 5, atStart: true };
  assert.equal(isIdle(cfg, 0, 4 * 60_000), false);
  assert.equal(isIdle(cfg, 0, 5 * 60_000), true);
  assert.equal(isIdle({ ...cfg, minutes: 0 }, 0, 10 * 3600_000), false); // « Jamais »
});
