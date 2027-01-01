// Fiscalité → « Précision du calcul » : les tokens sont nommés, et ce qui ne demande rien n'est pas compté « à vérifier ». Données inventées.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxtp", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxtp", { locale: "fr-FR", viewport: { width: Number(process.env.WIDTH ?? 390), height: 860 } });
await ctx.route(/^https:\/\//, (r) => { const u = new URL(r.request().url()); return u.pathname.includes("/simple/price") ? r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 8 }, osmosis: { eur: 0.5 } }) }) : r.fulfill({ status: 503, body: "" }); });
const page = await ctx.newPage(), errs = []; await page.clock.setFixedTime(new Date("2026-12-20T12:00:00Z")); page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
const add = (waiting) => page.evaluate(async (waiting) => {
  const { app, repos: r } = window.__portfoliox, now = new Date().toISOString(), y = new Date().getFullYear();
  await app.setSetting("onboarding_done", "1"); await app.setSetting("onboarding_active", ""); await app.setSetting("tax_rewards_mode", "zero");
  if (!waiting) await r.wallets.insert({ id: "h", name: "Cosmos", network: "manual", address: null, isOwned: true, createdAt: now, lastSync: null, syncCursor: null });
  const base = { walletId: "h", currency: "EUR", source: "manual", status: "OK" };
  const copie = Array.from({ length: 5 }, (_, i) => ({ ...base, id: "c" + i, timestamp: `${y}-01-0${i + 1}T10:00:00Z`, type: "STAKING_REWARD", asset: "unverified:usdc:c12-c3", quantity: "0.001", externalId: "c" + i }));
  await r.assets.ensure("unverified:usdc:c12-c3"); await r.assets.ensure("tokenperdu");
  await r.transactions.insertMany(waiting ? [
    { ...base, id: "w1", timestamp: `${y}-01-09T10:00:00Z`, type: "STAKING_REWARD", asset: "tokenperdu", quantity: "3", externalId: "w1" },
    { ...base, id: "m1", timestamp: `${y}-01-10T10:00:00Z`, type: "TRANSFER_IN", asset: "atom", quantity: "10", costBasisOverride: "0", fiatValue: "80", notes: "[coût manquant] exemple", externalId: "m1" },
  ] : copie);
  await app.refreshPrices?.().catch(() => {}); app.changed?.();
}, waiting);
const read = async () => { await page.goto(url + "#/dashboard"); await page.waitForTimeout(1200); await page.goto(url + "#/taxes"); await page.waitForTimeout(3000); const row = page.locator(".tax-page").getByText("Précision du calcul").first(); await row.click(); await page.waitForTimeout(400); return (await page.locator(".tax-page").innerText()).replace(/\s+/g, " "); };
let bad = 0; const ok = (c, m) => { console.log(c ? "ok" : "ÉCHEC", m); if (!c) bad++; };
await add(false); let t = await read();
ok(/rien à vérifier/.test(t), "une copie sans valeur n'est pas un point à vérifier");
ok(/À savoir : 5 reward\(s\) en USDC\?/.test(t) && /Tu n'as rien à faire/.test(t), "elle est nommée et expliquée");
await add(true); t = await read();
ok(/2 point\(s\) à vérifier/.test(t), "deux vrais points");
ok(/Prix d'achat inconnu : ATOM\./.test(t), "token à prix d'achat inconnu nommé");
ok(/1 reward\(s\) de \d{4} sans cours trouvé : TOKENPERDU\./i.test(t), "reward sans cours nommé");
if (process.env.SHOTS) await page.screenshot({ path: "/tmp/taxprecision.png", fullPage: true });
if (bad) console.log(t.slice(0, 1800));
ok(!errs.length, "aucune erreur JS" + (errs[0] ? " : " + errs[0] : "")); await ctx.close(); process.exit(bad ? 1 : 0);
