// « Mes versements » : saisie, import d'un tableau de virements, résultat d'après les versements (données inventées).
import { chromium } from "playwright";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
const dir = "/tmp/pxcontrib"; rmSync(dir, { recursive: true, force: true });
mkdirSync("/tmp/contribtest", { recursive: true });
writeFileSync("/tmp/contribtest/virements.csv", "Date;Banque;Exchange;Montant\n12/01/2025;Ma banque;Kraken;500\n03/02/2025;Ma banque;Binance;250\n");
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 950 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
const U = "file:///home/claude/portfoliox/dist-single/Orbit.html";
await page.goto(U); await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const { app, repos } = window.__portfoliox;
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v);
  const w = await app.addWallet({ name: "Compte", network: "manual", address: "" });
  await app.setExchangeActive(w.id, true);
  await repos.transactions.insertMany([{ id: "b1", type: "BUY", asset: "atom", quantity: "100", fiatValue: "700", walletId: w.id, timestamp: "2025-01-15T10:00:00.000Z", currency: "EUR", status: "OK", source: "manual", externalId: "b1" }]);
  await window.__portfoliox.flush?.();
});
// 1. import du tableau de virements → « Enregistrer comme mes versements »
await page.goto(U + "#/import"); await page.reload(); await page.waitForTimeout(2500);
await page.locator('input[type="file"]').first().setInputFiles("/tmp/contribtest/virements.csv"); await page.waitForTimeout(2000);
const save = page.locator("button:has-text('Enregistrer comme mes versements')");
if (!(await save.count())) fail("bouton « Enregistrer comme mes versements » absent");
else { console.log("bouton :", await save.innerText()); await save.click(); await page.waitForTimeout(800); }
// 2. tableau de bord → Mes versements
await page.goto(U + "#/dashboard"); await page.waitForTimeout(3000);
console.log("tuile résultat :", await page.locator("text=D'après tes versements").first().innerText().catch(() => "ABSENT"));
await page.locator("button:has-text('Mes versements')").first().click(); await page.waitForTimeout(1200);
const modal = page.locator(".modal").first();
await modal.locator('input[aria-label="Montant en euros"]').fill("100");
await modal.locator('input[aria-label="Date du versement"]').fill("2026-03-01");
await modal.locator("button:has-text('Ajouter')").click(); await page.waitForTimeout(1200);
const txt = await modal.innerText();
console.log(txt.split("\n").slice(0, 16).join(" | "));
if (!/850,00/.test(txt.replace(/\u202f|\u00a0/g, " ").replace(/ /g, ""))) console.log("(total attendu 850 € : 500 + 250 + 100)");
await modal.screenshot({ path: "/tmp/contrib.png" });
console.log(errs.length ? "erreurs JS " + errs.join(" | ") : "aucune erreur JS");
await ctx.close();
