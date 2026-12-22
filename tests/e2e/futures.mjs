// Export de futures (Bybit « Closed P&L », opérations INVENTÉES) : reconnu, importé à part, expliqué ; résultat visible
// dans « Ton résultat » ; libellés « Gain / Perte de trading (futures) » ; ordres sans résultat refusés avec explication.
import { chromium } from "playwright";
import { rmSync, writeFileSync } from "node:fs";
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const dir = "/tmp/pxfut"; rmSync(dir, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR", viewport: { width: 1280, height: 900 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); await a.setSetting("welcome_seen", "1"); await a.setSetting("tx_show_unpriced", "1"); });
writeFileSync("/tmp/bybit-closed-pnl.csv", `Contracts,Closing Direction,Qty,Entry Price,Exit Price,Closed P&L,Exit Type,Create Time,Trade Time(UTC+0)
BTCUSDT,Close Long,0.01,60000,61000,19.85,Trade,2025-03-01 09:00:00,2025-03-01 15:00:00
ETHUSDT,Close Short,0.5,3000,3050,-5.40,Trade,2025-03-01 10:00:00,2025-03-01 18:30:00
SOLUSDT,Close Long,10,150,160,40.00,Trade,2025-03-02 08:00:00,2025-03-03 02:00:00
`);
writeFileSync("/tmp/bybit-orders.csv", `Contracts,Trade Type,Qty,Filled Price,Leverage,Order Type,Fee,Transaction Time
BTCUSDT,Buy,0.01,60000,10,Market,0.33,2025-03-01 09:00:00
`);
let ok = true;
await page.waitForTimeout(800); await page.goto(url + "#/import"); await page.waitForTimeout(1200);
await page.locator("input[type=file]").first().setInputFiles("/tmp/bybit-orders.csv");
await page.waitForTimeout(1500);
const refused = await page.locator(".notice.error").textContent().catch(() => "");
console.log("ordres :", refused.slice(0, 90));
ok = ok && /pas leur résultat/.test(refused);
await page.getByRole("button", { name: "Choisir un autre fichier" }).first().click().catch(() => {});
await page.waitForTimeout(600);
await page.locator("input[type=file]").first().setInputFiles("/tmp/bybit-closed-pnl.csv");
await page.waitForTimeout(2500);
const panel = await page.locator(".panel").filter({ hasText: "futures / perpétuels importé" }).first().textContent().catch(() => "");
console.log("panneau :", panel.replace(/\s+/g, " ").slice(0, 200));
ok = ok && /Bybit/.test(panel) && /2 jours de résultat/.test(panel) && /\+54,45 USDT/.test(panel);
await page.getByRole("button", { name: "Qu'est-ce que c'est ?" }).click();
const expl = await page.locator(".deriv-explain").textContent().catch(() => "");
ok = ok && /levier/.test(expl);
await page.screenshot({ path: "/tmp/futures-import.png" });
// cours de l'USDT ces jours-là (inventés) : la page Transactions montre la valeur en € ET le cours utilisé
await page.evaluate(async () => { const r = window.__portfoliox.repos; await r.prices.save(["2025-03-01", "2025-03-03"].map((d) => ({ asset_id: "usdt", currency: "EUR", timestamp: d + "T00:00:00.000Z", price: "0.9", source: "test" }))); });
await page.waitForTimeout(800);
// libellés dans les transactions
await page.goto(url + "#/transactions"); await page.waitForTimeout(5000);
const vals = await page.locator("td.tx-val").allTextContents();
console.log("valeurs :", vals.join(" | "));
const flat = vals.map((v) => v.replace(/\s+/g, " "));
ok = ok && flat.includes("+13,01 €1 USDT = 0,90 €") && flat.includes("+36,00 €1 USDT = 0,90 €"); // (19,85 − 5,40) × 0,90 ; 40 × 0,90
const body = await page.locator("main").textContent();
const labels = ["Gain de trading (futures)"].filter((l) => body.includes(l));
console.log("libellés :", labels);
ok = ok && labels.length === 1 && !/Transfert entrant/.test(body);
if (errs.length) { console.log("erreurs JS :", errs); ok = false; }
console.log(ok ? "OK" : "ÉCHEC"); if (!ok) process.exitCode = 1;
await ctx.close();
