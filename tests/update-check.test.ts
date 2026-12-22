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

test("vérification : en-tête User-Agent envoyé, et secours par la page « dernière version » si l'API refuse", async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  (globalThis as { window?: unknown }).window = { dispatchEvent: () => true };
  const { checkForUpdate } = await import("../src/ui/update-check");
  const seen: Record<string, string>[] = [];
  // API refusée (403), page « latest » redirigée vers le tag
  const f = async (url: string, init?: RequestInit) => {
    seen.push((init?.headers ?? {}) as Record<string, string>);
    if (url.includes("api.github.com")) return new Response("", { status: 403 });
    const r = new Response("", { status: 200 });
    Object.defineProperty(r, "url", { value: "https://github.com/Guinch155/Orbit/releases/tag/v9.8.7" });
    return r;
  };
  const u = await checkForUpdate(true, f as never);
  assert.equal(u.latest, "9.8.7");
  assert.equal(u.error, undefined);
  assert.ok(seen.every((h) => h["User-Agent"]), "User-Agent toujours donné");
});

test("mise à jour native : pas d'annonce avant la disponibilité du fichier de l'appareil", async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  (globalThis as { window?: unknown }).window = { dispatchEvent: () => true };
  const { checkForUpdate } = await import("../src/ui/update-check");
  const android = { tauri: true, ua: "Mozilla/5.0 (Linux; Android 14)" };
  const response = (tag: string, names: string[]) => async () => new Response(JSON.stringify({
    tag_name: tag, html_url: "https://github.com/Guinch155/Orbit/releases/tag/" + tag,
    assets: names.map(name => ({ name })),
  }));
  const initial = await checkForUpdate(true, response("v9.9.9", ["Orbit_9.9.9_x64-setup.exe"]), android);
  assert.equal(initial.latest, null);
  const available = await checkForUpdate(true, response("v9.9.9", ["Orbit_9.9.9_android.apk"]), android);
  assert.equal(available.latest, "9.9.9");
  assert.equal(available.file, "Orbit_9.9.9_android.apk");
  const pending = await checkForUpdate(true, response("v9.9.10", ["Orbit_9.9.10_x64-setup.exe"]), android);
  assert.equal(pending.latest, null);
  assert.equal(pending.file, null);
  const redirect = await checkForUpdate(true, async url => {
    if (url.includes("api.github.com")) return new Response("", { status: 403 });
    const r = new Response("", { status: 200 });
    Object.defineProperty(r, "url", { value: "https://github.com/Guinch155/Orbit/releases/tag/v9.9.10" });
    return r;
  }, android);
  assert.equal(redirect.latest, null);
  const published = await checkForUpdate(true, response("v9.9.10", ["Orbit_9.9.10_android.apk"]), android);
  assert.equal(published.latest, "9.9.10");
  assert.equal(published.file, "Orbit_9.9.10_android.apk");
  const kept = await checkForUpdate(true, async url => {
    if (url.includes("api.github.com")) return new Response("", { status: 403 });
    const r = new Response("", { status: 200 });
    Object.defineProperty(r, "url", { value: "https://github.com/Guinch155/Orbit/releases/tag/v9.9.10" });
    return r;
  }, android);
  assert.equal(kept.latest, "9.9.10", "déjà vue avec son fichier : l'annonce reste");
  assert.equal(kept.file, "Orbit_9.9.10_android.apk");
});
