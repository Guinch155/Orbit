// Restauration d'une grosse sauvegarde (16 000 transactions) : le Dashboard doit s'afficher vite.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { backupFixture } from "./_fixture.mjs";
import assert from "node:assert/strict";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxrt"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1400, height: 900 } });
await ctx.route(/^https:\/\//, (r) => {
  const u = new URL(r.request().url());
  const h = { "access-control-allow-origin": "*" };
  // chaîne en pause : ses nœuds acceptent la connexion mais ne répondent jamais
  if (process.env.HANG && /cosmwasm|cosmos|hub/.test(u.host + u.pathname)) return; // jamais de réponse
  if (u.host === "coins.llama.fi") {
    const coin = decodeURIComponent(u.pathname.split("/chart/")[1] ?? ""); const start = Number(u.searchParams.get("start")), span = Number(u.searchParams.get("span") || 1);
    return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify({ coins: { [coin]: { prices: [...Array(span).keys()].map((i) => ({ timestamp: start + i * 86400, price: coin.includes("eurt") ? 1.1 : 2 })) } } }) });
  }
  if (u.pathname.includes("/simple/price")) return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify(Object.fromEntries((u.searchParams.get("ids") ?? "").split(",").map((id) => [id, { eur: 2 }]))) });
  return r.fulfill({ status: 503, body: "" });
});
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
page.on("console", (m) => { if (/error|Error/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await page.goto(URL0); await page.waitForTimeout(2500);
const backup = await backupFixture(new URL("../../dist-single/Orbit.html", import.meta.url).href, { count: 16000 });
const t0 = Date.now();
await page.locator('input[type="file"]').first().setInputFiles(backup);
await page.waitForSelector(".restored-banner", { timeout: 120000 });
console.log("restauré en", Math.round((Date.now() - t0) / 1000), "s");
const t1 = Date.now();
for (let i = 0; i < 40; i++) {
  if (await page.locator(".hero-value").count()) { console.log("Dashboard affiché en", Math.round((Date.now() - t1) / 1000), "s"); break; }
  await page.waitForTimeout(5000);
  if (i % 4 === 3) console.log("…", Math.round((Date.now() - t1) / 1000), "s, encore :", (await page.locator(".page").first().innerText().catch(() => "")).slice(0, 60).replace(/\n/g, " "));
}
assert.equal(await page.locator(".hero-value").count() > 0, true, "Dashboard non affiché après 200 s");
assert.equal(await page.evaluate(async () => (await window.__portfoliox.app.transactions()).length), 16000);
console.log("erreurs", errs.slice(0, 5)); await ctx.close();
