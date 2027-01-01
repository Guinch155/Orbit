import { test } from "node:test";
import assert from "node:assert/strict";
import { EN as PUBLIC_EN } from "../src/ui/i18n-en";
import { FISCAL_EN } from "#fiscal/en";

const EN = { ...PUBLIC_EN, ...FISCAL_EN };

test("dictionnaire anglais : aucune clé avec des espaces en bord (tr les cherche sans, elles seraient ignorées)", () => {
  const bad = Object.keys(EN).filter((k) => k !== k.trim());
  assert.deepEqual(bad, []);
});
