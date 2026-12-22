import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxms", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxms", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 8 }, osmosis: { eur: 0.5 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/dashboard"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "b", name: "Binance", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  await r.wallets.insert({ id: "o", name: "Keplr Osmosis", network: "osmosis", address: "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([
    { id: "1", walletId: "b", timestamp: "2023-01-10T10:00:00Z", type: "BUY", asset: "atom", quantity: "40", fiatValue: "400", currency: "EUR", source: "import:binance", externalId: "1", status: "OK" },
    { id: "2", walletId: "o", timestamp: "2023-07-01T10:00:00Z", type: "BUY", asset: "osmo", quantity: "200", fiatValue: "100", currency: "EUR", source: "sync:osmosis", externalId: "2", status: "OK" }]);
  await r.balances.replaceForWallet("o", [{ asset_id: "osmo", liquid: "300", staked: "0", unbonding: "0", pending_rewards: "0" }]); });
await page.waitForTimeout(1500); await page.goto(url + "#/wallets"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
for (const t of ["Écart non expliqué"]) console.log(t, "→", (await page.locator(`text=${t}`).first().textContent().catch(() => "ABSENT")).replace(/\s+/g, " ").slice(0, 200));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
