// Gain d'une position dont une partie est à coût manquant : calculé sur les lots connus.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxkg", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxkg", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ osmosis: { eur: 0.917 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/portfolio"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "o", name: "Keplr Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  // 100 achetés 80 € (0,80 €) ; solde 120 → 20 à coût manquant
  await r.transactions.insertMany([{ id: "1", walletId: "o", timestamp: "2025-07-01T10:00:00Z", type: "BUY", asset: "osmo", quantity: "100", fiatValue: "80", currency: "EUR", source: "sync:osmosis", externalId: "1", status: "OK" }]);
  await r.balances.replaceForWallet("o", [{ asset_id: "osmo", liquid: "120", staked: "0", unbonding: "0", pending_rewards: "0" }]); });
/* guide terminé */ await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
const row = page.locator("tbody tr").filter({ hasText: "OSMO" }).first();
console.log("ligne :", (await row.textContent()).replace(/\s+/g, " ").slice(0, 220));
console.log("attendu : gain = 100 × cours − 80 € (lots connus seulement)");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
