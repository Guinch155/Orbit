// Wallets (démo, fictif) : plus de « Tout synchroniser / Copier mes adresses / Exporter (.txt) » en haut ;
// en-tête de section avec nombre et total, menu ⋯ (« Tous les tokens ») ; clic sur l'adresse = copie.
// Fiscalité : « Mon rapport (PDF) » ouvre le rapport PDF (pas l'écran).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const base = new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo";
const dir = "/tmp/pxwux"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
let ok = true;
await page.goto(base + "#/wallets"); await page.waitForTimeout(3500);
const head = await page.locator(".page-head").textContent();
console.log("en-tête :", head.replace(/\s+/g, " ").trim());
ok = ok && !/Tout synchroniser|Copier mes adresses|Exporter \(\.txt\)|Afficher tous les tokens/.test(head);
const secs = await page.locator(".wl-group-head").allTextContents();
console.log("sections :", secs.map((x) => x.replace(/\s+/g, " ").trim()).join(" | "));
ok = ok && secs.length > 0 && secs.every((x) => /\d/.test(x));
// « Tous les tokens » d'une section
const menu = page.locator(".wl-menu > summary").first(), all = page.locator(".wl-menu-panel button", { hasText: "Tous les tokens" });
await menu.click(); await all.click(); await page.waitForTimeout(600); ok = ok && !(await page.locator(".wl-menu-panel").count());
await menu.click(); ok = ok && /✓/.test(await all.textContent()); await page.locator(".page-title").click(); await page.waitForTimeout(200); ok = ok && !(await page.locator(".wl-menu-panel").count());
// clic sur l'adresse courte d'une ligne → copiée
const addr = page.locator(".wl-addr.copyable").first();
if (await addr.count()) {
  await addr.click(); await page.waitForTimeout(400);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  console.log("copié :", clip.slice(0, 12) + "…");
  ok = ok && clip.length > 20 && !/…/.test(clip);
}
await page.screenshot({ path: "/tmp/wallets-desktop.png" });
// téléphone
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(800);
await page.screenshot({ path: "/tmp/wallets-mobile.png" });
// Fiscalité : impression = rapport PDF dans un onglet
await page.setViewportSize({ width: 1300, height: 900 });
await page.goto(base + "#/taxes"); await page.waitForTimeout(3500);
const pop = page.waitForEvent("popup", { timeout: 60000 }).catch(() => null);
const dl = page.waitForEvent("download", { timeout: 60000 }).catch(() => null);
await page.getByRole("button", { name: "Mon rapport (PDF)" }).click();
const first = await Promise.race([pop.then(async (p) => { if (!p) return null; await p.waitForTimeout(1500); return { kind: "onglet", url: p.url() }; }), dl.then((d) => d && { kind: "téléchargement", url: d.suggestedFilename() })]);
console.log("impression :", first);
ok = ok && !!first && (first.url.startsWith("blob:") || /\.pdf$/.test(first.url));
if (errs.length) { console.log("erreurs JS :", errs); ok = false; }
console.log(ok ? "OK" : "ÉCHEC"); if (!ok) process.exitCode = 1;
await ctx.close();
