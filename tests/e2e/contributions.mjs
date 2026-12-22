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
const U = process.env.ORBIT_HTML ?? new URL("../../dist-single/Orbit.html", import.meta.url).href;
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
// 2. tableau de bord : les versements s'AJOUTENT aux achats (700 + 750), rien n'est remis à zéro
const flat = async (l) => (await l.innerText()).replace(/[\s\u202f\u00a0]/g, "");
const tile = () => page.locator(".dash-kpis section").nth(1);
const expectTile = async (v, what) => { const t = await flat(tile()); if (!t.includes(v + "€")) fail(`${what} : ${v} attendu, lu ${t}`); else console.log("ok :", what, v); };
await page.goto(U + "#/dashboard"); await page.waitForTimeout(3000);
await expectTile("1450,00", "700 d'achats + 750 importés");
await page.locator("button:has-text('Mes versements')").first().click(); await page.waitForTimeout(1200);
const modal = page.locator(".modal").first();
await modal.locator('input[aria-label="Montant en euros"]').fill("100");
await modal.locator('input[aria-label="Date du versement"]').fill("2026-03-01");
await modal.locator("button:has-text('Ajouter')").click(); await page.waitForTimeout(1200);
await expectTile("1550,00", "après + 100");
if (!(await flat(modal)).includes("1550,00€")) fail("la fenêtre n'affiche pas le même total que le tableau de bord");
await modal.screenshot({ path: "/tmp/contrib.png" });
await modal.locator("select").selectOption("replace"); await page.waitForTimeout(1000);
await expectTile("850,00", "liste complète");
if (!(await flat(modal)).includes("850,00€")) fail("fenêtre : liste complète");
await modal.locator("select").selectOption("add"); await page.waitForTimeout(1000);
page.on("dialog", (d) => void d.accept());
for (let n = 3; n > 0; n--) { await modal.locator("button:has-text('Supprimer')").first().click(); await page.waitForTimeout(700); }
await expectTile("700,00", "tout supprimé : chiffre d'avant");
await page.keyboard.press("Escape"); await page.waitForTimeout(500);
await page.screenshot({ path: "/tmp/contrib2.png" });
if (errs.length) fail("erreurs JS " + errs.join(" | ")); else console.log("aucune erreur JS");
await ctx.close();
