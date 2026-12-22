// Performance : l'essentiel lisible (mode démo), PC et téléphone, thème sombre et clair.
import { chromium } from "playwright";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo#/performance";
const errs = [];
for (const [w, h, name] of [[1280, 900, "pc"], [390, 844, "tel"]]) {
  const b = await chromium.launch();
  const page = await b.newPage({ locale: "fr-FR", viewport: { width: w, height: h } });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  await page.goto(url); await page.waitForTimeout(3500);
  await page.screenshot({ path: `/tmp/claude-0/perf-${name}.png`, fullPage: true });
  console.log(name, "· tuiles :", (await page.locator(".perf-tile").allTextContents()).map((t) => t.replace(/\s+/g, " ")).join(" | "));
  console.log(name, "· débordement :", await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1));
  await b.close();
}
console.log(errs.length ? errs : "aucune erreur JS");
