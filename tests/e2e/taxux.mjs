// Fiscalité, vue par un humain : plusieurs profils (données INVENTÉES), des critères mesurés — rapidité, lisibilité,
// simplicité, fiabilité. SHOTS=1 : captures dans /tmp/ux-*.png.
import { chromium } from "playwright";
const URL0 = new URL("../../dist-single/Orbit.html", import.meta.url).href, ONLY = process.env.ONLY, W = Number(process.env.WIDTH ?? 390);
const b = await chromium.launch(); let bad = 0;
const T = (id, w, type, day, quantity, fiatValue, x = {}) => ({ id, walletId: w, counterWalletId: null, timestamp: `2026-${day}T10:00:00.000Z`, type, asset: "atom", quantity, priceAtTransaction: null, fiatValue, currency: "EUR", counterAsset: null, counterQuantity: null, feeAsset: null, feeAmount: null, txHash: null, source: "manual", externalId: id, status: "OK", notes: null, ...x });
const buy = (w) => T("a", w, "BUY", "01-09", "1000", "4000");
const P = {
  "rien vendu": { tx: (w) => [buy(w)], tap: 0, says: /0,00\s€/ },
  "gain, rewards sans choix": { names: ["Binance"], tx: (w) => [buy(w), T("r", w, "STAKING_REWARD", "02-09", "40", "320"), T("s", w, "SELL", "04-09", "300", "2400")], tap: 2 },
  "perte": { tx: (w) => [T("a", w, "BUY", "01-09", "1000", "12000"), T("s", w, "SELL", "04-09", "300", "2400")], tap: 0, says: /0,00\s€/ },
  "moins de 305 €": { tx: (w) => [buy(w), T("s", w, "SELL", "04-09", "20", "160")], tap: 0, says: /0,00\s€/ },
  "40 ventes": { tx: (w) => [T("a", w, "BUY", "01-09", "5000", "20000"), ...Array.from({ length: 40 }, (_, k) => T("s" + k, w, "SELL", `0${3 + Math.floor(k / 20)}-${String(1 + (k % 20)).padStart(2, "0")}`, "20", "160"))], tap: 0, days: Array.from({ length: 40 }, (_, k) => `0${3 + Math.floor(k / 20)}-${String(1 + (k % 20)).padStart(2, "0")}`) },
  "prix introuvable": { tx: (w) => [buy(w), T("m", w, "BUY", "01-10", "10", "100", { asset: "tokmort" }), T("s", w, "SELL", "04-09", "300", "2400")], tap: 1 },
  "gros historique": { slow: 2500, tx: (w) => [T("a", w, "BUY", "01-09", "50000", "200000"), ...Array.from({ length: 6000 }, (_, k) => T("g" + k, w, k % 3 ? "BUY" : "TRANSFER_IN", `0${1 + (k % 3)}-${String(10 + (k % 18)).padStart(2, "0")}`, "1", k % 3 ? "8" : null)), T("s", w, "SELL", "04-09", "300", "2400")], tap: 0 },
  "saison de déclaration": { walk: true, now: "2027-05-04T09:00:00Z", tx: (w) => [buy(w), T("s", w, "SELL", "04-09", "300", "2400")], tap: 0 },
};
for (const [name, x] of Object.entries(P)) {
  if (ONLY && !name.includes(ONLY)) continue;
  const c = await b.newContext({ locale: "fr-FR", viewport: { width: W, height: W < 700 ? 844 : 900 }, deviceScaleFactor: 1.5 }); await c.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  if (x.now) await p.addInitScript((t) => { const D = Date, off = D.parse(t) - D.now(); window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + off); } static now() { return D.now() + off; } }; }, x.now);
  const fail = (l, v) => { if (!v) { bad++; console.log(`  ✗ ${l}`); } };
  await p.goto(URL0); await p.waitForTimeout(1500);
  const w = await p.evaluate(async (names) => { const a = window.__portfoliox.app; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"], ["update_check", "0"]]) await a.setSetting(k, v); const id = (await a.addWallet({ name: "OKX", network: "manual", address: "" })).id; for (const n of ["Ledger", ...names]) await a.addWallet({ name: n, network: "manual", address: "" }); return id; }, x.names ?? []);
  await p.evaluate(async ([tx, days]) => { const { app: a } = window.__portfoliox; await a.repos.transactions.insertMany(tx); await a.repos.prices.save(days.map((d) => ({ asset_id: "atom", currency: "EUR", price: "8", timestamp: `2026-${d}T09:00:00.000Z`, source: "t" }))); await window.__portfoliox.flush?.(); }, [x.tx(w), x.days ?? ["04-09"]]);
  await p.reload(); await p.waitForTimeout(2200);
  // RAPIDITÉ : de l'appui sur l'onglet au montant affiché
  const t0 = Date.now(); await p.evaluate(() => { location.hash = "#/taxes"; }); await p.locator(".tax-hero").waitFor({ timeout: 15000 }); const ms = Date.now() - t0;
  const sel = p.locator(".tax-page select").first(); if ((await sel.inputValue()) !== "2026") { await sel.selectOption("2026"); await p.waitForTimeout(1500); } await p.waitForTimeout(1200);
  if (process.env.SHOTS) await p.screenshot({ path: `/tmp/ux-${Object.keys(P).indexOf(name)}.png`, fullPage: true });
  const m = await p.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight; };
    const page = document.querySelector(".tax-page"), words = (page.innerText.match(/[\p{L}\d]{2,}/gu) ?? []).length;
    const small = [...page.querySelectorAll("*")].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).length;
    const tiny = [...page.querySelectorAll("button, summary, select")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < (innerWidth < 700 ? 38 : 28) && !e.classList.contains("linklike") && !e.closest(".how-link"); }).map((e) => (e.innerText || e.className).slice(0, 30) + " " + Math.round(e.getBoundingClientRect().height));
    // texte coupé : un élément plus large que son parent visible
    const cut = [...page.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }).length;
    const num = document.querySelector(".tax-hero .big-number").getBoundingClientRect();
    return { words, small, tiny, cut, heroTop: Math.round(num.top), height: Math.round(page.getBoundingClientRect().height), hero: document.querySelector(".tax-hero").innerText, asks: document.querySelectorAll(".tax-ask .tax-account, .tax-ask .tax-block, .tax-ask .missing-price").length };
  });
  console.log(`${name} : ${ms} ms, ${m.words} mots, hauteur ${m.height}`);
  fail(`rapidité : montant en moins de 1,5 s (${ms})`, ms < (x.slow ?? 1500));
  fail(`lisibilité : 110 mots au plus sans question, 210 avec (${m.words})`, m.words <= (x.tap ? 210 : 110));
  fail(`lisibilité : pas de texte sous 12 px (${m.small})`, !m.small); fail(`rien de coupé (${m.cut})`, !m.cut);
  fail(`simplicité : cibles assez grandes (${m.tiny.join(" | ")})`, !m.tiny.length);
  fail(`simplicité : la réponse est la première chose (${m.heroTop} px)`, m.heroTop < 260);
  if (x.tap === 0) { fail("simplicité : aucune question inutile", await p.locator(".tax-ask").count() === 0); fail(`simplicité : tient en un écran et demi (${m.height})`, m.height < 1250); if (x.says) fail("montant attendu", x.says.test(m.hero)); }
  else {
    fail("fiabilité : pas de montant ni de document avant la réponse", !/€/.test(m.hero) && await p.getByRole("button", { name: /Mon rapport/ }).count() === 0);
    let n = 0; while (await p.locator(".tax-ask").count() && n < 6) { const q = p.locator(".tax-ask .tax-choice, .tax-ask .tax-account button, .tax-ask .missing-price button:not([disabled])").first(); await q.click(); n++; await p.waitForTimeout(1500); }
    fail(`simplicité : ${x.tap} appui(s) suffisent (${n})`, n === x.tap);
  }
  // FIABILITÉ : le montant affiché est celui du moteur, au centime
  const [shown, want] = await p.evaluate(async () => { const a = window.__portfoliox.app, d = await a.taxReport(2026), inc = d.income.mode === "income" ? d.income.estimate(30).toNumber() : 0; const t = (d.exempt || !d.net.isPos() ? 0 : d.pfu.toNumber()) + inc; return [document.querySelector(".tax-hero .big-number").innerText, t]; });
  fail(`fiabilité : montant exact (${shown} / ${want.toFixed(2)})`, Math.abs(Number(shown.replace(/[^\d,]/g, "").replace(",", ".")) - want) < 0.006);
  // PARCOURS : du bouton « Déclarer maintenant » à la dernière étape, sans jamais chercher
  if (x.walk) {
    await p.getByRole("button", { name: "Déclarer maintenant" }).click(); await p.waitForTimeout(700); let k = 0;
    while (await p.getByRole("button", { name: "C'est fait, suivant" }).count() && k < 12) {
      if (process.env.SHOTS && k === 3) await p.screenshot({ path: "/tmp/ux-walk.png", fullPage: true });
      const y = await p.getByRole("button", { name: "C'est fait, suivant" }).evaluate((e) => { const r = e.closest(".tax-guide").getBoundingClientRect(); return r.height; }); fail(`étape ${k + 1} : tient sur un écran et demi (${Math.round(y)} px)`, y < 1250);
      await p.getByRole("button", { name: "C'est fait, suivant" }).click(); k++; await p.waitForTimeout(250);
    }
    await p.getByRole("button", { name: "C'est signé" }).click(); await p.waitForTimeout(400); fail(`parcours terminé en ${k + 1} appuis`, k >= 3 && await p.getByText("C'est terminé, ta déclaration est faite.").count() === 1);
    await p.locator("#tax-guide > summary").click();
  }
  // le détail d'une ligne : ouvert, lisible, sans débordement
  for (const r of await p.locator(".tax-row > summary").all()) { await r.click(); } await p.waitForTimeout(500);
  if (process.env.SHOTS) await p.screenshot({ path: `/tmp/ux-${Object.keys(P).indexOf(name)}b.png`, fullPage: true });
  const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, cut: [...document.querySelectorAll(".tax-row-body *")].filter((e) => { const r = e.getBoundingClientRect(), box = e.closest(".tax-rows").getBoundingClientRect(); return r.width > 0 && r.right > box.right + 1 && !e.closest(".table-wrap"); }).map((e) => e.className || e.tagName).slice(0, 4) }));
  fail(`détails ouverts : rien ne dépasse (${o.cut.join(",")})`, !o.over && !o.cut.length); fail("aucune erreur JavaScript " + errs.join("|"), !errs.length); await c.close();
}
await b.close(); console.log(bad ? `${bad} critère(s) à améliorer` : "TOUS LES CRITÈRES PASSENT"); if (bad) process.exitCode = 1;
