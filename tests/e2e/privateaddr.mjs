// MODE DISCRET : les adresses (cosmos1…, 0x…) sont masquées partout, et reviennent en le quittant
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const P = "/tmp/pxpriv"; rmSync(P, { recursive: true, force: true }); cpSync("/tmp/pxvs2", P, { recursive: true });
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/wallets"); await page.waitForSelector(".wl-item", { timeout: 90000 }); await page.waitForTimeout(1500);
const ADDR = /\b[a-z]{2,16}1[02-9ac-hj-np-z]{1,}(?:…|\.\.\.)[02-9ac-hj-np-z]{2,}|\b[a-z]{2,16}1[02-9ac-hj-np-z]{20,}|\b0x[0-9a-fA-F]{2,}(?:…|\.\.\.)[0-9a-fA-F]{2,}|\b0x[0-9a-fA-F]{16,}/;
const visible = () => page.evaluate((src) => new RegExp(src).test(document.body.innerText), ADDR.source);
check(await visible(), "mode normal : des adresses sont affichées");
await page.locator(".privacy-toggle").first().click(); await page.waitForTimeout(600);
check(!(await visible()), "mode discret : plus aucune adresse lisible (liste des wallets)");
check(/1••••|0x••••/.test(await page.evaluate(() => document.body.innerText)), "mode discret : adresses remplacées par « …1•••• » / « 0x•••• »");
// ouverture d'un wallet (détail) puis d'autres pages : toujours masqué
await page.locator(".wl-main").first().click(); await page.waitForTimeout(1200);
check(!(await visible()), "mode discret : détail d'un wallet masqué aussi");
for (const r of ["dashboard", "transactions", "asset/atom"]) {
  await page.evaluate((h) => { location.hash = "#/" + h; }, r); await page.waitForTimeout(2500);
  check(!(await visible()), `mode discret : page ${r} sans adresse lisible`);
}
await page.evaluate(() => { location.hash = "#/wallets"; }); await page.waitForTimeout(2000);
await page.locator(".privacy-toggle").first().click(); await page.waitForTimeout(600);
check(await visible(), "mode discret quitté : les adresses réapparaissent");
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `MODE DISCRET : ${fails.length} échec(s)` : "MODE DISCRET OK");
process.exit(fails.length ? 1 : 0);
