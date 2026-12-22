// Téléphone ralenti (processeur ÷4) : délai entre l'appui sur une page du menu et son affichage complet (démo).
import { chromium, devices } from "playwright";
const url = process.argv[2] ?? new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
await page.goto(url + "?demo#/dashboard"); await page.waitForTimeout(6000);
const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const out = [];
for (const id of ["transactions", "wallets", "taxes", "dashboard", "wallets", "transactions"]) {
  await page.evaluate(() => window.dispatchEvent(new Event("orbit:drawer-open")));
  await page.waitForTimeout(700);
  const t = await page.evaluate((id) => new Promise((res) => {
    const t0 = performance.now();
    document.querySelector(`.drawer [data-nav="${id}"]`).click();
    const ok = () => { const m = document.getElementById("main"); const txt = m?.innerText ?? ""; return location.hash.includes(id) && !/Chargement…/.test(txt) && !m.querySelector(".skeleton, .skel"); };
    let first = null;
    const tick = () => { const now = performance.now(); if (first == null && location.hash.includes(id) && document.getElementById("main")?.innerText.length > 20) first = now - t0; if (ok()) res([Math.round(first ?? now - t0), Math.round(now - t0)]); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), id);
  out.push(`${id}: 1er affichage ${t[0]} ms, complet ${t[1]} ms`);
  await page.waitForTimeout(800);
}
console.log(out.join("\n"));
await browser.close();
