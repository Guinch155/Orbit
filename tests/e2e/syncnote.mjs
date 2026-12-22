// Téléphone : la barre de synchro tient sur peu de place ; l'explication tient sur une ligne, le détail au toucher,
// et ne parle que du wallet en cours de lecture (pas de ceux qui attendent).
import { chromium, devices } from "playwright";
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/settings"); await page.waitForTimeout(3000); await page.evaluate(async () => { const a = window.__portfoliox.app; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await a.setSetting(k, v); }); await page.reload(); await page.waitForTimeout(3000);
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
await page.evaluate(() => {
  const app = window.__portfoliox.app;
  app.emitProgress({ running: true, wallets: [
    { id: "a", name: "Wallet A", status: "running", step: "Historique : transactions…", phase: "first" },
    { id: "b", name: "Wallet B", status: "pending", step: "", phase: "first" },
  ] });
});
await page.waitForTimeout(800);
const bar = page.locator(".m-sync");
const h = await bar.evaluate((e) => Math.round(e.getBoundingClientRect().height));
const note = page.locator(".m-sync .sync-bar-note-short");
const t1 = await note.innerText();
console.log("hauteur de la barre :", h, "px | ligne :", t1);
if (h > 100) fail("barre trop haute");
const covered = await page.evaluate(() => { const b = document.querySelector(".m-sync").getBoundingClientRect().bottom; const m = document.getElementById("main"); const first = m.querySelector("h1, .page-title, .panel, p"); return first ? Math.round(first.getBoundingClientRect().top - b) : null; });
console.log("écart entre la barre et le contenu :", covered, "px"); if (covered !== null && covered < 0) fail("la barre cache le contenu");
if (/Wallet B/.test(t1)) fail("parle d'un wallet en attente");
await page.screenshot({ path: "/tmp/syncnote1.png" });
await note.tap(); await page.waitForTimeout(300);
console.log("détail au toucher :", (await note.innerText()).slice(0, 80) + "…");
await note.tap(); await page.waitForTimeout(300);
console.log("refermé :", (await bar.evaluate((e) => Math.round(e.getBoundingClientRect().height))) === h);
console.log(errs.length ? "erreurs JS " + errs.join(" | ") : "aucune erreur JS");
await browser.close();
