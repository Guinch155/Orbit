import { test } from "node:test";
import assert from "node:assert/strict";
import { check, dialects, render } from "./matrix/generic";

test("import générique : toutes les variantes de format relues sans faute (opérations inventées)", () => {
  const fails: string[] = [];
  let n = 0;
  for (const d of dialects()) {
    n++;
    // séparateur de colonnes « , » avec une virgule dans les nombres : seulement si les cellules sont entre guillemets
    if (d.sep === "," && (d.dec === "," || d.thousands === ",") && d.quote === "none") d.quote = "needed";
    const errs = check(render(d));
    if (errs.length) fails.push(`${JSON.stringify(d)}\n    ${errs.slice(0, 4).join("\n    ")}`);
  }
  console.log(`${n} variantes, ${fails.length} en échec`);
  assert.equal(fails.length, 0, fails.slice(0, 12).join("\n"));
});
