// Portfolio : clic droit → « Toujours afficher (même sans prix) » ; logo Hydro sur les parts de vault.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { seed } from "./_fixture.mjs";
rmSync("/tmp/pxpin", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxpin", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const URL0 = new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href;
await seed(page, URL0, { count: 4 });
await page.evaluate(async () => { const { app, repos, flush } = window.__portfoliox; await app.addTransaction({ type: "BUY", asset: "elys", quantity: "50", fiatValue: "20", currency: "EUR", walletId: (await repos.wallets.all())[0].id, timestamp: "2025-01-01T10:00:00Z" }); await app.setExchangeActive((await repos.wallets.all())[0].id, true); await flush?.(); });
await page.goto(URL0 + "#/dashboard/tokens"); await page.reload();
await page.waitForSelector(".portfolio-table tbody tr", { timeout: 90000 });
// affiche les tokens sans prix, épingle ELYS, puis masque à nouveau les sans-prix
await page.evaluate(() => window.__portfoliox.app.setSetting("portfolio_show_unpriced", "1"));
const row = page.locator(".portfolio-table tbody tr", { hasText: "ELYS" }).first();
await row.waitFor({ timeout: 30000 });
await row.click({ button: "right" });
await page.getByRole("menuitem", { name: /Toujours afficher/ }).click();
await page.evaluate(() => window.__portfoliox.app.setSetting("portfolio_show_unpriced", "0"));
await page.waitForTimeout(4000);
const shown = await page.locator(".portfolio-table tbody tr", { hasText: "ELYS" }).count();
const pin = await page.locator(".portfolio-table tbody tr", { hasText: "ELYS" }).first().textContent();
const hydro = await page.locator(".portfolio-table img[src^='data:image/svg+xml']").count();
await page.screenshot({ path: process.env.OUT ?? "/tmp/pinned.png" });
console.log("ELYS affiché sans prix :", shown > 0, pin?.includes("📌"), "· logos Hydro :", hydro, "· erreurs :", errs);
await ctx.close();
process.exit(shown > 0 && !errs.length ? 0 : 1);
