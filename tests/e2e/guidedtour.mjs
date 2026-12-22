// Guide très guidé : menu verrouillé, chaque étape ouvre sa page, « Étape suivante » toujours au même endroit.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxgt", { recursive: true, force: true }); // toujours un Orbit vide (premier lancement)
const ctx = await chromium.launchPersistentContext("/tmp/pxgt", { locale: "fr-FR",  viewport: { width: 1280, height: 860 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(3000);
if (await page.locator(".modal").count()) await page.locator(".modal .btn-primary").click(), await page.waitForTimeout(400); // bienvenue
const nextBox = async () => { const b = await page.locator(".guide-next").boundingBox(); return b ? `${Math.round(b.x)},${Math.round(b.y)}` : "absent"; };
const state = async (label) => console.log(`${label.padEnd(30)} page=${page.url().split("#")[1].padEnd(10)} suivant=${await nextBox()} actif=${await page.locator(".guide-next").isEnabled().catch(() => false)} · menu verrouillé=${await page.locator(".nav-item.locked").count()}/10`);
await state("étape 1 (bienvenue)");
await page.locator(".guide-next").click(); await page.waitForTimeout(1500);
await state("étape 2 (adresses), à faire");
// la tâche : ajouter un compte (sans adresse, rien à synchroniser)
await page.locator("button:has-text('Ajouter un wallet')").first().click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: "Compte d'exchange sans adresse…" }).click();
await page.locator(".modal input.input").first().fill("OKX");
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(2500);
await state("étape 2, tâche faite");
await page.locator(".nav-item[data-nav=nft]").first().click({ force: true }); await page.waitForTimeout(800);
console.log("clic sur Portfolio pendant le guide → page :", page.url().split("#")[1]);
await page.locator(".guide-next").click(); await page.waitForTimeout(1500);
await state("étape 3 (relevés)");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
