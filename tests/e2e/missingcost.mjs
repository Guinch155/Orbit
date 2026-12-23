// Token sans prix d'achat : sa page explique, compte par compte, et propose le bon bouton ; « Tout masquer » ferme la notification. Données inventées.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxmc", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxmc", { locale: "fr-FR", viewport: { width: Number(process.env.WIDTH ?? 390), height: 860 } });
await ctx.route(/^https:\/\//, (r) => new URL(r.request().url()).pathname.includes("/simple/price") ? r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ cosmos: { eur: 8 } }) }) : r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500);
await page.evaluate(async () => { const { app, repos: r } = window.__portfoliox, now = new Date().toISOString();
  for (const [k, v] of [["onboarding_done", "1"], ["onboarding_active", ""], ["welcome_seen", "1"]]) await app.setSetting(k, v);
  await r.wallets.insert({ id: "h", name: "Exemple Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vuhdqxm4", isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  await r.wallets.insert({ id: "e", name: "Exemple Ethereum", network: "ethereum", address: "0x" + "a".repeat(40), isOwned: true, createdAt: now, lastSync: now, syncCursor: "1" });
  const b = { currency: "EUR", status: "OK" };
  await r.assets.ensure("erc20:junk:dddddd");
  await r.transactions.insertMany([
    { ...b, id: "1", walletId: "h", timestamp: "2023-07-01T10:00:00Z", type: "BUY", asset: "atom", quantity: "100", fiatValue: "900", source: "sync:cosmoshub", externalId: "1" },
    { ...b, id: "2", walletId: "h", timestamp: "2023-08-01T10:00:00Z", type: "TRANSFER_IN", asset: "atom", quantity: "20", costBasisOverride: "0", notes: "[coût manquant] exemple", source: "sync:cosmoshub", externalId: "2" },
    { ...b, id: "3", walletId: "e", timestamp: "2023-08-01T10:00:00Z", type: "TRANSFER_IN", asset: "erc20:junk:dddddd", quantity: "5", source: "sync:ethereum", externalId: "3" }]);
  await r.balances.replaceForWallet("h", [{ asset_id: "atom", liquid: "400", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await r.balances.replaceForWallet("e", [{ asset_id: "erc20:junk:dddddd", liquid: "5", staked: "0", unbonding: "0", pending_rewards: "0" }]);
  await window.__portfoliox.flush?.(); });
await page.reload(); await page.waitForTimeout(5000);
let bad = 0; const ok = (c, m) => { console.log(c ? "ok" : "ÉCHEC", m); if (!c) bad++; };
await page.goto(url + "#/asset/atom"); await page.waitForTimeout(2500);
const t = (await page.locator(".missing-cost").innerText().catch(() => "ABSENT")).replace(/\s+/g, " ");
ok(/300 ATOM sans origine connue/.test(t), "quantité totale"); ok(/ton solde est juste/.test(t), "rassure sur le solde");
ok(/Historique incomplet/.test(t) && /Reçus le/.test(t), "raison pour chaque compte");
ok(await page.getByRole("button", { name: "Relire l'ancien historique" }).isVisible(), "bouton de relecture"); ok(await page.getByRole("button", { name: "Indiquer le prix d'achat" }).isVisible(), "bouton prix d'achat");
ok(await page.getByRole("button", { name: "Saisir l'achat" }).count() === 0, "pas de saisie à la main avant la relecture (double compte)");
if (process.env.SHOTS) await page.locator(".missing-cost").screenshot({ path: "/tmp/missingcost.png" });
await page.evaluate(async () => { await window.__portfoliox.app.setSetting("archive_reread_at:h", String(Date.now())); }); await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Saisir l'achat" }).click(); await page.waitForTimeout(500);
const dlg = page.getByRole("dialog"); await dlg.getByLabel("Date").fill("2023-06-01T10:00"); await dlg.getByLabel(/Montant|Total/i).first().fill("2000"); await dlg.getByRole("button", { name: "Ajouter", exact: true }).click(); await page.waitForTimeout(2500);
const after = (await page.locator(".missing-cost").innerText().catch(() => "")).replace(/\s+/g, " "); ok(/20 ATOM sans origine connue/.test(after), "achat saisi : l'écart disparaît, il ne reste que la réception de 20");
ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "rien ne déborde");
await page.goto(url + "#/dashboard"); await page.waitForTimeout(1500); await page.locator("button.bell").click(); await page.waitForTimeout(500);
const spam = page.locator(".bell-item", { hasText: "ressemblent à du spam" }); ok(await spam.count() === 1 && /JUNK/.test(await spam.innerText()) && !/ERC20:/.test(await spam.innerText()), "token suspect signalé, vrai nom");
await spam.getByRole("button", { name: "Tout masquer" }).click(); await page.waitForTimeout(900); ok(await spam.count() === 0, "« Tout masquer » : la notification disparaît");
await page.evaluate(() => window.__portfoliox.flush?.()); await page.reload(); await page.waitForTimeout(4500); await page.locator("button.bell").click().catch(() => {}); await page.waitForTimeout(500); ok(await spam.count() === 0, "toujours absente après rechargement");
if (bad) console.log(t.slice(0, 900), "\n", after); ok(!errs.length, "aucune erreur JS " + (errs[0] ?? "")); await ctx.close(); process.exit(bad ? 1 : 0);
