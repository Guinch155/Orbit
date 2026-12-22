// Fenêtre fermée puis page demandée aussitôt : la page demandée l'emporte toujours ; « retour » ferme la fenêtre ; une fenêtre peut en remplacer une autre.
import { chromium } from "playwright";
const b = await chromium.launch(), p = await b.newPage({ locale: "fr-FR", viewport: { width: 400, height: 820 } }); await p.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
let bad = 0; const check = (l, v) => { console.log(v ? "✓" : "✗", l); if (!v) bad++; };
await p.goto(new URL("../../dist-single/Orbit.html", import.meta.url).href + "?demo#/wallets"); await p.waitForTimeout(3500);
let lost = 0; for (let i = 0; i < 16; i++) { await p.evaluate(() => { location.hash = "#/wallets"; }); await p.waitForTimeout(700); await p.locator("button:has-text('Ajouter un wallet')").first().click(); await p.waitForTimeout(250);
  await p.evaluate((d) => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); const go = () => { location.hash = "#/transactions"; }; d < 0 ? go() : setTimeout(go, d); }, [-1, 0, 1, 2, 4, 8, 16, 40][i % 8]); await p.waitForTimeout(800); if ((await p.evaluate(() => location.hash)) !== "#/transactions" || await p.locator(".modal").count()) lost++; }
check("page demandée juste après une fermeture : 16 essais, " + lost + " perdu(s)", lost === 0);
await p.locator("button", { hasText: "Ajouter une transaction" }).click(); await p.waitForTimeout(400); await p.getByRole("button", { name: "formulaire détaillé" }).click(); await p.waitForTimeout(500);
check("une fenêtre en remplace une autre", await p.locator(".modal").count() === 1); await p.goBack(); await p.waitForTimeout(400);
check("« retour » ferme la fenêtre, pas la page", await p.locator(".modal").count() === 0 && await p.evaluate(() => location.hash) === "#/transactions");
await b.close(); if (bad) process.exitCode = 1;
