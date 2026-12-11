import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBackupJson } from "../src/database/browser-store";

const good = JSON.stringify({ format: "orbit-backup", version: 1, wallets: [{ name: "a } { \" b" }] });

test("sauvegarde normale", () => assert.deepEqual(parseBackupJson(good), JSON.parse(good)));
test("marque BOM et espaces", () => assert.deepEqual(parseBackupJson("﻿\n " + good + "\n"), JSON.parse(good)));
test("reste d'un ancien fichier plus long derrière (fichier non vidé)", () => {
  assert.deepEqual(parseBackupJson(good + `ld":"x"}],"settings":{}}`), JSON.parse(good));
});
test("contenu enregistré comme liste d'octets", () => {
  const bytes = Object.fromEntries([...new TextEncoder().encode(good)].map((b, i) => [String(i), b]));
  assert.deepEqual(parseBackupJson(JSON.stringify(bytes)), JSON.parse(good));
});
test("fichier coupé : message clair", () => {
  assert.throws(() => parseBackupJson(good.slice(0, 30)), /coupé/);
});
test("autre chose : message clair", () => {
  assert.throws(() => parseBackupJson("bonjour"), /aucune donnée JSON/);
});
