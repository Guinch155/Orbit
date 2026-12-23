/** Mode discret : toute adresse abrégée ou entière est masquée, même quand le préfixe est long. Exemples inventés. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { maskAddresses } from "../src/ui/private-addr";
test("adresses abrégées et entières masquées, textes ordinaires intacts", () => {
  assert.equal(maskAddresses("Neutron · neutron1…9xyz"), "Neutron · neutron1••••");
  assert.equal(maskAddresses("cosmos1ac…9xyz et 0xabcd…12ef"), "cosmos1•••• et 0x••••");
  assert.equal(maskAddresses("stargaze1" + "q".repeat(38)), "stargaze1••••");
  for (const s of ["il y a 2 h", "V1.38.2 du 23/12/2026", "1 nouvelle(s) transaction(s)", "étape 1… suite"]) assert.equal(maskAddresses(s), s);
});
