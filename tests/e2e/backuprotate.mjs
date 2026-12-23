// Sauvegardes (PC) : au plus N copies par endroit, plus de doublon sur Drive, ménage immédiat quand on
// baisse le nombre, place affichée, et disque plein expliqué clairement (système de fichiers simulé).
import { chromium } from "playwright";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const P = mkdtempSync(join(tmpdir(), "orbit-br-"));
const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) process.exitCode = 1; };
const ctx = await chromium.launchPersistentContext(P, { viewport: { width: 1300, height: 900 }, locale: "fr-FR" });
await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept());
await page.goto("file://" + process.cwd() + "/dist-single/Orbit-app-sim.html#/settings"); await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const a = window.__portfoliox.app; await a.setSetting("onboarding_active", ""); await a.setSetting("onboarding_done", "1");
  await a.addWallet({ name: "W", network: "cosmoshub", address: "cosmos1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq" }).catch(() => {});
  localStorage.setItem("orbit_ab_local_dir", "/sim/pc"); localStorage.setItem("orbit_ab_drive_dir", "/sim/drive"); localStorage.setItem("orbit_ab_pw", "motdepasse-test"); localStorage.setItem("orbit_ab_keep", "3");
  // anciennes sauvegardes : 6 sur le PC, 5 datées + la dernière sur Drive (comme avant : « 3 sur Drive · 6 sur ce PC », dernière en double)
  const FS = window.__fs; const d = (i) => new Date(Date.UTC(2026, 0, 1 + i, 10, 0));
  for (let i = 0; i < 6; i++) FS.set(`/sim/pc/Orbit-donnees-2026-01-0${i + 1}_11h00.json`, { text: "x".repeat(1000), mtime: d(i) });
  for (let i = 0; i < 5; i++) FS.set(`/sim/drive/Orbit-sauvegarde-2026-01-0${i + 1}_11h00.orbit`, { text: "y".repeat(1000), mtime: d(i) });
  FS.set("/sim/drive/Orbit-sauvegarde.orbit", { text: "y".repeat(1000), mtime: d(4) });
  FS.set("/sim/drive/autre-fichier.txt", { text: "ne pas toucher", mtime: d(0) });
  location.hash = "#/dashboard";
});
await page.waitForTimeout(800); await page.evaluate(() => { location.hash = "#/settings"; }); await page.waitForSelector("text=Copies gardées", { timeout: 60000 }).catch(async () => { await page.click("text=Où enregistrer la sauvegarde"); });
const files = () => page.evaluate(() => [...window.__fs.keys()].sort());
const count = async (dir, re) => (await files()).filter((k) => k.startsWith(dir + "/") && re.test(k.slice(dir.length + 1))).length;
await page.waitForSelector("text=Place prise", { timeout: 10000 }).catch(() => {});
ok(await page.locator("text=Place prise").count() > 0, "la place prise par les sauvegardes est affichée");
// Sauvegarder
await page.getByRole("button", { name: "Sauvegarder", exact: true }).first().click();
await page.waitForFunction(() => !window.__fs.has("/sim/drive/Orbit-sauvegarde.orbit") && [...window.__fs.keys()].some((k) => k.startsWith("/sim/pc/Orbit-donnees-2026-12") || /\/sim\/pc\/Orbit-donnees-20(2[7-9]|[3-9])/.test(k) || (k.startsWith("/sim/pc/") && !k.includes("2026-01"))), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(500);
ok(await count("/sim/pc", /^Orbit-donnees-.*\.json$/) === 3, "PC : 3 copies gardées (avant : le double) " + JSON.stringify(await files()));
ok(await count("/sim/drive", /^Orbit-sauvegarde.*\.orbit$/) === 3, "Drive : 3 copies au total, la dernière comprise (plus de doublon)");
const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 10);
const last = (await files()).filter((k) => k.startsWith("/sim/drive/Orbit-sauvegarde")).pop();
ok(new RegExp(`^/sim/drive/Orbit-sauvegarde-${today}_\\d\\dh\\d\\d\\.orbit$`).test(last), "la dernière porte sa date et son heure : " + last);
ok(!(await files()).some((k) => k.endsWith("/Orbit-sauvegarde.orbit") || k.endsWith(".partiel")), "plus de copie sans date ni de morceau");
ok((await files()).includes("/sim/drive/autre-fichier.txt"), "les autres fichiers du dossier ne sont jamais touchés");
// baisser à 1 : ménage immédiat
await page.locator("select").filter({ hasText: "dernières copies" }).selectOption("1"); await page.waitForTimeout(500);
ok(await count("/sim/pc", /^Orbit-donnees-.*\.json$/) === 1 && await count("/sim/drive", /^Orbit-sauvegarde.*\.orbit$/) === 1, "passer à 1 copie : les copies en trop sont effacées tout de suite");
// disque plein
await page.evaluate(() => { window.__diskFull = true; });
await page.getByRole("button", { name: "Sauvegarder", exact: true }).first().click(); await page.waitForTimeout(1500);
const txt = await page.evaluate(() => document.body.innerText);
ok(/disque plein/.test(txt) && !/os error 112\)\s*·/.test(txt.split("Place prise")[0] ?? ""), "disque plein : message clair");
ok(await count("/sim/drive", /^Orbit-sauvegarde.*\.orbit$/) >= 1, "disque plein : la dernière bonne sauvegarde Drive est toujours là");
ok(errs.length === 0, "aucune erreur JavaScript " + errs.join(" | "));
await ctx.close();
console.log(process.exitCode ? "SAUVEGARDES : ÉCHEC" : "SAUVEGARDES OK");
