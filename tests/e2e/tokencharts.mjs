// Page d'un token : mêmes graphiques que le Dashboard (échelle ronde, mois/années, cliquer-glisser).
import { chromium } from "playwright";
const b = await chromium.launch(); const page = await b.newPage({ locale: "fr-FR", viewport: { width: 1280, height: 900 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo#/asset/atom"); await page.waitForTimeout(4000);
console.log("boutons 1M/1Y :", await page.getByRole("button", { name: "1Y" }).count());
const charts = page.locator("section.panel", { has: page.locator("svg") });
console.log("graphiques :", await charts.count());
for (let k = 0; k < await charts.count(); k++) {
  const c = charts.nth(k); await c.scrollIntoViewIfNeeded();
  const title = (await c.locator(".panel-title").textContent()).replace(/\s+/g, " ").slice(0, 60);
  console.log(`[${title}] axe x :`, (await c.locator(".x-axis").allTextContents()).join(" ").slice(0, 80));
  const box = await c.locator("svg").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  console.log("   après glissé :", (await c.locator(".panel-title").textContent()).replace(/\s+/g, " ").slice(0, 90), "| bouton :", await c.getByRole("button", { name: "Toute la période" }).count());
  await c.screenshot({ path: `/tmp/claude-0/tokenchart${k}.png` });
}
console.log(errs.length ? errs : "aucune erreur JS"); await b.close();
