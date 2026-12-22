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
await page.waitForFunction(() => !!window.__portfoliox?.app, null, { timeout: 30000 }); await page.waitForTimeout(3000);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); location.hash = "#/dashboard"; });
await page.waitForTimeout(800); await page.evaluate(() => { location.hash = "#/settings"; }); await page.waitForSelector("text=Thème", { timeout: 60000 });
if (process.env.DBG) await page.screenshot({ path: "/tmp/ct-dbg.png" });
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click(".seg button:has-text('Personnalisé')")]);
await fc.setFiles(IMG); await page.waitForSelector(".wall-edit-panel", { timeout: 10000 });
ok(await page.evaluate(() => document.documentElement.dataset.theme) === "custom", "thème personnalisé appliqué tout de suite");
ok(await page.evaluate(() => getComputedStyle(document.querySelector("#orbit-wall > i")).backgroundImage.includes("data:image/jpeg")), "l'image est en fond d'écran");
ok(await page.evaluate(() => document.documentElement.classList.contains("wall-editing")), "nouvelle image : le mode « Ajuster » s'ouvre, l'interface s'efface");
// glisser : déplacer
await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(730, 465, { steps: 6 }); await page.mouse.up();
const wx = await page.evaluate(() => document.documentElement.style.getPropertyValue("--wx"));
ok(parseFloat(wx) === 10, "glisser déplace l'image (" + wx + ")");
// molette : zoom ; curseur rotation
await page.mouse.move(600, 400); await page.mouse.wheel(0, -300); await page.waitForTimeout(100);
const ws = parseFloat(await page.evaluate(() => document.documentElement.style.getPropertyValue("--ws")));
ok(ws > 1.4, "la molette zoome (" + ws + ")");
if (process.env.EDITSHOT) await page.screenshot({ path: process.env.EDITSHOT });
await page.click(".wall-edit-panel button:has-text('↻ 90°')");
ok(await page.evaluate(() => document.documentElement.style.getPropertyValue("--wr")) === "90deg", "quart de tour à droite");
await page.locator(".wall-edit-row:has-text('Voile') input").fill("70");
ok(await page.evaluate(() => document.documentElement.style.getPropertyValue("--wall-dim")) === "0.7", "voile réglé à 70 %");
// Annuler remet le cadrage d'avant, puis on rouvre et on valide
await page.click(".wall-edit-panel button:has-text('Annuler')");
ok(await page.evaluate(() => document.documentElement.style.getPropertyValue("--wr") === "0deg" && !document.documentElement.classList.contains("wall-editing")), "« Annuler » remet le cadrage d'avant");
await page.click(".wall-ctl button:has-text('Ajuster')"); await page.waitForSelector(".wall-edit-panel");
await page.click(".wall-edit-panel button:has-text('↺ 90°')"); await page.locator(".wall-edit-row:has-text('Voile') input").fill("70");
await page.click(".wall-edit-panel button:has-text('Terminé')"); await page.waitForTimeout(200);
const saved = await page.evaluate(async () => { const s = await window.__portfoliox.app.settings(); return { tf: s.wallpaper_tf, dim: s.wallpaper_dim }; });
ok(JSON.parse(saved.tf).r === -90 && saved.dim === "70", "« Terminé » enregistre le cadrage " + JSON.stringify(saved));
if (process.env.SHOT) { await page.goto(page.url().replace("#/settings", "#/dashboard")); await page.waitForTimeout(3000); await page.screenshot({ path: process.env.SHOT }); await page.goto(page.url().replace("#/dashboard", "#/settings")); }
await page.waitForTimeout(3500); await page.reload(); await page.waitForFunction(() => !!window.__portfoliox?.app, null, { timeout: 30000 }); // enregistrements regroupés (3 s) juste après le démarrage await page.waitForSelector("text=Thème", { timeout: 60000 }); await page.waitForFunction(() => document.documentElement.dataset.theme === "custom", null, { timeout: 8000 }).catch(() => {});
const after = await page.evaluate(async () => ({ th: document.documentElement.dataset.theme, s: (await window.__portfoliox.app.settings()).theme, w: ((await window.__portfoliox.app.settings()).wallpaper_custom || "").length, url: location.hash, prop: document.documentElement.style.getPropertyValue("--wallpaper-custom").length }));
ok(after.th === "custom" && await page.evaluate(() => document.documentElement.style.getPropertyValue("--wr")) === "-90deg", "retrouvé après rechargement, avec son cadrage " + JSON.stringify(after));
await page.click(".wall-ctl button:has-text('Retirer')"); await page.waitForTimeout(200);
ok(await page.evaluate(() => document.documentElement.dataset.theme) === "dark", "« Retirer » : retour au thème sombre");
ok(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(process.exitCode ? "THÈME PERSONNALISÉ : ÉCHEC" : "THÈME PERSONNALISÉ OK");
