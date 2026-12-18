import { test } from "node:test";
import assert from "node:assert/strict";
import { isIdle, lockSupported, noDeviceLock, readLock } from "../src/ui/lock-core";

test("verrouillage : téléphone Android seulement", () => {
  assert.equal(lockSupported(), false); // ni PC ni version HTML
  assert.equal(readLock(), null);
});

test("inactivité et téléphone sans verrouillage d'écran", () => {
  const cfg = { v: 2 as const, minutes: 5, atStart: true };
  assert.equal(isIdle(cfg, 0, 4 * 60_000), false);
  assert.equal(isIdle(cfg, 0, 5 * 60_000), true);
  assert.equal(isIdle({ ...cfg, minutes: 0 }, 0, 10 * 3600_000), false); // « Jamais »
  assert.equal(noDeviceLock(new Error("BIOMETRIC_ERROR_NONE_ENROLLED")), true);
  assert.equal(noDeviceLock(new Error("User canceled")), false);
});
