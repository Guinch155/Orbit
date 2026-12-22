// Ouvrir les notifications ne doit jamais rendre la barre latérale défilable horizontalement.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxbell", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxbell", { locale: "fr-FR",  viewport: { width: 1280, height: 700 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1200);
await page.waitForTimeout(600); await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(600); await page.goto(url); await page.waitForTimeout(800); // guide terminé (sans attendre un rechargement)
await page.evaluate(async () => { const r = window.__portfoliox.repos; await r.settings.set("onboarding_done", "1"); await r.settings.set("onboarding_active", ""); });
await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1500);
await page.locator(".bell").click(); await page.waitForTimeout(400);
const m = await page.evaluate(() => { const s = document.querySelector(".sidebar"); const p = document.querySelector(".bell-panel"); const r = p?.getBoundingClientRect();
  return { scrollW: s.scrollWidth, clientW: s.clientWidth, inSidebar: !!s.contains(p), panelLeft: r && Math.round(r.left), sidebarW: Math.round(s.getBoundingClientRect().width), overflowX: getComputedStyle(s).overflowX }; });
console.log(m);
await page.screenshot({ path: "/tmp/claude-0/bell.png" });
if (m.scrollW > m.clientW || m.inSidebar || m.panelLeft < m.sidebarW) { console.error("ÉCHEC"); process.exitCode = 1; }
await page.mouse.click(900, 100); await page.waitForTimeout(200);
console.log("fermé par clic ailleurs :", !(await page.locator(".bell-panel").count()));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
