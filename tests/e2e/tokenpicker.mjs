// « Ajouter une opération » : le token se choisit dans une liste (tes tokens, puis CoinGecko).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxtp", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxtp", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
const searches = [];
await ctx.route(/^https:\/\//, async (route) => {
  const u = new URL(route.request().url());
  const json = (o) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  if (u.pathname.endsWith("/search")) { searches.push(u.searchParams.get("query")); return json({ coins: [
    { id: "hyperliquid", name: "Hyperliquid", symbol: "HYPE", market_cap_rank: 12, thumb: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", large: "https://img.test/hype.png" },
    { id: "hype-meme", name: "Hype Meme", symbol: "HYPEM", market_cap_rank: null, thumb: null, large: null }] }); }
  if (u.pathname.includes("/simple/price")) return json({ hyperliquid: { eur: 59 }, cosmos: { eur: 1.15 } });
  return route.fulfill({ status: 503, body: "" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await r.settings.set("onboarding_done", "1"); await r.settings.set("onboarding_active", ""); await r.settings.set("last_backup_at", now);
  await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  await r.settings.set("exchange_active:okx", "1");
  await r.transactions.insertMany([{ id: "b", walletId: "okx", timestamp: "2026-11-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "10", fiatValue: "12", currency: "EUR", source: "manual", externalId: "b", status: "OK" }]); });
await page.waitForTimeout(800);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.waitForTimeout(500);
await page.goto(url + "#/wallets"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
if (!(await page.locator(".exchange-account").count())) { await page.locator(".wl-main", { hasText: "OKX" }).first().click(); await page.waitForTimeout(800); }
await page.locator(".exchange-account button:has-text('Ajouter une opération')").first().click(); await page.waitForTimeout(500);
const fail = (m) => { console.error("ÉCHEC :", m); process.exitCode = 1; };
console.log("« J'ai donné » par défaut :", await page.locator(".modal .token-picker-btn").nth(0).textContent());
await page.locator(".modal input[aria-label=\"J'ai donné : quantité\"]").fill("88,49");
await page.locator(".modal input[aria-label=\"J'ai reçu : quantité\"]").fill("1,4321");
await page.locator(".modal .token-picker-btn").nth(1).click(); await page.waitForTimeout(300);
console.log("liste sans recherche :", (await page.locator(".token-picker-panel").textContent()).slice(0, 120));
await page.locator(".token-picker-panel input").fill("hype"); await page.waitForTimeout(1200);
await page.screenshot({ path: "/tmp/claude-0/picker.png", clip: { x: 300, y: 80, width: 700, height: 760 } });
const items = await page.locator(".token-picker-panel .tp-item").allTextContents();
console.log("résultats :", items);
await page.locator(".token-picker-panel .tp-item", { hasText: "Hyperliquid" }).click(); await page.waitForTimeout(600);
console.log("« J'ai reçu » choisi :", await page.locator(".modal .token-picker-btn").nth(1).textContent());
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(1500);
const r = await page.evaluate(async () => {
  const r = window.__portfoliox.repos;
  const a = (await r.assets.all()).find((x) => x.coingeckoId === "hyperliquid");
  const t = (await r.transactions.all()).find((x) => x.asset === a?.id);
  return { asset: a && `${a.id} · ${a.symbol} · ${a.name} · ${a.coingeckoId}`, logo: (await r.settings.all())[`logo:${a?.id}`], tx: t && `${t.type} ${t.quantity} ${t.asset} pour ${t.fiatValue} €` };
});
console.log(r);
if (!r.asset?.startsWith("hype · HYPE · Hyperliquid") || !r.tx?.startsWith("BUY 1.4321 hype")) fail("token ou opération");
console.log("recherches CoinGecko :", searches);
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
