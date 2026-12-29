// Tokens de staking liquide Moonkitt : nom exact, pastille, valeur en ATOM, engagement (exemple inventé). Téléphone et ordinateur.
import { chromium } from "playwright";
const b = await chromium.launch(), url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html"; let bad = 0; const check = (c, m) => { console.log(c ? "✓" : "✗", m); if (!c) bad++; };
for (const [n, viewport] of [["360", { width: 360, height: 800 }], ["1280", { width: 1280, height: 900 }]]) {
  const ctx = await b.newContext({ viewport, locale: "fr-FR", deviceScaleFactor: 2 }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(url + "#/settings"); await page.waitForTimeout(1200);
  await page.evaluate(async () => { const a = window.__portfoliox.app, r = window.__portfoliox.repos, now = new Date().toISOString(), E = "4z5j4n";
    await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", "");
    const w = await a.addWallet({ name: "Exemple", network: "manual", address: "" });
    const add = (type, asset, quantity, day, x = {}) => a.addTransaction({ walletId: w.id, timestamp: `2026-12-${day}T10:00:00.000Z`, type, asset, quantity, currency: "EUR", ...x });
    await add("BUY", "atom", "100", "01", { fiatValue: "400" });
    const list = [["ggatom", "30", "29.8", "1.0125"], ["atomh3", "10", "9.9", "1.0119"], ["ibsatom", "5", "4.99", "1.0031"], ["hsatom", "5", "4.98", "1.004"], ["cratom", "5", "4.97", "1.006"]];
    for (const [i, [t, give, got, rate]] of list.entries()) { const id = `tf:${t}:${E}`; await r.assets.ensure(id, t.toUpperCase()); await add("SWAP", "atom", give, String(20 + i), { counterAsset: id, counterQuantity: got });
      await a.setSetting(`vault_meta:${id}`, JSON.stringify({ label: null, contract: "cosmos1contratinventexxxxxxxxxxexemple", depositAsset: "atom", underlyingPerShare: rate, method: "rate (taux de change)", at: now, kind: "lst" })); await r.prices.save([{ asset_id: id, timestamp: now, price: String(4 * rate), currency: "EUR", source: "vault" }]); }
    await a.setSetting(`lst_locked:${w.id}`, JSON.stringify([[`tf:ggatom:${E}`, "10"]])); await r.prices.save([{ asset_id: "atom", timestamp: now, price: "4", currency: "EUR", source: "mock" }]); });
  await page.goto(url + "#/portfolio"); await page.waitForTimeout(3500);
  const t = await page.locator(".portfolio-table").innerText(); for (const s of ["ggATOM", "ATOMH3", "ibsATOM", "hsATOM", "crATOM"]) check(t.includes(s), `${n} px : ${s} dans le portefeuille`); check(!/non officiel/i.test(t), `${n} px : jamais « non officiel »`);
  await page.locator(".portfolio-table").scrollIntoViewIfNeeded(); await page.screenshot({ path: `/tmp/mk_pf_${n}.png` });
  await page.goto(url + "#/asset/tf:ggatom:4z5j4n"); await page.waitForTimeout(3500); const body = await page.locator("main, .main").first().innerText();
  check(/Governed by Guinch ATOM/.test(body), `${n} px : nom complet`); check(/\(Moonkitt\)/.test(body), `${n} px : émetteur`); check(/bloqués dans ton engagement/.test(body), `${n} px : engagement`); check(!/Hydro/.test(body), `${n} px : aucune mention de Hydro`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} px : rien ne dépasse`); check(!errs.length, `${n} px : aucune erreur JS ${errs[0] ?? ""}`);
  await page.locator("h2", { hasText: "Staking liquide" }).first().scrollIntoViewIfNeeded().catch(() => {}); await page.screenshot({ path: `/tmp/mk_gg_${n}.png` }); await ctx.close();
}
await b.close(); console.log(bad ? `${bad} défaut(s)` : "MOONKITT OK"); process.exit(bad ? 1 : 0);
