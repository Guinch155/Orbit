// Liens utiles sur téléphone : les planètes tournent, et sur un tour complet aucune planète ni
// aucun nom ne sort de l'écran ni n'en chevauche un autre (W=largeur, LINKS=nombre de liens).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const W = Number(process.env.W ?? 390), H = Number(process.env.H ?? 844);
rmSync("/tmp/pxliensp", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxliensp", { locale: "fr-FR",  viewport: { width: W, height: H }, isMobile: true, hasTouch: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
// profil neuf, guide terminé (avant l'horloge simulée)
await page.goto(URL0); await page.waitForFunction(() => !!window.__portfoliox?.app);
await page.evaluate(async () => { const { app, flush } = window.__portfoliox; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v); await flush?.(); });
await page.clock.install();
await page.goto(URL0 + "#/liens"); await page.reload(); await page.clock.runFor(4000);
for (let k = 0; k < 120 && !(await page.locator(".planet").count()); k++) await page.clock.runFor(1000);
if (process.env.LINKS) {
  await page.evaluate(async (n) => {
    const app = window.__portfoliox?.app ?? null;
    const links = Array.from({ length: n }, (_, k) => ({ title: ["Keplr", "Mintscan", "TradingView", "Forum Cosmos", "DefiLlama", "Bedrock", "InjLens", "OKX", "Cosmos", "Hydro Markets", "Osmosis Zone", "Stargaze", "Skip Go", "Astroport"][k % 14] + (k >= 14 ? " " + k : ""), sub: "sous-titre assez long " + k, url: "https://ex" + k + ".com", size: ["", "wide", "tall", "big"][k % 4], hue: k }));
    if (app) await app.setSetting("useful_links", JSON.stringify(links));
  }, Number(process.env.LINKS));
  await page.clock.runFor(2000); // enregistrement (différé de 150 ms)
  await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.clock.runFor(4000);
  for (let k = 0; k < 120 && !(await page.locator(".planet").count()); k++) await page.clock.runFor(1000);
}
const n = await page.locator(".planet").count();
let worst = { out: 0, overlap: 0 }, msgs = new Set(), first = null, moved = false;
// un tour complet : 150 s
for (let t = 0; t <= 150; t += 1.5) {
  await page.clock.runFor(1500);
  const r = await page.evaluate(() => {
    const scene = document.querySelector(".orbit-scene").getBoundingClientRect();
    const boxes = [...document.querySelectorAll(".planet")].map((p) => {
      const parts = [p.querySelector(".planet-body"), p.querySelector(".planet-ring.back"), p.querySelector(".planet-text strong"), p.querySelector(".planet-text span")].filter(Boolean).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
      return { name: p.querySelector("strong")?.textContent, parts: parts.map((b) => ({ l: b.left, r: b.right, t: b.top, b: b.bottom })), tf: p.style.transform };
    });
    return { scene: { l: scene.left, r: scene.right, t: scene.top, b: scene.bottom }, vw: innerWidth, boxes };
  });
  const sig = r.boxes.map((b) => b.tf).join();
  if (first === null) first = sig; else if (sig !== first) moved = true;
  for (const b of r.boxes) for (const q of b.parts) {
    const out = Math.max(0 - q.l, q.r - r.vw, r.scene.t - q.t, q.b - r.scene.b);
    if (out > 1) { worst.out = Math.max(worst.out, out); msgs.add(`sort de ${out.toFixed(0)} px : ${b.name}`); }
  }
  // chevauchements : corps / nom d'une planète contre corps / nom d'une autre (anneaux exclus)
  for (let i = 0; i < r.boxes.length; i++) for (let j = i + 1; j < r.boxes.length; j++) {
    const A = r.boxes[i].parts.filter((_, k) => k !== 1), B = r.boxes[j].parts.filter((_, k) => k !== 1);
    for (const a of A) for (const c of B) {
      const ox = Math.min(a.r, c.r) - Math.max(a.l, c.l), oy = Math.min(a.b, c.b) - Math.max(a.t, c.t);
      if (ox > 1 && oy > 1) { const o = Math.min(ox, oy); worst.overlap = Math.max(worst.overlap, o); msgs.add(`chevauchement ${r.boxes[i].name} / ${r.boxes[j].name}`); }
    }
  }
}
if (process.env.OUT) await page.screenshot({ path: process.env.OUT });
console.log(`${W}px, ${n} planètes · bouge : ${moved} · sortie max ${worst.out.toFixed(0)} px · chevauchement max ${worst.overlap.toFixed(0)} px · erreurs : ${errs.length}`);
[...msgs].slice(0, 12).forEach((m) => console.log("  " + m));
await ctx.close();
process.exit(moved && worst.out <= 1 && worst.overlap <= 1 && !errs.length ? 0 : 1);
