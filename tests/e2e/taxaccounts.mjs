// Fiscalité : comptes étrangers classés d'office, question seulement en cas de doute et paiement en crypto qualifié sur un envoi. Données INVENTÉES, format téléphone.
import { chromium } from "playwright";
const b = await chromium.launch(); const c = await b.newContext({ locale: "fr-FR", viewport: { width: 390, height: 844 } }); await c.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const p = await c.newPage(), errs = []; await p.clock.setFixedTime(new Date("2026-12-20T12:00:00Z")); // sociétés et année par défaut : celles de 2026, quel que soit le jour du test
 p.on("pageerror", (e) => errs.push(e.message)); let ok = true;
const check = (l, v) => { console.log(v ? "✓" : "✗", l); if (!v) ok = false; };
const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
await p.goto(new URL("../../dist-single/Orbit.html", import.meta.url).href); await p.waitForTimeout(2000);
await p.evaluate(async () => {
  const a = window.__portfoliox.app, y = new Date().getFullYear();
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v);
  const walletId = (await a.addWallet({ name: "OKX", network: "manual", address: "" })).id; for (const name of ["Ledger", "Binance", "SwissBorg"]) await a.addWallet({ name, network: "manual", address: "" });
  const t = (id, type, day, quantity, fiatValue) => ({ id, walletId, counterWalletId: null, timestamp: `${y}-02-0${day}T10:00:00.000Z`, type, asset: "atom", quantity, priceAtTransaction: null, fiatValue, currency: "EUR", counterAsset: null, counterQuantity: null, feeAsset: null, feeAmount: null, txHash: null, source: "manual", externalId: id, status: "OK", notes: null });
  await a.repos.transactions.insertMany([t("inv-1", "BUY", 1, "100", "800"), t("inv-2", "TRANSFER_OUT", 2, "50", null)]); await window.__portfoliox.flush?.();
});
await p.reload(); await p.waitForTimeout(2500);
const taxes = async () => { await p.evaluate(() => { location.hash = "#/taxes"; }); await p.waitForTimeout(3500); const y = "2026", s = p.locator("select").first(); if ((await s.inputValue()) !== y) { await s.selectOption(y); await p.waitForTimeout(2500); } };
await taxes();
const ask = p.locator(".tax-ask"), panel = p.locator(".tax-row", { hasText: "Comptes étrangers" }).first();
check("une seule question : Binance", (await ask.locator(".tax-account").count()) === 1 && await ask.getByRole("button", { name: "Binance France SAS" }).count() === 1);
await p.screenshot({ path: "/tmp/ta1.png", fullPage: true });
await panel.locator("summary").first().click(); await p.waitForTimeout(400);
let txt = await panel.innerText();
check("OKX étranger, Ledger non concerné, SwissBorg estonien en 2026, sans rien toucher", /2 à déclarer/.test(txt) && /OKX\s+À déclarer : compte étranger \(OKX Europe Limited, Malte\)/.test(txt) && /Ledger\s+Rien à déclarer/.test(txt) && /SwissBorg\s+À déclarer : compte étranger \(SwissBorg Solutions OÜ, Estonie\)/.test(txt));
check("pas de débordement", await fits());
await ask.getByRole("button", { name: "Binance France SAS" }).click(); await p.waitForTimeout(2500);
check("réponse en un geste, plus rien à régler", await ask.count() === 0 && /rien à régler/.test(await p.locator(".tax-page").innerText()) && /Binance\s+Rien à déclarer/.test(await panel.innerText()));
// fiche à copier : date et identifiant demandés une fois, puis chaque case se copie
await c.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
await p.evaluate(() => { window.__copied = []; navigator.clipboard.writeText = async (t) => { window.__copied.push(t); }; });
const okx = panel.locator(".tax-account", { hasText: "OKX" }).first(); await okx.locator("details > summary").first().click(); await p.waitForTimeout(200);
await okx.locator("input[type=date]").fill("2023-05-06"); await okx.getByRole("button", { name: "Garder" }).nth(1).click(); await p.waitForTimeout(2000);
await okx.locator("input[type=text]").fill("compte-exemple"); await okx.getByRole("button", { name: "Garder" }).first().click(); await p.waitForTimeout(2000);
await okx.locator("details details > summary").click(); await p.waitForTimeout(200);
for (const x of await okx.getByRole("button", { name: /^Copier/ }).all()) await x.click();
const got = await p.evaluate(() => window.__copied);
check("chaque case d'OKX copiée dans l'ordre : " + got.join(" | "), JSON.stringify(got) === JSON.stringify(["compte-exemple", "06/05/2023", "OKX", "OKX Europe Limited", "Piazzetta Business Plaza, Office Number 4, Floor 2, Triq Ghar il-Lembi, Sliema SLM 1562", "Malte", "www.okx.com"]));
check("fiche dans l'écran", await fits()); await okx.scrollIntoViewIfNeeded(); await okx.screenshot({ path: "/tmp/fiche.png" });
await p.locator("#tax-guide > summary").click(); await p.waitForTimeout(400); await p.locator(".tg-dot").nth(2).click(); await p.waitForTimeout(200);
check("comptes repris dans le guide", await p.getByText(/Déclarer tes comptes de plateformes.*OKX/).count() === 1 && await p.locator("#tax-guide .tg-sheet").getByText("OKX (025)").count() === 1); await p.locator("#tax-guide").screenshot({ path: "/tmp/fiche2.png" });
await p.evaluate(() => { location.hash = "#/transactions/edit/inv-2"; }); await p.waitForTimeout(2500);
const m = p.locator(".modal"), f = m.locator("details", { hasText: "Paiement ou don" });
check("bloc fiscal replié pour un simple envoi", !(await f.evaluate((e) => e.open))); await f.locator("summary").click(); await f.locator("select").selectOption("payment"); await f.locator("input").fill("600"); await p.waitForTimeout(300);
await f.scrollIntoViewIfNeeded(); check("fenêtre dans l'écran", await m.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)); await p.screenshot({ path: "/tmp/ta2.png" });
await m.getByRole("button", { name: /^(Enregistrer|Valider)/ }).click(); await p.waitForTimeout(1500);
const r = await p.evaluate(async () => { const a = window.__portfoliox.app; await a.setTaxPortfolioValue("inv-2", "1200"); const x = await a.taxReport(new Date().getFullYear()); return [x.complete, x.lines.length, x.lines[0]?.kind, x.net.toString()]; });
check("paiement compté comme une cession : 600 − 800 × 600/1200 = 200 → " + r.join(" "), JSON.stringify(r) === JSON.stringify([true, 1, "payment", "200"]));
check("aucune erreur JavaScript", !errs.length); await b.close(); if (!ok) process.exitCode = 1;
