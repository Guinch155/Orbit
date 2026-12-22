// Chaque notification mène à l'endroit PRÉCIS du problème (données inventées).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxgoto", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxgoto", { locale: "fr-FR", viewport: { width: 1280, height: 800 } });
await ctx.route(/^https:\/\//, (r) => { const u = new URL(r.request().url()); return u.pathname.includes("/simple/price") ? r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ osmosis: { eur: 0.5 }, cosmos: { eur: 5 } }) }) : r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
const U = new URL("../../dist-single/Orbit.html", import.meta.url).href;
const HUB = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", OSMO = "osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp";
await page.goto(U + "#/dashboard"); await page.waitForTimeout(2500);
await page.evaluate(async ([HUB, OSMO]) => {
  const { app, repos: r } = window.__portfoliox; const now = new Date().toISOString();
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v);
  for (let i = 0; i < 14; i++) await app.addWallet({ name: "Compte " + i, network: "manual", address: "" });
  await r.wallets.insert({ id: "hub", name: "Hub", network: "cosmoshub", address: HUB, isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  const ex = await app.addWallet({ name: "MonExchange", network: "manual", address: "" });
  await app.setExchangeActive(ex.id, true);
  const t = (o) => ({ currency: "EUR", status: "OK", source: "manual", ...o });
  await r.transactions.insertMany([
    t({ id: "1", externalId: "1", walletId: "hub", timestamp: "2025-07-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "500" }),
    t({ id: "2", externalId: "2", walletId: "hub", timestamp: "2025-07-02T10:00:00Z", type: "TRANSFER_OUT", asset: "atom", quantity: "3", source: "sync:cosmoshub", notes: "Vers " + OSMO }),
    t({ id: "3", externalId: "3", walletId: ex.id, timestamp: "2025-07-03T10:00:00Z", type: "BUY", asset: "atom", quantity: "10", fiatValue: "50" }),
    t({ id: "4", externalId: "4", walletId: ex.id, timestamp: "2025-07-04T10:00:00Z", type: "BUY", asset: "atom", quantity: "1", fiatValue: "6", currency: "USD" }),
  ]);
  await r.balances.replaceForWallet("hub", [{ asset_id: "atom", liquid: "200", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await app.setDeclaredBalance(ex.id, "atom", "20"); app.changed?.();
  await window.__portfoliox.flush?.();
}, [HUB, OSMO]);
await page.waitForTimeout(1000); await page.reload(); await page.waitForTimeout(4500);
const items = async () => { await page.goto(U + "#/dashboard"); await page.waitForTimeout(900); await page.locator("button.bell").first().click(); await page.waitForTimeout(400); return page.locator(".bell-item"); };
const go = async (text, sel = ".bell-text") => { const it = (await items()).filter({ hasText: text }); if (!(await it.count())) { fail("notification absente : " + text); console.log((await page.locator(".bell-item").allInnerTexts()).join("\n")); return null; } await it.first().locator(sel).first().click(); await page.waitForTimeout(1500); return page.url().split("#/")[1]; };
const inView = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const b = e.getBoundingClientRect(); return b.top >= -4 && b.top < innerHeight - 40; }, sel);
let u = await go("qui n'est pas suivie");
const v = await page.locator(".modal input").first().inputValue().catch(() => "");
if (!u?.startsWith("wallets/add/") || v !== OSMO) fail(`adresse non suivie → ${u}, champ « ${v} »`); else console.log("ok : adresse non suivie → fenêtre d'ajout préremplie");
await page.screenshot({ path: "/tmp/goto1.png" });
u = await go("diffère du solde");
if (!/^wallets\/w\//.test(u ?? "") || !(await inView(`[data-wallet="${u?.split("/")[2]}"]`)) || !(await page.locator(".gap-explain-row").count())) { fail("écart d’exchange → " + u + " visible " + (await inView(`[data-wallet="${u?.split("/")[2]}"]`)) + " expl " + (await page.locator(".gap-explain-row").count())); await page.screenshot({ path: "/tmp/goto3.png" }); } else console.log("ok : écart → compte ouvert, à l'écran, écart expliqué");
u = await go("Origine à justifier"); if (u !== "asset/atom") fail("origine → " + u); else console.log("ok : origine à justifier → fiche du token");
u = await go("ne sont pas comptés"); const n = await page.locator("table tbody tr").count();
if (u !== "transactions/currency/USD" || n !== 1) fail(`autre monnaie → ${u}, ${n} ligne(s)`); else console.log("ok : montants en USD → seule l'opération concernée");
u = await go("sauvegard"); if (u !== "settings/sauvegarde" || !(await inView("#set-sauvegarde"))) fail("sauvegarde → " + u); else console.log("ok : sauvegarde → Tes données");
u = await go("qui n'est pas suivie", "button:has-text('Ajouter mon adresse')");
if (!/^wallets\/w\//.test(u ?? "") || !(await inView(`[data-wallet="${u?.split("/")[2]}"]`))) fail("ajout → " + u); else console.log("ok : « Ajouter mon adresse » → le nouveau wallet, ouvert à l'écran");
await page.screenshot({ path: "/tmp/goto2.png" });
if (errs.length) fail(errs.join(" | ")); else console.log("aucune erreur JS");
await ctx.close();
