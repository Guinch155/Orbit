// Fiscalité : token au cours introuvable — réponses possibles, annulation, fiche « points à surveiller ». Données INVENTÉES, téléphone.
import { chromium } from "playwright";
const b = await chromium.launch(); const c = await b.newContext({ locale: "fr-FR", viewport: { width: 390, height: 844 } }); await c.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); let ok = true;
const check = (l, v) => { console.log(v ? "✓" : "✗", l); if (!v) ok = false; };
await p.goto(new URL("../../dist-single/Orbit.html", import.meta.url).href); await p.waitForTimeout(2000);
await p.evaluate(async () => {
  const a = window.__portfoliox.app, y = new Date().getFullYear();
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v);
  const walletId = (await a.addWallet({ name: "Compte fictif", network: "manual", address: "" })).id;
  const t = (id, type, day, asset, quantity, fiatValue) => ({ id, walletId, counterWalletId: null, timestamp: `${y}-02-0${day}T10:00:00.000Z`, type, asset, quantity, priceAtTransaction: null, fiatValue, currency: "EUR", counterAsset: null, counterQuantity: null, feeAsset: null, feeAmount: null, feeValue: null, txHash: null, source: "manual", externalId: id, status: "OK", notes: null });
  await a.repos.transactions.insertMany([t("i1", "BUY", 1, "atom", "100", "800"), t("i2", "BUY", 1, "tokmort", "10", "100"), t("i3", "SELL", 9, "atom", "50", "600")]);
  await a.repos.prices.save([{ asset_id: "atom", currency: "EUR", price: "12", timestamp: `${y}-02-09T09:00:00.000Z`, source: "test" }, { asset_id: "tokmort", currency: "EUR", price: "7", timestamp: `${y}-02-03T09:00:00.000Z`, source: "test" }]);
  await window.__portfoliox.flush?.();
});
await p.reload(); await p.waitForTimeout(2500); await p.evaluate(() => { location.hash = "#/taxes"; }); await p.waitForTimeout(3500);
const y = String(new Date().getFullYear()), s = p.locator("select").first(); if ((await s.inputValue()) !== y) { await s.selectOption(y); await p.waitForTimeout(3000); }
const q = p.locator(".missing-price").first();
check("question posée avec le dernier cours et sa date", /Combien valait 1 TOKMORT\sle/.test(await q.innerText()) && /Dernier cours connu : 7/.test(await q.innerText()));
await q.scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/tp1.png" });
await q.getByRole("button", { name: "Il ne valait plus rien" }).click(); await p.waitForTimeout(3000);
check("calcul débloqué", await p.locator(".missing-price").count() === 0 && /Prix estimés par toi\s*1/.test(await p.locator(".tax-page").innerText()));
const d = p.locator("details", { hasText: "Prix estimés par toi" }).first(); await d.locator("summary").first().click(); await p.screenshot({ path: "/tmp/tp2.png" });
await d.getByRole("button", { name: "Annuler ce choix" }).click(); await p.waitForTimeout(3000);
check("choix annulé : question reposée", await p.getByText(/Combien valait 1 TOKMORT/).count() === 1);
await p.getByRole("button", { name: "Les points à surveiller" }).click(); await p.waitForTimeout(1500);
check("fiche ouverte", /Payer en crypto compte comme une vente/.test(await p.locator("#m-attention").innerText())); await p.screenshot({ path: "/tmp/tp3.png" });
check("pas de débordement", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
check("aucune erreur JavaScript " + errs.join("|"), !errs.length); await b.close(); if (!ok) process.exitCode = 1;
