import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxdu", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxdu", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/wallets"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/wallets"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  for (const id of ["a", "b"]) await r.wallets.insert({ id, name: id === "a" ? "Binance" : "Binance (2)", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  const rows = []; for (const w of ["a", "b"]) for (let i = 0; i < 5; i++) rows.push({ id: w + i, walletId: w, timestamp: `2024-0${i + 1}-01T00:00:00Z`, type: "BUY", asset: "atom", quantity: "10", fiatValue: "30", currency: "EUR", source: "import:binance", externalId: w + i, txHash: "H" + i, status: "OK" });
  await r.transactions.insertMany(rows); });
await page.waitForTimeout(1500); await page.goto(url + "#/dashboard"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(4000);
await page.locator("button.bell").click(); await page.waitForTimeout(400);
console.log("Cloche :", (await page.locator(".bell-item").filter({ hasText: "Doublon" }).first().textContent().catch(() => "absent")).replace(/\s+/g, " ").slice(0, 160));
await page.locator(".bell-item").filter({ hasText: "Doublon" }).locator("button:has-text('Régulariser')").click(); await page.waitForTimeout(3000);
console.log("après Régulariser :", await page.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).map((w) => w.name).join(", ")), "| transactions :", await page.evaluate(async () => (await window.__portfoliox.app.activeTransactions()).length), "| notification :", await page.locator(".bell-item").filter({ hasText: "Doublon" }).count());
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
