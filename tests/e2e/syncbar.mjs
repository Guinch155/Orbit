// BARRE DE SYNCHRO : elle avance pendant la lecture (pas seulement à la fin de chaque wallet)
import { chromium, devices } from "playwright";
import { cpSync, rmSync } from "node:fs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
for (const [name, opt] of [["PC", { viewport: { width: 1300, height: 900 } }], ["téléphone", { ...devices["Pixel 7"] }]]) {
  const P = "/tmp/pxsb"; rmSync(P, { recursive: true, force: true }); cpSync("/tmp/pxvs2", P, { recursive: true });
  const ctx = await chromium.launchPersistentContext(P, { ...opt, locale: "fr-FR" });
  // réseau lent : chaque requête met 4 s à répondre (puis échoue) → la synchro dure
  await ctx.route(/^https:\/\//, async (r) => { await new Promise((ok) => setTimeout(ok, 4000)); r.fulfill({ status: 503, body: "" }).catch(() => {}); });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForSelector(".portfolio-table", { timeout: 90000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => { void window.__portfoliox.app.syncAll(); });
  const pct = async () => { const t = await page.locator(".sync-bar strong").first().textContent({ timeout: 5000 }).catch(() => ""); return Number((t.match(/(\d+) %/) || [])[1] ?? -1); };
  await page.waitForTimeout(2500); const p1 = await pct();
  await page.waitForTimeout(5000); const p2 = await pct();
  check(p1 >= 0, `${name} : barre de synchro visible (${p1} %)`);
  check(p2 > p1, `${name} : elle avance pendant la lecture (${p1} % → ${p2} %)`);
  check(errs.length === 0, `${name} : aucune erreur JavaScript ${errs.join(" | ")}`);
  await page.evaluate(() => window.__portfoliox.app.stopSync());
  await ctx.close();
}
console.log(fails.length ? `BARRE DE SYNCHRO : ${fails.length} échec(s)` : "BARRE DE SYNCHRO OK");
process.exit(fails.length ? 1 : 0);
