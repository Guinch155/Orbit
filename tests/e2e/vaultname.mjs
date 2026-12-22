// Nom d'un vault : neutre et juste par défaut, puis celui choisi (appellations Hydro).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxvn2", { recursive: true, force: true }); // toujours le même point de départ
const SHARE = "tf:ivusdc", USDC = "erc20:0xa00c59aa0000000000000000000000000000beef";
const ctx = await chromium.launchPersistentContext("/tmp/pxvn2", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/portfolio"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async ({ SHARE, USDC }) => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "hub", name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.transactions.insertMany([{ id: "d", walletId: "hub", type: "SWAP", asset: USDC, quantity: "100", counterAsset: SHARE, counterQuantity: "98", timestamp: "2026-10-01T10:00:00Z", currency: "EUR", source: "sync:cosmoshub", externalId: "d", txHash: "D", status: "OK" }]);
  await r.balances.replaceForWallet("hub", [{ asset_id: SHARE, liquid: "98", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await r.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Inflow ATOM Vault", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: now }));
  await r.prices.save([{ asset_id: SHARE, timestamp: now, price: "0.917", currency: "EUR", source: "vault" }, { asset_id: USDC, timestamp: now, price: "0.8915", currency: "EUR", source: "mock" }]); }, { SHARE, USDC });
/* guide terminé */ await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
const sub = async () => (await page.locator(".asset-sub.clip").first().textContent().catch(() => "?")).replace(/\s+/g, " ");
console.log("Portfolio, par défaut :", await sub());
await page.goto(url + "#/asset/" + encodeURIComponent(SHARE)); await page.waitForTimeout(3500);
await page.locator("section.panel").filter({ hasText: "Dans le vault" }).locator("select").selectOption("Hydro · Frontier (Risk 3)"); await page.waitForTimeout(1500);
await page.goto(url + "#/portfolio"); await page.waitForTimeout(3500);
console.log("Portfolio, après choix :", await sub());
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
