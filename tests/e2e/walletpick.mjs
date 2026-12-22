// Cocher plusieurs wallets et les ranger d'un coup dans un groupe (données inventées), PC et téléphone.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const fail = (m) => { console.log("ÉCHEC :", m); process.exitCode = 1; };
const U = new URL("../../dist-single/Orbit.html", import.meta.url).href;
for (const [mode, opt] of [["PC", { viewport: { width: 1280, height: 850 } }], ["téléphone", { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }]]) {
  rmSync("/tmp/pxpick", { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxpick", { locale: "fr-FR", ...opt });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(U + "#/dashboard"); await page.waitForTimeout(2500);
  await page.evaluate(async () => { const { app } = window.__portfoliox; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"]]) await app.setSetting(k, v); for (let i = 1; i <= 6; i++) await app.addWallet({ name: "W" + i, network: "manual", address: "" }); await window.__portfoliox.flush?.(); });
  await page.waitForTimeout(1000); await page.goto(U + "#/wallets"); await page.reload(); await page.waitForTimeout(2500);
  await page.locator("button:has-text('Ranger en groupes')").click();
  for (const w of ["W1", "W3"]) await page.locator(`input[aria-label="Cocher ${w}"]`).check();
  await page.locator(".wl-main", { hasText: "W5" }).click(); // toute la ligne coche
  await page.locator('input[aria-label="Nom du nouveau groupe"]').fill("Ledger");
  await page.screenshot({ path: `/tmp/pick-${mode === "PC" ? "pc" : "tel"}.png` });
  await page.locator(".wl-pick button:has-text('Ranger')").click(); await page.waitForTimeout(700);
  const state = () => page.evaluate(async () => { const { app } = window.__portfoliox; const g = await app.walletGroups(); const ws = await app.repos.wallets.all(); return g.groups.map((x) => x.name + ":" + ws.filter((w) => g.of[w.id] === x.id).map((w) => w.name).sort().join(",")).join(" | "); });
  if (await state() !== "Ledger:W1,W3,W5") fail(mode + " nouveau groupe : " + await state());
  // toute la section « Sans groupe » vers le groupe existant
  await page.locator('input[aria-label="Cocher tout : Sans groupe"]').click();
  await page.locator(".wl-pick select").selectOption({ label: "Ledger" }); await page.locator(".wl-pick button:has-text('Ranger')").click(); await page.waitForTimeout(700);
  if (await state() !== "Ledger:W1,W2,W3,W4,W5,W6") fail(mode + " section entière : " + await state());
  await page.locator('input[aria-label="Cocher W2"]').check(); await page.locator(".wl-pick select").selectOption("none"); await page.locator(".wl-pick button:has-text('Ranger')").click(); await page.waitForTimeout(700);
  if (await state() !== "Ledger:W1,W3,W4,W5,W6") fail(mode + " sans groupe : " + await state());
  await page.locator(".wl-pick button:has-text('Terminer')").click();
  if (await page.locator(".wl-check").count()) fail("cases encore là");
  console.log(mode, errs.length ? "erreurs JS " + errs.join(" | ") : "OK");
  await ctx.close();
}
