import { test } from "node:test";
import assert from "node:assert/strict";
import { stakingTokensByMonth, appendPendingLog } from "../src/core/staking-income";
import { Dec } from "../src/core/decimal/decimal";
import { tx } from "./helpers";

// Exemple inventé : le 1er décembre, 40 ATOM étaient à réclamer ; le 3, un claim de 45 ATOM ;
// le 16, 12 ATOM à réclamer. Gagnés en décembre = 45 + 12 − 40 = 17 (et non 45 « reçus »).
const D1 = Date.parse("2026-11-30T23:00:00Z"); // 1er décembre 00:00 à Paris
const now = Date.parse("2026-12-16T18:00:00Z");
const claims = [
  tx("STAKING_REWARD", "atom", "45", { timestamp: "2026-12-03T10:00:00.000Z" }),
  tx("STAKING_REWARD", "atom", "9", { timestamp: "2026-11-20T10:00:00.000Z" }),
  tx("STAKING_REWARD", "atom", "6", { timestamp: "2026-10-20T10:00:00.000Z" }),
] as never;
const pendingNow = new Map([["atom", Dec.from("12")]]);

test("mois en cours avec relevé au 1er : versés + à réclamer − à réclamer au 1er (exact)", () => {
  const r = stakingTokensByMonth({ transactions: claims, log: [{ t: D1 - 3600000, q: { atom: "40" } }], pendingNow, now });
  assert.equal(r.get("2026-12")!.get("atom")!.quantity.toString(), "17");
  assert.equal(r.get("2026-12")!.get("atom")!.exact, true);
  // novembre : 9 versés, + 40 à réclamer à la fin, début inconnu → 49, non exact
  assert.equal(r.get("2026-11")!.get("atom")!.quantity.toString(), "49");
  assert.equal(r.get("2026-11")!.get("atom")!.exact, false);
});
test("sans relevé : les tokens versés dans le mois, sans rien répartir (un mois passé ne bouge plus)", () => {
  const r = stakingTokensByMonth({ transactions: claims, log: [], pendingNow, now });
  assert.equal(r.get("2026-10")!.get("atom")!.quantity.toString(), "6");
  assert.equal(r.get("2026-11")!.get("atom")!.quantity.toString(), "9");
  assert.equal(r.get("2026-12")!.get("atom")!.quantity.toString(), "57"); // 45 + 12 à réclamer
  assert.equal(r.get("2026-12")!.get("atom")!.exact, false);
});
test("relevé : un point par tranche de 3 h, 100 jours gardés", () => {
  let log = appendPendingLog([], 0, new Map([["atom", Dec.from("1")]]));
  log = appendPendingLog(log, 3600000, new Map([["atom", Dec.from("2")]]));
  assert.equal(log.length, 1); assert.equal(log[0]!.q.atom, "2");
  log = appendPendingLog(log, 4 * 3600000, new Map([["atom", Dec.from("3")]]));
  assert.equal(log.length, 2);
  log = appendPendingLog(log, 200 * 86400000, new Map());
  assert.equal(log.length, 1);
});
