// « Ton staking » : la valeur affichée est celle de la part stakée.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxsv", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxsv", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ "injective-protocol": { eur: 6.77 }, cosmos: { eur: 1.28 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/portfolio"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "inj", name: "Injective", network: "injective", address: "inj1sk7h3cvpp0kdj63kczf0xmaf7k6ul8qqqqqqqq", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([{ id: "b", walletId: "inj", timestamp: "2025-01-01T10:00:00Z", type: "BUY", asset: "inj", quantity: "630", fiatValue: "5000", currency: "EUR", source: "manual", externalId: "b", status: "OK" }]);
  await r.balances.replaceForWallet("inj", [{ asset_id: "inj", liquid: "430", staked: "200", unbonding: "0", pending_rewards: "0" }]); });
/* guide terminé */ await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
const row = page.locator(".stk-row, [class*=stk]").filter({ hasText: "INJ" }).first();
console.log("ligne INJ :", (await page.locator("section, div").filter({ hasText: /^INJ/ }).locator(".stk-val").first().textContent().catch(() => "?")), "· attendu 200 × 6,77 = 1 354,00 € (et non 630 × 6,77 = 4 265,10 €)");
console.log("en-tête :", (await page.locator("text=stakés").first().textContent()).replace(/\s+/g, " ").slice(0, 60));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
