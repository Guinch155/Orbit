// Nouvelle version : la réponse de GitHub est simulée (version 9.9.9 inventée) → cloche + Réglages.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const dir = "/tmp/pxupd"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 850 } });
import assert from "node:assert/strict";
let calls = 0;
await ctx.route(/^https:\/\//, (r) => {
  if (r.request().url().startsWith("https://api.github.com/repos/Guinch155/Orbit/releases/latest")) {
    calls++;
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ tag_name: "v9.9.9", html_url: "https://github.com/Guinch155/Orbit/releases/tag/v9.9.9", assets: [{ name: "Orbit.html" }, { name: "Orbit_9.9.9_x64-setup.exe" }] }) });
  }
  return r.fulfill({ status: 503, body: "" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0); await page.waitForTimeout(2500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); await a.setSetting("welcome_seen", "1"); await window.__portfoliox.flush?.(); });
await page.goto(URL0 + "#/dashboard"); await page.reload(); await page.waitForTimeout(6000);
assert.equal(calls, 1, "vérification activée par défaut");
await page.goto(URL0 + "#/settings");
assert.equal(await page.locator(".update-status input[type=checkbox]").isChecked(), true);
await page.locator(".update-status input[type=checkbox]").click(); await page.waitForTimeout(500);
await page.evaluate(async () => { localStorage.removeItem("orbit_update"); await window.__portfoliox.flush?.(); });
await page.reload(); await page.waitForTimeout(6000);
assert.equal(calls, 1, "désactivée : plus aucun appel"); calls = 0;
await page.goto(URL0 + "#/settings");
await page.locator(".update-status input[type=checkbox]").click(); await page.waitForTimeout(800);
await page.evaluate(() => window.__portfoliox.flush?.());
await page.reload(); await page.waitForTimeout(11000);
assert.equal(calls, 1, "contrôle après consentement");
console.log("requêtes GitHub :", calls);
await page.locator(".bell").first().click(); await page.waitForTimeout(600);
const bell = await page.locator(".bell-panel").innerText().catch(() => "");
assert.match(bell, /9\.9\.9/, "notification de version");
await page.screenshot({ path: "/tmp/update-bell.png" });
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(1500);
assert.match(await page.locator(".update-status").innerText(), /9\.9\.9/);
await page.locator(".update-status").scrollIntoViewIfNeeded(); await page.screenshot({ path: "/tmp/update-settings.png" });
await page.reload(); await page.waitForTimeout(10000);
assert.equal(calls, 1, "pas de requête avant cinq minutes");
// cas d'une version sortie après la dernière vérification (2 h plus tôt : « à jour ») : revue à l'ouverture
await page.evaluate(() => { const u = JSON.parse(localStorage.getItem("orbit_update")); u.checked = Date.now() - 2 * 3600_000; localStorage.setItem("orbit_update", JSON.stringify(u)); });
await page.reload(); await page.waitForTimeout(10000);
assert.equal(calls, 2, "revérification après deux heures");
assert.deepEqual(errs, []); await ctx.close();
