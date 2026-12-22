// Infobulles des graphiques : jamais rognées, même au bord droit ou gauche.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxtip"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1373, height: 768 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
await page.goto(URL0); await page.waitForTimeout(2500);
await page.locator('input[type="file"]').first().setInputFiles(process.env.BACKUP ?? "/tmp/claude-0/app-backup-rich.json");
await page.waitForSelector(".restored-banner", { timeout: 60000 }).catch(() => {});
await page.evaluate(() => { try { sessionStorage.clear(); } catch {} });
let fail = 0;
for (const route of ["performance", "dashboard", "portfolio"]) {
  await page.goto(URL0 + "#/" + route); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForSelector(".panel svg", { timeout: 90000 }).catch(() => {}); await page.waitForTimeout(3000);
  if (process.env.DBG) await page.screenshot({ path: `/tmp/claude-0/tip-${route}.png` });
  for (const svg of await page.locator(".panel svg, .mbars-plot").all()) {
    const b = await svg.boundingBox(); if (process.env.DBG) console.log("svg", JSON.stringify(b)); if (!b || b.width < 200 || b.height < 80) continue;
    for (const fx of [0.01, 0.99]) {
      await page.mouse.move(b.x + b.width * fx, b.y + b.height / 2); await page.waitForTimeout(250);
      const r = await page.evaluate(() => { const t = document.querySelector(".chart-tip, .mbar-tip"); if (!t) return null; const tb = t.getBoundingClientRect(); const p = t.closest(".panel") ?? document.body; const pb = p.getBoundingClientRect(); return { out: tb.left < pb.left - 1 || tb.right > pb.right + 1, tl: Math.round(tb.left), tr: Math.round(tb.right), pl: Math.round(pb.left), pr: Math.round(pb.right) }; });
      if (r) { console.log(route, fx, JSON.stringify(r)); if (r.out) fail = 1; }
    }
  }
}
await ctx.close(); process.exit(fail);
