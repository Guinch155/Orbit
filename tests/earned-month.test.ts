import { test } from "node:test";
import assert from "node:assert/strict";
import { earnedByMonth } from "../src/core/staking-income";
import { tx } from "./helpers";

// Exemple inventé : claim le 1er février (début), puis un claim de 1,0 ATOM (10 €) le 2 avril qui a
// ramassé 60 jours de rewards : il doit être réparti entre février et mars (et un peu d'avril), pas
// tout compté en avril.
test("un claim qui ramasse plusieurs semaines est réparti sur les mois où il a été gagné", () => {
  const w = { walletId: "w1" };
  const m = earnedByMonth([
    tx("STAKING_REWARD", "atom", "0.5", { ...w, timestamp: "2027-02-01T11:00:00.000Z", fiatValue: "5" }),
    tx("STAKING_REWARD", "atom", "1", { ...w, timestamp: "2027-04-02T11:00:00.000Z", fiatValue: "10" }),
  ] as never);
  const feb = m.get("2027-02")!, mar = m.get("2027-03")!, apr = m.get("2027-04")!;
  // 60 jours : 27 en février (après le 1er), 31 en mars, ~2 en avril
  assert.ok(Math.abs(Number(mar.value.toString()) - 10 * 31 / 60) < 0.05, "mars ≈ 31/60 du claim : " + mar.value);
  assert.ok(Number(apr.value.toString()) < 0.5, "avril : seulement 1–2 jours : " + apr.value);
  const total = [...m.values()].reduce((a, e) => a + Number(e.value.toString()), 0); void feb;
  assert.ok(Math.abs(total - 15) < 0.01, "rien de perdu : " + total);
  assert.ok(Math.abs(Number([...m.values()].reduce((a, e) => a + Number(e.tokens.get("atom")!.toString()), 0)) - 1.5) < 1e-9);
});
