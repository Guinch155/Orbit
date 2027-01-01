// Fiscalité : onglets « France » et « Autres pays » ; aucun montant français dans le second ; choix retenu ; rien ne déborde
import { chromium } from "playwright"; import { readFileSync } from "node:fs";
const url = new URL("../../dist-single/Orbit.html", import.meta.url).href; let bad = 0; const ok = (c, m) => { console.log((c ? "ok " : "✗ ") + m); if (!c) bad++; };
const b = await chromium.launch(process.env.PW_EXEC ? { executablePath: process.env.PW_EXEC } : {});
for (const [width, locale] of [[360, "fr-FR"], [1280, "fr-FR"], [360, "en-US"]]) {
  const t = `${width} ${locale}`, fr = locale === "fr-FR", ctx = await b.newContext({ locale, viewport: { width, height: 800 }, acceptDownloads: true }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" })); const page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, "erreur : " + e.message));
  await page.goto(url + "?demo#/taxes"); await page.waitForSelector(".tax-hero", { timeout: 20000 }); const tabs = page.locator(".tax-tabs [role=tab]");
  ok(await tabs.count() === 2 && await tabs.nth(0).getAttribute("aria-selected") === "true", t + " : ouvert sur France");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/tax_fr_${width}_${locale}.png` });
  const y = async () => Math.round((await tabs.nth(0).boundingBox()).y), y0 = await y(); await tabs.nth(1).click(); await page.waitForTimeout(400); const body = await page.locator(".tax-page").innerText();
  ok(!/2086|3AN|€|305/.test(body) && await page.locator(".tax-hero").count() === 0 && (fr ? /Hors de France/ : /Outside France/).test(body), t + " : autres pays, aucun chiffre ni formulaire français"); ok(Math.abs(await y() - y0) <= 2, `${t} : les onglets ne bougent pas (${y0} → ${await y()})`);
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), t + " : rien ne déborde"); if (process.env.SHOTS) await page.screenshot({ path: `/tmp/tax_other_${width}_${locale}.png` });
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: fr ? "Télécharger" : "Download", exact: true }).click()]); ok(/^Orbit-transactions-.*\.csv$/.test(d.suggestedFilename()) && readFileSync(await d.path(), "utf8").split("\n").length > 5, t + " : fichier des opérations");
  await page.evaluate(() => { location.hash = "#/wallets"; }); await page.waitForTimeout(900); await page.evaluate(() => { location.hash = "#/taxes"; }); await page.waitForTimeout(900); ok(await tabs.nth(1).getAttribute("aria-selected") === "true", t + " : choix retenu");
  await tabs.nth(0).click(); await page.waitForSelector(".tax-hero", { timeout: 20000 }); ok(true, t + " : retour à France"); await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
