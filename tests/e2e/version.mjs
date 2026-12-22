// Version visible dans un coin : « Orbit V1.0 du JJ/MM/AAAA à HH:MM » (PC), « V1.0 » sous le logo (téléphone).
import { chromium } from "playwright";
const b = await chromium.launch(); const page = await b.newPage({ locale: "fr-FR", viewport: { width: 1280, height: 800 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo#/dashboard"); await page.waitForTimeout(3000);
const tag = page.locator(".version-tag");
console.log("PC :", await tag.textContent(), "| visible :", await tag.isVisible());
await page.locator(".sidebar-foot").screenshot({ path: "/tmp/claude-0/version-pc.png" });
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
console.log("téléphone :", await page.locator(".brand-version").textContent(), "| visible :", await page.locator(".brand-version").isVisible());
await page.screenshot({ path: "/tmp/claude-0/version-mobile.png", clip: { x: 0, y: 0, width: 390, height: 70 } });
console.log(errs.length ? errs : "aucune erreur JS"); await b.close();
