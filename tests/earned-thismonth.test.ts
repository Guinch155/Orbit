import { test } from "node:test";
import assert from "node:assert/strict";
import { earnedThisMonth, appendPendingLog } from "../src/core/staking-income";
import { Dec } from "../src/core/decimal/decimal";
import { tx } from "./helpers";

// Exemple inventé : le 1er décembre, 40 ATOM étaient à réclamer ; le 3, un claim de 45 ATOM ;
// le 16, 12 ATOM à réclamer. Gagnés en décembre = 45 + 12 − 40 = 17 (et non 45 « reçus »).
const D1 = Date.parse("2026-11-30T23:00:00Z"); // 1er décembre 00:00 à Paris
const now = Date.parse("2026-12-16T18:00:00Z");
const claims = [tx("STAKING_REWARD", "atom", "45", { timestamp: "2026-12-03T10:00:00.000Z" }), tx("STAKING_REWARD", "atom", "9", { timestamp: "2026-11-20T10:00:00.000Z" })] as never;

test("relevé de la veille du 1er : gagnés = réclamés + à réclamer − à réclamer au 1er (exact)", () => {
  const r = earnedThisMonth({ transactions: claims, log: [{ t: D1 - 3600000, q: { atom: "40" } }], pendingNow: new Map([["atom", Dec.from("12")]]), monthStart: D1, now })!;
  assert.equal(r.get("atom")!.quantity.toString(), "17");
  assert.equal(r.get("atom")!.exact, true);
});
test("premier relevé en cours de mois : mesuré depuis, ramené au mois écoulé (estimé)", () => {
  const t5 = Date.parse("2026-12-05T23:00:00Z");
  const r = earnedThisMonth({ transactions: claims, log: [{ t: t5, q: { atom: "2" } }], pendingNow: new Map([["atom", Dec.from("12")]]), monthStart: D1, now })!;
  // depuis le 5 : 0 réclamé + 12 − 2 = 10 sur ~10,8 j → ramené à ~15,8 j
  const q = Number(r.get("atom")!.quantity.toString());
  assert.ok(q > 14 && q < 15.5, String(q)); assert.equal(r.get("atom")!.exact, false);
});
test("aucun relevé : null (repli)", () => {
  assert.equal(earnedThisMonth({ transactions: claims, log: [], pendingNow: new Map(), monthStart: D1, now }), null);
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
