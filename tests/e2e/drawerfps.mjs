// Fluidité de l'ouverture du menu (téléphone, processeur ÷4) : durée des images pendant l'animation.
import { chromium, devices } from "playwright";
const url = process.argv[2] ?? new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const browser = await chromium.launch({ args: ["--enable-gpu-rasterization"] });
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
await page.goto(url + "?demo#/dashboard"); await page.waitForTimeout(6000);
const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const runs = [];
for (let i = 0; i < 4; i++) {
  const r = await page.evaluate(() => new Promise((res) => {
    const frames = []; let last = performance.now(); const t0 = last;
    const tick = (t) => { frames.push(t - last); last = t; if (t - t0 < 450) requestAnimationFrame(tick); else res(frames); };
    requestAnimationFrame(tick);
    document.querySelector(".menu-btn").click();
  }));
  runs.push(r);
  await page.evaluate(() => history.back()); await page.waitForTimeout(1200);
}
const all = runs.flat();
const max = Math.round(Math.max(...all)), slow = all.filter((f) => f > 34).length;
console.log(`images : ${all.length} · plus longue ${max} ms · images > 34 ms : ${slow} · moyenne ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)} ms`);
await browser.close();
