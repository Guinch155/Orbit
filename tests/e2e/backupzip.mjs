// Sauvegarde en dossier .zip (logiciel + données séparés) puis restauration depuis ce dossier,
// et depuis le même dossier recompressé par un autre outil (Windows, téléphone).
import { chromium } from "playwright";
import { rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const OUT = "/tmp/orbit-e2e-bz"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const url = new URL("../../", import.meta.url).href + "dist-single/Orbit.html";
const errs = [];
async function fresh(dir) {
  rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, { locale: "fr-FR",  viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => errs.push(e.message)); page.on("dialog", (d) => d.accept().catch(() => {})); // « Sauvegarder maintenant ? »
  return { ctx, page };
}
// 1. Orbit avec un wallet, sauvegarde
let { ctx, page } = await fresh("/tmp/pxbz1");
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; const r = window.__portfoliox.repos; const now = new Date().toISOString();
  await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", "");
  await r.wallets.insert({ id: "w1", name: "Mon Keplr", network: "cosmoshub", address: "cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5avuxts", isOwned: true, createdAt: now, lastSync: null, syncCursor: null }); });
await page.waitForTimeout(800);
await page.goto(url + "#/settings"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1500);
console.log("version affichée :", (await page.locator(".data-status").textContent()).match(/Version d'Orbit ouverte : [^\n]*/)?.[0]);
// a. PC (Chrome, Edge) : écrit dans le dossier choisi — sélecteur simulé en mémoire
await page.evaluate(() => {
  const mkDir = (name) => { const d = { name, kids: {}, files: {},
    async getDirectoryHandle(n) { return d.kids[n] ??= mkDir(n); },
    async getFileHandle(n) { return { async createWritable() { let buf = []; return { async write(b) { buf.push(b); }, async close() { d.files[n] = await new Blob(buf).text(); } }; } }; } }; return d; };
  window.__root = mkDir("Clé USB");
  window.showDirectoryPicker = async () => window.__root;
});
await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
await page.waitForTimeout(1500);
const written = await page.evaluate(() => Object.entries(window.__root.kids).map(([n, d]) => ({ n, files: Object.fromEntries(Object.entries(d.files).map(([f, t]) => [f, t.length])) })));
console.log("dossier écrit :", JSON.stringify(written));
console.log("message :", await page.locator(".toast").last().textContent().catch(() => "?"));
if (written.length !== 1 || Object.keys(written[0].files).length !== 3) { console.error("ÉCHEC : dossier"); process.exitCode = 1; }
// b. navigateur sans accès aux dossiers (téléphone…) : deux fichiers séparés
await page.evaluate(() => { delete window.showDirectoryPicker; });
const got = [];
page.on("download", (d) => got.push(d));
await page.getByRole("button", { name: "Sauvegarder", exact: true }).click();
await page.waitForTimeout(2500);
console.log("téléchargements séparés :", got.map((d) => d.suggestedFilename()).join(" + "));
if (got.length !== 2) { console.error("ÉCHEC : 2 fichiers attendus"); process.exitCode = 1; }
for (const d of got) await d.saveAs(`${OUT}/${d.suggestedFilename()}`);
// c. dossier compressé (Autres exports)
await page.locator("summary", { hasText: "Autres exports" }).click();
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Dossier compressé (.zip)" }).click()]);
const zipPath = `${OUT}/${dl.suggestedFilename()}`; await dl.saveAs(zipPath);
console.log("fichier téléchargé :", dl.suggestedFilename());
const listing = execFileSync("python3", ["-c", `
import zipfile,json,sys
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
for i in z.infolist(): print(' -', i.filename, i.file_size, 'octets')
h=[n for n in z.namelist() if n.endswith('.html')][0]; t=z.read(h).decode()
import re; print('   logiciel sans données :', not re.search(r'id="orbit-data">\s*[A-Za-z0-9+/=]+\s*</script>', t), '| titre :', t.split('<title>')[1].split('</title>')[0])
j=json.loads(z.read([n for n in z.namelist() if n.endswith('.json')][0])); print('   données : version', j.get('orbitVersion'), '| wallets', len(j['wallets']))
z.extractall(sys.argv[2])
zz=zipfile.ZipFile(sys.argv[3],'w',zipfile.ZIP_DEFLATED)
for n in z.namelist(): zz.writestr(n, z.read(n))
zz.close()
`, zipPath, `${OUT}/x`, `${OUT}/recompresse.zip`]).toString();
console.log(listing.trimEnd());
await ctx.close();
// 2. Orbit vide, restauration depuis le dossier (puis depuis le dossier recompressé)
for (const file of [zipPath, `${OUT}/recompresse.zip`]) {
  ({ ctx, page } = await fresh("/tmp/pxbz2"));
  await page.goto(url); await page.waitForTimeout(1500);
  await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
  await page.waitForTimeout(600); await page.goto(url + "#/settings"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1500);

  await page.locator('button:has-text("Restaurer") + input[type=file]').setInputFiles(file);
  await page.locator(".restored-banner").waitFor({ timeout: 20000 });
  console.log(file.endsWith("recompresse.zip") ? "dossier recompressé :" : "dossier Orbit :", (await page.locator(".restored-banner").textContent()).replace(/\s+/g, " ").replace("✓", "").trim());
  await ctx.close();
}
// 2b. les deux fichiers séparés déposés ensemble dans la fenêtre : les données sont prises
({ ctx, page } = await fresh("/tmp/pxbz4"));
await page.goto(url); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.waitForTimeout(800); await page.goto(url + "#/dashboard"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1500);

const sep = execFileSync("bash", ["-c", `ls ${OUT}/Orbit-logiciel-*.html ${OUT}/Orbit-donnees-*.json`]).toString().trim().split("\n");
const payload = sep.map((f) => ({ name: f.split("/").pop(), b64: readFileSync(f).toString("base64") }));
await page.evaluate((files) => {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name));
  window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, cancelable: true, bubbles: true }));
}, payload);
await page.locator(".restored-banner").waitFor({ timeout: 20000 });
console.log("deux fichiers déposés :", (await page.locator(".restored-banner").textContent()).replace(/\s+/g, " ").replace("✓", "").trim());
await ctx.close();
// 3. le logiciel du dossier s'ouvre seul et dit sa version
({ ctx, page } = await fresh("/tmp/pxbz3"));
const html = execFileSync("bash", ["-c", `ls ${OUT}/x/*.html`]).toString().trim();
await page.goto("file://" + html); await page.waitForTimeout(1500);
await page.evaluate(async () => { const a = window.__portfoliox.app; await a.setSetting("onboarding_done", "1"); await a.setSetting("onboarding_active", ""); });
await page.waitForTimeout(600); await page.goto("file://" + html + "#/settings"); await page.evaluate(() => window.__portfoliox?.flush?.()).catch(() => {}); await page.reload(); await page.waitForTimeout(1500);
console.log("logiciel seul ouvert :", (await page.locator(".data-status").textContent()).match(/Version d'Orbit ouverte : [^\n]*/)?.[0], "| wallets :", await page.evaluate(async () => (await window.__portfoliox.repos.wallets.all()).length));
await ctx.close();
console.log(errs.length ? errs : "aucune erreur JS");
