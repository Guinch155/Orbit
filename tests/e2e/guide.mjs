// Guide de démarrage complet, étapes 1 → 9, jusqu'au Dashboard (Orbit vierge, compte OKX).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxg1", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxg1", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const fail = (m) => { console.error("ÉCHEC :", m); process.exitCode = 1; };
await page.goto(url); await page.waitForTimeout(3000);
const where = () => page.url().split("#")[1];
const step = async () => (await page.locator(".page-sub").first().textContent().catch(() => "")) ?? "";
const next = page.locator(".guide-next");
const later = async () => { const c = page.locator(".guide-todo input[type=checkbox]"); if (await c.count()) { await c.click(); await page.waitForTimeout(1200); } };
console.log("1.", where(), "·", await step());
if (!where().startsWith("/guide")) fail("le guide ne s'ouvre pas sur un Orbit vierge");
await next.click(); await page.waitForTimeout(1500);
// 2. adresses : un compte d'exchange
console.log("2.", where(), "· suivant actif :", await next.isEnabled());
await page.locator("button:has-text('Ajouter un wallet')").first().click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: "Compte d'exchange sans adresse…" }).click();
await page.locator(".modal input.input").first().fill("OKX");
await page.locator(".modal button:has-text('Ajouter')").last().click(); await page.waitForTimeout(2500);
if (!(await next.isEnabled())) fail("étape 2 : suivant inactif après l'ajout d'un compte");
for (let n = 3; n <= 8; n++) {
  await next.click(); await page.waitForTimeout(1500);
  if (!(await next.isEnabled())) await later();
  if (n === 8 && !(await next.isEnabled())) { // sauvegarde
    const dlp = page.waitForEvent("download", { timeout: 15000 }).catch(() => null);
    await page.locator("button:has-text('Sauvegarder'), button:has-text('Télécharger')").first().click().catch(() => {});
    await dlp; await page.waitForTimeout(1200);
  }
  console.log(`${n}.`, where().padEnd(12), "· suivant actif :", await next.isEnabled(), "·", (await page.locator(".guide-todo").textContent().catch(() => "")).replace(/\s+/g, " ").slice(0, 80));
  if (!(await next.isEnabled())) { fail(`étape ${n} bloquée`); break; }
}
await next.click(); await page.waitForTimeout(1500);
console.log("9.", where(), "· bouton :", await page.locator(".guide-footer .btn-primary").textContent());
await page.locator("button:has-text('Terminer le guide')").click(); await page.waitForTimeout(2000);
console.log("après « Terminer » :", where(), "· menu verrouillé :", await page.locator(".nav-item.locked").count());
if (where() !== "/dashboard") fail("Terminer ne mène pas au Dashboard");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
