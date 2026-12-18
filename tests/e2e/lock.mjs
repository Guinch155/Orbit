// Verrouillage par code à 4 chiffres : création (pavé), verrou au démarrage, mauvais code, bon code,
// verrou après inactivité, attente après 5 erreurs, code retiré.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = "file:///home/claude/portfoliox/dist-single/Orbit.html";
const dir = "/tmp/pxlock"; rmSync(dir, { recursive: true, force: true });
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 850 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
let page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(3000);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); await a.setSetting("welcome_seen", "1"); await window.__portfoliox.flush?.(); });
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(2500);
const tap = async (code, scope = page) => { for (const d of code) await scope.locator(`.pin-key[aria-label="${d}"]`).first().click(); };
await page.locator("#verrouillage button:has-text('Créer un code')").click();
await tap("1234"); await page.waitForTimeout(200);
console.log("étape 2 :", await page.locator("#verrouillage .pin-msg").innerText());
await page.keyboard.type("1234"); await page.waitForTimeout(1500); // au clavier
console.log("créé :", await page.locator("#verrouillage").innerText().then((t) => t.includes("Verrouiller maintenant")));
console.log("bouton barre latérale :", await page.locator(".lock-side").count());
await page.screenshot({ path: "/tmp/lock-settings.png" });
// redémarrage : nouvel onglet = nouvelle session
await page.close(); page = await ctx.newPage(); page.on("pageerror", (e) => errs.push(e.message));
await page.goto(URL0); await page.waitForTimeout(2500);
const locked = async () => page.locator(".lock-screen").count();
console.log("verrouillé au démarrage :", await locked());
if (!(await locked())) fail("pas de verrou au démarrage");
await tap("9999", page.locator(".lock-screen")); await page.waitForTimeout(1500);
console.log("mauvais code :", await page.locator(".lock-screen .pin-msg").innerText(), "| toujours verrouillé :", await locked());
await page.screenshot({ path: "/tmp/lock-wrong.png" });
await page.keyboard.type("1234"); await page.waitForTimeout(1500);
console.log("bon code → déverrouillé :", (await locked()) === 0);
// rechargement pendant la session : pas de nouveau code
await page.reload(); await page.waitForTimeout(2500);
console.log("après rechargement :", (await locked()) === 0 ? "ouvert" : "verrouillé");
// Alt+L
await page.keyboard.press("Alt+l"); await page.waitForTimeout(400);
console.log("Alt+L :", await locked());
await page.keyboard.type("1234"); await page.waitForTimeout(1500);
// inactivité : 1 min simulée
await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("orbit_lock")); c.minutes = 1; localStorage.setItem("orbit_lock", JSON.stringify(c)); window.dispatchEvent(new Event("orbit:lock-config")); });
await page.waitForTimeout(300);
await page.evaluate(() => sessionStorage.setItem("orbit_lock_active", String(Date.now() - 61_000)));
await page.waitForTimeout(11_000);
console.log("inactivité :", await locked());
// 5 erreurs → attente
for (let i = 0; i < 5; i++) { await tap("0000", page.locator(".lock-screen")); await page.waitForTimeout(900); }
console.log("après 5 erreurs :", await page.locator(".lock-screen .pin-msg").innerText());
await page.screenshot({ path: "/tmp/lock-wait.png" });
await page.evaluate(() => localStorage.removeItem("orbit_lock_fail")); await page.reload(); await page.waitForTimeout(2500);
await page.keyboard.type("1234"); await page.waitForTimeout(1500);
// retirer le code
await page.goto(URL0 + "#/settings"); await page.waitForTimeout(2000);
await page.locator("#verrouillage button:has-text('Retirer le code')").click();
await tap("1234"); await page.waitForTimeout(1500);
console.log("code retiré :", await page.evaluate(() => localStorage.getItem("orbit_lock")) === null, "| proposé après :", await page.locator(".lock-suggest").count());
console.log("erreurs JS", errs); await ctx.close();
