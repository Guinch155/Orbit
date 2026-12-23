// FICHE D'UN WALLET : roue qui tourne seulement pendant une vraie lecture ; sinon « rien ne tourne ».
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const fails = []; const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
for (const [name, vp, lang] of [["PC", { width: 1400, height: 900 }, "fr-FR"], ["téléphone", { width: 390, height: 820 }, "en-US"]]) {
  const P = "/tmp/pxwr"; rmSync(P, { recursive: true, force: true }); cpSync("/tmp/pxvs2", P, { recursive: true });
  const ctx = await chromium.launchPersistentContext(P, { viewport: vp, locale: lang }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForFunction(() => window.__portfoliox?.app, null, { timeout: 90000 }); await page.waitForTimeout(1500);
  const id = await page.evaluate(async () => { const a = window.__portfoliox.app; const w = (await a.repos.wallets.all()).find((x) => x.address); await a.setSetting(`deep_from:${w.id}`, "123|2025-03-04T00:00:00.000Z"); location.hash = `#/wallets/w/${w.id}`; return w.id; });
  const box = page.locator(".wallet-reading").first(); await box.waitFor({ timeout: 20000 });
  const st = () => box.getAttribute("data-reading");
  check(await st() === "idle" && await page.locator(".wallet-reading .spinner").count() === 0, `${name} : à l'arrêt, aucune roue`);
  const set = (status) => page.evaluate(([id, status]) => { const a = window.__portfoliox.app; a.emitProgress({ running: !!status, wallets: status ? [{ id, name: "x", status, step: "Cosmos Hub : lecture des soldes…" }] : [] }); }, [id, status]);
  await set("pending"); await page.waitForTimeout(200); check(await st() === "pending", `${name} : en attente de son tour`);
  await set("running"); await page.waitForTimeout(200);
  check(await st() === "running" && await page.locator(".wallet-reading .spinner").count() === 1, `${name} : lecture → roue`);
  const spin = await page.evaluate(() => getComputedStyle(document.querySelector(".wallet-reading .spinner")).animationName); check(spin === "spin", `${name} : la roue tourne`);
  const gap = await page.evaluate(() => { const x = document.querySelector(".wallet-reading"); return x.lastElementChild.getBoundingClientRect().left - x.querySelector(".spinner").getBoundingClientRect().right; }); check(gap > 0 && gap < 24, `${name} : texte à côté de la roue (${Math.round(gap)} px)`);
  const b = await box.boundingBox(); check(b.x >= 0 && b.x + b.width <= vp.width + 1, `${name} : dans le cadre`);
  if (process.env.SHOT) await box.screenshot({ path: `/tmp/cmp1/wr-${vp.width}.png` });
  await set(null); await page.waitForTimeout(200); check(await st() === "idle", `${name} : fin de lecture → plus de roue`);
  if (process.env.SHOT) await box.screenshot({ path: `/tmp/cmp1/wri-${vp.width}.png` });
  check(!errs.length, `${name} : aucune erreur ${errs.join(" | ")}`); await ctx.close();
}
console.log(fails.length ? `LECTURE D'UN WALLET : ${fails.length} échec(s)` : "LECTURE D'UN WALLET OK"); process.exit(fails.length ? 1 : 0);
