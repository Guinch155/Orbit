// Wallet suivi sans m'appartenir : visible avec sa valeur, hors du total ; case expliquée ; opérations dans son onglet seulement
import { chromium } from "playwright";
const url = new URL("../../dist-single/Orbit.html", import.meta.url).href;
let bad = 0; const ok = (c, m) => { console.log((c ? "ok " : "✗ ") + m); if (!c) bad++; };
const b = await chromium.launch(process.env.PW_EXEC ? { executablePath: process.env.PW_EXEC } : {});
for (const width of [360, 1280]) {
  const ctx = await b.newContext({ locale: "fr-FR", viewport: { width, height: 800 } }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, "erreur : " + e.message));
  await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const { app, repos: r } = window.__portfoliox, now = new Date().toISOString(), z = { staked: "0", unbonding: "0", pending_rewards: "0" };
    for (const [k, v] of [["onboarding_done", "1"], ["onboarding_active", ""], ["welcome_seen", "1"]]) await app.setSetting(k, v);
    await r.assets.ensure("atom"); await r.prices.save([{ asset_id: "atom", timestamp: now, price: "10", currency: "EUR", source: "mock" }]);
    for (const [id, name, isOwned, q] of [["a", "Mon Keplr", true, "10"], ["x", "Wallet suivi", false, "500"]]) {
      await r.wallets.insert({ id, name, network: "cosmoshub", address: "cosmos1invente" + id + "0".repeat(20), isOwned, createdAt: now, lastSync: now, syncCursor: "1" });
      await r.transactions.insertMany([{ id: "t" + id, externalId: "t" + id, currency: "EUR", status: "OK", walletId: id, timestamp: "2026-01-02T10:00:00Z", type: "BUY", asset: "atom", quantity: q, fiatValue: "50", source: "sync:cosmoshub" }]);
      await r.balances.replaceForWallet(id, [{ asset_id: "atom", liquid: q, ...z }]);
    }
    await new Promise((f) => setTimeout(f, 800)); await app.setSetting("onboarding_active", ""); await app.setSetting("onboarding_done", "1"); // le guide du premier lancement peut démarrer entre-temps
    await window.__portfoliox.flush?.();
  });
  await page.goto(url + "#/wallets"); await page.reload(); await page.waitForTimeout(4000);
  const row = (id) => page.locator(`[data-wallet="${id}"]`), text = async (l) => (await l.innerText()).replace(/\s+/g, " ");
  ok(/pas à toi, hors calculs/i.test(await text(row("x"))), width + " : le wallet est dit « pas à toi, hors calculs »"); ok(/5 ?000/.test(await text(row("x"))), width + " : sa valeur reste visible");
  const totals = (await page.locator(".wl-total").allInnerTexts()).join(" "); ok(!/5 ?\d00,/.test(totals.replace(/\s/g, " ")), width + " : absent du total de la section (" + totals + ")");
  await row("x").locator(".wl-main").click(); await page.waitForTimeout(700); ok(await page.getByRole("button", { name: "Relevé (CSV)" }).isVisible(), width + " : relevé par wallet proposé");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/owned_${width}.png` });
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), width + " : rien ne déborde");
  await page.getByRole("button", { name: "Modifier" }).click(); await page.waitForTimeout(500); ok(await page.getByText("ni dans ta fiscalité").isVisible(), width + " : la fenêtre explique ce que ça change");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/ownedit_${width}.png` });
  await page.goto(url + "#/dashboard"); await page.waitForTimeout(2500); const dash = await text(page.locator("main")); ok(/100,00/.test(dash) && !/5 ?100,00/.test(dash), width + " : total = mon wallet seulement");
  await page.goto(url + "#/transactions"); await page.waitForTimeout(2500); const all = await text(page.locator("main")); ok(!/\+500/.test(all) && /\+10/.test(all), width + " : ses opérations ne sont pas dans « Tous les wallets »");
  await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
