// Cours enregistrés à part (petit journal) : rien ne se perd à la fermeture, l'allègement réécrit la base, une panne d'écriture se rattrape. Données INVENTÉES.
import { chromium } from "playwright";
import { mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
const ctx = await chromium.launchPersistentContext(mkdtempSync("/tmp/pxlog-"), { locale: "fr-FR", viewport: { width: 390, height: 800 } });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(), errs = []; page.on("pageerror", (e) => errs.push(e.message));
const open = async () => { await page.goto("about:blank"); await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html#/dashboard"); await page.waitForFunction(() => window.__portfoliox?.app, null, { timeout: 30000 }); await page.waitForTimeout(800); };
const disk = () => page.evaluate(async () => { const name = (await indexedDB.databases())[0].name; const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); }); const get = (k) => new Promise((r) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => r(q.result); }); const o = { base: (await get("v2:prices"))?.length, log: (await get("v2:pricesNew"))?.length ?? 0 }; db.close(); return o; });
const save = (from, n, step = 60_000) => page.evaluate(async ([from, n, step]) => { const { repos, flush } = window.__portfoliox; await repos.prices.save(Array.from({ length: n }, (_, i) => ({ asset_id: "atom", currency: "EUR", timestamp: new Date(Date.now() + from + i * step).toISOString(), price: String(5 + (i % 9) / 10), source: "test" }))); await flush(); }, [from, n, step]);
const count = () => page.evaluate(() => window.__portfoliox.repos.dump().prices.length);
await open();
await save(-20 * 86400_000, 6000, 240_000); // au-delà du journal : base entière
let d = await disk(); assert.ok(d.base >= 6000 && d.log === 0, JSON.stringify(d)); const base = d.base;
await save(-60_000, 1); await save(-30_000, 1);
d = await disk(); assert.deepEqual(d, { base, log: 2 }); console.log("OK seuls les nouveaux cours sont écrits", JSON.stringify(d));
const before = await count(); await open(); assert.equal(await count(), before); console.log("OK relus après fermeture");
await save(-10_000, 1); assert.equal((await disk()).log, 3); await open(); assert.equal(await count(), before + 1); console.log("OK journal continué d'une ouverture à l'autre");
await page.evaluate(async () => { const { app, flush } = window.__portfoliox; await app.repos.settings.set("prices_thinned", ""); await app.thinPricesDaily(); await flush(); });
d = await disk(); assert.ok(d.log === 0 && d.base < base / 2, JSON.stringify(d)); const thin = await count(); assert.equal(thin, d.base); await open(); assert.equal(await count(), thin); console.log("OK allègement enregistré", JSON.stringify(d));
// écriture refusée une fois : le cours suivant emporte tout
await page.evaluate(() => { const put = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (v, k) { if (k === "v2:pricesNew" && n++ === 0) throw new DOMException("plein", "QuotaExceededError"); return put.call(this, v, k); }; });
await save(5_000, 1).catch(() => {}); await save(9_000, 1); const all = await count(); await open(); assert.equal(await count(), all); console.log("OK écriture refusée puis rattrapée");
// sauvegarde complète : journal compris ; restauration : base entière, journal vide
const n = await page.evaluate(async () => { const { repos } = window.__portfoliox; return repos.dump().prices.length; }); assert.equal(n, all);
// cours PASSÉ ajouté après coup : l'impôt gardé en mémoire doit être refait (dans l'app, chaque méthode est enveloppée : une lecture doit y rester une lecture)
await page.waitForTimeout(1500);
const rev = await page.evaluate(async () => { const { app, repos } = window.__portfoliox, day = 86400_000, now = Date.now(), iso = (t) => new Date(t).toISOString(), put = (t, price) => repos.prices.save([{ asset_id: "atom", currency: "EUR", timestamp: iso(t), price: String(price), source: "test" }]);
  const r0 = repos.prices.pastRevision(); const a = app.taxCache; await app.taxReport(2026); const k0 = [...a.keys()].join(); await put(Date.now() + 60_000, 6); await app.taxReport(2026); const k1 = [...a.keys()].join(); await put(now - 400 * day, 4); await app.taxReport(2026); const k2 = [...a.keys()].join(); return { sync: typeof r0, k0, k1, k2 }; });
assert.equal(rev.sync, "number"); assert.equal(rev.k0, rev.k1, "un cours du moment ne refait pas l'impôt"); assert.notEqual(rev.k1, rev.k2, "un cours passé le refait"); console.log("OK impôt refait seulement pour un cours passé");
assert.deepEqual(errs, []); console.log("SUCCÈS"); await ctx.close();
