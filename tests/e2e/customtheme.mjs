// Thème personnalisé : choisir une image, régler le voile, la retrouver après rechargement, la retirer.
import { chromium } from "playwright";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const P = mkdtempSync(join(tmpdir(), "orbit-ct-"));
const IMG = process.env.WALL ?? join(P, "wall.png");
if (!process.env.WALL) {
  // petite image PNG 2×2 (bleu) écrite à la volée
  writeFileSync(IMG, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkYPjPwMDAxMDAwMDAAAAMBQEB3c5S2wAAAABJRU5ErkJggg==", "base64"));
}
const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) process.exitCode = 1; };
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1300, height: 860 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("file://" + process.cwd() + "/dist-single/Orbit-app-sim.html#/settings");
await page.waitForTimeout(3000);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); location.hash = "#/dashboard"; });
await page.waitForTimeout(800); await page.evaluate(() => { location.hash = "#/settings"; }); await page.waitForSelector("text=Thème", { timeout: 60000 });
if (process.env.DBG) await page.screenshot({ path: "/tmp/ct-dbg.png" });
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click(".seg button:has-text('Personnalisé')")]);
await fc.setFiles(IMG); await page.waitForSelector(".wall-thumb", { timeout: 10000 });
ok(await page.evaluate(() => document.documentElement.dataset.theme) === "custom", "thème personnalisé appliqué tout de suite");
ok(await page.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage.includes("data:image/jpeg")), "l'image est en fond d'écran");
await page.locator(".wall-dim input").fill("70"); await page.waitForTimeout(200);
ok(await page.evaluate(() => document.documentElement.style.getPropertyValue("--wall-dim")) === "0.7", "voile réglé à 70 %");
if (process.env.SHOT) { await page.goto(page.url().replace("#/settings", "#/dashboard")); await page.waitForTimeout(3000); await page.screenshot({ path: process.env.SHOT }); await page.goto(page.url().replace("#/dashboard", "#/settings")); }
await page.waitForTimeout(3500); await page.reload(); // enregistrements regroupés (3 s) juste après le démarrage await page.waitForSelector("text=Thème", { timeout: 60000 }); await page.waitForFunction(() => document.documentElement.dataset.theme === "custom", null, { timeout: 8000 }).catch(() => {});
const after = await page.evaluate(async () => ({ th: document.documentElement.dataset.theme, s: (await window.__portfoliox.app.settings()).theme, w: ((await window.__portfoliox.app.settings()).wallpaper_custom || "").length, url: location.hash, prop: document.documentElement.style.getPropertyValue("--wallpaper-custom").length }));
ok(after.th === "custom", "retrouvé après rechargement " + JSON.stringify(after));
await page.click(".wall-ctl button:has-text('Retirer')"); await page.waitForTimeout(200);
ok(await page.evaluate(() => document.documentElement.dataset.theme) === "dark", "« Retirer » : retour au thème sombre");
ok(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(process.exitCode ? "THÈME PERSONNALISÉ : ÉCHEC" : "THÈME PERSONNALISÉ OK");
