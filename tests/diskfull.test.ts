import { test } from "node:test";
import assert from "node:assert/strict";
import { isDiskFull } from "../src/services/disk";

test("disque plein reconnu (Windows en français ou anglais, Linux, Android)", () => {
  assert.ok(isDiskFull("failed to write bytes to file at path: C:\\x\\Orbit-donnees.json with error: Espace insuffisant sur le disque. (os error 112)"));
  assert.ok(isDiskFull("There is not enough space on the disk. (os error 112)"));
  assert.ok(isDiskFull("No space left on device (os error 28)"));
  assert.ok(!isDiskFull("Accès refusé. (os error 5)"));
});
