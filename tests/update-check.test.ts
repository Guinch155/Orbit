import { test } from "node:test";
import assert from "node:assert/strict";
import { fileFor, isNewer, parseVersion } from "../src/ui/update-check";

test("versions comparées nombre par nombre", () => {
  assert.deepEqual(parseVersion("v1.30.0"), [1, 30, 0]);
  assert.deepEqual(parseVersion("1.29"), [1, 29, 0]);
  assert.equal(isNewer("v1.30.0", "1.29.1"), true);
  assert.equal(isNewer("1.29.10", "1.29.9"), true); // pas un tri alphabétique
  assert.equal(isNewer("1.29.1", "1.29.1"), false);
  assert.equal(isNewer("1.28.5", "1.29.0"), false);
  assert.equal(isNewer("n'importe quoi", "1.0.0"), false);
});

test("le bon fichier pour chaque appareil", () => {
  const names = ["Orbit.html", "Orbit_9.9.9_amd64.AppImage", "Orbit_9.9.9_amd64.deb", "Orbit_9.9.9_android.apk", "Orbit_9.9.9_universal.dmg", "Orbit_9.9.9_x64-setup.exe", "Orbit_9.9.9_x64_fr-FR.msi", "SHA256.txt"];
  assert.equal(fileFor(names, { tauri: true, ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }), "Orbit_9.9.9_x64-setup.exe");
  assert.equal(fileFor(names, { tauri: true, ua: "Mozilla/5.0 (Linux; Android 14)" }), "Orbit_9.9.9_android.apk");
  assert.equal(fileFor(names, { tauri: true, ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" }), "Orbit_9.9.9_universal.dmg");
  assert.equal(fileFor(names, { tauri: true, ua: "Mozilla/5.0 (X11; Linux x86_64)" }), "Orbit_9.9.9_amd64.AppImage");
  assert.equal(fileFor(names, { tauri: false, ua: "Mozilla/5.0 (Windows NT 10.0)" }), "Orbit.html");
});
