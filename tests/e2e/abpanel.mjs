// Panneau de sauvegarde (application PC et téléphone simulés) : le mot de passe se tape d'un trait,
// le panneau ne se referme pas, 👁 montre le mot de passe enregistré.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
for (const phone of [false, true]) {
  const dir = `/tmp/pxab${phone ? "p" : ""}`; rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, phone ? { locale: "fr-FR",  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" } : { locale: "fr-FR", viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.__TAURI_INTERNALS__ = { invoke: async () => null, transformCallback: () => 0 }; try { if (!localStorage.getItem("orbit_ab_drive_dir")) localStorage.setItem("orbit_ab_drive_dir", "G:\\Mon Drive\\Orbit"); } catch {} });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(URL0 + "#/settings"); await page.waitForTimeout(3000);
  // quitter le guide s'il s'affiche
  const quit = page.getByText("Quitter le guide"); if (await quit.count()) { await quit.first().click(); await page.waitForTimeout(800); await page.goto(URL0 + "#/settings"); await page.waitForTimeout(2500); }
  const input = page.getByLabel("Mot de passe des sauvegardes").first();
  console.log(`== ${phone ? "téléphone" : "PC"} : champ ${await input.count()}, type ${await input.getAttribute("type")}`);
  await input.click();
  const pw = "MonMotDePasse123";
  let lostAt = -1;
  for (let i = 0; i < pw.length; i++) {
    await page.keyboard.type(pw[i], { delay: 40 });
    const ok = await input.isVisible() && await input.evaluate((el) => el === document.activeElement);
    if (!ok && lostAt < 0) lostAt = i + 1;
  }
  console.log("   valeur", JSON.stringify(await input.inputValue()), "| perte du champ au caractère", lostAt < 0 ? "jamais" : lostAt);
  console.log("   avant validation : enregistré =", JSON.stringify(await page.evaluate(() => localStorage.getItem("orbit_ab_pw"))), "|", (await page.locator("details.data-more small").first().innerText()));
  await page.keyboard.press("Enter"); await page.waitForTimeout(400);
  console.log("   après Entrée : enregistré =", JSON.stringify(await page.evaluate(() => localStorage.getItem("orbit_ab_pw"))), "|", (await page.locator("details.data-more small").first().innerText()), "| toast :", (await page.locator(".toast").allInnerTexts()).join(" / "));
  // recharge : 👁 affiche le mot de passe enregistré
  await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
  const details = page.locator("details.data-more", { has: page.locator("input[aria-label='Mot de passe des sauvegardes']") }).first();
  if (!(await details.evaluate((d) => d.open))) await details.locator("summary").click();
  const eye = details.getByRole("button", { name: /Afficher|Masquer/ }).first();
  if ((await eye.getAttribute("aria-label")) === "Afficher") await eye.click();
  const inp2 = details.locator("input[aria-label='Mot de passe des sauvegardes']").first();
  console.log("   après rechargement, 👁 :", JSON.stringify(await inp2.getAttribute("placeholder")), "type", await inp2.getAttribute("type"));
  console.log("   erreurs JS", errs.slice(0, 3));
  await ctx.close();
}
