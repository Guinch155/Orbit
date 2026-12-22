// Téléphone ralenti (processeur ÷6) : délai entre l'appui sur ☰ et l'ouverture du menu (données de démo).
import { chromium, devices } from "playwright";
const url = process.argv[2] ?? new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
await page.goto(url + "?demo#/dashboard"); await page.waitForTimeout(6000);
const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
const times = [];
for (let i = 0; i < 5; i++) {
  const t = await page.evaluate(() => new Promise((res) => {
    const t0 = performance.now();
    document.querySelector(".menu-btn").click();
    const check = () => document.querySelector(".drawer.on") ? requestAnimationFrame(() => res(performance.now() - t0)) : requestAnimationFrame(check);
    check();
  }));
  times.push(Math.round(t));
  await page.evaluate(() => history.back()); await page.waitForTimeout(1200);
}
console.log("délai avant ouverture (ms) :", times.join(", "), "| médiane", times.sort((a, b) => a - b)[2]);
await browser.close();
