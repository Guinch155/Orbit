// Téléphone : barre de synchro sous l'en-tête sur toutes les pages, bouton « Arrêter » qui arrête vraiment.
import { chromium } from "playwright";
const ctx = await chromium.launchPersistentContext("/tmp/pxtx", { locale: "fr-FR",  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await ctx.route(/^https:\/\//, () => {}); // serveurs qui ne répondent jamais (dYdX bloqué)
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("file:///home/claude/portfoliox/dist-single/Orbit-app-sim.html#/portfolio");
await page.waitForFunction(() => window.__portfoliox?.app, null, { timeout: 90000 });
await page.evaluate(() => { if (!window.__portfoliox.app.isSyncing()) void window.__portfoliox.app.syncAll(); });
await page.waitForSelector(".m-sync", { timeout: 20000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: (process.env.OUT ?? "/tmp") + "/syncbar.png" });
const box = await page.locator(".m-sync").boundingBox();
for (const p of ["#/transactions", "#/dashboard"]) { await page.evaluate((h) => (location.hash = h), p); await page.waitForTimeout(800); if (!(await page.locator(".m-sync").isVisible())) errs.push("barre absente sur " + p); }
await page.locator(".m-sync button").click();
await page.waitForFunction(() => !window.__portfoliox.app.isSyncing(), null, { timeout: 15000 }).catch(() => errs.push("synchro pas arrêtée"));
const gone = !(await page.locator(".m-sync").count());
console.log("barre :", JSON.stringify(box), "· arrêtée et barre disparue :", gone, "· erreurs :", errs);
await ctx.close();
process.exit(gone && !errs.length ? 0 : 1);
