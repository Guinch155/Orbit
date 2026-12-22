// ♥ « Soutenir Orbit » : visible (PC et téléphone), adresses de tips, copier, QR code, lien Telegram.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const fails = []; const check = (ok, m) => { if (!ok) fails.push(m); console.log((ok ? "✓ " : "✗ ") + m); };
for (const [w, h, touch, name] of [[1280, 800, false, "pc"], [390, 844, true, "tel"]]) {
  rmSync("/tmp/pxtip-" + name, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext("/tmp/pxtip-" + name, { locale: "fr-FR",  viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/settings"); await page.waitForTimeout(2000);
  await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/settings"); await page.waitForTimeout(1500);
  if (touch) { await page.locator("button[aria-label*='enu']").first().click().catch(() => {}); await page.waitForTimeout(600); }
  const tip = page.locator(".tip-link:visible").first();
  check(await tip.count() === 1, `${name} : ♥ visible`);
  await tip.click(); await page.waitForTimeout(400);
  const modal = page.getByRole("dialog");
  const txt = await modal.innerText();
  check(txt.includes("cosmos1tn6qshm8h2thphu5sk3adgg9tc0kvmeje4u8xq") && txt.includes("0xa1D97C8Dd8c8Ca23ec6a909289B8c2cb0f431333"), `${name} : les deux adresses`);
  check(/ATOM ou hATOM/.test(txt) && /ETH ou stETH/.test(txt), `${name} : tokens acceptés`);
  check(await modal.locator("a[href='https://t.me/Guinch_Roze']").count() === 1, `${name} : lien Telegram`);
  await modal.locator("button", { hasText: "QR code" }).first().click(); await page.waitForTimeout(300);
  check(await modal.locator(".tip-qr svg").count() === 1, `${name} : QR code affiché`);
  await page.screenshot({ path: `/tmp/qrt/final-${name}.png` });
  // bouton « retour » : ferme la fenêtre, on reste sur la page
  const before = page.url();
  await page.goBack(); await page.waitForTimeout(400);
  check(await page.getByRole("dialog").count() === 0, `${name} : retour ferme la fenêtre`);
  check(page.url() === before, `${name} : retour reste sur la page (${page.url().split("#")[1]})`);
  // fermée par Échap : un retour ensuite ne « ferme » rien de fantôme, il quitte la page comme d'habitude
  if (!touch) {
    await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/taxes"); await page.waitForTimeout(800);
    await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/settings"); await page.waitForTimeout(800);
    await page.locator(".tip-link:visible").first().click(); await page.waitForTimeout(300);
    await page.keyboard.press("Escape"); await page.waitForTimeout(400);
    check(await page.getByRole("dialog").count() === 0, `${name} : Échap ferme`);
    await page.goBack(); await page.waitForTimeout(600);
    check(/#\/taxes$/.test(page.url()), `${name} : après Échap, retour → page précédente (${page.url().split("#")[1]})`);
  }
  check(await page.locator(".tip-link").first().evaluate((e) => getComputedStyle(e).animationName) === "tip-beat", `${name} : ♥ animé`);
  check(errs.length === 0, `${name} : aucune erreur de page`);
  await ctx.close();
}
if (fails.length) process.exit(1);
