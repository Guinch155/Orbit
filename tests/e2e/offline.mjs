// Portefeuille déjà enregistré : doit rester utilisable sans réseau, sans synchro spontanée.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { seed } from "./_fixture.mjs";
const url = new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href;
const mode = process.env.NET ?? "hang";
assert.ok(["hang", "slow", "503"].includes(mode));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 390, height: 844 }, isMobile: true });
  const errors = [];
  let offline = false;
  await ctx.route(/^https?:\/\//, async r => {
    if (offline && mode === "hang") return;
    if (offline && mode === "slow") await new Promise(resolve => setTimeout(resolve, 15000));
    await r.fulfill({ status: 503, body: "" }).catch(() => {});
  });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await seed(page, url);
  offline = true;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.RATE ?? 5) });
  await page.goto(url + "#/dashboard");
  await page.reload();
  await page.locator(".hero-value").waitFor({ timeout: 60000 });
  assert.match(await page.locator(".hero-value").innerText(), /96[,.]00|96\s*€/);
  assert.equal(await page.evaluate(async () => (await window.__portfoliox.app.transactions()).length), 24);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
