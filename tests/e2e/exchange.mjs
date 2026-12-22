// Parcours « compte d'exchange » : création par l'interface, mouvements, valeur, contrôle de solde.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxex", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxex", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 5 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/wallets"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/wallets"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "hub", name: "Keplr", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([{ id: "a", walletId: "hub", timestamp: "2025-01-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "300", currency: "EUR", source: "manual", externalId: "a", status: "OK" }]);
  await r.balances.replaceForWallet("hub", [{ asset_id: "atom", liquid: "60", staked: "0", unbonding: "0", pending_rewards: "0" }]); });
/* guide terminé */ await page.goto(url + "#/wallets"); await page.waitForTimeout(1200); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
// 1) création du compte par l'interface
await page.locator("button:has-text('Ajouter un wallet')").first().click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: "Compte d'exchange sans adresse…" }).click(); await page.waitForTimeout(200);
console.log("champ adresse masqué :", (await page.locator(".modal input.mono").count()) === 0);
await page.locator(".modal input.input").first().fill("OKX");
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(1200);
const okx = await page.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).find((w) => w.name === "OKX")?.id);
console.log("compte créé :", !!okx, "| actif :", await page.evaluate(async (id) => (await window.__portfoliox.app.settings())[`exchange_active:${id}`], okx));
// 2) mouvements (même méthode que le formulaire « Ajouter une transaction »)
await page.evaluate(async (id) => { const app = window.__portfoliox.app;
  await app.addTransaction({ walletId: "hub", counterWalletId: id, timestamp: "2026-11-08T10:00:00.000Z", type: "INTERNAL_TRANSFER", asset: "atom", quantity: "40", currency: "EUR" });
  await app.addTransaction({ walletId: id, timestamp: "2026-11-09T10:00:00.000Z", type: "BUY", asset: "atom", quantity: "20", fiatValue: "200", currency: "EUR" }); }, okx);
await page.waitForTimeout(500); // l'enregistrement suit la saisie de 150 ms
await page.goto(url + "#/dashboard"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
console.log("Dashboard :", (await page.locator("section.hero, .hero").first().textContent()).replace(/\s+/g, " ").slice(0, 170));
// 3) contrôle de solde
await page.goto(url + "#/wallets"); await page.waitForTimeout(2500);
await page.locator("tr:has-text('OKX') button, .wallet-row:has-text('OKX') button").first().click().catch(() => {}); await page.waitForTimeout(800);
if (!(await page.locator(".exchange-account").count())) { await page.locator("text=OKX").first().click(); await page.waitForTimeout(800); }
console.log("détail du compte :", (await page.locator(".exchange-account tbody").first().textContent().catch(() => "ABSENT")).replace(/\s+/g, " "));
await page.locator(".exchange-account button:has-text(\"Contrôler avec le solde affiché\")").first().click(); await page.waitForTimeout(300);
const input = page.locator(".exchange-account tbody input").first();
await input.fill("55,5"); await input.blur(); await page.waitForTimeout(1500);
console.log("après contrôle :", (await page.locator(".exchange-account tbody tr").first().textContent()).replace(/\s+/g, " "));
await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(3500);
await page.locator("button.bell").click(); await page.waitForTimeout(400);
console.log("notification :", (await page.locator(".bell-item").filter({ hasText: "diffère du solde" }).first().textContent().catch(() => "ABSENTE")).replace(/\s+/g, " ").slice(0, 150));
await page.locator(".exchange-account").first().screenshot({ path: "/tmp/exchange.png" }).catch(() => {});
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
