// Parcours : transfert saisi (Theta → OKX), liste des saisies, modification puis suppression.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxtr", { recursive: true, force: true }); // toujours le même point de départ
import { pickToken, searchRoute } from "./_pick.mjs";
const ctx = await chromium.launchPersistentContext("/tmp/pxtr", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ "theta-token": { eur: 1 } }) }); const sr = searchRoute(u); if (sr) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sr) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/wallets"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/wallets"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "theta", name: "theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  await r.settings.set("exchange_active:okx", "1");
  await r.transactions.insertMany([{ id: "b", walletId: "theta", timestamp: "2024-01-01T10:00:00Z", type: "BUY", asset: "theta", quantity: "1000", fiatValue: "1500", currency: "EUR", source: "manual", externalId: "b", status: "OK" }]);
  await r.balances.replaceForWallet("theta", []); });
/* guide terminé */ await page.goto(url + "#/wallets"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
if (!(await page.locator(".exchange-account").count())) { await page.locator("text=OKX").first().click(); await page.waitForTimeout(800); }
const panel = page.locator(".exchange-account").first();
await panel.locator("button:has-text('Ajouter une opération')").click(); await page.waitForTimeout(400);
await page.locator(".modal button[role=tab]:has-text('Transfert')").click(); await page.waitForTimeout(300);
await page.locator(".modal input[aria-label=\"Quantité arrivée : quantité\"]").fill("1000"); await pickToken(page, 0, "THETA");
await page.locator(".modal").screenshot({ path: "/tmp/transfer.png" });
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(2000);
console.log("saisies :", (await panel.locator(".manual-op").allTextContents()).map((x) => x.replace(/\s+/g, " ")).join(" | "));
console.log("compte :", (await panel.locator("tbody").textContent()).replace(/\s+/g, " "));
await panel.locator(".manual-op").first().locator("button:has-text('Supprimer')").click(); await page.waitForTimeout(2000);
console.log("après suppression :", await panel.locator(".manual-op").count(), "saisie(s)");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
