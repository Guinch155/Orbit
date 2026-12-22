// BLOC-NOTES : fond opaque (plus de page visible au travers), ouvert depuis la barre latérale (PC)
// ou le menu (téléphone), plus de bouton flottant ; plein écran sur téléphone ; retour le ferme.
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
for (const [mode, vp] of [["PC", { width: 1300, height: 860 }], ["téléphone", { width: 390, height: 820 }]]) {
  const P = "/tmp/pxnote"; rmSync(P, { recursive: true, force: true }); cpSync("/tmp/pxvs2", P, { recursive: true });
  const ctx = await chromium.launchPersistentContext(P, { locale: "fr-FR", viewport: vp, isMobile: mode !== "PC", hasTouch: mode !== "PC" });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForSelector(".home-widget", { timeout: 90000 });
  check(await page.locator(".notepad-fab").count() === 0, `${mode} : plus de bouton flottant`);
  if (mode === "PC") await page.locator(".notepad-side").click();
  else { await page.locator(".menu-btn").click(); await page.waitForTimeout(400); await page.locator(".drawer .nav-item", { hasText: "Bloc-notes" }).click(); }
  await page.waitForTimeout(400);
  check(await page.locator(".notepad").count() === 1, `${mode} : bloc-notes ouvert`);
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".notepad")).backgroundColor);
  check(!/rgba\(0, 0, 0, 0\)|transparent/.test(bg) && !/, 0\.\d+\)$/.test(bg), `${mode} : fond opaque (${bg})`);
  if (mode !== "PC") {
    const b = await page.locator(".notepad").boundingBox();
    check(b.width >= 389 && b.height >= 800, `téléphone : plein écran (${Math.round(b.width)}×${Math.round(b.height)})`);
  }
  await page.goBack(); await page.waitForTimeout(400);
  check(await page.locator(".notepad").count() === 0, `${mode} : retour → fermé`);
  check(/#\/dashboard/.test(page.url()), `${mode} : … on reste sur la page`);
  check(errs.length === 0, `${mode} : aucune erreur ` + errs.join(" | "));
  await ctx.close();
}
console.log(fails.length ? `BLOC-NOTES : ${fails.length} échec(s)` : "BLOC-NOTES OK");
process.exit(fails.length ? 1 : 0);
