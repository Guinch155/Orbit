// Transactions → « Ajouter une transaction » : l'actif se choisit dans la liste ; puis modification.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { pickToken, searchRoute } from "./_pick.mjs";
rmSync("/tmp/pxtx", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxtx", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => { const j = searchRoute(new URL(r.request().url())); return j ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) }) : r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.evaluate(async () => { const r = window.__portfoliox.repos; await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: new Date().toISOString(), lastSync: null, syncCursor: null }); });
await page.waitForTimeout(1500); await page.goto(url + "#/transactions"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2000);
await page.locator("button", { hasText: "Ajouter une transaction" }).click(); await page.waitForTimeout(400);
await pickToken(page, 0, "TAO");
await page.locator(".modal label.field", { hasText: "Quantité" }).first().locator("input").fill("2");
const total = page.locator(".modal label.field", { hasText: /Montant|Total|Valeur/ }).first().locator("input");
if (await total.count()) await total.fill("600");
await page.locator(".modal button", { hasText: /Enregistrer|Ajouter/ }).last().click(); await page.waitForTimeout(1500);
const t = await page.evaluate(async () => (await window.__portfoliox.app.transactions()).map((x) => `${x.type} ${x.quantity} ${x.asset} ${x.fiatValue ?? ""}`));
console.log("transactions :", t);
const a = await page.evaluate(async () => (await window.__portfoliox.repos.assets.all()).find((x) => x.coingeckoId === "bittensor")?.id);
console.log("token reconnu :", a);
if (!t.some((x) => x.includes(" tao"))) { console.error("ÉCHEC"); process.exitCode = 1; }
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
