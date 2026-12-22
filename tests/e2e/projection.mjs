// Page d'un token : la projection 1/2/5/10 ans s'affiche.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxproj"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1400, height: 900 } });
await ctx.route(/^https:\/\//, (r) => { const u = new URL(r.request().url()); if (u.pathname.includes("/simple/price")) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 1.52 }, bitcoin: { eur: 74000 } }) }); return r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0); await page.waitForTimeout(2500);
await page.locator('input[type="file"]').first().setInputFiles(process.env.BACKUP ?? "/tmp/claude-0/app-backup-rich.json");
await page.waitForSelector(".restored-banner", { timeout: 60000 }).catch(() => {});
await page.goto(URL0 + "#/asset/" + (process.env.ASSET ?? "atom")); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(7000);
const sec = page.locator("section", { hasText: "Projection" }).first();
console.log(await sec.innerText().catch(() => "ABSENTE"));
await sec.screenshot({ path: "/tmp/claude-0/projection.png" }).catch(() => {});
console.log("erreurs JS", errs); await ctx.close();
