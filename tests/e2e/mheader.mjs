// Téléphone (anglais, écran étroit) : la cloche reste entièrement visible ; « Arrêter » la synchro est une grande cible.
import { chromium, devices } from "playwright";
const browser = await chromium.launch();
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
for (const [loc, w] of [["en-US", 360], ["fr-FR", 360], ["en-US", 412]]) {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], viewport: { width: w, height: 800 }, locale: loc });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage();
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/settings"); await page.waitForTimeout(2500);
  await page.evaluate(async () => { const a = window.__portfoliox.app; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v); });
  await page.reload(); await page.waitForTimeout(2500);
  await page.evaluate(() => window.__portfoliox.app.emitProgress({ running: true, wallets: [{ id: "a", name: "Wallet A", status: "running", step: "…", phase: "first" }, { id: "b", name: "B", status: "pending", step: "" }] }));
  await page.waitForTimeout(500);
  const bell = await page.locator(".sidebar .bell").first().boundingBox();
  const stop = await page.locator(".m-sync-stop").boundingBox();
  const inside = bell && bell.x >= 0 && bell.x + bell.width <= w + 0.5;
  console.log(`${loc} ${w}px : cloche ${bell ? Math.round(bell.x) + "→" + Math.round(bell.x + bell.width) : "absente"} ${inside ? "visible" : "COUPÉE"} | « Arrêter » ${stop ? Math.round(stop.width) + "×" + Math.round(stop.height) : "absent"}`);
  if (!inside) fail("cloche hors de l'écran");
  if (!stop || stop.height < 44) fail("bouton Arrêter trop petit");
  if (w === 360 && loc === "en-US") await page.screenshot({ path: "/tmp/mheader.png", clip: { x: 0, y: 0, width: w, height: 220 } });
  await ctx.close();
}
await browser.close();
