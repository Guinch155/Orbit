// Navigation avec un gros historique INVENTÉ (3 000 transactions, 30 tokens), téléphone ralenti ÷4.
import { chromium, devices } from "playwright";
import { rmSync } from "node:fs";
const url = process.argv[2] ?? new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const dir = "/tmp/pxnav" + (process.argv[3] ?? ""); rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(url); await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const { app, repos } = window.__portfoliox;
  for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v);
  const ws = []; for (let i = 0; i < 4; i++) ws.push((await app.addWallet({ name: "Compte " + i, network: "manual", address: "" })).id);
  for (const w of ws) await app.setExchangeActive(w, true);
  const txs = []; let t = Date.parse("2022-01-01T00:00:00Z");
  for (let i = 0; i < 3000; i++) {
    const a = "tok" + (i % 30); t += 6 * 3600_000;
    const ty = i % 7 === 0 ? "SELL" : i % 5 === 0 ? "STAKING_REWARD" : "BUY";
    txs.push({ id: "n" + i, type: ty, asset: a, quantity: String(ty === "SELL" ? 1 : 3 + (i % 11)), walletId: ws[i % 4], timestamp: new Date(t).toISOString(), currency: "EUR", status: "OK", source: "manual", externalId: "n" + i, fiatValue: ty === "STAKING_REWARD" ? null : String(10 + (i % 50)) });
  }
  await repos.transactions.insertMany(txs);
  await window.__portfoliox.flush?.();
});
await page.reload(); await page.waitForTimeout(8000);
const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
const out = [];
for (const id of ["transactions", "wallets", "taxes", "dashboard", "wallets", "transactions", "dashboard"]) {
  await page.evaluate(() => window.dispatchEvent(new Event("orbit:drawer-open"))); await page.waitForTimeout(700);
  const t = await page.evaluate((id) => new Promise((res) => {
    const t0 = performance.now(); let first = null;
    document.querySelector(`.drawer [data-nav="${id}"]`).click();
    const tick = () => { const now = performance.now(); const m = document.getElementById("main"); const txt = m?.innerText ?? "";
      if (first == null && location.hash.includes(id) && txt.length > 20) first = now - t0;
      if (location.hash.includes(id) && txt.length > 20 && !/Chargement…/.test(txt) && !m.querySelector(".skeleton, .skel")) res([Math.round(first), Math.round(now - t0)]);
      else if (now - t0 > 15000) res([Math.round(first ?? -1), -1]); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }), id);
  out.push(`${id.padEnd(13)} 1er affichage ${String(t[0]).padStart(5)} ms · complet ${String(t[1]).padStart(5)} ms`);
  await page.waitForTimeout(1500);
}
console.log(out.join("\n"), errs.slice(0, 2));
await ctx.close();
