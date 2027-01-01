/**
 * CARACTÉRISATION — fige le comportement ACTUEL d'Orbit sur le jeu de référence,
 * y compris ses écarts connus (voir docs/refonte/JEU_DE_DONNEES.md). Toute modification
 * d'un résultat fera échouer ce test : c'est voulu. Une correction de calcul se fait en
 * mettant à jour l'instantané ET en documentant « avant → après » dans
 * docs/refonte/VERIFICATION_CALCULS.md.
 */
import { FISCAL } from "./helpers/fiscal";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { captureReference } from "./fixtures/capture";
import "./helpers";

describe("Caractérisation : jeu de référence", () => {
  test("résultats identiques à l'instantané figé", async () => {
    const expected = JSON.parse(readFileSync(new URL("./fixtures/reference.snapshot.json", import.meta.url), "utf8"));
    if (!FISCAL) delete expected.tax2023;
    const actual = JSON.parse(JSON.stringify(await captureReference()));
    assert.deepEqual(actual, expected);
  });
  test("déterministe : deux calculs successifs donnent exactement le même résultat", async () => {
    assert.deepEqual(JSON.parse(JSON.stringify(await captureReference())), JSON.parse(JSON.stringify(await captureReference())));
  });
});
