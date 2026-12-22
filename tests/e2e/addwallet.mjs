// AJOUTER UN WALLET : une adresse → toutes les chaînes de la même clé, détectées tout de suite,
// les utilisées cochées, les vides repliées, « Tout sélectionner », ajout en une fois. Adresses INVENTÉES.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log((ok ? "✓ " : "✗ ") + msg); };
const CH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function bech32(prefix, data) { // encodage bech32 minimal (adresses inventées)
  const pm = (v) => { const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]; let c = 1; for (const x of v) { const b = c >> 25; c = ((c & 0x1ffffff) << 5) ^ x; for (let i = 0; i < 5; i++) if ((b >> i) & 1) c ^= G[i]; } return c; };
  const conv = []; let acc = 0, bits = 0; for (const x of data) { acc = (acc << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; conv.push((acc >> bits) & 31); } } if (bits) conv.push((acc << (5 - bits)) & 31);
  const hrp = [...prefix].map((c) => c.charCodeAt(0)); const exp = [...hrp.map((c) => c >> 5), 0, ...hrp.map((c) => c & 31)];
  const mod = pm([...exp, ...conv, 0, 0, 0, 0, 0, 0]) ^ 1; const chk = [0, 1, 2, 3, 4, 5].map((i) => (mod >> (5 * (5 - i))) & 31);
  return prefix + "1" + [...conv, ...chk].map((d) => CH[d]).join("");
}
const BYTES = Array.from({ length: 20 }, (_, i) => 200 - i);
const COSMOS = bech32("cosmos", BYTES);
const P = "/tmp/pxaddw"; rmSync(P, { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1300, height: 900 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => {
  const u = r.request().url();
  if (u.includes("/bank/v1beta1/balances/")) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ balances: /osmo1|nolus1/.test(u) ? [{ denom: "u", amount: "1" }] : [] }) });
  if (u.includes("/staking/v1beta1/delegations/")) return r.fulfill({ status: /cosmos1/.test(u) ? 200 : 501, contentType: "application/json", body: JSON.stringify({ delegation_responses: /cosmos1/.test(u) ? [{ x: 1 }] : [] }) });
  return r.fulfill({ status: 503, body: "" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit-app-sim.html#/wallets"); await page.waitForTimeout(3000);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1"); location.hash = "#/dashboard"; });
await page.waitForTimeout(800); await page.evaluate(() => { location.hash = "#/wallets"; }); await page.waitForTimeout(2000);
check(await page.getByRole("button", { name: "Ajouter mes chaînes Keplr" }).count() === 0, "plus qu'un seul bouton d'ajout (« Ajouter mes chaînes Keplr » fusionné)");
await page.getByRole("button", { name: /Ajouter un wallet/ }).first().click(); await page.waitForTimeout(400);
const modal = page.locator(".modal").last();
await modal.locator("input.mono").fill(COSMOS); await page.waitForTimeout(4000);
const rows = async () => (await modal.locator(".aw-row").allTextContents()).map((t) => t.trim());
const r = await rows();
check(r.some((t) => /^Cosmos Hub/.test(t) && /utilisée/.test(t)) && r.some((t) => /^Osmosis/.test(t) && /utilisée/.test(t)) && r.some((t) => /^Nolus/.test(t) && /utilisée/.test(t)), `détection automatique sans bouton : Cosmos Hub, Osmosis, Nolus « utilisées » (${r.length} visibles)`);
const checked = await modal.locator(".aw-row input:checked").count();
check(checked === 3, `les 3 chaînes utilisées sont cochées d'office (${checked})`);
check(!r.some((t) => /^Neutron/.test(t)), "les chaînes vides sont repliées");
const more = modal.getByRole("button", { name: /vide\(s\) ou injoignable/ });
check(await more.count() === 1, "une seule ligne pour déplier les chaînes vides");
await more.click(); await page.waitForTimeout(200);
check((await rows()).some((t) => /^Neutron/.test(t) && /vide/.test(t) && !/injoignable/.test(t)), "Neutron : « vide » (et plus « injoignable »)");
await modal.getByRole("button", { name: "Aucune" }).click();
check(await modal.locator(".aw-row input:checked").count() === 0, "« Aucune » décoche tout");
await modal.getByRole("button", { name: "Tout sélectionner" }).click();
const all = await modal.locator(".aw-row input:checked").count();
check(all > 10, `« Tout sélectionner » coche tout (${all})`);
await modal.getByRole("button", { name: "Aucune" }).click();
for (const n of ["Cosmos Hub", "Osmosis", "Nolus"]) await modal.locator(".aw-row", { hasText: n }).first().locator("input").check();
await modal.locator("input.input").nth(1).fill("Keplr");
const btn = modal.getByRole("button", { name: "Ajouter 3 wallets" });
check(await btn.count() === 1, "bouton « Ajouter 3 wallets »");
await btn.click(); await page.waitForTimeout(1500);
const names = await page.evaluate(async () => (await window.__portfoliox.app.repos.wallets.all()).map((w) => w.name + "|" + w.network).sort());
check(names.length === 3 && names.includes("Keplr · Nolus|nolus") && names.includes("Keplr · Osmosis|osmosis"), `3 wallets créés et nommés (${names.join(", ")})`);
// rouvrir : déjà suivies signalées
await page.getByRole("button", { name: /Ajouter un wallet/ }).first().click(); await page.waitForTimeout(300);
await page.locator(".modal").last().locator("input.mono").fill(COSMOS); await page.waitForTimeout(3500);
check(/Déjà suivies : .*Osmosis/.test(await page.locator(".modal").last().textContent()), "à la réouverture : « Déjà suivies : … » au lieu de les reproposer");
// téléphone : la fenêtre tient sur un écran
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
const h = await page.locator(".modal").last().evaluate((m) => m.scrollHeight);
check(h <= 844, `sur téléphone, tout tient sur un écran (${h} px)`);
check(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(fails.length ? `AJOUT DE WALLET : ${fails.length} échec(s)` : "AJOUT DE WALLET OK");
process.exit(fails.length ? 1 : 0);
