// Restaurer depuis le guide : on arrive sur le Dashboard avec un bandeau de confirmation ;
// terminer le guide (dernière étape) mène au Dashboard.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { backupFixture } from "./_fixture.mjs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const backup = await backupFixture(url);
const fail = (m) => { console.error("ÉCHEC :", m); process.exitCode = 1; };
for (const d of ["/tmp/pxrf1", "/tmp/pxrf2"]) rmSync(d, { recursive: true, force: true });
const errs = [];

const ctx = await chromium.launchPersistentContext("/tmp/pxrf1", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); page.on("pageerror", (e) => errs.push(e.message));
await page.goto(url); await page.waitForTimeout(2000);
console.log("au départ :", page.url().split("#")[1]);
await page.evaluate(() => window.__portfoliox.app.setSetting("welcome_seen", "1"));
await page.setInputFiles('.guide input[type="file"]', backup);
await page.waitForTimeout(3000);
console.log("après restauration :", page.url().split("#")[1]);
const banner = await page.locator(".restored-banner").textContent().catch(() => null);
console.log("bandeau :", banner);
if (!banner?.includes("Sauvegarde restaurée")) fail("pas de confirmation visible");
if (!page.url().endsWith("#/dashboard")) fail("pas sur le Dashboard");
if (await page.locator(".guide-footer").count()) fail("le guide est encore affiché");
await page.goto(url + "#/settings"); await page.waitForTimeout(1200);
const st = await page.locator("p.faint", { hasText: /dernière restauration/i }).textContent();
console.log("Réglages :", st); if (!/dernière restauration/i.test(st)) fail("date de restauration absente des Réglages");
if (!(await page.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).some(w => w.id === "fixture-manual")))) fail("wallet fictif non restauré");
await ctx.close();

// Guide jusqu'à la dernière étape → « Terminer le guide » → Dashboard
const ctx2 = await chromium.launchPersistentContext("/tmp/pxrf2", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx2.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const p2 = await ctx2.newPage(); p2.on("pageerror", (e) => errs.push(e.message));
await p2.goto(url); await p2.waitForTimeout(1500);
await p2.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("welcome_seen", "1"); await a.setSetting("onboarding_active", "1"); await a.setSetting("onboarding_step", "8"); });
await p2.waitForTimeout(1200);
console.log("dernière étape, page :", p2.url().split("#")[1]);
await p2.getByRole("button", { name: "Terminer le guide" }).click();
await p2.waitForTimeout(1500);
console.log("après « Terminer » :", p2.url().split("#")[1]);
if (!p2.url().endsWith("#/dashboard")) fail("Terminer le guide ne mène pas au Dashboard");
await ctx2.close();
console.log(errs.length ? errs : "aucune erreur JS"); if (errs.length) fail("erreur JavaScript");
