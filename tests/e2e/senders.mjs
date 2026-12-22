// Performance → token : « Reçus d'adresses que tu ne suis pas » liste les adresses d'envoi (copier, explorateur).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxsend", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxsend", { locale: "fr-FR",  viewport: { width: 726, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => {
  const a = window.__portfoliox.app; const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", "");
  await r.wallets.insert({ id: "hub", name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  const tx = (id, ts, q, v, from) => ({ id, walletId: "hub", timestamp: ts, type: "TRANSFER_IN", asset: "atom", quantity: q, fiatValue: v, currency: "EUR", source: "sync:cosmoshub", externalId: id, txHash: id.toUpperCase(), status: "OK", notes: from ? `Depuis ${from}` : null });
  await r.transactions.insertMany([
    tx("a1", "2022-03-01T10:00:00Z", "3000", "90000", "cosmos1old0wallet0qqqqqqqqqqqqqqqqqqqqqqqqqqqqqq"),
    tx("a2", "2023-06-01T10:00:00Z", "1000", "9000", "cosmos1old0wallet0qqqqqqqqqqqqqqqqqqqqqqqqqqqqqq"),
    tx("a3", "2024-05-01T10:00:00Z", "1288.95", "10000", "osmo1swap0router0qqqqqqqqqqqqqqqqqqqqqqqqqqqqq"),
    { ...tx("s1", "2025-01-01T10:00:00Z", "100", "500", null), type: "SELL" },
  ]);
  await r.balances.replaceForWallet("hub", [{ asset_id: "atom", liquid: "5188.95", staked: "0", unbonding: "0", pending_rewards: "0" }]);
});
await page.waitForTimeout(1500);
await page.goto(url + "#/performance"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(3500);
await page.screenshot({ path: "/tmp/orbit-e2e-send-dbg.png", fullPage: true }); await page.locator(".win-row", { hasText: "ATOM" }).first().click({ timeout: 5000 }); await page.waitForTimeout(1500);
const box = page.locator(".ts-senders");
console.log("résumé :", await box.locator("summary").textContent());
await box.locator("summary").click();
for (const t of await box.locator(".ts-sender").allTextContents()) console.log("•", t.replace(/\s+/g, " "));
console.log("dépassement :", await page.evaluate(() => [...document.querySelectorAll(".ts-sender *")].some((e) => e.getBoundingClientRect().right > document.querySelector(".token-story").getBoundingClientRect().right + 1)));
await page.locator(".token-story").screenshot({ path: "/tmp/orbit-e2e-senders.png" });
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
