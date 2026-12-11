import { test } from "node:test";
import assert from "node:assert/strict";
import { Dec } from "../src/core/decimal/decimal";
import { projectTokens } from "../src/core/projection";

test("projection : rewards non réinvestis, linéaires", () => {
  const r = projectTokens({ quantity: Dec.from("1000"), staked: Dec.from("800"), apr: 0.2, compound: false, years: 5 });
  assert.equal(r.toFixed(2), "1800.00"); // 200 liquides + 800 × 2
});
test("projection : réinvestis chaque jour", () => {
  const r = projectTokens({ quantity: Dec.from("100"), staked: Dec.from("100"), apr: 0.1, compound: true, years: 1 });
  assert.equal(r.toFixed(2), "110.52");
});
test("projection : sans staking, la quantité ne bouge pas", () => {
  assert.equal(projectTokens({ quantity: Dec.from("3"), staked: Dec.ZERO, apr: 0.2, compound: true, years: 10 }).toFixed(0), "3");
  assert.equal(projectTokens({ quantity: Dec.from("3"), staked: Dec.from("3"), apr: 0, compound: true, years: 10 }).toFixed(0), "3");
});
