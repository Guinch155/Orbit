// Mode discret : aucun montant en € ou $ ne doit rester lisible, sur aucune page (données de démo, fictives).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const dir = "/tmp/pxpriv"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1300, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
await ctx.addInitScript(() => { try { localStorage.setItem("orbit_private", "1"); } catch {} });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const AMOUNT = /(\d[\d  .,]*\d[  ]?[€$])|([€$][  ]?\d[\d  .,]*\d)/g;
let leaks = 0;
for (const p of ["dashboard", "dashboard/tokens", "portfolio", "transactions", "performance", "taxes", "wallets", "collection"]) {
  await page.goto(new URL("../../", import.meta.url).href + `dist-single/Orbit.html?demo#/${p}`); await page.waitForTimeout(3500);
  // tout déplier (détails, onglets fermés)
  for (const b of await page.locator("details:not([open]) > summary, button[aria-expanded=false]").all()) await b.click({ timeout: 500 }).catch(() => {});
  await page.waitForTimeout(800);
  const text = await page.locator("#main, main, .page").first().innerText().catch(() => "");
  const found = [...new Set([...text.matchAll(AMOUNT)].map((m) => m[0]))].filter((x) => !/^0[,.]00/.test(x) && !/^305\D/.test(x)); // 305 € : seuil légal, pas un montant de l'utilisateur
  console.log(p.padEnd(18), found.length ? "FUITE : " + found.slice(0, 6).join(" | ") : "ok");
  leaks += found.length;
}
console.log(leaks ? `ÉCHEC : ${leaks} montant(s) visibles en mode discret` : "OK", errs.slice(0, 3));
if (leaks) process.exitCode = 1;
await ctx.close();
