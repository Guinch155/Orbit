// Téléphone : liste des transactions en fiches compactes ; la liste des tokens de la fenêtre
// « Modifier la transaction » reste entièrement dans l'écran.
import { chromium } from "playwright";
import { seed } from "./_fixture.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const profile = mkdtempSync(join(tmpdir(), "orbit-txphone-"));
const W = Number(process.env.W ?? 390);
const ctx = await chromium.launchPersistentContext(profile, { locale: "fr-FR",  viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await seed(page, new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href, { swap: true });
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/transactions");
await page.waitForSelector(".explorer-table tbody tr", { timeout: 90000 });
await page.waitForTimeout(1500);
const out = process.env.OUT ?? "/tmp";
await page.locator(".explorer-table tbody tr").first().scrollIntoViewIfNeeded();
await page.screenshot({ path: out + "/tx-list.png" });
const rowH = await page.evaluate(() => [...document.querySelectorAll(".explorer-table tbody tr")].slice(0, 8).map((r) => Math.round(r.getBoundingClientRect().height)));
const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
// ouvre un échange, puis la liste « Actif reçu »
await page.locator(".explorer-table tbody tr", { has: page.locator(".t-swap") }).first().click();
await page.waitForSelector(".modal");
const pickers = page.locator(".modal .token-picker-btn");
let bad = [];
for (let i = 0; i < await pickers.count(); i++) {
  await pickers.nth(i).click();
  const r = await page.evaluate(() => { const b = document.querySelector(".token-picker-panel").getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, vw: innerWidth, vh: innerHeight }; });
  if (r.l < 0 || r.r > r.vw + 1 || r.t < 0 || r.b > r.vh + 1) bad.push(`liste ${i} hors écran : ${JSON.stringify(r)}`);
  if (i === (await pickers.count()) - 1) await page.screenshot({ path: out + "/tx-picker.png" });
  await page.keyboard.press("Escape");
}
console.log(`${W}px · hauteur des fiches : ${rowH.join(", ")} · défilement horizontal : ${wide} · listes : ${bad.length ? bad.join(" ; ") : "dans l'écran"} · erreurs : ${errs.length}`);
await ctx.close(); rmSync(profile, { recursive: true, force: true });
process.exit(!wide && !bad.length && !errs.length ? 0 : 1);
