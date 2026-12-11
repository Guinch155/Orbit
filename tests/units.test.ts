import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { money, formatUnit, setDisplayRates } from "../src/ui/format";
import { cumulativeInUnit } from "../src/ui/format";
import { Dec } from "../src/core/index";

describe("Unité d'affichage (€ / $ / ₿)", () => {
  test("conversion au taux du jour ; « EUR » explicite jamais converti", () => {
    setDisplayRates({ USD: 1.08, BTC: 1 / 74476 });
    assert.equal(money(Dec.from(1000), "EUR").replace(/\s/g, " "), "1 000,00 €");
    assert.match(money(Dec.from(1000), "USD"), /^1\s080,00\s\$$/);
    assert.equal(money(Dec.from(74476), "BTC"), "₿ 1,0000");
    assert.equal(money(Dec.from(10), "BTC"), "₿ 0,00013427");
    assert.equal(money(Dec.from(-74476), "BTC", { sign: true }), "−₿ 1,0000");
  });
  test("taux inconnu : on affiche en euros plutôt qu'un chiffre faux", () => {
    setDisplayRates({ BTC: null });
    assert.match(money(Dec.from(5), "BTC"), /€/);
  });
  test("argent versé cumulé : chaque apport converti au cours de sa date", () => {
    // 100 € versés quand 1 € = 0,00002 ₿, puis 100 € de plus quand 1 € = 0,00001 ₿
    const r = cumulativeInUnit([100, 200], (i) => (i === 0 ? 0.00002 : 0.00001));
    assert.deepEqual(r.map((x) => x.toFixed(6)), ["0.002000", "0.003000"]);
    assert.equal(formatUnit(0.003, "BTC"), "₿ 0,00300000");
  });
});

import { qty } from "../src/ui/format";
describe("Quantités minuscules", () => {
  test("un reward de 0,00000312 stETH ne s'affiche jamais « 0 »", () => {
    assert.equal(qty(Dec.from("0.000003124")), "0,00000312");
    assert.equal(qty(Dec.from("1234.5678")), "1 234,57".replace(" ", "\u202f"));
  });
});
