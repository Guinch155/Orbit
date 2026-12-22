// Verrouillage (application Android) : fenêtre du téléphone simulée (__ORBIT_LOCK_SIM). Absent sur PC.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
const open = async (sim) => {
  const dir = "/tmp/pxlock" + (sim ? "a" : "p"); rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 400, height: 820 } });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  if (sim) await ctx.addInitScript(() => { window.__ORBIT_LOCK_SIM = { auth: () => new Promise((ok, ko) => { window.__lockAsk = (y) => (y === true ? ok() : ko(new Error(y || "User canceled"))); }) }; window.__lockSay = (y) => window.__lockAsk?.(y); });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(URL0); await page.waitForTimeout(2500);
  await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); await a.setSetting("welcome_seen", "1"); await window.__portfoliox.flush?.(); });
  return { ctx, page, errs };
};
// PC : aucune trace du verrouillage
{
  const { ctx, page, errs } = await open(false);
  await page.goto(URL0 + "#/settings"); await page.waitForTimeout(2000);
  const n = await page.locator("#verrouillage").count();
  console.log("PC : réglage verrouillage présent :", n);
  if (n) fail("verrouillage visible sur PC");
  if (errs.length) fail(errs.join(" | ")); await ctx.close();
}
// téléphone
const { ctx, page, errs } = await open(true);
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(2000);
await page.locator("#verrouillage button:has-text('Activer le verrouillage')").click(); await page.waitForTimeout(300);
await page.evaluate(() => window.__lockSay(true)); await page.waitForTimeout(800);
if (!(await page.locator("#verrouillage").innerText()).includes("Verrouiller maintenant")) fail("activation");
await page.locator("#verrouillage").screenshot({ path: "/tmp/lock-settings.png" });
const locked = () => page.locator(".lock-screen").count();
await page.locator("#verrouillage button:has-text('Verrouiller maintenant')").click(); await page.waitForTimeout(500);
if (await locked() !== 1) fail("verrouiller maintenant");
await page.evaluate(() => window.__lockSay("User canceled")); await page.waitForTimeout(400);
if (await locked() !== 1 || await page.locator(".lock-err").count() !== 0) fail("annulation : verrouillé, sans erreur");
await page.screenshot({ path: "/tmp/lock-screen.png" });
console.log("Orbit flouté derrière :", await page.evaluate(() => getComputedStyle(document.getElementById("root")).filter));
await page.locator(".lock-go").click(); await page.waitForTimeout(200);
await page.evaluate(() => window.__lockSay(true)); await page.waitForTimeout(500);
if (await locked() !== 0) fail("empreinte : doit ouvrir");
// téléphone sans verrouillage d'écran
await page.locator("#verrouillage button:has-text('Verrouiller maintenant')").click(); await page.waitForTimeout(400);
await page.evaluate(() => window.__lockSay("BIOMETRIC_ERROR_NONE_ENROLLED")); await page.waitForTimeout(400);
if (await locked() !== 1 || !/verrouillage d'écran/.test(await page.locator(".lock-err").innerText())) fail("absence de verrouillage système");
await page.locator(".lock-go").click(); await page.waitForTimeout(200); await page.evaluate(() => window.__lockSay(true)); await page.waitForTimeout(400);
// inactivité
await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("orbit_lock")); c.minutes = 1; localStorage.setItem("orbit_lock", JSON.stringify(c)); window.dispatchEvent(new Event("orbit:lock-config")); });
await page.waitForTimeout(300);
await page.evaluate(() => sessionStorage.setItem("orbit_lock_active", String(Date.now() - 61_000)));
await page.waitForTimeout(11_000);
if (await locked() !== 1) fail("verrouillage après inactivité");
await page.evaluate(() => window.__lockSay(true)); await page.waitForTimeout(400);
// arrière-plan : flouté tout de suite, voile retiré au retour si pas besoin de verrouiller
await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
console.log("arrière-plan → flouté :", await page.evaluate(() => document.body.classList.contains("orbit-shield") && getComputedStyle(document.getElementById("root")).filter));
await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
await page.waitForTimeout(300);
console.log("retour rapide → net :", await page.evaluate(() => !document.body.classList.contains("orbit-shield")), "| verrouillé :", await locked());
// nouvelle ouverture
const p2 = await ctx.newPage(); p2.on("pageerror", e => errs.push(e.message)); await p2.goto(URL0); await p2.waitForTimeout(2500);
if (await p2.locator(".lock-screen").count() !== 1) fail("verrouillage à l’ouverture");
await p2.evaluate(() => window.__lockSay(true)); await p2.waitForTimeout(400);
// retirer
await p2.goto(URL0 + "#/settings"); await p2.waitForTimeout(1500);
await p2.locator("#verrouillage button:has-text('Retirer le verrouillage')").click(); await p2.waitForTimeout(300);
await p2.evaluate(() => window.__lockSay(true)); await p2.waitForTimeout(600);
if (await p2.evaluate(() => localStorage.getItem("orbit_lock")) !== null) fail("retrait du verrouillage");
if (errs.length) fail(errs.join(" | ")); await ctx.close();
