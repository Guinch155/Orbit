// Parcours : liste centrale des saisies manuelles (ajout crypto → crypto, modification, suppression).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxsa", { recursive: true, force: true }); // toujours le même point de départ
import { pickToken, searchRoute } from "./_pick.mjs";
const ctx = await chromium.launchPersistentContext("/tmp/pxsa", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => { const j = searchRoute(new URL(r.request().url())); return j ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) }) : r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/import"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/import"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  await r.settings.set("exchange_active:okx", "1");
  await r.transactions.insertMany([{ id: "m1", walletId: "okx", timestamp: "2026-11-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "40", fiatValue: "200", currency: "EUR", source: "manual", externalId: "m1", status: "OK" }]); });
/* guide terminé */ await page.goto(url + "#/import"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
const panel = page.locator("section.panel").filter({ hasText: "Tes saisies manuelles" });
await panel.locator("button:has-text('Ajouter une saisie')").click(); await page.waitForTimeout(500);
await page.locator(".modal input[aria-label=\"J'ai donné : quantité\"]").fill("10"); await pickToken(page, 0, "ATOM");
await page.locator(".modal input[aria-label=\"J'ai reçu : quantité\"]").fill("0,2"); await pickToken(page, 1, "TAO");
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(1500);
console.log("liste :", (await panel.locator(".manual-op").allTextContents()).map((t) => t.replace(/\s+/g, " ")).join(" | "));
await panel.screenshot({ path: "/tmp/saisies.png" });
await panel.locator(".row").first().locator("input[type=checkbox]").check();
await panel.locator("button:has-text('Supprimer la sélection')").click(); await page.waitForTimeout(1500);
console.log("après suppression :", (await panel.locator(".manual-op").allTextContents()).map((t) => t.replace(/\s+/g, " ")).join(" | "));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
