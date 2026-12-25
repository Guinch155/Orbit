// Parcours : wallet TAO + « Ajouter une opération » (THETA → TAO, € → TAO).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxop", { recursive: true, force: true }); // toujours le même point de départ
const ctx = await chromium.launchPersistentContext("/tmp/pxop", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.endsWith("/search")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ coins: [{ id: "bittensor", name: "Bittensor", symbol: "TAO", market_cap_rank: 30, thumb: null, large: null }] }) }); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ "theta-token": { eur: 1 }, bittensor: { eur: 300 }, cosmos: { eur: 5 } }) }); return route.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/wallets"); await page.waitForTimeout(1500);
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0"); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "hub", name: "Keplr", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  await r.settings.set("exchange_active:okx", "1");
  await r.transactions.insertMany([
    { id: "b", walletId: "okx", timestamp: "2026-11-01T10:00:00Z", type: "BUY", asset: "theta", quantity: "1000", fiatValue: "1500", currency: "EUR", source: "manual", externalId: "b", status: "OK" },
    { id: "s", walletId: "hub", timestamp: new Date(Date.now() - 86400000).toISOString(), type: "TRANSFER_OUT", asset: "atom", quantity: "30", currency: "EUR", source: "sync:cosmoshub", externalId: "s", txHash: "S", status: "OK", notes: "Vers cosmos1quelconque0000000000000000000000000000" }]); });
await page.waitForTimeout(800); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(1200);
/* guide terminé */ await page.goto(url + "#/wallets"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
console.log("page :", page.url().split("#")[1], await page.evaluate(async () => { const s = await window.__portfoliox.app.settings(); return [s.onboarding_active, s.onboarding_done, s.onboarding_step]; }));
// 1) wallet TAO par l'interface
await page.locator("button:has-text('Ajouter un wallet')").first().click(); await page.waitForTimeout(400);
await page.locator(".modal input.mono").first().fill("5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"); await page.waitForTimeout(500); /* réseau reconnu tout seul */ if (await page.locator(".modal select").count()) throw new Error("adresse Bittensor pas reconnue"); await page.locator(".modal label.field", { hasText: "Nom" }).locator("input").fill("Wallet TAO"); await page.waitForTimeout(400);
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(1500);
console.log("wallet TAO :", await page.evaluate(async () => { const w = (await window.__portfoliox.repos.wallets.all()).find((x) => x.network === "bittensor"); return w ? `${w.name} · actif ${(await window.__portfoliox.app.settings())[`exchange_active:${w.id}`]}` : "ABSENT"; }));
// 2) opérations sur OKX par le formulaire
if (!(await page.locator(".exchange-account").count())) { await page.locator("text=OKX").first().click(); await page.waitForTimeout(800); }
const okxPanel = page.locator(".exchange-account").filter({ hasText: "THETA" }).first();
for (const [gq, ga, rq, ra] of [["600", "THETA", "2", "TAO"], ["200", "EUR", "0,65", "TAO"]]) {
  await okxPanel.locator("button:has-text('Ajouter une opération')").click(); await page.waitForTimeout(400);
  await page.locator(".modal input[aria-label=\"J'ai donné : quantité\"]").fill(gq);
  await page.locator(".modal input[aria-label=\"J'ai reçu : quantité\"]").fill(rq);
  for (const [i, sym] of [[0, ga], [1, ra]]) {
    await page.locator(".modal .token-picker-btn").nth(i).click(); await page.waitForTimeout(200);
    await page.locator(".token-picker-panel input").fill(sym); await page.waitForTimeout(900);
    await page.locator(`.token-picker-panel .tp-item:has(strong:text-is("${sym}"))`).first().click(); await page.waitForTimeout(300);
  }
  await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(1200);
}
await page.waitForTimeout(500);
const t1 = Date.now(); let cell = "";
while (Date.now() - t1 < 20000) { cell = (await okxPanel.locator("tbody").first().textContent()).replace(/\s+/g, " "); if (/TAO2,65/.test(cell)) break; await page.waitForTimeout(250); }
console.log("OKX :", cell, "· après", Date.now() - t1, "ms");
if (!/TAO2,65/.test(cell) || !/THETA400/.test(cell)) throw new Error("quantités du compte non mises à jour");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
