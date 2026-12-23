// Ordinateur : tous les onglets ont la même largeur et le même bord gauche (Liens excepté) ; rien ne déborde, sur PC comme sur téléphone.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo"; let bad = 0;
for (const [w, h] of [[2520, 1370], [1920, 1000], [1366, 768], [390, 844]]) {
  rmSync("/tmp/pxwd", { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxwd", { locale: "fr-FR", viewport: { width: w, height: h } });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
  const seen = {};
  for (const p of ["dashboard", "collection", "transactions", "taxes", "wallets", "settings", "methode", "import", "asset/atom"]) {
    await page.goto(url + "#/" + p); await page.waitForTimeout(1300);
    const m = await page.evaluate(() => { const e = document.querySelector(".page"); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width), document.documentElement.scrollWidth > innerWidth]; });
    seen[p] = m; if (m?.[2]) { bad++; console.log("ÉCHEC", w, p, "déborde"); }
    if (process.env.SHOTS && w === 2520) await page.screenshot({ path: `/tmp/wd_${p.replace("/", "_")}.png` });
  }
  const set = new Set(Object.values(seen).map((m) => m && `${m[0]}|${m[1]}`)); if (set.size !== 1) { bad++; console.log("ÉCHEC", w, JSON.stringify(seen)); } else console.log("ok", w, "px : largeur commune", [...set][0]);
  await ctx.close();
}
// Wallets : groupes sur deux colonnes sur grand écran, une seule colonne dans l'ordre choisi sur téléphone
for (const [w, h, cols] of [[2520, 1370, 2], [1366, 768, 1], [390, 844, 1]]) {
  rmSync("/tmp/pxwd", { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxwd", { locale: "fr-FR", viewport: { width: w, height: h } }); await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(), u = url.replace("?demo", ""); await page.goto(u + "#/dashboard"); await page.waitForTimeout(1500);
  await page.evaluate(async () => { const { app, repos: r } = window.__portfoliox; for (const [k, v] of [["onboarding_done", "1"], ["onboarding_active", ""], ["welcome_seen", "1"]]) await app.setSetting(k, v);
    const plan = [["Alpha", 6], ["Beta", 2], ["Gamma", 3], ["Delta", 1]]; let i = 0;
    for (const [g, n] of plan) { const ids = []; for (let k = 0; k < n; k++) { const id = "w" + i++; await r.wallets.insert({ id, name: g + " " + k, network: "manual", address: null, isOwned: true, createdAt: new Date(Date.now() + i).toISOString(), lastSync: null, syncCursor: null }); ids.push(id); } await app.setWalletsGroup(ids, { name: g }); await new Promise((x) => setTimeout(x, 30)); } await window.__portfoliox.flush?.(); });
  await page.reload(); await page.waitForTimeout(1500); await page.goto(u + "#/wallets"); await page.waitForTimeout(1500);
  const read = () => page.evaluate(() => [...document.querySelectorAll(".wl-group")].map((e) => { const b = e.getBoundingClientRect(); return { n: e.querySelector(".wl-group-head strong").textContent, x: Math.round(b.left), y: Math.round(b.top) }; }));
  const a = await read(), xs = new Set(a.map((g) => g.x)).size; await page.locator('[data-wallet="w0"] .wl-main').click(); await page.waitForTimeout(600); const b = await read();
  const order = [...a].sort((p, q) => p.y - q.y).map((g) => g.n).join(" "), stable = a.every((g) => b.find((k) => k.n === g.n).x === g.x), wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const good = a.length === 4 && xs === cols && stable && !wide && (cols === 2 || order === "Alpha Beta Gamma Delta"); if (!good) bad++;
  console.log(good ? "ok" : "ÉCHEC", w, `px : Wallets sur ${xs} colonne(s)`, order, stable ? "" : "un groupe change de colonne à l'ouverture", wide ? "déborde" : "");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/wdw_${w}.png` }); await ctx.close();
}
process.exit(bad ? 1 : 0);
