// WALLETS : appui long = cocher ; appui long + glisser = déplacer (d'un groupe à l'autre) ; titre = groupe entier ; aucun mode édition. Données inventées.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const fails = []; const check = (ok, m) => { if (!ok) fails.push(m); console.log((ok ? "✓ " : "✗ ") + m); };
const U = new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href;
for (const [mode, vp] of [["téléphone", { width: 390, height: 800 }], ["PC", { width: 1400, height: 900 }]]) {
  const tel = mode !== "PC"; rmSync("/tmp/pxwg", { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxwg", { locale: "fr-FR", viewport: vp, isMobile: tel, hasTouch: tel });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(U + "#/dashboard"); await page.waitForFunction(() => window.__portfoliox?.app, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const { app } = window.__portfoliox; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v);
    const nets = ["cosmoshub", "ethereum", "bitcoin", "osmosis", "solana", "manual", "base", "cosmoshub", "injective", "celestia", "arbitrum", "akash"];
    for (let i = 0; i < nets.length; i++) await app.repos.wallets.insert({ id: `w${i + 1}`, name: `W${i + 1}`, network: nets[i], address: nets[i] === "manual" ? null : `adresse-inventee-${i + 1}`, isOwned: true, createdAt: `2026-01-${String(i + 1).padStart(2, "0")}`, lastSync: null, syncCursor: null });
    await app.setWalletsGroup(["w1", "w2", "w3"], { name: "Ledger" }); await new Promise((r) => setTimeout(r, 5)); await app.setWalletsGroup(["w4", "w5"], { name: "Keplr" });
  });
  await page.waitForTimeout(700); await page.evaluate(() => { location.hash = "#/wallets"; }); await page.waitForSelector(".wl-item"); await page.waitForTimeout(700);
  const cdp = await ctx.newCDPSession(page);
  const t = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const down = async (x, y) => (tel ? t("touchStart", x, y) : (await page.mouse.move(x, y), page.mouse.down())), move = (x, y) => (tel ? t("touchMove", x, y) : page.mouse.move(x, y)), up = (x, y) => (tel ? t("touchEnd", x, y) : page.mouse.up());
  const row = (id) => page.locator(`[data-wallet="${id}"]`), mid = async (l) => { const b = await l.boundingBox(); return [b.x + b.width * 0.4, b.y + b.height / 2]; };
  const secs = () => page.locator("[data-sec]").evaluateAll((s) => s.map((x) => `${x.querySelector("strong").textContent}:${[...x.querySelectorAll("[data-wallet]")].map((w) => w.dataset.wallet).join(",")}`).join(" | "));
  const stored = () => page.evaluate(async () => { const { app } = window.__portfoliox; const g = await app.walletGroups(); return g.groups.map((x) => `${x.name}:${Object.keys(g.of).filter((w) => g.of[w] === x.id).sort().join(",")}`).join(" | "); });
  if (process.env.SHOT) await page.screenshot({ path: `/tmp/cmp1/wg-${tel ? "tel" : "pc"}-1.png` });
  check(!(await page.locator("text=Ranger en groupes").count()) && !(await page.locator(".wl-grip").count()), `${mode} : ni bouton d'édition ni poignée`);
  // appui court : ouvre
  if (tel) await row("w1").locator(".wl-main").tap(); else await row("w1").locator(".wl-main").click();
  check(await row("w1").locator(".wl-detail").count() === 1, `${mode} : appui court → détail`);
  if (tel) await row("w1").locator(".wl-main").tap(); else await row("w1").locator(".wl-main").click();
  // appui long puis relâché : coche
  let [x, y] = await mid(row("w2")); await down(x, y); await page.waitForTimeout(550); check(await row("w2").evaluate((e) => e.classList.contains("lifted")), `${mode} : appui long → la ligne se soulève`);
  await up(x, y); await page.waitForTimeout(250);
  check(await page.locator(".wl-item.picked").count() === 1 && await page.locator(".wl-bar").count() === 1 && !(await row("w2").locator(".wl-detail").count()), `${mode} : relâché → coché, barre d'actions, détail non ouvert`);
  if (tel) await row("w4").locator(".wl-main").tap(); else await row("w4").locator(".wl-main").click();
  check(await page.locator(".wl-item.picked").count() === 2, `${mode} : ensuite un appui court suffit`);
  if (process.env.SHOT) await page.screenshot({ path: `/tmp/cmp1/wg-${tel ? "tel" : "pc"}-2.png` });
  await page.goBack(); await page.waitForTimeout(250);
  check(await page.locator(".wl-bar").count() === 0 && /wallets/.test(page.url()), `${mode} : retour → tout décoché, même page`);
  // ranger dans un nouveau groupe
  await row("w6").evaluate((e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(200); [x, y] = await mid(row("w6")); await down(x, y); await page.waitForTimeout(550); await up(x, y); await page.waitForTimeout(200);
  await page.locator(".wl-bar button:has-text('Ranger')").click(); await page.locator('input[aria-label="Nom du nouveau groupe"]').fill("Exchanges"); await page.locator(".modal button:has-text('Créer')").click(); await page.waitForTimeout(500);
  check(/Exchanges:w6/.test(await stored()) && await page.locator(".wl-bar").count() === 0, `${mode} : rangé dans un nouveau groupe (${await stored()})`);
  // glisser de Ledger vers Keplr
  const rendus = await page.evaluate(() => { window.__m = 0; new MutationObserver((l) => { for (const r of l) if (r.type === "childList") window.__m++; }).observe(document.querySelector(".wl-sections"), { childList: true, subtree: true }); return 0; }); void rendus;
  await page.evaluate(() => { document.scrollingElement.scrollTop = 0; document.body.scrollTop = 0; document.querySelector(".main").scrollTop = 0; }); await page.waitForTimeout(200); [x, y] = await mid(row("w1")); const [, y5] = await mid(row(tel ? "w4" : "w5"));
  await down(x, y); await page.waitForTimeout(550); for (let k = 1; k <= 12; k++) { await move(x, y + ((y5 - 6 - y) * k) / 12); await page.waitForTimeout(20); }
  check(await row("w1").evaluate((e) => e.classList.contains("dragging") && /translate3d\(0px, \d/.test(e.style.transform)), `${mode} : la ligne suit le doigt`);
  check(await page.evaluate(() => window.__m) === 0, `${mode} : rien n'est redessiné pendant le geste`);
  if (process.env.SHOT) await page.screenshot({ path: `/tmp/cmp1/wg-${tel ? "tel" : "pc"}-3.png` });
  await up(x, y5); await page.waitForTimeout(500);
  check(/Ledger:w2,w3 \| Keplr:w1,w4,w5|Ledger:w2,w3 \| Keplr:w4,w1,w5|Ledger:w2,w3 \| Keplr:w4,w5,w1/.test(await secs()), `${mode} : passé dans Keplr, à l'endroit visé (${await secs()})`);
  check(/Keplr:w1,w4,w5/.test(await stored()), `${mode} : enregistré`);
  check(await page.locator("[data-wallet],[data-sec-head]").evaluateAll((e) => e.every((n) => !n.style.transform)) && !(await row("w1").locator(".wl-detail").count()), `${mode} : aucune position forcée, pas d'ouverture au lâcher`);
  // groupe entier au-dessus
  await page.locator("[data-sec] strong", { hasText: "Keplr" }).scrollIntoViewIfNeeded(); [x, y] = await mid(page.locator("[data-sec]", { hasText: "Keplr" }).locator("[data-sec-head]").first());
  await down(x, y); await page.waitForTimeout(550); for (let k = 1; k <= 10; k++) { await move(x, y - 12 * k); await page.waitForTimeout(20); } await up(x, y - 120); await page.waitForTimeout(500);
  check((await secs()).startsWith("Keplr:"), `${mode} : titre glissé → groupe remonté (${(await secs()).slice(0, 40)}…)`);
  // défilement normal : jamais un déplacement
  if (tel) { const top = () => page.evaluate(() => document.scrollingElement.scrollTop + document.body.scrollTop); await page.evaluate(() => { document.scrollingElement.scrollTop = 0; document.body.scrollTop = 0; }); await page.waitForTimeout(150); const s0 = await top(); const o0 = await secs(); await t("touchStart", 180, 600); for (let k = 1; k < 16; k++) { await t("touchMove", 180, 600 - 20 * k); await page.waitForTimeout(16); } await t("touchEnd"); await page.waitForTimeout(300); check(await top() > s0 + 100 && await secs() === o0 && !(await page.locator(".picked, .dragging").count()), `${mode} : glisser vite = la page défile (${Math.round(await top() - s0)} px)`); }
  // types et réseaux
  await page.locator(".wl-toolbar button", { hasText: "Types" }).click(); await page.waitForTimeout(250); check(/^Cosmos:/.test(await secs()) && /Bitcoin:w3/.test(await secs()), `${mode} : par type (${(await secs()).slice(0, 60)}…)`);
  if (process.env.SHOT) await page.screenshot({ path: `/tmp/cmp1/wg-${tel ? "tel" : "pc"}-4.png` });
  await page.locator(".wl-toolbar button", { hasText: "Réseaux" }).click(); await page.waitForTimeout(250); check(/Cosmos Hub:w1,w8|Cosmos Hub:w8,w1/.test(await secs()), `${mode} : par réseau`);
  await page.locator(".wl-toolbar button", { hasText: "Groupes" }).click(); await page.waitForTimeout(200);
  const avant = await secs(); await page.waitForTimeout(4000); await page.reload(); await page.waitForSelector(".wl-item", { timeout: 20000 }).catch(async () => { console.log("url", page.url()); await page.screenshot({ path: "/tmp/cmp1/wg-err.png" }); }); await page.waitForTimeout(700); check(await secs() === avant, `${mode} : retenu après rechargement`);
  // replier
  await page.locator(".wl-fold").first().click(); await page.waitForTimeout(150); check(await page.locator("[data-sec]").first().locator("[data-wallet]").count() === 0, `${mode} : groupe replié`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${mode} : rien ne dépasse en largeur`);
  check(!errs.length, `${mode} : aucune erreur ${errs.join(" | ")}`); await ctx.close();
}
console.log(fails.length ? `GESTES WALLETS : ${fails.length} échec(s)` : "GESTES WALLETS OK"); process.exit(fails.length ? 1 : 0);
