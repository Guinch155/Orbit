// Parcours « envoi vers mon compte d'exchange » depuis l'onglet Transactions.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxcx", { recursive: true, force: true }); // toujours le même point de départ
const DEPOSIT = "cosmos1okxdeposit9x8w7v6u5t4s3r2q1p0n9m8l7k6";
const ctx = await chromium.launchPersistentContext("/tmp/pxcx", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 5 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/transactions"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/transactions"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async (dep) => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "hub", name: "Keplr", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([
    { id: "a", walletId: "hub", timestamp: "2025-01-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "300", currency: "EUR", source: "manual", externalId: "a", status: "OK" },
    { id: "s1", walletId: "hub", timestamp: "2026-11-08T10:00:00Z", type: "TRANSFER_OUT", asset: "atom", quantity: "30", currency: "EUR", source: "sync:cosmoshub", externalId: "s1", txHash: "S1", status: "OK", notes: `Vers ${dep}` },
    { id: "s2", walletId: "hub", timestamp: "2026-11-09T10:00:00Z", type: "TRANSFER_OUT", asset: "atom", quantity: "10", currency: "EUR", source: "sync:cosmoshub", externalId: "s2", txHash: "S2", status: "OK", notes: `Vers ${dep}` }]);
  await r.balances.replaceForWallet("hub", [{ asset_id: "atom", liquid: "60", staked: "0", unbonding: "0", pending_rewards: "0" }]); }, DEPOSIT);
/* guide terminé */ await page.goto(url + "#/transactions"); await page.waitForTimeout(1000); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(3000);
const v = async () => page.evaluate(async () => (await window.__portfoliox.app.dashboard()).global.value.toFixed(2));
console.log("avant :", await v(), "€ ·", await page.locator("button:has-text(\"vers mon compte d'exchange ?\")").count(), "boutons proposés");
await page.locator("button:has-text(\"vers mon compte d'exchange ?\")").first().click(); await page.waitForTimeout(600);
await page.locator(".modal").screenshot({ path: "/tmp/cexmodal.png" });
await page.locator(".modal select").selectOption("new");
await page.locator(".modal input[type=checkbox]").check(); // mémorisation facultative (décochée par défaut)
await page.locator(".modal button:has-text('Confirmer')").click(); await page.waitForTimeout(3000);
console.log("après :", await v(), "€ ·", await page.locator("button:has-text(\"vers mon compte d'exchange ?\")").count(), "bouton restant (le 2e envoi est reconnu par l'adresse)");
await page.goto(url + "#/wallets"); await page.waitForTimeout(2500);
if (!(await page.locator(".exchange-account").count())) { await page.locator("text=OKX").first().click(); await page.waitForTimeout(800); }
console.log("compte OKX :", (await page.locator(".exchange-account").first().textContent()).replace(/\s+/g, " ").match(/ATOM[^A-Z]*|Adresses de dépôt.*?retirer/g)?.join(" | "));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
