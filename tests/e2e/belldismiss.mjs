// Notifications : la croix fait disparaître la notification tout de suite.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxbell"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1400, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0); await page.waitForTimeout(2500);
await page.locator('input[type="file"]').first().setInputFiles(process.env.BACKUP ?? "/tmp/claude-0/app-backup-rich.json");
await page.waitForSelector(".restored-banner", { timeout: 60000 }).catch(() => {});
await page.evaluate(() => { try { sessionStorage.clear(); } catch {} });
await page.goto(URL0 + "#/dashboard"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(Number(process.env.WAIT ?? 8000));
await page.locator("button.bell").click(); await page.waitForTimeout(500);
const n0 = await page.locator(".bell-item").count();
console.log("notifications:", n0);
if (n0) {
  await page.locator(".bell-item button[aria-label='Fermer cette notification']").first().click();
  await page.waitForTimeout(150);
  console.log("après la croix (150 ms):", await page.locator(".bell-item").count());
}
console.log("erreurs JS", errs); await ctx.close();
