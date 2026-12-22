// Collection (NFT) sur le Cosmos Hub, tout automatique : un wallet cosmos1… seul, aucune
// collection collée à la main, aucun indexeur, historique vide (NFT distribués d'office par
// la migration Stargaze). 300 collections sur le Hub, serveurs lents (300 ms).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxnfthub", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxnfthub", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
const ME = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts";
const pad = (s) => (s + "q".repeat(58)).slice(0, 58);
const NFTS = Array.from({ length: 300 }, (_, i) => "cosmos1" + pad(`nft${i}x`));
const OWNED = { [NFTS[17]]: ["811", "812"], [NFTS[250]]: ["5"] };
const NAMES = { [NFTS[17]]: "Dragons", [NFTS[250]]: "Bad Kids" };
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${c}"/></svg>`;
let smartCalls = 0;
await ctx.route(/^https:\/\//, async (route) => {
  await new Promise((r) => setTimeout(r, 300));
  const u = new URL(route.request().url());
  const json = (o, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  if (u.hostname.startsWith("graphql")) return route.fulfill({ status: 403, body: "" });
  if (!u.hostname.includes("hub.test")) return route.fulfill({ status: 503, body: "" });
  if (u.pathname.endsWith("/txs")) return json({ tx_responses: [] });
  if (u.pathname === "/cosmwasm/wasm/v1/code") return json({ code_infos: [{ code_id: "10" }, { code_id: "11" }, { code_id: "12" }], pagination: { next_key: null } });
  const m = /\/code\/(\d+)\/contracts$/.exec(u.pathname);
  if (m) return json({ contracts: m[1] === "10" ? NFTS : m[1] === "11" ? ["cosmos1" + pad("dex")] : [], pagination: { next_key: null } });
  if (u.pathname.includes("/smart/")) {
    smartCalls++;
    const c = u.pathname.split("/contract/")[1].split("/")[0];
    const q = JSON.parse(Buffer.from(decodeURIComponent(u.pathname.split("/smart/")[1]), "base64").toString());
    if (!NFTS.includes(c)) return json({ code: 2, message: "unknown variant" }, 500);
    if (q.num_tokens) return json({ data: { count: 1000 } });
    if (q.tokens) return json({ data: { tokens: q.tokens.owner === ME ? (OWNED[c] ?? []) : [] } });
    if (q.contract_info) return json({ data: { name: NAMES[c] ?? "X" } });
    if (q.nft_info) return json({ data: { token_uri: null, extension: { name: `${NAMES[c]} #${q.nft_info.token_id}`, image: `https://img.hub.test/${q.nft_info.token_id}.svg` } } });
  }
  if (u.hostname === "img.hub.test") return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg("#7c5cff") });
  return route.fulfill({ status: 404, body: "" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async (me) => {
  const a = window.__portfoliox.app; const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", "");
  await r.wallets.insert({ id: "hub", name: "Keplr", network: "cosmoshub", address: me, isOwned: true, createdAt: now, lastSync: now, syncCursor: null });
  for (const n of ["cosmoshub", "stargaze"]) await r.settings.set(`node_rank:${n}`, JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://a.hub.test", "https://b.hub.test", "https://c.hub.test"], probes: [] }));
}, ME);
await page.waitForTimeout(1200);
const t0 = Date.now();
await page.goto(url + "#/nft"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload();
// lecture des NFT seulement sur demande (V1.28.1) : bouton « Lire mes NFT »
await page.getByRole("button", { name: "Lire mes NFT" }).click({ timeout: 20000 });
const progress = new Set();
const watch = setInterval(async () => { try { progress.add(await page.locator(".page-sub").first().textContent()); } catch { /* page en cours */ } }, 500);
await page.locator(".nft-row").first().waitFor({ timeout: 120000 });
console.log("premier NFT affiché après", ((Date.now() - t0) / 1000).toFixed(1), "s");
await page.waitForFunction(() => { const t = document.querySelector(".page-sub")?.textContent ?? ""; return /NFT/.test(t) && !/Lecture/.test(t); }, null, { timeout: 180000 });
clearInterval(watch);
console.log("lecture complète après", ((Date.now() - t0) / 1000).toFixed(1), "s ;", smartCalls, "requêtes aux collections");
console.log("progression vue :", [...progress].filter((p) => p.includes("Lecture")).slice(0, 6).join(" | "));
for (const t of await page.locator(".nft-row").allTextContents()) console.log("•", t.replace(/\s+/g, " "));
console.log("collections :", (await page.locator(".panel-title").allTextContents()).join(" | "));
console.log("collections :", (await page.locator(".nft-head-title").allTextContents()).join(" | "));
await page.screenshot({ path: "/tmp/claude-0/nfthub.png" });
const n = await page.locator(".nft-row").count();
if (n !== 3) { console.error("ÉCHEC : 3 NFT attendus, trouvé", n); process.exitCode = 1; }
// relecture : recensement réutilisé, collections déjà vues en premier
smartCalls = 0;
const t1 = Date.now();
await page.getByRole("button", { name: "Actualiser" }).click();
await page.waitForTimeout(500);
await page.waitForFunction(() => { const t = document.querySelector(".page-sub")?.textContent ?? ""; return /NFT/.test(t) && !/Lecture/.test(t); }, null, { timeout: 180000 });
console.log("relecture :", ((Date.now() - t1) / 1000).toFixed(1), "s ;", smartCalls, "requêtes");
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
