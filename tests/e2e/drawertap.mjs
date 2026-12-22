// Téléphone : un appui sur ☰ ouvre le menu tout de suite et il reste ouvert ; la page derrière ne s'anime plus.
import { chromium, devices } from "playwright";
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto((process.argv[2] ?? new URL("../../", import.meta.url).href + "dist-single/Orbit.html") + "?demo#/dashboard"); await page.waitForTimeout(5000);
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
await page.locator(".menu-btn").tap(); await page.waitForTimeout(600);
const open = await page.locator(".drawer.on").count();
console.log("appui → ouvert et resté ouvert :", open === 1, "| animations de la page en pause :", await page.evaluate(() => document.body.classList.contains("drawer-open")));
if (!open) fail("le menu ne reste pas ouvert");
await page.locator(".drawer-veil").tap({ position: { x: 380, y: 400 } }); await page.waitForTimeout(500);
console.log("appui sur le voile → fermé :", (await page.locator(".drawer.on").count()) === 0, "| pause levée :", await page.evaluate(() => !document.body.classList.contains("drawer-open")));
// navigation par le menu
await page.locator(".menu-btn").tap(); await page.waitForTimeout(500);
await page.locator(".drawer [data-nav=wallets]").tap(); await page.waitForTimeout(1200);
console.log("navigation depuis le menu :", page.url().split("#")[1], "| menu fermé :", (await page.locator(".drawer.on").count()) === 0);
console.log(errs.length ? "erreurs JS " + errs.join(" | ") : "aucune erreur JS");
await browser.close();
