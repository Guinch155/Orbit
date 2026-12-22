// WALLET SANS NOM : partout un nom lisible (réseau + adresse abrégée), jamais une ligne vide
import { chromium } from "playwright";
import { rmSync } from "node:fs";
import { seed } from "./_fixture.mjs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const P = "/tmp/pxnoname"; rmSync(P, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1400, height: 900 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await seed(page, new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href, { onchain: true });
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/asset/atom"); await page.waitForTimeout(8000);
const names = () => page.locator("section.panel", { hasText: "Où sont tes" }).evaluate((s) => [...s.querySelectorAll(".row .grow > div:first-child")].map((d) => d.textContent.trim()));
const before = await names();
// on efface le nom du premier wallet on-chain (comme l'utilisateur peut le faire)
await page.evaluate(async () => { const app = window.__portfoliox.app; const all = await app.repos.wallets.all(); const w = all.find((x) => x.name === "Cosmos 1") ?? all.find((x) => x.address); await app.renameWallet(w.id, "", w.isOwned); });
await page.waitForTimeout(1500);
await page.reload(); await page.waitForTimeout(8000);
const after = await names();
check(after.length === before.length && after.every((n) => n.length > 0), `aucun wallet sans nom affiché (${after.length} lignes)`);
check(after.some((n) => / · \S+…\S+$/.test(n)), "le wallet sans nom : « réseau · adresse abrégée »");
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `WALLET SANS NOM : ${fails.length} échec(s)` : "WALLET SANS NOM OK");
process.exit(fails.length ? 1 : 0);
