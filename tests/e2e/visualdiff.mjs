// Comparaison visuelle PC : même jeu de données, deux versions d'Orbit, chaque page.
// usage : node tests/e2e/visualdiff.mjs <ancien Orbit.html> <nouvel Orbit.html> <dossier de sortie>
import { chromium } from "playwright";
import { rmSync, mkdirSync } from "node:fs";
const [A, B, OUT] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const PAGES = ["dashboard", "portfolio", "asset/atom", "performance", "transactions", "taxes", "wallets", "import", "settings", "liens", "methode"];
async function shoot(file, tag) {
  const dir = `/tmp/pxvd-${tag}`; rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https:\/\//, async (route) => { const u = new URL(route.request().url()); if (u.pathname.includes("/simple/price")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 2.3, eur_24h_change: 1.2 }, "injective-protocol": { eur: 6.4, eur_24h_change: -2 } }) }); return route.fulfill({ status: 503, body: "" }); });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const url = "file://" + file;
  await page.goto(url); await page.waitForTimeout(1500);
  await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
  await page.evaluate(async () => { const r = window.__portfoliox.repos;
    await r.settings.set("last_backup_at", "2026-11-17T10:00:00.000Z");
    await r.wallets.insert({ id: "okx", name: "OKX", network: "manual", address: null, isOwned: true, createdAt: "2026-01-01T00:00:00.000Z", lastSync: null, syncCursor: null });
    await r.settings.set("exchange_active:okx", "1");
    const txs = [{ id: "b", walletId: "okx", timestamp: "2026-01-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "8000", fiatValue: "20000", currency: "EUR", source: "manual", externalId: "b", status: "OK" },
      { id: "c", walletId: "okx", timestamp: "2026-02-01T10:00:00Z", type: "BUY", asset: "inj", quantity: "300", fiatValue: "2500", currency: "EUR", source: "manual", externalId: "c", status: "OK" }];
    for (let i = 0; i < 8; i++) txs.push({ id: "r" + i, walletId: "okx", timestamp: new Date(Date.parse("2026-11-15T10:00:00Z") - i * 20 * 86400000).toISOString(), type: "STAKING_REWARD", asset: "atom", quantity: "3.5", fiatValue: "8", currency: "EUR", source: "manual", externalId: "r" + i, status: "OK" });
    await r.transactions.insertMany(txs); });
  await page.waitForTimeout(800);
  for (const p of PAGES) {
    await page.goto(url + "#/" + p); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(3000);
    await page.evaluate(() => { for (const el of document.querySelectorAll("*")) { el.style.animation = "none"; } });
    await page.screenshot({ path: `${OUT}/${tag}-${p.replace("/", "_")}.png`, fullPage: true });
  }
  await ctx.close();
  return errs;
}
const ea = await shoot(A, "avant"), eb = await shoot(B, "apres");
console.log("erreurs JS :", ea.length, eb.length, eb.slice(0, 3));
