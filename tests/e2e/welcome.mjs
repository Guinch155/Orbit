// BIENVENUE : fenêtre des consignes à l'ouverture ; revient tant que « J'ai compris, ne plus
// afficher » n'est pas coché ; cochée, elle ne revient plus. (?welcome : affichée même sous robot)
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const PROFILE = "/tmp/pxwelcome";
rmSync(PROFILE, { recursive: true, force: true });
cpSync(process.env.SRC ?? "/tmp/pxvs2", PROFILE, { recursive: true });
const PAGE_URL = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html?welcome#/dashboard";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const ctx = await chromium.launchPersistentContext(PROFILE, { locale: "fr-FR", viewport: { width: 1280, height: 860 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(PAGE_URL); await page.waitForSelector(".home-widget", { timeout: 90000 });
await page.evaluate(async () => { await window.__portfoliox.app.setSetting("welcome_seen", ""); await window.__portfoliox.flush(); });
const shown = async () => { await page.reload(); await page.waitForSelector(".home-widget", { timeout: 90000 }); await page.waitForTimeout(1200); return (await page.locator(".modal", { hasText: "Bienvenue dans Orbit" }).count()) > 0; };
check(await shown(), "ouverture : fenêtre de bienvenue");
check(/phrase secrète/.test(await page.locator(".modal").textContent()), "consigne de sécurité présente");
await page.locator(".modal .btn-primary").click(); await page.waitForTimeout(400);
check(await page.locator(".modal").count() === 0, "« C'est parti » : fermée");
await page.evaluate(() => window.__portfoliox.flush());
check(await shown(), "fermée sans cocher : revient à l'ouverture suivante");
await page.locator(".welcome-never input").check();
await page.locator(".modal .modal-x").click(); await page.waitForTimeout(400);
await page.evaluate(() => window.__portfoliox.flush());
check(!(await shown()), "« J'ai compris, ne plus afficher » coché : ne revient plus");
check(!(await shown()), "… ni la fois d'après");
await ctx.close();
// téléphone, premier lancement (Orbit vide, guide ouvert) : la fenêtre est AU-DESSUS du pied du guide
{
  rmSync("/tmp/pxwelcome2", { recursive: true, force: true });
  const c2 = await chromium.launchPersistentContext("/tmp/pxwelcome2", { locale: "fr-FR", viewport: { width: 390, height: 820 }, isMobile: true, hasTouch: true });
  await c2.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const p2 = await c2.newPage(); p2.on("pageerror", (e) => errs.push(e.message));
  await p2.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html?welcome");
  await p2.waitForSelector(".modal", { timeout: 90000 });
  check(await p2.locator(".guide-footer").count() > 0, "téléphone, premier lancement : guide ouvert sous la fenêtre");
  const b = await p2.locator(".modal .btn-primary").boundingBox();
  const top = await p2.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest(".modal") !== null, [b.x + b.width / 2, b.y + b.height / 2]);
  check(top, "le bouton « C'est parti » n'est recouvert par rien (pied du guide, barre du haut)");
  await p2.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await p2.waitForTimeout(500);
  check(await p2.locator(".modal").count() === 0, "toucher « C'est parti » : fenêtre fermée");
  await c2.close();
}
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
console.log(fails.length ? `BIENVENUE : ${fails.length} échec(s)` : "BIENVENUE OK");
process.exit(fails.length ? 1 : 0);
