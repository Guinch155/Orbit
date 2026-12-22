// Guide strict : menu verrouillé, tâche requise par étape, bouton « Étape suivante » toujours au même endroit.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxgs", { recursive: true, force: true }); // toujours un Orbit vide (premier lancement)
const ctx = await chromium.launchPersistentContext("/tmp/pxgs", { locale: "fr-FR",  viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(3000);
// fenêtre de bienvenue (premier lancement) : lue, fermée
if (await page.locator(".modal").count()) { console.log("bienvenue :", (await page.locator(".modal h2").textContent())); await page.locator(".modal .btn-primary").click(); await page.waitForTimeout(400); }
const next = page.locator(".guide-next");
const pos = async () => { const b = await next.boundingBox(); return b ? `${Math.round(b.x)},${Math.round(b.y)}` : "?"; };
console.log("ouverture →", page.url().split("#")[1]);
await page.locator(".nav-item[data-nav=nft]").first().click({ force: true }); await page.waitForTimeout(600);
console.log("clic sur Collection (verrouillé) →", page.url().split("#")[1], "| verrouillé :", await page.locator(".nav-item[data-nav=nft].locked").count() === 1);
const positions = [];
positions.push(await pos()); await next.click(); await page.waitForTimeout(700); // 1 → étape « Tes adresses »
console.log("étape adresses, sans adresse : suivant actif ?", await next.isEnabled(), "| tâche :", await page.locator(".guide-todo").textContent());
console.log("Wallets accessible ?", await page.locator(".nav-item[data-nav=wallets].locked").count() === 0, "| Collection verrouillé ?", await page.locator(".nav-item[data-nav=nft].locked").count() === 1);
await page.evaluate(async () => { const now = new Date().toISOString(); await window.__portfoliox.repos.wallets.insert({ id: "w", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null }); window.__portfoliox.app.changed(); });
await page.waitForTimeout(1500);
console.log("après ajout d'un compte : suivant actif ?", await next.isEnabled());
positions.push(await pos()); await next.click(); await page.waitForTimeout(700); // → relevés
console.log("étape relevés : suivant actif ?", await next.isEnabled());
await page.locator(".guide-todo input[type=checkbox]").click(); await page.waitForTimeout(1200);
console.log("« plus tard » coché : suivant actif ?", await next.isEnabled());
positions.push(await pos());
console.log("position du bouton aux étapes successives :", positions.join(" | "), "→", new Set(positions).size === 1 ? "identique ✓" : "VARIE ✗");
await page.screenshot({ path: "/tmp/guidestrict.png" });
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
