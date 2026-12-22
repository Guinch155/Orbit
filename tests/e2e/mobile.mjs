// Affichage sur téléphone (taille d'un Galaxy S23 : 360 × 780) : chaque page, captures.
import { chromium, devices } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxmob", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxmob", { locale: "fr-FR",  ...devices["Galaxy S9+"], viewport: { width: 360, height: 780 } });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 2.3 }, "injective-protocol": { eur: 6.4 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.evaluate(async () => { const r = window.__portfoliox.repos; const iso = new Date().toISOString();
  await r.settings.set("last_backup_at", iso);
  await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: iso, lastSync: null, syncCursor: null });
  await r.settings.set("exchange_active:okx", "1");
  const txs = [{ id: "b", walletId: "okx", timestamp: "2026-01-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "8000", fiatValue: "20000", currency: "EUR", source: "manual", externalId: "b", status: "OK" },
    { id: "c", walletId: "okx", timestamp: "2026-02-01T10:00:00Z", type: "BUY", asset: "inj", quantity: "300", fiatValue: "2500", currency: "EUR", source: "manual", externalId: "c", status: "OK" }];
  for (let i = 0; i < 8; i++) txs.push({ id: "r" + i, walletId: "okx", timestamp: new Date(Date.now() - i * 20 * 86400000).toISOString(), type: "STAKING_REWARD", asset: "atom", quantity: "3.5", fiatValue: "8", currency: "EUR", source: "manual", externalId: "r" + i, status: "OK" });
  await r.transactions.insertMany(txs); });
await page.waitForTimeout(800);
const over = [];
for (const r of ["dashboard", "portfolio", "performance", "transactions", "taxes", "wallets", "import", "settings", "liens", "methode"]) {
  await page.goto(url + "#/" + r); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth }));
  if (w.doc > w.vw + 1) over.push(`${r} (${w.doc}px)`);
  await page.screenshot({ path: `/tmp/orbit-e2e-mob-${r}.png` });
}
// Menu latéral : remplace les anciens onglets du bas.
await page.goto(url + "#/dashboard"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
await page.locator(".menu-btn").click(); await page.waitForTimeout(400);
await page.screenshot({ path: "/tmp/orbit-e2e-mob-plus.png" });
await page.locator(".drawer [data-nav=wallets]").click(); await page.waitForTimeout(1500);
if (!page.url().endsWith("#/wallets") || await page.locator(".drawer.on").count()) throw new Error("navigation Wallets");
await page.locator(".menu-btn").click(); await page.locator(".drawer [data-nav=dashboard]").click(); await page.waitForTimeout(1500);
if (!page.url().endsWith("#/dashboard") || await page.locator(".drawer.on").count()) throw new Error("retour Dashboard");
console.log("débordement horizontal :", over.length ? over.join(", ") : "aucun");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close(); if (over.length || errs.length) process.exitCode = 1;
