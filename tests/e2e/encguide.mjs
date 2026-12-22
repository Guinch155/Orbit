// Premier lancement (écran d'accueil) : « Restaurer ma sauvegarde » accepte une sauvegarde chiffrée (.orbit).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxencg"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 390, height: 800 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
page.on("dialog", (d) => d.accept());
await page.goto(URL0); await page.waitForTimeout(2500);
console.log("bouton :", await page.getByText("Restaurer ma sauvegarde").count());
await page.locator('input[type="file"]').first().setInputFiles(process.env.ENC ?? "/tmp/claude-0/test.orbit");
await page.waitForTimeout(800);
const pw = page.getByLabel("Mot de passe de la sauvegarde");
console.log("champ mot de passe :", await pw.count());
// la fenêtre du mot de passe couvre TOUT : « Étape suivante » du guide n'est plus cliquable
const covered = await page.evaluate(() => { const b = document.querySelector(".guide-next"); if (!b) return "pas de bouton"; const r = b.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el?.closest(".restore-veil") ? "oui" : "NON : " + el?.className; });
console.log("« Étape suivante » recouvert :", covered);
await page.screenshot({ path: "/tmp/encguide-mdp.png" });
if (covered !== "oui" || await pw.count() !== 1) process.exitCode = 1;
await pw.fill("motdepasse123"); await pw.press("Enter");
await page.waitForSelector(".restored-banner", { timeout: 90000 }).catch(() => {});
console.log("restauré :", await page.locator(".restored-banner").innerText().catch(() => "NON"));
console.log("toasts :", (await page.locator(".toast").allInnerTexts()).join(" | "));
console.log("erreurs JS", errs); await ctx.close();
