// Atelier : ouverte depuis le menu, liste d'Orbit tout de suite puis liste publiée ; cloche une seule fois ; rien ne déborde
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const url = new URL("../../dist-single/Orbit.html", import.meta.url).href, list = JSON.parse(readFileSync(new URL("../../data/atelier.json", import.meta.url), "utf8"));
let bad = 0; const ok = (c, m) => { console.log((c ? "ok " : "✗ ") + m); if (!c) bad++; };
const b = await chromium.launch(process.env.PW_EXEC ? { executablePath: process.env.PW_EXEC } : {});
for (const [width, locale] of [[360, "fr-FR"], [1280, "fr-FR"], [360, "en-US"]]) {
  const t = `${width} ${locale}`, fr = locale === "fr-FR", ctx = await b.newContext({ locale, viewport: { width, height: 800 }, hasTouch: width < 700 }); let calls = 0;
  const fresh = { ...list, updated: "2027-05-02", items: list.items.map((x, i) => (i === 0 ? { ...x, status: "doing" } : x)) };
  await ctx.route(/^https:\/\//, (r) => { if (r.request().url().endsWith("/data/atelier.json")) { calls++; return r.fulfill({ status: 200, body: JSON.stringify(fresh), headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } }); } return r.fulfill({ status: 503, body: "" }); });
  const page = await ctx.newPage(); page.on("pageerror", (e) => ok(false, "erreur : " + e.message));
  await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
  await page.evaluate(async () => { const { app, repos: r } = window.__portfoliox, now = new Date().toISOString(); await r.wallets.insert({ id: "a", name: "Keplr", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
    for (let i = 0; i < 2; i++) { await new Promise((f) => setTimeout(f, 800)); for (const [k, v] of [["onboarding_done", "1"], ["onboarding_active", ""], ["welcome_seen", "1"]]) await app.setSetting(k, v); } await window.__portfoliox.flush?.(); });
  await page.reload(); await page.waitForTimeout(3500); ok(calls === 0, t + " : rien demandé à GitHub pour l'Atelier avant d'ouvrir la page");
  const bell = () => page.evaluate(async () => (await window.__portfoliox.app.settings()).workshop_seen ?? ""); ok(await bell() === "", t + " : pas encore vue");
  await page.locator("button.bell:visible, .bell:visible").first().click(); await page.waitForTimeout(700); const note = page.getByText(fr ? "l'Atelier montre ce qui arrive" : "the Workshop shows what's coming"); ok(await note.count() === 1, t + " : annoncée dans la cloche"); ok(!/ggATOM/i.test(await page.locator("body").innerText()), t + " : aucun token cité");
  await page.keyboard.press("Escape"); await page.goto(url + "#/dashboard"); await page.reload(); await page.waitForTimeout(2500);
  if (width < 700) { await page.getByRole("button", { name: /menu/i }).first().click(); await page.waitForTimeout(700); await page.locator(".drawer [data-nav=atelier]").click(); } else await page.locator(".sidebar [data-nav=atelier]").click();
  await page.waitForTimeout(1500); const col = async (s) => (await page.locator(`[data-status="${s}"]`).innerText()).replace(/\s+/g, " ");
  ok(calls === 1 && (await col("doing")).includes(fr ? "Widget Android" : "Android widget") && !(await col("idea")).includes("Widget"), t + " : liste publiée affichée");
  ok((await col("done")).includes("V1.45") && (await page.locator(".ws-date").innerText()).includes(fr ? "2 mai 2027" : "May 2, 2027"), t + " : versions et date");
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && await page.evaluate(() => [...document.querySelectorAll(".workshop h1,.workshop h2,.workshop h3,.workshop p,.workshop button")].every((e) => e.scrollWidth <= e.clientWidth + 1)), t + " : rien ne déborde");
  if (process.env.SHOTS) await page.screenshot({ path: `/tmp/atelier_${width}_${locale}.png`, fullPage: true });
  await page.goto(url + "#/dashboard"); await page.reload(); await page.waitForTimeout(3000); await page.locator("button.bell:visible, .bell:visible").first().click(); await page.waitForTimeout(700); ok(await note.count() === 0, t + " : la cloche n'en parle plus après la visite");
  await page.goto(url + "#/atelier"); await page.reload(); await page.waitForTimeout(1500); ok(calls === 1, t + " : relue au plus une fois par jour"); await ctx.close();
}
await b.close(); process.exit(bad ? 1 : 0);
