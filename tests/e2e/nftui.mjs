// Collection (NFT) sur le Cosmos Hub, tout automatique : un wallet cosmos1… seul, aucune
// collection collée à la main, aucun indexeur, historique vide (NFT distribués d'office par
// la migration Stargaze). 300 collections sur le Hub, serveurs lents (300 ms).
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxnftui", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxnftui", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
const ME = "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts";
const pad = (s) => (s + "q".repeat(58)).slice(0, 58);
const NFTS = Array.from({ length: 300 }, (_, i) => "cosmos1" + pad(`nft${i}x`));
const OWNED = { [NFTS[17]]: ["811", "812", "9"], [NFTS[250]]: ["5"], [NFTS[40]]: ["1", "2"], [NFTS[90]]: ["7"] };
const NAMES = { [NFTS[17]]: "Dragons", [NFTS[250]]: "Bad Kids", [NFTS[40]]: "Apes", [NFTS[90]]: "Solo" };
const COLORS = ["#7c5cff", "#ff6b8b", "#2ec4b6", "#ffbf47", "#4d96ff"];
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${c}"/></svg>`;
let smartCalls = 0;
await ctx.route(/^https:\/\//, async (route) => {
  await new Promise((r) => setTimeout(r, 300));
  const u = new URL(route.request().url());
  const json = (o, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  if (u.hostname.startsWith("graphql")) return route.fulfill({ status: 403, body: "" });
  if (u.hostname === "ipfs-gw.stargaze-apis.com") return route.fulfill({ status: 504, body: "" }); // 1re passerelle en panne
  if (u.hostname === "arweave.net") return route.fulfill({ status: 504, body: "" });
  if (u.hostname === "ar-io.net") return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg("#ffab00") });
  if (u.hostname === "nftstorage.link") return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg("#00c853") });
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
    if (q.nft_info) return json({ data: { token_uri: null, extension: { name: `${NAMES[c]} #${q.nft_info.token_id}`, image: q.nft_info.token_id === "812" ? "ipfs://QmPanne812/img.svg" : q.nft_info.token_id === "9" ? "ar://ART9" : `https://img.hub.test/${q.nft_info.token_id}.svg`, description: "Un dragon du Hub.", attributes: [{ trait_type: "Fond", value: "Violet" }, { trait_type: "Yeux", value: "Laser" }, { trait_type: "Rang", value: 12 }] } } });
  }
  if (u.hostname === "img.hub.test") return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg(COLORS[Number(u.pathname.replace(/\D/g, "")) % 5]) });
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
const names = async () => (await page.locator(".nft-row-name").allTextContents()).join(", ");
const titles = async () => (await page.locator(".nft-head-title").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()).join(" | ");
console.log("statut pendant la lecture vu :", [...progress].some((x) => x.includes("Lecture")));
console.log("1. par défaut :", await titles());
console.log("   NFT :", await names(), "| images :", await page.locator(".nft-list img").count());
await page.screenshot({ path: "/tmp/claude-0/nft-list-default.png" });
const row = (t) => page.locator(".nft-row", { hasText: t });
await row("Dragons #812").locator(".nft-fav").click();
console.log("2. favori Dragons #812 :", await names());
await row("Solo #7").hover(); await row("Solo #7").locator(".nft-row-hide").click();
await page.locator(".nft-group", { hasText: "Apes" }).hover();
await page.locator(".nft-group", { hasText: "Apes" }).getByTitle("Masquer la collection").click();
await row("Bad Kids #5").hover(); await row("Bad Kids #5").locator(".nft-row-hide").click();
console.log("3. masqués :", await names(), "| lien :", await page.locator(".nft-foot .link-btn").first().textContent());
await page.locator(".nft-group", { hasText: "Dragons" }).hover();
await page.locator(".nft-group", { hasText: "Dragons" }).getByTitle("Garder en tête de page").click();
console.log("4. épinglé :", await titles());
await page.locator('select[aria-label="Trier"]').selectOption("name");
console.log("5. tri par nom :", await names());
await page.locator('input[aria-label="Rechercher"]').fill("drag");
console.log("6. recherche « drag » :", await names());
await page.locator('input[aria-label="Rechercher"]').fill("");
await page.waitForTimeout(800); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(2500);
console.log("7. après rechargement :", await names(), "| tri :", await page.locator('select[aria-label="Trier"]').inputValue());
await page.locator(".nft-foot .link-btn", { hasText: "masqué" }).click();
console.log("8. avec les masqués :", (await page.locator(".nft-row.nft-dim .nft-row-name").allTextContents()).join(", "), "(atténués)");
await page.locator(".nft-foot .link-btn", { hasText: "Cacher" }).click();
// lien vers la plateforme
const opened = [];
await page.exposeFunction("__opened", (u) => opened.push(u));
await page.evaluate(() => { window.open = (u) => { window.__opened(String(u)); return null; }; });
await row("Dragons #811").getByRole("button", { name: /Voir sur/ }).click();
await page.waitForTimeout(300);
console.log("9. bouton :", (await row("Dragons #811").getByRole("button", { name: /Voir sur/ }).textContent()), "→", opened[0] ?? "rien");
await page.screenshot({ path: "/tmp/claude-0/nft-list.png" });
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
await page.screenshot({ path: "/tmp/claude-0/nft-list-mobile.png" });
console.log("10. mobile, débordement :", await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1));
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();
