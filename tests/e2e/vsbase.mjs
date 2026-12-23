// Fiche stETH : comparaison avec l'ETH et projection (données inventées : stETH 5 % au-dessus de sa quantité de départ).
import { rmSync } from "node:fs";
import { seed } from "./_fixture.mjs";
import { chromium } from "playwright";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
rmSync("/tmp/pxhs", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxhs", { locale: "fr-FR",  viewport: { width: Number(process.env.W ?? 1280), height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await seed(page, URL0, { count: 2 });
await page.evaluate(async () => { const { app, repos, flush } = window.__portfoliox; const now = Date.now(), day = 86400000, iso = (d) => new Date(now - d * day).toISOString();
  await repos.wallets.insert({ id: "eth", name: "MetaMask inventé", network: "ethereum", address: "0x1111111111111111111111111111111111111111", isOwned: true, createdAt: iso(400), lastSync: iso(0), syncCursor: "1" });
  await repos.assets.ensure("steth"); await repos.assets.ensure("eth");
  await repos.transactions.insertMany([{ id: "st1", walletId: "eth", timestamp: iso(365), type: "BUY", asset: "steth", quantity: "10", fiatValue: "20000", currency: "EUR", source: "manual", externalId: "st1", status: "OK" }]);
  await repos.balances.replaceForWallet("eth", [{ asset_id: "steth", liquid: "10.3", staked: "0", unbonding: "0", pending_rewards: "0", detail: "[]" }]);
  await repos.prices.save(["steth", "eth"].flatMap((a) => Array.from({ length: 366 }, (_, i) => ({ asset_id: a, currency: "EUR", timestamp: iso(i), price: "2000", source: "fixture" }))));
  await flush?.(); });
await page.goto(URL0 + "#/asset/steth"); await page.reload(); await page.waitForSelector("section.panel >> text=Projection", { timeout: 120000 }); await page.waitForTimeout(8000);
const sec = page.locator("section.panel", { hasText: "comparé à l'ETH" });
console.log("bloc :", await sec.count());
if (await sec.count()) { await sec.scrollIntoViewIfNeeded(); console.log((await sec.innerText()).slice(0, 600)); await sec.screenshot({ path: "/tmp/orbit-e2e-vs.png" }); }
const pj = page.locator("section.panel", { hasText: "Projection" });
console.log((await pj.innerText()).slice(0, 300));
if (!(await sec.count()) || errs.length) throw new Error("comparaison absente ou erreur JS : " + errs);
console.log("erreurs", errs); await ctx.close();
