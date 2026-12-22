// TÉLÉPHONE : le menu latéral suit le doigt. Glisser vers la droite (pas seulement depuis le bord)
// l'ouvre, vers la gauche le referme ; un geste vertical fait défiler la page ; un geste sur un
// graphique ne l'ouvre pas ; le bouton retour le referme.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { seed } from "./_fixture.mjs";
const PROFILE = "/tmp/pxswipe";
rmSync(PROFILE, { recursive: true, force: true });

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const ctx = await chromium.launchPersistentContext(PROFILE, { locale: "fr-FR", viewport: { width: 390, height: 820 }, hasTouch: true, isMobile: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await seed(page, new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href);
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard");
await page.waitForSelector(".home-widget", { timeout: 90000 });
await page.waitForTimeout(1500);
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
async function swipe(x0, y0, x1, y1, { steps = 10, ms = 16, probe } = {}) {
  await touch("touchStart", x0, y0);
  let mid = null;
  for (let i = 1; i <= steps; i++) {
    await touch("touchMove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await page.waitForTimeout(ms);
    if (probe && i === Math.floor(steps / 2)) mid = await probe();
  }
  await touch("touchEnd", x1, y1);
  await page.waitForTimeout(450);
  return mid;
}
const isOpen = () => page.locator(".drawer.on").count().then((n) => n > 0);
const inline = () => page.evaluate(() => document.querySelector(".drawer").style.transform);

// lent, au milieu de l'écran : suit le doigt, s'ouvre au lâcher
const mid = await swipe(140, 420, 330, 425, { steps: 14, ms: 30, probe: inline });
check(/translateX\(-?\d/.test(mid ?? ""), `pendant le geste, le menu suit le doigt (${mid})`);
check(await isOpen(), "glisser vers la droite au milieu de l'écran : menu ouvert");
check((await inline()) === "", "au lâcher, plus de position forcée (l'animation CSS termine)");
// vers la gauche : refermé
await swipe(300, 420, 60, 420);
check(!(await isOpen()), "glisser vers la gauche : menu refermé");
// petit coup rapide : suffit (vitesse)
await swipe(100, 500, 230, 500, { steps: 3, ms: 0 });
check(await isOpen(), "petit coup rapide vers la droite : ouvert");
await page.goBack(); await page.waitForTimeout(400);
check(!(await isOpen()), "bouton retour : menu refermé");
check(/#\/dashboard/.test(page.url()), "… et on reste sur la même page");
// petit glissement lent : revient fermé
await swipe(100, 500, 150, 500, { steps: 10, ms: 40 });
check(!(await isOpen()), "petit glissement lent : le menu revient fermé");
// geste vertical : défilement, pas de menu
await swipe(200, 600, 230, 250);
check(!(await isOpen()), "geste vertical : pas de menu");
// sur un graphique : pas de menu
const chart = await page.locator(".dash-chart svg").first().boundingBox();
if (chart) {
  await swipe(chart.x + 20, chart.y + chart.height / 2, chart.x + 200, chart.y + chart.height / 2);
  check(!(await isOpen()), "geste sur le graphique : pas de menu");
} else check(false, "graphique introuvable");
// tirer la page vers le bas (en haut de page) : synchro lancée ; tirage trop court : rien
await page.evaluate(() => { const a = window.__portfoliox.app; window.__pulls = 0; a.syncAll = async () => { window.__pulls++; return []; }; document.getElementById("main")?.scrollTo(0, 0); document.body.scrollTo(0, 0); window.scrollTo(0, 0); });
// défiler vers le haut jusqu'en butée, dans le même geste : JAMAIS de synchro
await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(400);
await swipe(200, 300, 205, 700, { steps: 12, ms: 25 });
check((await page.evaluate(() => window.__pulls)) === 0, "défiler vers le haut jusqu'en haut : pas de synchro");
await page.waitForTimeout(800); await page.evaluate(() => { document.getElementById("main")?.scrollTo(0, 0); document.body.scrollTo(0, 0); window.scrollTo(0, 0); }); await page.waitForTimeout(600); // élan terminé
await swipe(200, 320, 203, 360, { steps: 8, ms: 20 });
check((await page.evaluate(() => window.__pulls)) === 0, "petit tirage : pas de synchro");
await page.waitForTimeout(500);
const pull = await swipe(200, 320, 205, 700, { steps: 14, ms: 25, probe: () => page.evaluate(() => { const p = document.querySelector(".ptr"); const m = document.getElementById("main"); return p ? `${p.style.transform} ${p.className} | page ${m?.style.transform}` : "absent"; }) });
check(/translate/.test(pull ?? "") && /page translate3d\(0px, [1-9]/.test(pull ?? ""), `pendant le tirage, le rond descend et la page suit (${pull})`);
check((await page.evaluate(() => window.__pulls)) === 1, "tirer la page vers le bas, en haut : synchro lancée");
await page.waitForTimeout(500);
check(await page.evaluate(() => !document.getElementById("main")?.style.transform || /\(0px, 0px/.test(document.getElementById("main").style.transform)), "au lâcher : la page revient en place");
// fenêtre : tirée vers le bas, elle se ferme ; un petit tirage la laisse ouverte
await page.locator(".menu-btn").click(); await page.waitForTimeout(400); await page.locator(".drawer .tip-link").click(); await page.waitForTimeout(500);
check(await page.locator(".modal").count() === 1, "fenêtre de soutien ouverte");
check(await page.locator(".modal .modal-x").count() === 1, "croix de fermeture présente");
const mb = await page.locator(".modal").boundingBox();
await swipe(mb.x + mb.width / 2, mb.y + 30, mb.x + mb.width / 2, mb.y + 70, { steps: 6, ms: 40 });
check(await page.locator(".modal").count() === 1, "petit tirage : la fenêtre revient en place");
await swipe(mb.x + mb.width / 2, mb.y + 30, mb.x + mb.width / 2, mb.y + 330, { steps: 10, ms: 20 });
check(await page.locator(".modal").count() === 0, "fenêtre tirée vers le bas : fermée");
check((await page.evaluate(() => window.__pulls)) === 1, "… sans lancer de synchro");
check(/#\/dashboard/.test(page.url()), "… et on reste sur la page");
await page.locator(".menu-btn").click(); await page.waitForTimeout(400); await page.locator(".drawer .tip-link").click(); await page.waitForTimeout(500);
await page.locator(".modal .modal-x").click(); await page.waitForTimeout(300);
check(await page.locator(".modal").count() === 0, "croix × : fenêtre fermée");
// ☰ marche toujours
await page.locator(".menu-btn").click(); await page.waitForTimeout(400);
check(await isOpen(), "bouton ☰ : ouvert");
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `GESTE : ${fails.length} échec(s)` : "GESTE OK");
process.exit(fails.length ? 1 : 0);
