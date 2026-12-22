// VUE STAKING de « Tes tokens » : « Ton staking » intégré (plus de bloc séparé), rewards reçus,
// règles d'affichage respectées (tokens sans prix, masqués), masquage groupé par cases à cocher.
import { chromium } from "playwright";
import { cpSync, rmSync } from "node:fs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const P = "/tmp/pxstkv"; rmSync(P, { recursive: true, force: true }); cpSync("/tmp/pxvs2", P, { recursive: true });
const ctx = await chromium.launchPersistentContext(P, { locale: "fr-FR", viewport: { width: 1400, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/dashboard"); await page.waitForSelector(".portfolio-table", { timeout: 90000 }); await page.waitForTimeout(1500);
const tokens = page.locator('.home-widget[data-rid="tokens"]');
check(await page.locator('.home-widget[data-rid="staking"]').count() === 1, "vue « Tous » : bloc « Ton staking » séparé présent");
await tokens.getByRole("button", { name: "Staking", exact: true }).click(); await page.waitForTimeout(2500);
check(await page.locator('.home-widget[data-rid="staking"]').count() === 0, "vue « Staking » : plus de bloc séparé (intégré)");
const heads = await tokens.locator(".stk-table thead th").allTextContents();
check(["Staké", "Disponible", "Rewards reçus", "À réclamer", "Part stakée"].every((h) => heads.some((x) => x.includes(h))), `colonnes fusionnées (${heads.join(" | ")})`);
const syms = async () => (await tokens.locator(".stk-table > tbody > tr.stk-tr td:nth-child(1) strong").allTextContents());
const s0 = await syms();
check(s0.length > 0, `lignes affichées (${s0.join(", ")})`);
// tokens sans prix : masqués par défaut (règle « Affichage »)
const unpriced = await page.evaluate(async () => { const d = await window.__portfoliox.app.dashboard(); return d.report.positions.filter((p) => !p.price).map((p) => d.symbols.get(p.asset) ?? p.asset); });
check(!s0.some((x) => unpriced.includes(x)), "tokens sans prix non affichés (règle « Affichage »)");
// une ligne s'ouvre toujours sur le détail par wallet
await tokens.locator(".stk-table > tbody > tr.stk-tr").first().click(); await page.waitForTimeout(300);
check(await tokens.locator(".stk-detail").count() === 1, "clic sur une ligne : détail par wallet");
// masquage groupé
check(await tokens.getByRole("button", { name: "Sélectionner", exact: true }).count() === 0, "aucun bouton de sélection visible par défaut (UI propre)");
await tokens.locator("summary", { hasText: "Affichage" }).click(); await tokens.getByRole("button", { name: "☑ Masquer plusieurs tokens…" }).click(); await page.waitForTimeout(300);
const boxes = tokens.locator('.stk-table input[type="checkbox"]');
check(await boxes.count() === s0.length, "cases à cocher sur chaque ligne");
const last2 = s0.slice(-2);
await boxes.nth(s0.length - 1).check(); await boxes.nth(s0.length - 2).check();
check(/2 token\(s\) coché\(s\)/.test(await page.locator(".select-bar").textContent()), "barre de sélection : 2 cochés");
await page.locator(".select-bar").getByRole("button", { name: "Masquer", exact: true }).click(); await page.waitForTimeout(2500);
const s1 = await syms();
check(!last2.some((x) => s1.includes(x)) && s1.length === s0.length - 2, `masqués d'un coup (${last2.join(", ")})`);
const hiddenNow = await page.evaluate(async () => [...(await window.__portfoliox.app.hiddenAssets())].length);
check(hiddenNow >= 2, "enregistrés comme tokens masqués (réaffichables)");
// retour à « Tous » : bloc « Ton staking » de retour à sa place
await tokens.getByRole("button", { name: "Tous", exact: true }).click(); await page.waitForTimeout(1500);
check(await page.locator('.home-widget[data-rid="staking"]').count() === 1, "retour à « Tous » : bloc « Ton staking » revenu");
// clic droit sur un token de la liste : « Sélectionner plusieurs… » ouvre la sélection, ce token déjà coché
await tokens.locator(".portfolio-table tbody tr").first().click({ button: "right" }); await page.waitForTimeout(300);
await page.getByRole("menuitem", { name: /Sélectionner plusieurs tokens/ }).click(); await page.waitForTimeout(300);
check(/1 token\(s\) coché\(s\)/.test(await page.locator(".select-bar").textContent()) && await tokens.locator('.portfolio-table input[type="checkbox"]:checked').count() === 1, "clic droit → sélection ouverte, ce token déjà coché");
await page.locator(".select-bar").getByRole("button", { name: "Annuler" }).click(); await page.waitForTimeout(300);
check(await tokens.locator('.portfolio-table input[type="checkbox"]').count() === 0, "Annuler : les cases disparaissent");
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `VUE STAKING : ${fails.length} échec(s)` : "VUE STAKING OK");
process.exit(fails.length ? 1 : 0);
