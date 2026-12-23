// Construit PortfolioX en UN SEUL fichier HTML (aucune installation) :
//   npm run build:single   →   dist-single/PortfolioX.html
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { releaseNotes } from "./release-notes.mjs";

// SIM_APP=1 : « application simulée » pour les tests (mêmes chemins de code que l'app Windows /
// Android : __TAURI_INTERNALS__ présent, réseau par le « client natif », fenêtre Enregistrer sous)
const SIM_APP = !!process.env.SIM_APP;
const SIM_STUB = `export default {};
export const fetch = (u, i) => window.fetch(u, i);
export const openUrl = async (u, w) => { (window.__opened ||= []).push(w ? String(u) + " · " + w : String(u)); };
export const save = async (o) => { window.__saveDialog = o; return window.__saveCancel ? null : "/sim/" + (o && o.defaultPath || "fichier"); };
// petit système de fichiers en mémoire (tests des sauvegardes : rotation, disque plein…)
const FS = (window.__fs ||= new Map());
const keep = async (p, d) => {
  if (window.__diskFull) throw new Error("failed to write bytes to file at path: " + p + " with error: Espace insuffisant sur le disque. (os error 112)");
  const text = typeof d === "string" ? d : new TextDecoder().decode(d);
  (window.__written ||= []).push({ path: p, size: (d && (d.length ?? d.byteLength)) || 0, text });
  FS.set(p, { text, mtime: new Date() });
};
export const writeFile = keep; export const writeTextFile = keep;
export const join = async (...parts) => parts.join("/").split("/").filter((x, k) => x || k === 0).join("/");
export const documentDir = async () => "/sim/Documents";
export const appCacheDir = async () => "/sim/cache";
export const openPath = async (p) => { (window.__openedPaths ||= []).push(String(p)); };
export const invoke = async (c, a) => { (window.__invoked ||= []).push([c, a]); return window.__invokeSim ? window.__invokeSim(c, a) : undefined; };
export const exists = async (p) => FS.has(p) || [...FS.keys()].some((k) => k.startsWith(p + "/")) || (window.__dirs ||= new Set()).has(p);
export const mkdir = async (p) => { (window.__dirs ||= new Set()).add(p); };
export const readDir = async (dir) => [...FS.keys()].filter((k) => k.startsWith(dir + "/") && !k.slice(dir.length + 1).includes("/")).map((k) => ({ name: k.slice(dir.length + 1), isFile: true, isDirectory: false }));
export const remove = async (p) => { FS.delete(p); };
export const rename = async (a, b) => { const v = FS.get(a); if (!v) throw new Error("introuvable"); FS.delete(a); FS.set(b, v); };
export const stat = async (p) => { const v = FS.get(p); if (!v) throw new Error("introuvable"); return { size: v.text.length, mtime: v.mtime, isFile: true }; };`;
const stubTauri = {
  name: "stub-tauri",
  setup(b) {
    b.onResolve({ filter: /^@tauri-apps\// }, (a) => ({ path: a.path, namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: SIM_APP ? SIM_STUB : "export default {}; export const fetch = () => { throw new Error('Tauri indisponible'); }; export const openUrl = async () => {};", loader: "js" }));
  },
};
const r = await build({
  entryPoints: ["src/ui/main.tsx"],
  bundle: true,
  write: false,
  outdir: "out",
  format: "iife",
  jsx: "automatic",
  target: "es2022",
  minify: !process.env.NO_MINIFY,
  legalComments: "none",
  plugins: [stubTauri],
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.VITE_COINGECKO_API_KEY": '""',
    // version = date et heure de fabrication (heure de Paris), ex. 2026-11-23T23:40
    "import.meta.env.VITE_ORBIT_BUILD": JSON.stringify(new Date().toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16).replace(" ", "T")),
    // numéro de version : package.json (V1.0, V1.1…), montré avec la date
    "import.meta.env.VITE_ORBIT_VERSION": JSON.stringify(JSON.parse(readFileSync("package.json", "utf8")).version),
    "import.meta.env.VITE_ORBIT_NOTES": JSON.stringify(releaseNotes(JSON.parse(readFileSync("package.json", "utf8")).version)),
    "import.meta.env.VITE_DEMO": JSON.stringify(process.env.DEMO ? "1" : ""),
  },
  logLevel: "warning",
});
const js = r.outputFiles.find((f) => f.path.endsWith(".js")).text.replace(/<\/script/gi, "<\\/script");
const css = r.outputFiles.find((f) => f.path.endsWith(".css")).text;
const icon = readFileSync("src-tauri/icons/32x32.png").toString("base64");
const html = `<!doctype html>
<html lang="fr" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbit</title>
<link rel="icon" href="data:image/png;base64,${icon}">
<style>${css}</style>
</head>
<body>
<div id="root"><p style="font-family:system-ui;padding:40px;color:#8d98ad">Chargement de Orbit…</p></div>
${SIM_APP ? "<script>window.__TAURI_INTERNALS__ = {};</script>\n" : ""}<script>${js}</script>
</body>
</html>`;
mkdirSync("dist-single", { recursive: true });
const name = process.env.DEMO ? "Orbit-demo.html" : SIM_APP ? "Orbit-app-sim.html" : "Orbit.html";
writeFileSync(`dist-single/${name}`, html);
console.log(`dist-single/${name} (${(html.length / 1024).toFixed(0)} Ko)`);
