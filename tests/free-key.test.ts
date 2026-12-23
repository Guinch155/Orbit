/** Clés gratuites : quel réseau en demande une, et ce qui est reconnu comme une clé (exemples inventés). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyIn, missingKey } from "../src/ui/free-key-core";
test("clé manquante selon le réseau", () => {
  assert.equal(missingKey("base", {}), "alchemy"); assert.equal(missingKey("base", { blockscout_api_key: "x" }), "alchemy"); assert.equal(missingKey("base", { alchemy_api_key: "x" }), null);
  for (const n of ["arbitrum", "optimism", "scroll", "unichain"]) { assert.equal(missingKey(n, {}), "blockscout"); assert.equal(missingKey(n, { blockscout_api_key: "x" }), null); }
  for (const n of ["ethereum", "arc", "cosmoshub", "bitcoin", "solana", "theta"]) assert.equal(missingKey(n, {}), null, n);
});
test("clé reconnue ; un texte qui pourrait être un mot de passe n'est jamais envoyé seul", () => {
  assert.deepEqual(keyIn("blockscout", " proapi_ExempleInvente123 \n"), { key: "proapi_ExempleInvente123", sure: true });
  assert.equal(keyIn("blockscout", "MotDePasseTresLongQuiNEstPasUneCle"), null);
  assert.deepEqual(keyIn("alchemy", "https://base-mainnet.g.alchemy.com/v2/abcdefghijklmnopqrstuvwxyz012345"), { key: "abcdefghijklmnopqrstuvwxyz012345", sure: true });
  assert.deepEqual(keyIn("alchemy", "abcdefghijklmnopqrstuvwxyz012345"), { key: "abcdefghijklmnopqrstuvwxyz012345", sure: false });
  for (const t of ["bonjour", "une phrase avec des mots assez longue", "0x5a4f17291f5ec57ecdb6033ab595c60614520e41"]) assert.equal(keyIn("alchemy", t), null, t);
});
