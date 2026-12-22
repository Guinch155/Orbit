// Téléphone simulé (processeur ralenti ×5) avec la vraie sauvegarde : temps d'affichage des pages.
import { chromium } from "playwright";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const ctx = await chromium.launchPersistentContext("/tmp/pxvs2", { locale: "fr-FR",  viewport: { width: 390, height: 844 }, isMobile: true });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.RATE ?? 5) });
if (process.env.PROFILE) await cdp.send("Profiler.enable"), await cdp.send("Profiler.start");
const ready = async (label) => {
  const t0 = Date.now();
  for (;;) {
    await page.waitForTimeout(250);
    const busy = await page.evaluate((full) => full ? !!document.querySelector("main .skeleton") || /Chargement…|Calcul du portefeuille/.test(document.querySelector("main")?.textContent ?? "") : /Chargement…|Calcul du portefeuille/.test(document.querySelector("main")?.textContent ?? ""), !process.env.PAGEONLY);
    if (!busy) break;
    if (Date.now() - t0 > 180000) { console.log(label, "> 180 s"); return; }
  }
  console.log(label, ((Date.now() - t0) / 1000).toFixed(1), "s");
};
const t0 = Date.now();
await page.goto(URL0 + "#/dashboard"); await ready("démarrage → tableau de bord");
for (const r of ["portfolio", "performance", "transactions", "asset/atom", "taxes", "wallets", "dashboard", "portfolio", "asset/atom", "performance"]) { await page.goto(URL0 + "#/" + r); await ready(r); }
if (process.env.PROFILE) {
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const dt = profile.timeDeltas; const samples = profile.samples;
  for (let i = 0; i < samples.length; i++) { const n = byId.get(samples[i]); const k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0)); }
  console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 1000).toFixed(0)} ms  ${k}`).join("\n"));
}
await ctx.close();
