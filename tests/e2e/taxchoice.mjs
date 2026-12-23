// Fiscalité : récompenses reçues sans choix fait → la question est posée, aucun document avant la réponse (données INVENTÉES).
import { chromium } from "playwright";
const b = await chromium.launch(); const c = await b.newContext({ locale: "fr-FR", viewport: { width: 390, height: 844 } }); await c.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); let ok = true;
const check = (l, v) => { console.log(v ? "✓" : "✗", l); if (!v) ok = false; };
await p.goto(new URL("../../dist-single/Orbit.html", import.meta.url).href); await p.waitForTimeout(2000);
await p.evaluate(async () => {
  const a = window.__portfoliox.app, y = new Date().getFullYear();
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v);
  const walletId = (await a.addWallet({ name: "Compte inventé", network: "manual", address: "" })).id;
  const t = (id, type, day, fiatValue) => ({ id, walletId, counterWalletId: null, timestamp: `${y}-02-0${day}T10:00:00.000Z`, type, asset: "atom", quantity: "10", priceAtTransaction: null, fiatValue, currency: "EUR", counterAsset: null, counterQuantity: null, feeAsset: null, feeAmount: null, txHash: null, source: "manual", externalId: id, status: "OK", notes: null });
  await a.repos.transactions.insertMany([t("inv-1", "BUY", 1, "80"), t("inv-2", "STAKING_REWARD", 2, "90")]); await window.__portfoliox.flush?.();
});
await p.reload(); await p.waitForTimeout(2500); await p.evaluate(() => { location.hash = "#/taxes"; }); await p.waitForTimeout(4000);
if ((await p.locator("select").first().inputValue()) !== String(new Date().getFullYear())) { await p.locator("select").first().selectOption(String(new Date().getFullYear())); await p.waitForTimeout(2500); }
const docs = () => p.getByRole("button", { name: /Mon rapport/ }).count();
check("la question est posée", await p.getByText("Il manque ta réponse").count() === 1);
check("aucune réponse cochée d'avance", await p.locator('.tax-choice[aria-pressed="true"]').count() === 0 && await p.locator(".tax-choice").count() === 2);
check("pas de document avant la réponse", await docs() === 0);
check("pas de débordement", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await p.screenshot({ path: "/tmp/taxchoice.png", fullPage: true });
await p.locator(".tax-choice").first().click(); await p.waitForTimeout(3000); const row = p.locator(".tax-row", { hasText: "Rewards de staking" }); await row.locator("summary").first().click(); await p.waitForTimeout(300);
check("réponse enregistrée, documents disponibles", await p.locator('.tax-choice[aria-pressed="true"]').count() === 1 && await docs() === 1 && await p.getByText("Il manque ta réponse").count() === 0);
check("aucune erreur JavaScript", !errs.length); await b.close(); if (!ok) process.exitCode = 1;
