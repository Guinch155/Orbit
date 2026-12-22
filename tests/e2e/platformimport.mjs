// Export Coinbase (opérations INVENTÉES) déposé sur la page Import : reconnu, lu sans erreur, importé.
import { chromium } from "playwright";
import { rmSync, writeFileSync } from "node:fs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const dir = "/tmp/pxplat"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); await a.setSetting("welcome_seen", "1"); });
const csv = [
  "Transactions", "User,Jean Exemple,00000000-0000-0000-0000-000000000000",
  "ID,Timestamp,Transaction Type,Asset,Quantity Transacted,Price Currency,Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes",
  "aa01,2024-03-05 10:15:00 UTC,Buy,BTC,0.0125,EUR,€58123.45,€726.54,€728.04,€1.50,Bought 0.0125 BTC",
  "aa02,2024-07-14 23:59:00 UTC,Staking Income,ATOM,0.123456,EUR,€8.10,€1.00,€1.00,€0.00,",
  "aa03,2024-09-01 12:00:00 UTC,Convert,BTC,-0.001,EUR,€52000.00,€52.00,€52.50,€0.50,Converted 0.001 BTC to 0.0215 ETH",
  "aa04,2025-03-01 08:00:00 UTC,Deposit,EUR,500,EUR,€1.00,€500.00,€500.00,€0.00,Deposit from bank",
].join("\n");
writeFileSync("/tmp/coinbase-exemple.csv", csv);
await page.waitForTimeout(800); await page.goto(url + "#/import"); await page.waitForTimeout(1200);
await page.locator("input[type=file]").first().setInputFiles("/tmp/coinbase-exemple.csv");
await page.waitForTimeout(1500);
const msg = await page.locator(".import-adapted").textContent().catch(() => null);
console.log("message :", msg);
const btn = page.getByRole("button", { name: /^Importer \d+/ }).first();
const label = await btn.textContent().catch(() => null);
console.log("bouton :", label);
let ok = !!msg && /Coinbase/.test(msg) && /1 ligne sans crypto/.test(msg) && /Importer 3/.test(label ?? "");
await btn.click(); await page.waitForTimeout(2000);
const txs = await page.evaluate(async () => (await window.__portfoliox.app.transactions()).map((t) => `${t.type} ${t.asset} ${t.quantity}${t.counterAsset ? " → " + t.counterQuantity + " " + t.counterAsset : ""}`));
console.log("importé :", txs.join(" | "));
ok = ok && txs.length === 3 && txs.some((t) => t === "SWAP btc 0.001 → 0.0215 eth");
if (errs.length) { console.log("erreurs JS :", errs); ok = false; }
console.log(ok ? "OK" : "ÉCHEC"); if (!ok) process.exitCode = 1;
await ctx.close();
