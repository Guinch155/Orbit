// Réglages → Historique ancien : rien de rogné à droite (PC étroit, téléphone) ; Osmosis essaie l'archive officielle.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxarch", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxarch", { locale: "fr-FR",  viewport: { width: 1269, height: 800 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => {
  const a = window.__portfoliox.app; const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", "");
  const hosts = ["saga-rest.publicnode.com", "rest.lavenderfive.com", "rest.cosmos.directory", "api.saga.nodestake.org", "saga-mainnet-lcd.autostake.com", "rest.saga.goldenratiostaking.net"];
  for (const [i, n] of ["saga", "osmosis", "neutron"].entries()) {
    await r.wallets.insert({ id: "w" + i, name: "Keplr", network: n, address: n + "1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts", isOwned: true, createdAt: now, lastSync: now, syncCursor: null });
    await r.settings.set(`node_rank:${n}`, JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://" + hosts[0]], probes: hosts.map((h, k) => ({ base: "https://" + h, ok: k < 4, oldest: k < 2 ? "2025-04-01T00:00:00Z" : null, error: k >= 4 ? "bloqué par le navigateur ou injoignable" : undefined })) }));
  }
});
await page.waitForTimeout(1500); await page.goto(url + "#/settings"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
await page.screenshot({ path: "/tmp/claude-0/arch-dbg.png" }); await page.locator("details.advanced > summary").click({ timeout: 5000 });
const list = page.locator(".arch-list"); await list.scrollIntoViewIfNeeded();
await list.locator("details").first().locator("summary").click();
const over = () => page.evaluate(() => [...document.querySelectorAll(".arch-row *")].filter((e) => { const b = e.getBoundingClientRect(); const p = document.querySelector(".arch-list").getBoundingClientRect(); return b.right > p.right + 1; }).length);
console.log("PC 1269 px, éléments qui dépassent :", await over());
await list.screenshot({ path: "/tmp/claude-0/arch-pc.png" });
await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(300);
console.log("900 px :", await over());
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
console.log("téléphone :", await over(), "| débordement page :", await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
await list.screenshot({ path: "/tmp/claude-0/arch-mobile.png" });
// Osmosis : la prochaine évaluation essaie l'archive officielle (classement en cache sans elle → reclassé)
const tried = [];
await ctx.route(/^https:\/\//, (r) => { tried.push(new URL(r.request().url()).host); return r.fulfill({ status: 503, body: "" }); });
await page.evaluate(() => window.__portfoliox.app.nodeRanking("osmosis", "osmo1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts").catch(() => null));
console.log("archive Osmosis essayée :", tried.includes("lcd.archive.osmosis.zone"));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
