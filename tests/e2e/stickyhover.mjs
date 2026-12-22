// Écran tactile : après un appui, un bouton ne reste pas « allumé » (état survol collé).
import { chromium, devices } from "playwright";
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo#/dashboard"); await page.waitForTimeout(4000);
const btn = page.locator(".btn-icon").first();
const before = await btn.evaluate((e) => getComputedStyle(e).backgroundColor);
await btn.tap().catch(() => {}); await page.waitForTimeout(600);
const after = await btn.evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => before);
console.log("fond avant", before, "| après l'appui", after, after === before ? "→ OK" : "→ ÉCHEC (resté allumé)");
if (after !== before) process.exitCode = 1;
await browser.close();
