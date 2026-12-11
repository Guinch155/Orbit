import { test } from "node:test";
import assert from "node:assert/strict";
import { encryptBackup, decryptBackup, isEncryptedBackup } from "../src/ui/backup-crypto";

test("sauvegarde chiffrée : relue avec le bon mot de passe, refusée sinon, illisible en clair", async () => {
  const json = JSON.stringify({ format: "orbit", wallets: [{ address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" }] });
  const enc = await encryptBackup(json, "mon secret");
  assert.ok(isEncryptedBackup(enc));
  assert.ok(!enc.includes("cosmos1sk7h"), "aucune donnée lisible");
  assert.equal(await decryptBackup(enc, "mon secret"), json);
  await assert.rejects(decryptBackup(enc, "faux"), /Mot de passe incorrect/);
  assert.notEqual(await encryptBackup(json, "mon secret"), enc, "sel et vecteur aléatoires");
});
