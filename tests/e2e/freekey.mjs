// Clé gratuite sans quitter Orbit : wallet Base ajouté → fenêtre → page intégrée → clé copiée reconnue → synchro. Android simulé.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import assert from "node:assert/strict";
rmSync("/tmp/pxfk", { recursive: true, force: true });
const KEY = "abcdefghijklmnopqrstuvwxyz012345", BAD = "refusee-abcdefghijklmnopqrstuvwx";
const ctx = await chromium.launchPersistentContext("/tmp/pxfk", { locale: "fr-FR", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile" });
const sent = []; let solanaOpen = false;
await ctx.route(/^https:\/\//, (r) => { const u = r.request().url(); if (/alchemy|api\.blockscout/.test(u)) sent.push(u); const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: cors });
  if (/solana-mainnet\.g\.alchemy/.test(u) && !solanaOpen) return r.fulfill({ status: 403, headers: cors, body: "SOLANA_MAINNET is not enabled for this app" });
  if (/alchemy/.test(u)) return r.fulfill({ status: u.endsWith(KEY) ? 200 : 401, headers: cors, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1" }) });
  if (/api\.blockscout/.test(u)) return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "{}" });
  return r.fulfill({ status: 503, headers: cors, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
await page.addInitScript(() => { window.__clip = null; window.__invokeSim = (c, a) => (c === "plugin:keepalive|copied_key" ? (() => { const x = window.__clip; window.__clip = null; return { text: x && a.since > 0 ? x : "" }; })() : undefined); });
const setup = () => page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("welcome_seen", "1"); await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); await window.__portfoliox.flush?.(); });
await page.goto(url + "#/dashboard"); await page.waitForTimeout(2000); await setup(); await page.reload(); await page.waitForTimeout(2500);
// un wallet Base et un wallet Optimism, sans clé
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.addWallet({ name: "Exemple Base", network: "base", address: "0x" + "1".repeat(40), isOwned: true }); await a.addWallet({ name: "Exemple OP", network: "optimism", address: "0x" + "1".repeat(40), isOwned: true }); });
await page.waitForTimeout(2500);
await page.locator("button.bell").click(); await page.waitForTimeout(500);
await page.locator(".bell-item", { hasText: "clé gratuite" }).getByRole("button", { name: "Obtenir la clé" }).click(); await page.waitForTimeout(700);
assert.equal(await page.locator(".bell-panel").count(), 0, "la cloche se ferme");
const d = page.getByRole("dialog"); const title = await d.textContent(); assert.match(title, /Une clé gratuite pour/);
await page.screenshot({ path: "/tmp/fk1.png" });
const alch = async () => {
  assert.match(await d.textContent(), /gratuite pour Base/);
  await d.getByRole("button", { name: "Créer ma clé" }).click(); await page.waitForTimeout(300);
  assert.deepEqual((await page.evaluate(() => window.__opened)).slice(-1), ["https://dashboard.alchemy.com/ · inAppBrowser"]);
  // texte ambigu : proposé, rien envoyé avant l'accord
  await page.evaluate((k) => { window.__clip = k; }, BAD); await page.waitForTimeout(1600);
  assert.match(await d.textContent(), /Est-ce ta clé Alchemy/); assert.equal(sent.filter((u) => /alchemy/.test(u)).length, 0, "rien envoyé sans accord");
  await page.screenshot({ path: "/tmp/fk2.png" });
  await d.getByRole("button", { name: "Oui, l'utiliser" }).click(); await page.waitForTimeout(900);
  assert.match(await d.textContent(), /Clé refusée/); assert.equal(await page.evaluate(async () => (await window.__portfoliox.app.settings()).alchemy_api_key || ""), "", "clé refusée : pas gardée");
  await page.evaluate((k) => { window.__clip = "https://base-mainnet.g.alchemy.com/v2/" + k; }, KEY); await page.waitForTimeout(2200);
  assert.match(await d.textContent(), /Clé enregistrée/); await page.screenshot({ path: "/tmp/fk3.png" });
  await d.getByRole("button", { name: "Synchroniser maintenant" }).click(); await page.waitForTimeout(700);
};
const scout = async () => {
  assert.match(await d.textContent(), /gratuite pour Arbitrum, Optimism/);
  await d.getByRole("button", { name: "Créer ma clé" }).click(); await page.waitForTimeout(200);
  await page.evaluate(() => { window.__clip = "proapi_ExempleInvente123"; }); await page.waitForTimeout(2200);
  assert.match(await d.textContent(), /Clé enregistrée/); await d.getByRole("button", { name: "Synchroniser maintenant" }).click(); await page.waitForTimeout(700);
};
if (/pour Base/.test(title)) { await alch(); await scout(); } else { await scout(); await alch(); }
assert.equal(await d.count(), 0, "plus rien à demander");
const st = await page.evaluate(async () => window.__portfoliox.app.settings()); assert.equal(st.alchemy_api_key, KEY); assert.equal(st.blockscout_api_key, "proapi_ExempleInvente123");
await page.waitForTimeout(2500); await page.locator("button.bell").click(); await page.waitForTimeout(400);
assert.equal(await page.locator(".bell-item", { hasText: "clé gratuite" }).count(), 0, "notification partie"); await page.keyboard.press("Escape");
// ajout d'un wallet par l'interface : fenêtre proposée aussitôt
await page.evaluate(async () => { await window.__portfoliox.app.setSetting("alchemy_api_key", ""); });
await page.goto(url + "#/wallets"); await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Ajouter/ }).first().click(); await page.waitForTimeout(500);
await page.getByPlaceholder("cosmos1…, osmo1…").fill("0x" + "2".repeat(40)); await page.waitForTimeout(3500);
if (await page.locator(".aw-more").count()) { await page.locator(".aw-more").click(); await page.waitForTimeout(200); }
for (const b of await page.locator(".aw-row input").all()) if (await b.isChecked()) await b.uncheck();
await page.locator(".aw-row", { hasText: /^Base/ }).locator("input").check(); await page.locator(".modal-foot .btn-primary, .modal .btn-primary").last().click(); await page.waitForTimeout(1200);
assert.match(await d.textContent(), /gratuite pour Base/, "proposée juste après l'ajout");
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
await d.getByRole("button", { name: "Plus tard" }).click(); await page.waitForTimeout(500); assert.equal(await d.count(), 0);
// clé bonne, mais Solana pas activé chez Alchemy : dit sur le wallet, marche à suivre, nouvelle vérification
await page.evaluate(async (k) => { const a = window.__portfoliox.app; await a.setSetting("alchemy_api_key", k); const id = await a.addWallet({ name: "Exemple Solana", network: "solana", address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", isOwned: true });
  const w = (await a.repos.wallets.all()).find((x) => x.network === "solana"); await a.repos.wallets.markSynced(w.id, null); await a.setSetting("sync_status:" + w.id, JSON.stringify({ at: new Date().toISOString(), ok: true, message: "soldes précédents conservés ; lecture incomplète (Solana · staking et tokens à compléter (clé Alchemy sans accès à Solana))" })); await window.__portfoliox.flush?.(); }, KEY); await page.waitForTimeout(4000);
await page.goto("about:blank"); await page.goto(url + "#/wallets"); await page.waitForTimeout(2500); await page.getByText("Exemple Solana").first().click(); await page.waitForTimeout(700);
await page.screenshot({ path: "/tmp/fk5.png" });
// la cloche le dit aussi, et ouvre la même marche à suivre
await page.locator("button.bell").click(); await page.waitForTimeout(500);
{ const h = await page.locator(".bell-head").boundingBox(), b = await page.locator(".bell-panel").boundingBox(); assert.ok(Math.abs(h.x + h.width - (b.x + b.width)) <= 3, "en-tête d'un bord à l'autre"); }
await page.screenshot({ path: "/tmp/fk8.png" });
await page.locator(".bell-item", { hasText: "ne donne pas encore accès" }).getByRole("button", { name: "Activer Solana sur ma clé" }).click(); await page.waitForTimeout(1200);
assert.match(await d.textContent(), /Active Solana sur ta clé/); await d.getByRole("button", { name: "Plus tard" }).click(); await page.waitForTimeout(500);
await page.getByRole("button", { name: "Activer Solana sur ma clé" }).click(); await page.waitForTimeout(1200);
assert.match(await d.textContent(), /Active Solana sur ta clé.*Endpoints.*Solana Mainnet/); await page.screenshot({ path: "/tmp/fk6.png" });
await d.getByRole("button", { name: "C'est fait, vérifier" }).click(); await page.waitForTimeout(900); assert.match(await d.textContent(), /Active Solana/, "toujours fermé : toujours dit");
solanaOpen = true; await d.getByRole("button", { name: "C'est fait, vérifier" }).click(); await page.waitForTimeout(900);
assert.match(await d.textContent(), /Aucun réseau bloqué sur ta clé/); assert.equal(await d.getByRole("button", { name: "Synchroniser maintenant" }).count(), 1); await page.screenshot({ path: "/tmp/fk7.png" });
assert.deepEqual(errs, []); await ctx.close(); console.log("ok");
