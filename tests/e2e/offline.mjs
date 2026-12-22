// Téléphone simulé sans réseau (requêtes sans réponse) : le tableau de bord doit s'afficher (NET=hang|slow|503, RATE, N).
import { chromium } from "playwright";
const URL0 = new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html";
const ctx = await chromium.launchPersistentContext("/tmp/pxvs2", { locale: "fr-FR",  viewport: { width: 390, height: 844 }, isMobile: true });
const mode = process.env.NET ?? "hang";
await ctx.route(/^https:\/\//, (r) => { if (mode === "hang") return; if (mode === "slow") return setTimeout(() => r.fulfill({ status: 503, body: "" }).catch(()=>{}), 15000); r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage();
page.on("console", (m) => { const t = m.text(); if (/orbit|error|Error/.test(t)) console.log("  console:", t.slice(0, 200)); });
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.RATE ?? 5) });
// la dernière synchro remonte à plus d'une heure : synchro automatique à l'ouverture
await page.addInitScript(() => {});
const t0 = Date.now();
await page.goto(URL0 + "#/dashboard");
for (let i = 0; i < Number(process.env.N ?? 40); i++) {
  await page.waitForTimeout(5000);
  const st = await page.evaluate(() => ({ busy: /Calcul du portefeuille|Chargement…/.test(document.querySelector("main")?.textContent ?? ""), sync: /En cours…|Synchronisation…/.test(document.body.textContent ?? ""), toast: [...document.querySelectorAll(".toast")].map((t) => t.textContent.slice(0, 80)) }));
  console.log(((Date.now() - t0) / 1000).toFixed(0) + "s", st.busy ? "CALCUL" : "ok", st.sync ? "sync" : "", st.toast.join(" | "));
}
await ctx.close();
