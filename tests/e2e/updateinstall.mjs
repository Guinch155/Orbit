// Mise à jour depuis Orbit (application simulée) : note de version en fenêtre, téléchargement vérifié, installateur ouvert. Version 9.9.9 INVENTÉE.
import { chromium } from "playwright";
import { createHash } from "node:crypto";
const URL0 = new URL("../../dist-single/Orbit-app-sim.html", import.meta.url).href;
const FILE = "contenu-inventé-".repeat(5000), sha = createHash("sha256").update(FILE).digest("hex");
let ok = true; const check = (l, v) => { console.log(v ? "✓" : "✗", l); if (!v) ok = false; };
const b = await chromium.launch();
async function open({ ua, viewport, locale = "fr-FR", digest = sha }) {
  const c = await b.newContext({ locale, viewport, userAgent: ua });
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await c.route(/^https:\/\//, (r) => {
    const u = r.request().url();
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (u.includes("/releases/latest")) return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ tag_name: "v9.9.9", html_url: "https://github.com/Guinch155/Orbit/releases/tag/v9.9.9",
      body: "### Nouveautés\n\n- **Exemple** : texte <img src=x onerror=window.__xss=1> inventé.\n\n### English\n\n- **Example**: made-up text.",
      assets: ["Orbit_9.9.9_android.apk", "Orbit_9.9.9_x64-setup.exe"].map((name) => ({ name, size: FILE.length, digest: "sha256:" + digest, browser_download_url: "https://github.com/Guinch155/Orbit/releases/download/v9.9.9/" + name })) }) });
    if (u.includes("/releases/download/")) return r.fulfill({ status: 200, headers: cors, body: FILE });
    return r.fulfill({ status: 503, body: "" });
  });
  const p = await c.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(URL0); await p.waitForFunction(() => !!window.__portfoliox?.app);
  await p.evaluate(async () => { const a = window.__portfoliox.app; for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"], ["update_check", "1"]]) await a.setSetting(k, v); await window.__portfoliox.flush?.(); });
  await p.reload(); await p.waitForTimeout(6000);
  return p;
}
const popup = async (p) => { await p.evaluate(() => window.dispatchEvent(new CustomEvent("orbit:open-update", { detail: "update" }))); await p.waitForTimeout(500); return p.locator(".modal"); };
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36", AND = "Mozilla/5.0 (Linux; Android 16; Pixel 7) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36";

const p = await open({ ua: WIN, viewport: { width: 1200, height: 800 } });
await p.locator(".bell").first().click(); await p.waitForTimeout(500);
await p.locator(".bell-panel").getByRole("button", { name: "Voir et installer" }).click(); await p.waitForTimeout(600);
let m = p.locator(".modal"), t = await m.innerText();
check("cloche → fenêtre avec la note de version", /Orbit V9\.9\.9 est disponible/.test(t) && /Exemple : texte/.test(t) && !/made-up/.test(t));
check("aucun HTML venu du réseau", !(await p.evaluate(() => window.__xss)) && await m.locator("img").count() === 0);
await m.getByRole("button", { name: /^Installer/ }).click(); await p.waitForTimeout(1500);
check("Windows : fichier vérifié puis installateur ouvert", JSON.stringify(await p.evaluate(() => window.__openedPaths)) === '["/sim/cache/mise-a-jour/Orbit_9.9.9_x64-setup.exe"]');
check("message", /L'installateur s'ouvre/.test(await m.innerText())); await p.screenshot({ path: "/tmp/upd-win.png" });

const bad = await open({ ua: WIN, viewport: { width: 1200, height: 800 }, digest: "0".repeat(64) });
m = await popup(bad); await m.getByRole("button", { name: /^Installer/ }).click(); await bad.waitForTimeout(1500);
check("fichier modifié : refusé, jamais ouvert", /incomplet ou modifié/.test(await m.innerText()) && !(await bad.evaluate(() => window.__openedPaths)));

const a = await open({ ua: AND, viewport: { width: 390, height: 844 }, locale: "en-US" });
await a.evaluate(() => { window.__invokeSim = async (c) => c.endsWith("install_update") ? (await new Promise((r) => setTimeout(r, 1500)), { state: window.__allowed ? "opened" : "permission" }) : c.endsWith("update_progress") ? { done: 40000, total: 80000 } : undefined; });
m = await popup(a); t = await m.innerText();
check("anglais : partie anglaise de la note", /is available/.test(t) && /made-up text/.test(t) && !/Nouveautés/.test(t));
await m.getByRole("button", { name: /^Install/ }).click(); await a.waitForTimeout(900);
check("Android : progression affichée", await m.locator("progress").count() === 1); await a.screenshot({ path: "/tmp/upd-and.png" });
await a.waitForTimeout(1500); check("Android : autorisation expliquée", /Allow Orbit to install apps/.test(await m.innerText()));
await a.evaluate(() => { window.__allowed = true; }); await m.getByRole("button", { name: /^Install/ }).click(); await a.waitForTimeout(2200);
check("Android : installateur ouvert", /installer is opening/.test(await m.innerText()));
check("fenêtre dans l'écran", await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

// après la mise à jour : nouveautés de la version installée, une seule fois
await p.evaluate(() => localStorage.setItem("orbit_seen_version", "1.0.0")); await p.reload(); await p.waitForTimeout(3000);
check("nouveautés au premier lancement", /Nouveautés d'Orbit V/.test(await p.locator(".modal").innerText().catch(() => ""))); await p.screenshot({ path: "/tmp/upd-new.png" });
await p.reload(); await p.waitForTimeout(3000); check("pas une deuxième fois", await p.locator(".modal").count() === 0);
check("aucune erreur JavaScript " + [...p.errs, ...bad.errs, ...a.errs].join(" | "), ![...p.errs, ...bad.errs, ...a.errs].length);
await b.close(); if (!ok) process.exitCode = 1;
