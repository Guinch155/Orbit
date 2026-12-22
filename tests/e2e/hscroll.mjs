// Téléphone : aucune page ne doit défiler à l'horizontale (ni la page, ni un bloc intérieur).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const dir = "/tmp/pxhs"; rmSync(dir, { recursive: true, force: true });
const W = Number(process.env.W ?? 390);
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept());
await page.goto(URL0); await page.waitForTimeout(2500);
await page.locator('input[type="file"]').first().setInputFiles(process.env.DATA ?? "/tmp/claude-0/app-backup-rich.json");
await page.waitForSelector(".restored-banner", { timeout: 90000 }).catch(() => {});
const routes = (process.env.ROUTES ?? "dashboard portfolio nft performance transactions taxes wallets settings liens methode import").split(" ");
let bad = 0;
// pages de tokens : les premiers du portefeuille
if (process.env.ASSETS) {
  await page.goto(URL0 + "#/portfolio"); await page.waitForTimeout(5000);
  const n = await page.locator(".portfolio-table tbody tr.clickable").count();
  for (let i = 0; i < Math.min(n, Number(process.env.ASSETS)); i++) {
    await page.goto(URL0 + "#/portfolio"); await page.waitForTimeout(3000);
    await page.locator(".portfolio-table tbody tr.clickable").nth(i).click(); await page.waitForTimeout(500);
    routes.push(decodeURIComponent(new URL(page.url()).hash.slice(2)));
  }
}
for (const r of routes) {
  await page.goto(URL0 + "#/" + r); await page.waitForTimeout(Number(process.env.WAIT ?? 3500));
  // ouvrir les <details> pour voir aussi leur contenu
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => (d.open = true)));
  await page.waitForTimeout(500);
  const res = await page.evaluate((W) => {
    const out = [];
    const desc = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "");
    const docW = document.documentElement.scrollWidth;
    if (docW > W + 1) out.push(`PAGE scrollWidth ${docW}`);
    for (const el of document.querySelectorAll("main *, .sidebar *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 2) out.push(`DÉFILE ${desc(el)} ${el.scrollWidth}>${el.clientWidth}`);
      const rc = el.getBoundingClientRect();
      if (rc.width > 0 && rc.right > W + 1 && !el.closest("[data-hs-ok]")) {
        // ne garder que le plus haut élément qui déborde
        const p = el.parentElement; const pr = p?.getBoundingClientRect();
        if (!pr || pr.right <= W + 1) out.push(`DÉBORDE ${desc(el)} right=${Math.round(rc.right)} w=${Math.round(rc.width)}`);
      }
    }
    return out.slice(0, 15);
  }, W);
  if (res.length) bad++;
  console.log(`— ${r} : ${res.length ? "\n   " + res.join("\n   ") : "ok"}`);
}
await page.goto(URL0 + "#/dashboard"); await page.waitForTimeout(1500);
// bloc-notes depuis le menu ☰
await page.locator(".menu-btn").first().click(); await page.waitForTimeout(400);
await page.locator(".drawer .nav-item", { hasText: "Bloc-notes" }).click(); await page.waitForTimeout(500);
const np = await page.locator(".notepad").boundingBox();
console.log("bloc-notes :", np ? `${Math.round(np.x)},${Math.round(np.y)} ${Math.round(np.width)}×${Math.round(np.height)}` : "ABSENT");
await page.screenshot({ path: "/tmp/claude-0/np-mobile.png" });
await page.locator(".np-close").click(); await page.waitForTimeout(300);
console.log("fermé :", await page.locator(".notepad").count() === 0);
console.log(bad ? `${bad} page(s) avec défilement horizontal` : "aucun défilement horizontal");
await ctx.close();
