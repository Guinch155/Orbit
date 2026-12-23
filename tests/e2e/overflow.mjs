// Aucun texte ne sort de son cadre, aucun défilement horizontal : toutes les pages, du petit téléphone au grand écran, français et anglais.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo"; let bad = 0;
const sizes = (process.env.SIZES ?? "320,360,390,768,1366,2520").split(",").map(Number), langs = (process.env.LANGS ?? "fr-FR,en-US").split(",");
const PAGES = ["dashboard", "collection", "transactions", "taxes", "wallets", "settings", "methode", "import", "asset/atom"];
const scan = () => {
  const out = [], vis = (e) => { const s = getComputedStyle(e); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05; };
  const W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W + 1) out.push("page plus large que l'écran");
  const slide = [];
  for (const e of document.querySelectorAll(".main *")) { const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && vis(e) && !e.matches("input, select, textarea, pre")) slide.push(e), out.push(`défilement horizontal : ${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)} (+${e.scrollWidth - e.clientWidth})`); }
  const w = document.createTreeWalker(document.querySelector(".main") ?? document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode, p = t.parentElement; if (!t.data.trim() || !p || !vis(p) || p.closest("svg, option, script, style, .sr-only, [aria-hidden=true]")) continue;
    const r = document.createRange(); r.selectNodeContents(t); const rects = [...r.getClientRects()].filter((q) => q.width > 0.5); if (!rects.length) continue;
    // coupé proprement (« … ») par un parent : ce n'est pas une sortie de cadre
    let clip = null; for (let a = p; a && !a.matches(".main"); a = a.parentElement) { const s = getComputedStyle(a); if (/hidden|clip/.test(s.overflowX)) { clip = a; break; } }
    if (clip || slide.some((e) => e.contains(p))) continue; // conséquence d'un défilement déjà signalé
    const box = p.closest("button, .chip, .badge, .row, .tax-row, .panel, td, th, .page"); if (!box) continue; const b = box.getBoundingClientRect();
    const right = Math.max(...rects.map((q) => q.right)), left = Math.min(...rects.map((q) => q.left)); if (right > b.right + 1.5 || left < b.left - 1.5 || right > W + 1.5) out.push(`« ${t.data.trim().slice(0, 36)} » dépasse de ${Math.round(Math.max(right - b.right, b.left - left))} px (${box.tagName.toLowerCase()}.${String(box.className).slice(0, 26)})`);
  }
  return [...new Set(out)];
};
for (const locale of langs) for (const width of sizes) {
  rmSync("/tmp/pxov", { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxov", { locale, viewport: { width, height: 900 } }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); let n = 0;
  for (const p of PAGES) { await page.goto(url + "#/" + p); await page.waitForTimeout(p === "dashboard" ? 1300 : 700);
    // tout ouvrir : lignes repliées, premier wallet
    await page.evaluate(() => { for (const d of document.querySelectorAll(".main details:not([open])")) d.querySelector("summary")?.click(); document.querySelector(".wl-main")?.click(); }); await page.waitForTimeout(350);
    await page.evaluate(() => { for (const d of document.querySelectorAll(".main details:not([open])")) d.open = true; }); await page.waitForTimeout(150);
    // textes piégés : un long mot sans espace dans chaque message, comme un lien technique ou un nom de fichier
    await page.evaluate(() => { const long = "exemple-de-texte-tres-long-sans-aucun-espace/".repeat(5); for (const e of document.querySelectorAll(".main p, .main li, .main .notice > span, .main .notice:not(:has(*))")) if (!e.closest("button, .tax-sales")) e.append(" " + long);
      const p = document.querySelector(".main .panel"); if (p) { const n = document.createElement("div"); n.className = "notice info"; n.innerHTML = "<span>" + long + "</span>"; p.append(n); } }); await page.waitForTimeout(80);
    for (const x of await page.evaluate(scan)) { n++; bad++; console.log("ÉCHEC", locale.slice(0, 2), width, p, "—", x); } }
  if (!n) console.log("ok", locale.slice(0, 2), width, "px"); await ctx.close();
}
process.exit(bad ? 1 : 0);
