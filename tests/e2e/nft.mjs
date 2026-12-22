// Page Collection (NFT) : Base (Blockscout), réseau simulé. L'ancienne chaîne Stargaze est fermée (NFT migrés sur le Cosmos Hub :
// voir nfthub.mjs) : elle ne doit rien inventer ni bloquer la lecture des autres réseaux.
import { chromium } from "playwright";
import { rmSync } from "node:fs";
rmSync("/tmp/pxnft", { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext("/tmp/pxnft", { locale: "fr-FR",  viewport: { width: 1280, height: 900 } });
const COL = "stars1collectioncontract000000000000000000000000000000000000abc";
const svg = (c, t) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${c}"/><circle cx="50" cy="42" r="22" fill="#fff" opacity=".85"/><text x="50" y="88" font-size="14" text-anchor="middle" fill="#fff" font-family="Arial">${t}</text></svg>`;
const ev = (type, a) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
let ME = null;
await ctx.route(/^https:\/\//, async (route) => {
  await new Promise((r) => setTimeout(r, 400)); // serveurs publics lents
  const u = new URL(route.request().url());
  const json = (o) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  if (u.pathname.endsWith("/txs") && ME) {
    const q = u.searchParams.get("query") ?? "";
    if (q.includes(ME) && q.startsWith("wasm.recipient")) return json({ tx_responses: [{ txhash: "BUY", timestamp: "2025-03-01T10:00:00Z", code: 0, events: [ev("coin_spent", { spender: ME, amount: "250000000ustars" }), ev("wasm", { _contract_address: COL, action: "transfer_nft", recipient: ME, token_id: "42" })] }] });
    if (q.includes(ME) && q.startsWith("wasm.owner")) return json({ tx_responses: [{ txhash: "MINT", timestamp: "2023-05-01T10:00:00Z", code: 0, events: [ev("wasm", { _contract_address: COL, action: "mint", owner: ME, token_id: "3" })] }] });
    return json({ tx_responses: [] });
  }
  if (u.pathname.includes("/smart/")) {
    const m = JSON.parse(Buffer.from(decodeURIComponent(u.pathname.split("/smart/")[1]), "base64").toString());
    if (m.tokens) return json({ data: { tokens: ["3", "42"] } });
    if (m.contract_info) return json({ data: { name: "Bad Kids" } });
    if (m.nft_info) return json({ data: { token_uri: `ipfs://QmMeta/${m.nft_info.token_id}.json` } });
  }
  if (u.hostname === "ipfs.io" && u.pathname.endsWith(".json")) { const id = u.pathname.split("/").pop().replace(".json", ""); return json({ name: `Bad Kid #${id}`, image: `ipfs://QmImg/${id}.svg` }); }
  if (u.hostname === "ipfs.io" && u.pathname.endsWith(".svg")) return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg(u.pathname.includes("42") ? "#d6409f" : "#7c5cff", "Bad Kid") });
  if (u.hostname.endsWith("blockscout.com") && u.pathname.includes("/nft/collections")) {
    if (u.hostname.startsWith("base")) return json({ items: [{ token: { address_hash: "0xabc", name: "Base Punks", type: "ERC-721" }, token_instances: [{ id: "9", image_url: "https://img.test/9.svg", metadata: { name: "Base Punk #9" } }] }], next_page_params: null });
    return json({ items: [], next_page_params: null });
  }
  if (u.hostname === "img.test") return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg("#22b8a0", "Punk") });
  return route.fulfill({ status: 503, body: "" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
ME = await page.evaluate(async () => {
  const r = window.__portfoliox.repos; const now = new Date().toISOString();
  const { convertPrefix } = window.__portfoliox; // pas exposé : on construit via l'app
  return null;
});
// adresse : un wallet Stargaze directement + un wallet Ethereum
ME = "stars1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu";
await page.evaluate(async (me) => { const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await r.wallets.insert({ id: "sg", name: "Keplr Stargaze", network: "stargaze", address: me, isOwned: true, createdAt: now, lastSync: now, syncCursor: null });
  await r.wallets.insert({ id: "eth", name: "MetaMask", network: "ethereum", address: "0x1111111111111111111111111111111111111111", isOwned: true, createdAt: now, lastSync: now, syncCursor: null });
  await r.settings.set("node_rank:stargaze", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://rest.stargaze.test"], probes: [] })); }, ME);
await page.waitForTimeout(1200);
const t0 = Date.now();
await page.goto(url + "#/nft"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload();
// lecture des NFT seulement sur demande (V1.28.1) : bouton « Lire mes NFT »
await page.getByRole("button", { name: "Lire mes NFT" }).click({ timeout: 20000 });
await page.locator(".nft-row").first().waitFor({ timeout: 60000 });
console.log("premier NFT affiché après", ((Date.now() - t0) / 1000).toFixed(1), "s");
await page.waitForFunction(() => { const t = document.querySelector(".page-sub")?.textContent ?? ""; return /NFT/.test(t) && !/Lecture/.test(t); }, null, { timeout: 60000 });
console.log("lecture complète après", ((Date.now() - t0) / 1000).toFixed(1), "s");
await page.waitForTimeout(800);
console.log("menu :", await page.locator('[data-nav="nft"]').first().textContent());
console.log("en-tête :", await page.locator(".page-sub").first().textContent());
for (const t of await page.locator(".nft-row").allTextContents()) console.log("•", t.replace(/\s+/g, " "));
console.log("collections :", (await page.locator(".panel-title").allTextContents()).join(" | "));
await page.screenshot({ path: "/tmp/orbit-e2e-nft.png" });
const n = await page.locator(".nft-row").count();
if (n !== 1 || !/Base Punk #9/.test(await page.locator(".nft-row").first().textContent())) { console.error("ÉCHEC : 1 NFT Base attendu, trouvé", n); process.exitCode = 1; }
console.log(errs.length ? errs : "aucune erreur JS"); await ctx.close();

