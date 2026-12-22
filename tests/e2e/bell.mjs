// Notifications regroupées dans la cloche : aucune dans les pages, clic = destination, × = définitif.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxbl", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxbl", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ osmosis: { eur: 0.5 }, cosmos: { eur: 5 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/dashboard"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "o", name: "Keplr Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([
    { id: "1", walletId: "o", timestamp: "2023-07-01T10:00:00Z", type: "BUY", asset: "osmo", quantity: "200", fiatValue: "100", currency: "EUR", source: "sync:osmosis", externalId: "1", status: "OK" },
    { id: "2", walletId: "o", timestamp: "2023-07-02T10:00:00Z", type: "TRANSFER_OUT", asset: "atom", quantity: "3", currency: "EUR", source: "sync:osmosis", externalId: "2", status: "OK", notes: "Vers cosmos1quelconque0000000000000000000000000000" }]);
  // 100 OSMO d'origine inconnue (50 €) et 0,00001 OSMO de poussière ailleurs
  await r.balances.replaceForWallet("o", [{ asset_id: "osmo", liquid: "300", staked: "0", unbonding: "0", pending_rewards: "0" }]); });
/* guide terminé */ await page.goto(url + "#/dashboard"); await page.waitForTimeout(1000); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
console.log("notifications dans le Dashboard :", await page.locator(".notice").count());
const count = async () => (await page.locator(".bell-count").textContent().catch(() => "0")).trim();
console.log("compteur de la cloche :", await count());
await page.locator("button.bell").click(); await page.waitForTimeout(400);
console.log("panneau :", (await page.locator(".bell-item .bell-text").allTextContents()).map((t) => t.slice(0, 90)).join(" | "));
await page.locator(".bell-panel").screenshot({ path: "/tmp/bell.png" });
await page.locator(".bell-item").filter({ hasText: "Origine à justifier" }).locator(".bell-text").click(); await page.waitForTimeout(1200);
console.log("clic sur « Origine à justifier » → page :", page.url().split("#")[1]);
await page.locator("button.bell").click(); await page.waitForTimeout(300);
const before = await count();
await page.locator(".bell-item").first().locator("button[aria-label='Fermer cette notification']").click(); await page.waitForTimeout(1500);
await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(4000);
console.log(`fermeture définitive : ${before} → ${await count()} après rechargement`);
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
