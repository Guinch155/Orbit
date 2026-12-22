// DÉPLACER LES WIDGETS en temps réel : poignée au doigt = départ immédiat ; le bloc suit le doigt
// au pixel près ; les autres glissent pour lui faire de la place ; ordre enregistré au lâcher.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { seed } from "./_fixture.mjs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const P = "/tmp/pxreo"; rmSync(P, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(P, { locale: "fr-FR", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await seed(page, new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href);
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForSelector(".home-widget", { timeout: 90000 }); await page.waitForTimeout(1500);
const order = () => page.locator(".home-widget").evaluateAll((e) => e.map((x) => x.dataset.rid));
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
const before = await order();
const w = page.locator('.home-widget[data-rid="allocation"]'); await w.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
const g = await w.locator(".home-grip").boundingBox();
check(!!g && g.width >= 40, "poignée assez grande pour le doigt");
const x = g.x + g.width / 2, y = g.y + g.height / 2;
await touch("touchStart", x, y); await page.waitForTimeout(200);
check(await page.locator(".home-widget.dragging").count() === 0, "poignée juste touchée : rien ne bouge encore (il faut tenir 0,75 s)");
await page.waitForTimeout(700);
check(await page.locator(".home-widget.dragging").count() === 1, "poignée tenue 0,75 s : le bloc se soulève");
await touch("touchMove", x, y - 40); await page.waitForTimeout(30);
const t1 = await w.evaluate((e) => e.style.transform);
check(/translateY\(-40px\)/.test(t1), `le bloc suit le doigt au pixel près (${t1})`);
for (let k = 2; k <= 16; k++) { await touch("touchMove", x, Math.max(90, y - 40 * k)); await page.waitForTimeout(30); }
const shifted = await page.locator(".home-widget").evaluateAll((e) => e.filter((x) => !x.classList.contains("dragging") && /translateY\(\d/.test(x.style.transform)).length);
check(shifted >= 1, `les autres blocs glissent pour faire de la place (${shifted})`);
check((await order()).join() === before.join(), "pendant le geste, rien n'est réordonné pour de vrai (pas d'à-coup)");
// doigt tenu près du haut : la page défile toute seule et le bloc continue de monter
const sc0 = await page.evaluate(() => document.scrollingElement.scrollTop + document.body.scrollTop);
await page.waitForTimeout(900);
const sc1 = await page.evaluate(() => document.scrollingElement.scrollTop + document.body.scrollTop);
check(sc1 < sc0, `doigt près du bord : la page défile toute seule (${Math.round(sc0)} → ${Math.round(sc1)})`);
await touch("touchEnd", x, 90); await page.waitForTimeout(700);
const after = await order();
check(after.indexOf("allocation") < before.indexOf("allocation"), `au lâcher : « allocation » est remonté (${after.join()})`);
check(await page.locator(".home-widget").evaluateAll((e) => e.every((x) => !x.style.transform)), "au lâcher : plus aucune position forcée");
await page.reload(); await page.waitForSelector(".home-widget", { timeout: 90000 }); await page.waitForTimeout(800);
check((await order()).join() === after.join(), "ordre retenu après rechargement");
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `DÉPLACEMENT : ${fails.length} échec(s)` : "DÉPLACEMENT OK");
process.exit(fails.length ? 1 : 0);
