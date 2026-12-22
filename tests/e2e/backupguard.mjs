// Sauvegarde : nom explicite, bandeau à l'ouverture directe, glisser-déposer pour restaurer.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const dir = "/tmp/claude-0/e2e";
const fail = (m) => { console.error("ÉCHEC :", m); process.exitCode = 1; };
const offline = async (ctx) => ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const ready = async (page) => { await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); }); await page.waitForTimeout(800); };

rmSync("/tmp/pxbg1", { recursive: true, force: true }); rmSync("/tmp/pxbg2", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxbg1", { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, acceptDownloads: true });
await offline(ctx);
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
page.on("dialog", (d) => d.accept());
await page.goto(url); await page.waitForTimeout(1200); await ready(page);
await page.evaluate(async () => { const r = window.__portfoliox.repos; await r.wallets.insert({ id: "okx", name: "Mon OKX témoin", network: "exchange", address: "", isOwned: true, createdAt: new Date().toISOString(), lastSync: null, syncCursor: null }); });
await page.waitForTimeout(500); await page.goto(url + "#/settings"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1200);
if (await page.locator(".backup-banner").count()) fail("bandeau affiché sur l'Orbit à jour");
await page.waitForTimeout(800);
const dlp = page.waitForEvent("download", { timeout: 15000 });
await page.locator("summary", { hasText: "Autres exports" }).click();
await page.getByRole("button", { name: "Tout en un fichier (.html)" }).click();
const dl = await dlp;
const name = dl.suggestedFilename(); console.log("nom du fichier :", name);
if (!/^Orbit-SAUVEGARDE-\d{4}-\d\d-\d\d\.html$/.test(name)) fail("nom de sauvegarde");
const backup = `${dir}/${name}`; await dl.saveAs(backup);
const html = readFileSync(backup, "utf8");
console.log("titre :", html.match(/<title>(.*?)<\/title>/)[1]);

// 1. Ouvrir la sauvegarde directement → bandeau
await page.goto("file://" + backup); await page.waitForTimeout(1500);
const b1 = await page.locator(".backup-banner").textContent().catch(() => null);
console.log("bandeau (sauvegarde) :", b1); if (!b1?.includes("Tu as ouvert une sauvegarde")) fail("bandeau sauvegarde absent");

// 2. Une version plus ancienne (date de build antérieure) ouverte après la récente → bandeau « plus récente »
const build = html.match(/"(20\d\d-\d\d-\d\dT\d\d:\d\d)"/)?.[1];
const old = `${dir}/Orbit-ancien.html`;
writeFileSync(old, html.replace(/<script type="application\/json" id="orbit-data">[\s\S]*?<\/script>/, "").split(`"${build}"`).join('"2026-01-01"'));
await page.goto("file://" + old); await page.waitForTimeout(1500);
const b2 = await page.locator(".backup-banner").textContent().catch(() => null);
console.log("bandeau (ancienne version) :", b2); if (!b2?.includes("plus récente")) fail("bandeau version dépassée absent");
await ctx.close();

// 3. Orbit neuf, ailleurs : glisser la sauvegarde dans la fenêtre → restaurée
const ctx2 = await chromium.launchPersistentContext("/tmp/pxbg2", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
await offline(ctx2);
const p2 = await ctx2.newPage(); p2.on("pageerror", (e) => errs.push(e.message));
let asked = ""; p2.on("dialog", (d) => { asked = d.message(); d.accept(); });
await p2.goto(url); await p2.waitForTimeout(1200); await ready(p2); await p2.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await p2.reload(); await p2.waitForTimeout(1200);
const b64 = readFileSync(backup).toString("base64");
await p2.evaluate(async ({ b64, name }) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bytes], name, { type: "text/html" }));
  const t = document.querySelector("#main");
  for (const type of ["dragenter", "dragover", "drop"]) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
}, { b64, name });
await p2.waitForTimeout(2500);
console.log("confirmation demandée :", asked.split("\n")[0]);
const restored = await p2.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).map((w) => w.name));
console.log("wallets après dépôt :", restored);
if (!restored.includes("Mon OKX témoin")) fail("restauration par glisser-déposer");
if (await p2.locator(".backup-banner").count()) fail("bandeau affiché après restauration dans l'Orbit à jour");
await ctx2.close();
console.log(errs.length ? errs : "aucune erreur JS");
