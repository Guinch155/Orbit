import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDuration } from "../src/ui/pages/Portfolio";

test("durée de projection libre : années ou mois", () => {
  assert.equal(parseDuration("3"), 3);
  assert.equal(parseDuration("3 ans"), 3);
  assert.equal(parseDuration("1,5 an"), 1.5);
  assert.equal(parseDuration("18 mois"), 1.5);
  assert.equal(parseDuration("6m"), 0.5);
  assert.equal(parseDuration("0"), null);
  assert.equal(parseDuration("80 ans"), null);
  assert.equal(parseDuration("bientôt"), null);
});
