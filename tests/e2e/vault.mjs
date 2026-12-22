// Vault : performance (déposé, valeur, gagné) et nom lisible du token déposé.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxvt", { recursive: true, force: true }); // toujours le même point de départ
const SHARE = "tf:ivusdc", USDC = "erc20:0xa00c59aa0000000000000000000000000000beef";
const ctx = await chromium.launchPersistentContext("/tmp/pxvt", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/portfolio"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async ({ SHARE, USDC }) => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "hub", name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  const t = (id, type, asset, q, extra) => ({ id, walletId: "hub", type, asset, quantity: q, currency: "EUR", source: "sync:cosmoshub", externalId: id, txHash: id, status: "OK", ...extra });
  await r.transactions.insertMany([
    t("r", "STAKING_REWARD", "atom", "80", { timestamp: "2026-09-01T10:00:00Z" }),
    t("s1", "SWAP", "atom", "75", { counterAsset: USDC, counterQuantity: "100", timestamp: "2026-10-01T10:00:00Z" }),
    t("d1", "SWAP", USDC, "100", { counterAsset: SHARE, counterQuantity: "98", timestamp: "2026-10-01T10:05:00Z" }),
    t("s2", "SWAP", "atom", "5", { counterAsset: USDC, counterQuantity: "9.1785", timestamp: "2026-11-11T10:00:00Z" }),
    t("d2", "SWAP", USDC, "9.1785", { counterAsset: SHARE, counterQuantity: "8.8945", timestamp: "2026-11-11T10:05:00Z" })]);
  await r.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Frontier", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: now }));
  await r.prices.save([{ asset_id: SHARE, timestamp: now, price: "0.917", currency: "EUR", source: "vault" }, { asset_id: USDC, timestamp: now, price: "0.8915", currency: "EUR", source: "mock" }]); }, { SHARE, USDC });
await page.waitForTimeout(800); await page.goto(url + "#/asset/" + encodeURIComponent(SHARE)); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
const panel = page.locator("section.panel").filter({ hasText: "Dans le vault" });
console.log("vault :", (await panel.textContent().catch(() => "ABSENT")).replace(/\s+/g, " ").slice(0, 330));
await panel.screenshot({ path: "/tmp/vault.png" }).catch(() => {});
console.log("nom du token déposé partout dans Orbit :", await page.evaluate(async (id) => (await window.__portfoliox.app.dashboard()).symbols.get(id), USDC));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
