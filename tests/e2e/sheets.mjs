// Feuillets : créer, remplir (groupe entier, wallet, exclusion), renommer, déplacer (souris et doigt), Dashboard limité au feuillet. Données inventées.
import { chromium } from "playwright";
const url = new URL("../../dist-single/Orbit.html", import.meta.url).href;
let bad = 0; const ok = (c, m) => { console.log((c ? "ok " : "✗ ") + m); if (!c) bad++; };
const b = await chromium.launch(process.env.PW_EXEC ? { executablePath: process.env.PW_EXEC } : {});
for (const [mode, width] of [["doigt", 360], ["souris", 1280]]) {
  const ctx = await b.newContext({ locale: "fr-FR", viewport: { width, height: 800 }, hasTouch: mode === "doigt", isMobile: mode === "doigt" }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, "erreur : " + e.message)); page.on("dialog", (d) => d.accept());
  await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const { app, repos: r } = window.__portfoliox, now = new Date().toISOString();
    for (const [k, v] of [["onboarding_done", "1"], ["onboarding_active", ""], ["welcome_seen", "1"]]) await app.setSetting(k, v);
    await r.assets.ensure("atom"); await r.assets.ensure("osmo"); await r.prices.save([{ asset_id: "atom", timestamp: now, price: "10", currency: "EUR", source: "mock" }, { asset_id: "osmo", timestamp: now, price: "2", currency: "EUR", source: "mock" }]);
    for (const [id, name, isOwned, asset, q] of [["a", "Keplr", true, "atom", "10"], ["l", "Ledger", true, "osmo", "20"], ["k", "Autre à moi", true, "atom", "3"], ["x", "Wallet d'un ami", false, "atom", "500"]]) {
      await r.wallets.insert({ id, name, network: "cosmoshub", address: "cosmos1invente" + id + "0".repeat(20), isOwned, createdAt: now, lastSync: now, syncCursor: "1" });
      await r.transactions.insertMany([{ id: "t" + id, externalId: "t" + id, currency: "EUR", status: "OK", walletId: id, timestamp: "2026-01-02T10:00:00Z", type: "BUY", asset, quantity: q, fiatValue: "20", source: "sync:cosmoshub" }]);
      await r.balances.replaceForWallet(id, [{ asset_id: asset, liquid: q, staked: "0", unbonding: "0", pending_rewards: "0" }]);
    }
    await app.setWalletsGroup(["a", "l"], { name: "Principaux" }); await new Promise((f) => setTimeout(f, 800)); await app.setSetting("onboarding_active", ""); await app.setSetting("onboarding_done", "1"); // le guide du premier lancement peut démarrer entre-temps
    await window.__portfoliox.flush?.();
  });
  await page.goto(url + "#/wallets"); await page.reload(); await page.waitForTimeout(3500);
  const tabs = () => page.locator(".sheet-tab[data-sheet]").allInnerTexts(), wal = () => page.locator("[data-wallet]").evaluateAll((l) => l.map((x) => x.dataset.wallet).sort().join("")), box = (n) => page.locator(".sheet-pick label", { hasText: n }).locator("input");
  const make = async (name, picks) => { await page.locator(".sheet-add").click(); await page.waitForTimeout(300); await page.locator(".modal input.input").fill(name); for (const p of picks) await box(p).click(); if (process.env.SHOTS && name === "Essentiel") await page.screenshot({ path: `/tmp/sheet_edit_${width}.png` }); await page.getByRole("button", { name: "Enregistrer" }).click(); await page.waitForTimeout(150); };
  await make("Essentiel", ["Principaux", "Ledger"]); ok(await wal() === "a", `${mode} : groupe entier sauf un wallet exclu (${await wal()})`);
  await make("Amis", ["Wallet d'un ami"]); ok(await wal() === "x", `${mode} : feuillet d'un wallet qui n'est pas à moi`);
  await make("Tout à moi", ["Principaux", "Autre à moi"]); ok(await wal() === "akl", `${mode} : le même wallet dans deux feuillets (${await wal()})`);
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/sheet_wallets_${width}.png` });
  // déplacer « Tout à moi » en premier
  const t = page.locator(".sheet-tab", { hasText: "Tout à moi" }), first = page.locator(".sheet-tab", { hasText: "Essentiel" });
  await page.locator(".sheets").evaluate((el) => { el.scrollLeft = 0; }); const p1 = await t.boundingBox(), p0 = await first.boundingBox(), y = p1.y + p1.height / 2, x1 = Math.min(p1.x + 20, width - 45), x0 = p0.x - 4;
  if (mode === "souris") { await page.mouse.move(x1, y); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(x1 + (x0 - p1.x) * i / 10, y); await page.waitForTimeout(80); await page.mouse.up(); }
  else { const c = await ctx.newCDPSession(page), send = (type, x) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] }); await send("touchStart", x1); await page.waitForTimeout(500); for (let i = 1; i <= 12; i++) { await send("touchMove", Math.max(6, x1 + (x0 - p1.x) * i / 12)); await page.waitForTimeout(16); } await page.waitForTimeout(80); await send("touchEnd", 0); }
  await page.waitForTimeout(500); ok((await tabs()).join("|") === "Tout à moi|Essentiel|Amis", `${mode} : feuillet déplacé (${(await tabs()).join("|")})`);
  await page.evaluate(() => window.__portfoliox.flush?.()); await page.waitForTimeout(300); await page.reload(); await page.waitForTimeout(3500); ok((await tabs())[0] === "Tout à moi", `${mode} : ordre retenu`); ok(await page.locator('.sheet-tab[aria-selected="true"]').innerText() === "Tout", `${mode} : Orbit s'ouvre sur « Tout »`);
  // renommer : appui long sans bouger ; « Enregistrer » en haut, visible sans défiler
  const press = async (name) => { const tab = page.locator(".sheet-tab", { hasText: name }); await tab.scrollIntoViewIfNeeded(); const q = await tab.boundingBox(), px = q.x + q.width / 2, py = q.y + q.height / 2;
    if (mode === "souris") { await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(500); await page.mouse.up(); }
    else { const c = await ctx.newCDPSession(page); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: px, y: py }] }); await page.waitForTimeout(500); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); } await page.waitForTimeout(500); };
  await page.locator(".sheet-tab", { hasText: "Amis" }).click(); await page.waitForTimeout(300); if (mode === "doigt") { await page.locator(".sheet-tab", { hasText: "Amis" }).tap(); await page.waitForTimeout(400); ok(await page.locator(".modal").count() === 0, "doigt : un simple toucher n'ouvre rien"); }
  await press("Amis"); ok(await page.locator(".modal").count() === 1 && await page.locator(".modal input.input").inputValue() === "Amis" && (await tabs()).join("|") === "Tout à moi|Essentiel|Amis", `${mode} : appui long = modifier, sans déplacer`);
  const sv = page.getByRole("button", { name: "Enregistrer" }), up = await sv.boundingBox(), inp = await page.locator(".modal input.input").boundingBox(); ok(up.y >= 0 && up.y + up.height <= inp.y && up.x + up.width <= width && await page.evaluate(() => document.activeElement?.matches(".modal input.input")), `${mode} : « Enregistrer » au-dessus du nom, nom prêt à remplacer`);
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/sheet_rename_${width}.png` });
  await page.setViewportSize({ width, height: 380 }); await page.locator(".modal").evaluate((el) => { el.scrollTop = 9999; }); await page.waitForTimeout(200); const low = await sv.boundingBox(); ok(low.y >= 0 && low.y < 60, `${mode} : clavier ouvert et liste défilée, « Enregistrer » reste en haut (${Math.round(low.y)})`); if (process.env.SHOTS) await page.screenshot({ path: `/tmp/sheet_rename_low_${width}.png` }); await page.setViewportSize({ width, height: 800 });
  await page.keyboard.type("Copains"); await page.keyboard.press("Enter"); await page.waitForTimeout(500); ok((await tabs()).includes("Copains"), `${mode} : renommé`);
  // Dashboard
  await page.goto(url + "#/dashboard"); await page.waitForTimeout(2500); const txt = async (s) => (await page.locator(s).first().innerText()).replace(/\s/g, " ");
  ok(/5 000,00/.test(await txt(".hero-value")), `${mode} : Dashboard de « Copains » (${await txt(".hero-value")})`);
  await page.locator(".sheet-tab", { hasText: "Essentiel" }).click(); await page.waitForTimeout(700); ok(/^100,00/.test(await txt(".hero-value")), `${mode} : Dashboard de « Essentiel » (${await txt(".hero-value")})`);
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/sheet_dash_${width}.png` });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${mode} : rien ne déborde`);
  // un token ouvert depuis un feuillet : la page de ce feuillet, jamais le total
  const title = () => txt(".page-title"), back = async () => { await page.getByRole("button", { name: "Retour" }).click(); await page.waitForTimeout(900); };
  await page.evaluate(() => { window.__titles = []; const f = () => { const v = document.querySelector(".page-title")?.textContent; if (v && window.__titles.at(-1) !== v) window.__titles.push(v); requestAnimationFrame(f); }; f(); });
  await page.locator(".sheet-rows button").first().click(); await page.waitForTimeout(1500); ok(/^10 ATOM/.test(await title()) && (await page.evaluate(() => window.__titles)).every((x) => /^10\s/.test(x)), `${mode} : page ATOM de « Essentiel » (${await title()})`);
  const body = (await page.locator(".sheet-asset").innerText()).replace(/\s/g, " "); ok(/100,00.*% de « Essentiel »/.test(body) && /Keplr/.test(body) && !/Autre à moi|Wallet d'un ami/.test(body) && /\+69,23/.test(body), `${mode} : valeur, gain et wallets du feuillet`);
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/sheet_asset_${width}.png`, fullPage: true });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${mode} : page du token, rien ne déborde`);
  await page.getByRole("button", { name: /Voir tous tes ATOM/ }).first().click(); await page.waitForTimeout(1200); ok(/^13 ATOM/.test(await title()), `${mode} : page complète sur demande (${await title()})`); await back(); await back(); ok(await page.locator('.sheet-tab[aria-selected="true"]').innerText() === "Essentiel", `${mode} : retour au feuillet`);
  await page.locator(".panel .row.clickable", { hasText: "ATOM" }).first().click(); await page.waitForTimeout(1200); ok(/^10 ATOM/.test(await title()), `${mode} : même page depuis la répartition`); await back();
  await page.locator(".sheet-tab", { hasText: "Copains" }).click(); await page.waitForTimeout(700); await page.locator(".sheet-rows button").first().click(); await page.waitForTimeout(1200); ok(/^500 ATOM/.test(await title()) && /pas à toi/.test(await txt(".sheet-asset")) && !/gagnant au-dessus/.test(await txt(".page .grid")), `${mode} : token d'un wallet qui n'est pas à moi (${await title()})`); await back();
  await page.locator(".sheet-tab", { hasText: /^Tout$/ }).click(); await page.waitForTimeout(900); ok(/^170,00/.test(await txt(".hero-value")), `${mode} : « Tout » = mes wallets seulement (${await txt(".hero-value")})`);
  // feuillet d'ouverture choisi dans Réglages ; « Tout » n'apparaît jamais avant lui ; un feuillet supprimé rend « Tout »
  await page.goto(url + "#/settings"); await page.waitForTimeout(1500); const pickStart = page.locator("select", { has: page.locator("option", { hasText: "Essentiel" }) }); await pickStart.selectOption({ label: "Essentiel" }); await page.waitForTimeout(300);
  if (process.env.SHOTS) { await pickStart.scrollIntoViewIfNeeded(); await page.screenshot({ path: `/tmp/sheet_set_${width}.png` }); }
  await page.evaluate(() => window.__portfoliox.flush?.()); await page.goto(url + "#/dashboard");
  await page.addInitScript(() => { window.__seen = []; const f = () => { const v = document.querySelector(".hero-value")?.textContent; if (v && window.__seen.at(-1) !== v) window.__seen.push(v); requestAnimationFrame(f); }; f(); });
  await page.reload(); await page.waitForTimeout(4000); const seen = (await page.evaluate(() => window.__seen)).map((x) => x.replace(/\s/g, " "));
  ok(await page.locator('.sheet-tab[aria-selected="true"]').innerText() === "Essentiel" && seen.length > 0 && seen.every((x) => /^100,00/.test(x)), `${mode} : ouvert directement sur « Essentiel » (${seen.join(" puis ")})`);
  // supprimer
  await press("Copains"); await page.getByRole("button", { name: "Supprimer le feuillet" }).click(); await page.waitForTimeout(500);
  ok((await tabs()).length === 2 && (await page.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).length)) === 4, `${mode} : supprimé, wallets intacts`);
  await page.evaluate(async () => { const a = window.__portfoliox.app; await a.saveWalletSheets((await a.walletSheets()).filter((s) => s.name !== "Essentiel")); await window.__portfoliox.flush?.(); }); await page.reload(); await page.waitForTimeout(3500); ok(await page.locator('.sheet-tab[aria-selected="true"]').innerText() === "Tout", `${mode} : feuillet d'ouverture supprimé → « Tout »`);
  await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
