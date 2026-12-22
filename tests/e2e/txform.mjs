// Transactions → « Ajouter une transaction » : l'actif se choisit dans la liste ; puis modification.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { pickToken, searchRoute } from "./_pick.mjs";
rmSync("/tmp/pxtx", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxtx", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => { const j = searchRoute(new URL(r.request().url())); return j ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) }) : r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); await a.setSetting("welcome_seen", "1"); });
await page.evaluate(async () => { const r = window.__portfoliox.repos; await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: new Date().toISOString(), lastSync: null, syncCursor: null }); });
await page.waitForTimeout(1500); await page.goto(url + "#/transactions"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2000);
await page.locator("button", { hasText: "Ajouter une transaction" }).click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: "formulaire détaillé" }).click();
await pickToken(page, 0, "TAO");
await page.locator(".modal label.field", { hasText: "Quantité" }).first().locator("input").fill("2");
const total = page.locator(".modal label.field", { hasText: /Montant|Total|Valeur/ }).first().locator("input");
await total.fill("600");
await page.locator(".modal button", { hasText: /Enregistrer|Ajouter/ }).last().click(); await page.waitForTimeout(1500);
const read = () => page.evaluate(async () => {
  const { app, repos } = window.__portfoliox;
  const asset = (await repos.assets.all()).find(x => x.coingeckoId === "bittensor");
  return { asset: asset?.id, txs: await app.transactions() };
});
const assertTx = ({ asset, txs }, quantity, fiatValue) => {
  if (!asset || txs.length !== 1 || txs[0].asset !== asset || txs[0].type !== "BUY" || Number(txs[0].quantity) !== quantity || Number(txs[0].fiatValue) !== fiatValue)
    throw new Error("Transaction TAO incorrecte : " + JSON.stringify(txs));
};
const added = await read(); assertTx(added, 2, 600);
await page.evaluate(id => { location.hash = "#/transactions/edit/" + id; }, added.txs[0].id);
await page.locator(".modal label.field", { hasText: "Quantité" }).first().locator("input").fill("3");
await page.locator(".modal label.field", { hasText: "Montant payé" }).locator("input").fill("900");
await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
await page.locator(".modal").waitFor({ state: "hidden" });
await page.evaluate(() => window.__portfoliox.flush?.()); await page.reload();
await page.waitForFunction(() => !!window.__portfoliox?.app);
const edited = await read(); assertTx(edited, 3, 900);
if (edited.txs[0].id !== added.txs[0].id || errs.length) throw new Error("Modification non conservée ou erreur JS");
await ctx.close();
