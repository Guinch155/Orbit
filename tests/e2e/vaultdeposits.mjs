// Parcours : déclarer les dépôts d'un vault (collés), puis « alimenté par mes rewards ».
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxvd", { recursive: true, force: true }); // toujours le même point de départ
const SHARE = "tf:ivusdc", USDC = "erc20:0xa00c59aa0000000000000000000000000000beef";
const DEPOSITS = ["2026-07-14 6.40", "2026-07-22 12.85", "2026-07-30 10.10", "2026-08-07 5.95", "2026-08-15 21.30", "2026-08-24 8.75", "2026-09-02 11.60", "2026-09-11 7.45", "2026-09-19 14.20", "2026-10-03 9.90", "2026-10-17 6.85", "2026-11-11 9.18"].join("\n");
const ctx = await chromium.launchPersistentContext("/tmp/pxvd", { locale: "fr-FR",  viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/portfolio"); await page.waitForTimeout(1500);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url + "#/portfolio"); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async ({ SHARE, USDC }) => { const r = window.__portfoliox.repos; const now = new Date().toISOString(); await r.settings.set("onboarding_done", "1"); await r.settings.set("auto_sync_minutes", "0");
  await r.wallets.insert({ id: "hub", name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  const t = (id, type, asset, q, extra) => ({ id, walletId: "hub", type, asset, quantity: q, currency: "EUR", externalId: id, status: "OK", ...extra });
  await r.transactions.insertMany([
    t("b", "BUY", "atom", "1000", { fiatValue: "2500", timestamp: "2024-01-01T10:00:00Z", source: "manual" }),
    t("s", "SWAP", "atom", "5", { counterAsset: USDC, counterQuantity: "9.1785", timestamp: "2026-11-11T09:00:00Z", source: "sync:cosmoshub", txHash: "S" }),
    t("d", "SWAP", USDC, "9.1785", { counterAsset: SHARE, counterQuantity: "8.8945", timestamp: "2026-11-11T09:05:00Z", source: "sync:cosmoshub", txHash: "D" })]);
  await r.balances.replaceForWallet("hub", [{ asset_id: "atom", liquid: "0", staked: "995", unbonding: "0", pending_rewards: "0" }, { asset_id: SHARE, liquid: "122.9000", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await r.settings.set(`vault_meta:${SHARE}`, JSON.stringify({ label: "Frontier", contract: "cosmos1vault", depositAsset: USDC, underlyingPerShare: "1.0286", method: "x", at: now }));
  await r.prices.save([{ asset_id: SHARE, timestamp: now, price: "0.917", currency: "EUR", source: "vault" }, { asset_id: USDC, timestamp: now, price: "0.8915", currency: "EUR", source: "mock" }, { asset_id: "atom", timestamp: now, price: "1.28", currency: "EUR", source: "mock" }]); }, { SHARE, USDC });
await page.waitForTimeout(800); await page.goto(url + "#/asset/" + encodeURIComponent(SHARE)); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(5000);
const panel = page.locator("section.panel").filter({ hasText: "Dans le vault" });
const stats = async () => (await panel.locator(".grid").textContent().catch(() => "—")).replace(/\s+/g, " ");
const cost = async () => page.evaluate(async (id) => (await window.__portfoliox.app.dashboard()).report.positions.find((p) => p.asset === id)?.costBasis.toFixed(2), SHARE);
console.log("avant :", await stats(), "| coût des parts :", await cost(), "€");
await panel.locator("textarea").fill(DEPOSITS);
await panel.locator("button:has-text('Enregistrer ces dépôts')").click(); await page.waitForTimeout(4000);
console.log("après dépôts :", await stats(), "| coût des parts :", await cost(), "€");
await panel.locator("input[type=checkbox]").check(); await page.waitForTimeout(3000);
console.log("après « alimenté par mes rewards » : coût des parts :", await cost(), "€ | coût ATOM :", await page.evaluate(async () => (await window.__portfoliox.app.dashboard()).report.positions.find((p) => p.asset === "atom")?.costBasis.toFixed(2)), "€");
await panel.screenshot({ path: "/tmp/vaultpanel.png" });
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
