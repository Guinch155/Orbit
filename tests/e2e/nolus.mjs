// Leases Nolus (exemple inventé) : un lease ouvert (SOL ×5) et un fermé ; bloc d'accueil, valeur nette, historique.
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const P = "/tmp/pxnolus";
rmSync(P, { recursive: true, force: true });
cpSync(process.env.SRC ?? "/tmp/pxvs2", P, { recursive: true });
const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) process.exitCode = 1; };
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1300, height: 900 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("file://" + process.cwd() + "/dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForTimeout(3000);
await page.evaluate(async (addr) => {
  const a = window.__portfoliox.app, r = window.__portfoliox.repos;
  await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); await a.setSetting("welcome_seen", "1");
  const w = await a.addWallet({ name: "Nolus", network: "nolus", address: addr });
  const base = { protocol: "SOLANA-METIS-USDC", short: false, entryPrice: "50", leverage: "5", repaidUsd: "0", interestPaidUsd: "0", liquidatedUsd: "0", repays: [] };
  await a.saveNolusLeases(w.id, [
    { ...base, contract: "nolus1ouvert", asset: "sol", ticker: "SOL", status: "open", openedAt: "2026-11-01T10:00:00Z", openTx: "AAA", downPayment: { asset: "usdc", quantity: "100", usd: "100" }, loan: { asset: "usdc", quantity: "400", usd: "400" }, leased: "10", live: { quantity: "10", debtAsset: "usdc", debt: "402", interestDue: "2", liquidationPrice: null }, close: null },
    { ...base, contract: "nolus1ferme", asset: "cbbtc", ticker: "CB_BTC", status: "closed", openedAt: "2026-10-01T10:00:00Z", openTx: "BBB", downPayment: { asset: "usdc", quantity: "120", usd: "120" }, loan: { asset: "usdc", quantity: "480", usd: "480" }, leased: "0.01", live: null, close: { at: "2026-10-12T10:00:00Z", kind: "market-close", liquidation: false, tx: "CCC", ownerTx: null, costUsd: "120", collectedUsd: "131.4", pnlUsd: "11.4" } },
  ]);
  await r.balances.replaceForWallet(w.id, [{ asset_id: "nlease-sol", liquid: "10", staked: "0", unbonding: "0", pending_rewards: "0" }, { asset_id: "ndebt-usdc", liquid: "402", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await r.wallets.markSynced(w.id, "1");
  await window.__portfoliox.flush?.();
}, "nolus1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5fjupye");
await page.waitForTimeout(3500); await page.reload(); await page.waitForTimeout(5000); // enregistrements regroupés (3 s) au démarrage
if (process.env.DBG) { console.log("DBG", await page.evaluate(async () => { const l = await window.__portfoliox.app.nolusLeases(); return JSON.stringify({ n: l.length, ids: [...document.querySelectorAll(".home-widget")].map((e) => e.dataset.rid), hash: location.hash }); })); await page.screenshot({ path: "/tmp/nl-dbg.png" }); }
const box = page.locator('.home-widget[data-rid="leases"]');
ok(await box.count() === 1 && await box.isVisible(), "bloc « Leases Nolus » sur l'accueil");
const txt = await box.innerText();
ok(/SOL ×5/.test(txt) && /achat à effet de levier/.test(txt), "lease ouvert : SOL ×5");
ok(/Tu détiens/.test(txt) && /10 SOL/.test(txt) && /Tu dois/.test(txt) && /402 USDC/.test(txt), "détenu et dû affichés");
ok(/1 lease\(s\) fermé\(s\)/.test(txt) && /résultat réalisé 11,40 \$/.test(txt), "historique : 1 fermé, +11,40 $ réalisés");
await box.locator("button.linklike").click(); await page.waitForTimeout(200);
ok(/cbBTC ×5/.test(await box.innerText()), "tableau des leases fermés (cbBTC)");
if (process.env.SHOT) { await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: process.env.SHOT }); }
// mode discret : plus aucun montant lisible dans le bloc (ouvert et fermés)
await page.evaluate(() => { localStorage.setItem("orbit_private", "1"); }); await page.reload(); await page.waitForTimeout(5000);
await box.locator("button.linklike").click(); await page.waitForTimeout(300);
const hidden = await box.innerText();
ok(!/\d,\d\d\s?\$|\d+,\d\d\s?€|402 USDC|10 SOL/.test(hidden), "mode discret : montants des leases masqués " + (hidden.match(/[^\n]*\d,\d\d\s?[$€][^\n]*/g) ?? []).join(" | "));
ok(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(process.exitCode ? "NOLUS : ÉCHEC" : "NOLUS OK");
