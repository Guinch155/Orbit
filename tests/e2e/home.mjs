// ACCUEIL unique (Dashboard + Portfolio + Performance) : widgets présents, réordonnés à la souris
// (poignée) et au doigt (poignée tenue 0,75 s), ordre retenu après rechargement ; barre des rewards → détail
// du mois ; anciens liens (#/portfolio, #/performance) → accueil ; rien ne déborde sur le côté.
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const PROFILE = "/tmp/pxhome";
rmSync(PROFILE, { recursive: true, force: true });
cpSync(process.env.SRC ?? "/tmp/pxvs2", PROFILE, { recursive: true });
const PAGE_URL = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const errs = [];
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const order = (page) => page.locator(".home-widget").evaluateAll((els) => els.map((e) => e.dataset.rid));

async function open(viewport, touch) {
  const ctx = await chromium.launchPersistentContext(PROFILE, { locale: "fr-FR",  viewport, isMobile: touch, hasTouch: touch });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(PAGE_URL + "#/dashboard");
  await page.waitForSelector(".home-widget", { timeout: 90000 });
  for (const sel of [".portfolio-table tbody tr", ".stk-table", ".mbars-plot"]) await page.waitForSelector(sel, { timeout: 90000 });
  await page.waitForTimeout(1000);
  check(await page.locator('.home-widget[data-rid="leases"]').count() === 0, "sans lease Nolus : pas de bloc « Leases Nolus » (ni dans l'ordre des blocs)");
  return { ctx, page };
}

// ---- PC (souris)
{
  const { ctx, page } = await open({ width: 1280, height: 900 }, false);
  await page.evaluate(async () => { await window.__portfoliox.app.setSetting("home_order", ""); });
  await page.waitForTimeout(500);
  const o0 = await order(page);
  check(o0.join() === "kpis,evolution,tokens,staking,rewards,allocation", `ordre par défaut : ${o0.join()}`);
  check(await page.locator(".portfolio-table tbody tr").count() > 0, "widget « Tes tokens » rempli");
  check(await page.locator(".stk-table").count() === 1, "widget « Ton staking » présent une seule fois");
  check(await page.locator(".mbars-plot").count() === 1, "widget « Rewards par mois » : le graphique");
  check(await page.locator(".perf-mini, .perf-hero").count() === 0, "plus de chiffres en double au-dessus du graphique des rewards");
  // glisser « rewards » tout en haut par sa poignée
  const rw = page.locator('.home-widget[data-rid="rewards"]');
  await rw.hover();
  const g = await rw.locator(".home-grip").boundingBox();
  const top = await page.locator('.home-widget[data-rid="kpis"]').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) { await page.mouse.move(g.x + g.width / 2, g.y + ((top.y + 5) - g.y) * (k / 12)); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(800);
  const o1 = await order(page);
  check(o1[0] === "rewards", `souris : « rewards » remonté en tête (${o1.join()})`);
  await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForSelector(".home-widget", { timeout: 90000 }); await page.waitForSelector(".mbars-plot", { timeout: 90000 }); await page.waitForTimeout(800);
  check((await order(page))[0] === "rewards", "ordre retenu après rechargement");
  // clic sur une barre → détail du mois
  const plot = page.locator(".mbars-plot").first();
  const b = await plot.boundingBox();
  await page.mouse.click(b.x + b.width * 0.8, b.y + b.height - 6);
  await page.waitForTimeout(400);
  check(await page.locator(".modal").count() === 1, "clic sur une barre : détail du mois ouvert");
  check(/\d{4}/.test(await page.locator(".modal").first().innerText().catch(() => "")), "le détail nomme le mois");
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  // glisser sur les barres : zoom, pas de détail
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height - 6); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(b.x + b.width * (0.2 + 0.05 * k), b.y + b.height - 6); await page.waitForTimeout(20); }
  await page.mouse.up(); await page.waitForTimeout(400);
  check(await page.locator(".modal").count() === 0, "glisser sur les barres ne déclenche pas le détail");
  // anciens liens
  for (const r of ["portfolio", "performance"]) {
    await page.goto(PAGE_URL + "#/" + r); await page.waitForSelector(".home-widget", { timeout: 30000 });
    check(true, `#/${r} → accueil`);
  }
  // clic droit sur un token : son menu (toujours afficher / masquer)
  await page.goto(PAGE_URL + "#/dashboard"); await page.waitForSelector(".portfolio-table tbody tr", { timeout: 90000 }); await page.waitForTimeout(800);
  await page.locator(".portfolio-table tbody tr").first().click({ button: "right" }); await page.waitForTimeout(300);
  check(await page.getByRole("menuitem", { name: /Toujours afficher|Ne plus forcer/ }).count() === 1, "clic droit sur un token : son menu");
  await page.keyboard.press("Escape"); await page.mouse.click(5, 5); await page.waitForTimeout(200);
  check(await page.locator("section[aria-label='Répartition'], .alloc").count() > 0, "widget « Répartition » affiché");
  check(await page.locator(".nav-item[data-nav=portfolio], .nav-item[data-nav=performance]").count() === 0, "menu : plus de Portfolio ni de Performance");
  // un token cliqué ouvre sa page
  await page.locator(".portfolio-table tbody tr").first().click(); await page.waitForTimeout(800);
  check(/#\/asset\//.test(page.url()), "clic sur un token : sa page");
  await ctx.close();
}

// ---- téléphone (doigt)
{
  const { ctx, page } = await open({ width: 390, height: 844 }, true);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "téléphone : rien ne déborde sur le côté");
  check(await page.locator(".home-grip").first().isVisible(), "téléphone : poignée visible");
  const cdp = await ctx.newCDPSession(page);
  const T = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const scrollY = () => page.evaluate(() => document.body.scrollTop + document.documentElement.scrollTop);
  const al = page.locator('.home-widget[data-rid="allocation"]');
  await al.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  const gb = async () => { const g = await al.locator(".home-grip").boundingBox(); return { x: g.x + g.width / 2, y: g.y + g.height / 2 }; };
  // 1) doigt qui défile en passant par la poignée : la page défile, rien n'est embarqué
  {
    const o = await order(page); const s0 = await scrollY(); const { x, y } = await gb();
    await T("touchStart", x, y);
    for (let k = 1; k <= 8; k++) { await T("touchMove", x, y + 30 * k); await page.waitForTimeout(16); }
    await T("touchEnd"); await page.waitForTimeout(700);
    check((await order(page)).join() === o.join() && await page.locator(".home-widget.dragging").count() === 0, "défiler depuis la poignée : aucun bloc embarqué");
    check(Math.abs((await scrollY()) - s0) > 40, `défiler depuis la poignée : la page défile (${Math.round((await scrollY()) - s0)} px)`);
  }
  await al.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  // 2) appui trop court (0,4 s) puis glisser : rien ne bouge
  {
    const o = await order(page); const { x, y } = await gb();
    await T("touchStart", x, y); await page.waitForTimeout(400);
    check(await al.locator(".home-grip.holding").count() === 1, "pendant l'appui : la jauge de la poignée se remplit");
    for (let k = 1; k <= 8; k++) { await T("touchMove", x, y - 30 * k); await page.waitForTimeout(16); }
    await T("touchEnd"); await page.waitForTimeout(700);
    check((await order(page)).join() === o.join(), "appui de 0,4 s : pas de déplacement");
  }
  await al.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  // 3) appui immobile 0,75 s puis glisser : le bloc se déplace
  {
    const before = await order(page); const i0 = before.indexOf("allocation"); const { x, y } = await gb();
    await T("touchStart", x, y); await page.waitForTimeout(900);
    check(await page.locator('.home-widget[data-rid="allocation"].dragging').count() === 1, "appui immobile 0,75 s : le bloc se soulève");
    for (let k = 1; k <= 12; k++) { await T("touchMove", x, Math.max(5, y - 30 * k)); await page.waitForTimeout(30); }
    await T("touchEnd"); await page.waitForTimeout(900);
    const after = await order(page);
    check(after.indexOf("allocation") < i0, `appui 0,75 s + glisser : « allocation » remonte (${before.join()} → ${after.join()})`);
  }
  // appui sur une barre → détail du mois
  const plot = page.locator(".mbars-plot").first();
  await plot.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const b = await plot.boundingBox();
  await page.touchscreen.tap(b.x + b.width * 0.85, b.y + b.height - 6);
  await page.waitForTimeout(500);
  check(await page.locator(".mbar-pick").count() === 1 && await page.locator(".modal").count() === 0, "téléphone : appui sur une barre → le mois est choisi (réglable ‹ ›)");
  await page.touchscreen.tap(b.x + b.width * 0.85, b.y + b.height - 6);
  await page.waitForTimeout(500);
  check(await page.locator(".modal").count() === 1, "téléphone : 2e appui sur le même mois → détail du mois");
  await page.screenshot({ path: "/tmp/home-phone-modal.png" });
  await page.evaluate(async () => { await window.__portfoliox.app.setSetting("home_order", ""); });
  await ctx.close();
}

check(errs.length === 0, `aucune erreur de page${errs.length ? " : " + errs.slice(0, 3).join(" | ") : ""}`);
if (fails.length) { console.log(`\nÉCHEC : ${fails.length} point(s)`); process.exit(1); }
console.log("\nACCUEIL OK");
