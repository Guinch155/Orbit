// « Comprendre l'écart » d'un compte d'exchange : mouvements, origine, total, doublon signalé (données inventées).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const dir = "/tmp/pxgap"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 950 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html"); await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const { app, repos } = window.__portfoliox;
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v);
  const w = await app.addWallet({ name: "Mon wallet", network: "manual", address: "" });
  const ex = await app.addWallet({ name: "Exchange test", network: "manual", address: "" });
  const t = (id, type, q, wallet, ts, extra = {}) => ({ id, type, asset: "tether", quantity: q, walletId: wallet, timestamp: ts, currency: "EUR", status: "OK", source: "manual", externalId: id, ...extra });
  await repos.transactions.insertMany([
    t("g1", "BUY", "1000", w.id, "2026-10-01T10:00:00.000Z", { fiatValue: "920" }),
    t("g2", "INTERNAL_TRANSFER", "500", w.id, "2026-10-05T10:00:00.000Z", { counterWalletId: ex.id }),
    t("g3", "TRANSFER_IN", "500", ex.id, "2026-10-05T12:00:00.000Z", { source: "import:test", notes: "Dépôt sur l'exchange" }),
    t("g4", "TRANSFER_OUT", "499", ex.id, "2026-10-20T10:00:00.000Z", { source: "import:test", notes: "Retrait de l'exchange" }),
  ]);
  await app.setExchangeActive(ex.id, true);
  await app.setDeclaredBalance(ex.id, "tether", "1");
  await window.__portfoliox.flush?.();
});
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/wallets"); await page.reload(); await page.waitForTimeout(3500);
await page.screenshot({ path: "/tmp/gapdbg.png", fullPage: true });
console.log("DBG", JSON.stringify(await page.evaluate(async () => (await window.__portfoliox.app.exchangeAccounts()).map((a) => ({ n: a.name, rows: a.rows.map((r) => [r.symbol, String(r.quantity), String(r.declared), String(r.gap)]) })))));
await page.locator("text=Exchange test >> visible=true").first().click(); await page.waitForTimeout(1200);
const btn = page.locator("button:has-text(\"Comprendre l'écart\")").first();
if (!(await btn.count())) fail("bouton « Comprendre l'écart » absent");
await btn.click(); await page.waitForTimeout(1500);
const box = page.locator(".gap-explain").first();
const txt = await box.innerText().catch(() => "");
console.log(txt.split("\n").slice(0, 12).join("\n"));
if (!/doublon possible/.test(txt)) fail("doublon non signalé");
if (!/depuis \/ vers ton wallet/.test(txt) || !/relevé importé/.test(txt)) fail("origines manquantes");
await box.screenshot({ path: "/tmp/gapexplain.png" });
console.log(errs.length ? "erreurs JS " + errs.join(" | ") : "aucune erreur JS", process.exitCode ? "" : "\nOK");
await ctx.close();
