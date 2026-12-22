import { chromium } from "playwright";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const ctx = await chromium.launchPersistentContext("/tmp/pxhs", { locale: "fr-FR",  viewport: { width: Number(process.env.W ?? 1280), height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0 + "#/asset/steth"); await page.waitForSelector("section.panel >> text=Projection", { timeout: 120000 }); await page.waitForTimeout(8000);
const sec = page.locator("section.panel", { hasText: "comparé à l'ETH" });
console.log("bloc :", await sec.count());
if (await sec.count()) { await sec.scrollIntoViewIfNeeded(); console.log((await sec.innerText()).slice(0, 600)); await sec.screenshot({ path: "/tmp/orbit-e2e-vs.png" }); }
const pj = page.locator("section.panel", { hasText: "Projection" });
console.log((await pj.innerText()).slice(0, 300));
console.log("erreurs", errs); await ctx.close();
