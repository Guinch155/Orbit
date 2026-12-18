// Nouvelle version : la réponse de GitHub est simulée (version 9.9.9 inventée) → cloche + Réglages.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = "file:///home/claude/portfoliox/dist-single/Orbit.html";
const dir = "/tmp/pxupd"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 850 } });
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
await page.goto(URL0 + "#/dashboard"); await page.reload(); await page.waitForTimeout(11000);
console.log("requêtes GitHub :", calls);
await page.locator(".bell").first().click(); await page.waitForTimeout(600);
const bell = await page.locator(".bell-panel").innerText().catch(() => "");
console.log("cloche :", bell.split("\n").filter((l) => /version/i.test(l)).join(" | "));
await page.screenshot({ path: "/tmp/update-bell.png" });
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(1500);
console.log("réglages :", (await page.locator(".update-status").innerText()).replace(/\n/g, " / "));
await page.locator(".update-status").scrollIntoViewIfNeeded(); await page.screenshot({ path: "/tmp/update-settings.png" });
await page.reload(); await page.waitForTimeout(10000);
console.log("pas de nouvelle requête dans la journée :", calls === 1);
console.log("erreurs JS", errs); await ctx.close();
