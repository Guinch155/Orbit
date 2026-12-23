// Liens utiles (planètes) : ajout, déplacement à la souris (cliquer-glisser-lâcher), clic simple, taille, suppression, persistance.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxln", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxln", { locale: "fr-FR",  viewport: { width: 1280, height: 1000 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const opened = []; await page.exposeFunction("__opened", (u) => opened.push(u));
await page.addInitScript(() => { const o = window.open; window.open = (u, ...r) => { window.__opened?.(String(u)); return null; }; });
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const fail = (m) => { console.error("ÉCHEC :", m); process.exitCode = 1; };
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.waitForTimeout(1500); await page.goto(url + "#/liens"); await page.waitForTimeout(1500);
const names = async () => (await page.locator(".planet strong").allTextContents()).join(" · ");
console.log("départ :", await names());
await page.getByRole("button", { name: "+ Ajouter un lien" }).click();
await page.locator(".link-add input").nth(1).fill("Hydro");
await page.locator(".link-add input").nth(0).fill("app.hydro.markets");
await page.locator(".link-add button[type=submit]").click(); await page.waitForTimeout(1200);
console.log("après ajout :", await names());
// glisser Hydro (dernière) sur la première planète : elles échangent leur place
const drag = async (fromName, toIndex) => {
  await page.mouse.move(640, 300); await page.waitForTimeout(400); // souris sur la scène : les orbites s'arrêtent
  const a = await page.locator(".planet", { hasText: fromName }).locator(".planet-body").boundingBox();
  const b = await page.locator(".planet").nth(toIndex).locator(".planet-body").boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(a.x + a.width / 2 + ((b.x + b.width / 2) - (a.x + a.width / 2)) * k / 12, a.y + a.height / 2 + ((b.y + b.height / 2) - (a.y + a.height / 2)) * k / 12); await page.waitForTimeout(16); }
  const target = await page.locator(".planet.drop-target strong").textContent().catch(() => null);
  await page.screenshot({ path: "/tmp/orbit-e2e-liens-drag.png" });
  await page.mouse.up(); await page.waitForTimeout(900);
  return target;
};
const t = await drag("Hydro", 0);
console.log("place visée pendant le glissé :", t, "· après :", await names());
if (!(await names()).startsWith("Hydro")) fail("le glisser-déposer n'a pas mis Hydro à la place de la première planète");
console.log("sites ouverts par le glissé :", opened.length);
if (opened.length) fail("un glissé a ouvert le site");
// clic simple → ouvre le site
await page.locator(".planet", { hasText: "Mintscan" }).locator(".planet-body").click(); await page.waitForTimeout(500);
console.log("clic simple → ouvert :", opened);
// taille et suppression (mode Modifier)
await page.locator("button:has-text('Modifier')").click(); await page.waitForTimeout(300);
await page.locator(".planet", { hasText: "Hydro" }).locator(".planet-body").click(); await page.waitForTimeout(500);
console.log("choix de taille :", (await page.locator(".size-pop .size-opt").allTextContents()).join(" / "));
await page.screenshot({ path: "/tmp/orbit-e2e-liens-taille.png" });
await page.locator(".size-pop .size-opt", { hasText: "Grande" }).click(); await page.waitForTimeout(800);
await page.locator(".planet", { hasText: "OKX" }).locator(".planet-body").click(); await page.waitForTimeout(500);
await page.locator(".size-pop .size-del").click(); await page.waitForTimeout(900);
console.log("OKX supprimé :", await names(), "· taille Hydro :", await page.locator(".planet", { hasText: "Hydro" }).getAttribute("class"));
await page.locator("button:has-text('Terminé')").click(); await page.waitForTimeout(300);
await page.screenshot({ path: "/tmp/orbit-e2e-liens.png" });
await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
console.log("après rechargement :", await names());
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();

