import { test } from "node:test";
import assert from "node:assert/strict";
import { encryptBackup, decryptBackupFlexible } from "../src/ui/backup-crypto";

test("déchiffrement tolérant : espace final, majuscule du clavier, mot de passe enregistré", async () => {
  const enc = await encryptBackup('{"a":1}', "motdepasse123");
  assert.equal(await decryptBackupFlexible(enc, "motdepasse123 "), '{"a":1}');
  assert.equal(await decryptBackupFlexible(enc, "Motdepasse123"), '{"a":1}');
  assert.equal(await decryptBackupFlexible(enc, "faux", "motdepasse123"), '{"a":1}');
  await assert.rejects(decryptBackupFlexible(enc, "faux", "autre"), /Mot de passe incorrect/);
});
