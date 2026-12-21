// Exécuté dans le dossier éphémère du runner, jamais sur une version officielle.
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
const platforms = {
  Android: "Installe l'APK sur un téléphone Android ARM64. Cette APK de test a sa propre signature temporaire. Une autre compilation pourra demander de désinstaller uniquement Orbit Essai.",
  Windows: "Choisis le programme d'installation .exe ou le paquet .msi. Tu peux aussi ouvrir le fichier HTML de démonstration sans installation.",
  Linux: "Utilise l'AppImage ou le paquet .deb pour Linux x86-64.",
  macOS: "Ouvre le .dmg universel pour Mac Intel ou Apple Silicon. Cette version de test n'est pas notariée par Apple."
};
const platform = process.argv[2];
if (!Object.hasOwn(platforms, platform) || process.env.GITHUB_REF !== "refs/heads/codex/orbit-fiabilite") throw Error("Plateforme ou branche incorrecte");
const {version} = JSON.parse(readFileSync("package.json","utf8"));
const configFile = "src-tauri/tauri.conf.json";
const c = JSON.parse(readFileSync(configFile, "utf8"));
if (c.version !== version) throw Error("Versions différentes dans Tauri et package.json");
const sections = readFileSync("CHANGELOG.md","utf8").replace(/\r/g,"").split(/(?=^## V\d)/m);
const notes = sections.filter(t => t.startsWith("## V" + version + " "));
if (notes.length !== 1 || !notes[0].includes("\n- ")) throw Error("Note de version manquante ou ambiguë");
const message = [
  "# Orbit Essai · " + platform,
  notes[0].trim(),
  "### Installation de la version de test",
  platforms[platform],
  "L'application s'appelle **Orbit Essai**. Garde ta version habituelle d'Orbit et utilise des données fictives pour tes essais."
].join("\n\n") + "\n";
mkdirSync("livraison",{ recursive: true });
writeFileSync("livraison/NOTES-DE-VERSION.md", message);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message);
c.identifier = "app.portfoliox.desktop.essai";
c.productName = "Orbit Essai";
c.app.windows[0].title = "Orbit Essai";
if (platform !== "Android") c.mainBinaryName = "orbit-essai";
writeFileSync(configFile, JSON.stringify(c, null, 2));
