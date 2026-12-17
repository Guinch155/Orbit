// Génère les icônes de l'application (PNG + ICO multi-résolution).
// Nécessite : npm i -D sharp
// OBSOLÈTE depuis V1.26 : il redessine l'ancien logo. Les icônes actuelles sont faites à part :
// icon-desktop.svg (Windows / Linux, planète sans fond qui remplit l'icône), icon.png (Android), icon.icns (Mac).
console.error("make-icons.mjs est obsolète : il écraserait les icônes actuelles."); process.exit(1);
import sharp from "sharp";
import { writeFileSync } from "node:fs";
// Logo Orbit (même dessin que src/ui/brand.tsx, agrandi)
const svg = (await import("node:fs")).readFileSync(new URL("./orbit-logo.svg", import.meta.url), "utf8");
const out = "src-tauri/icons/";
const png = (s) => sharp(Buffer.from(svg)).resize(s, s).png().toBuffer();
writeFileSync(out + "icon.svg", svg);
writeFileSync(out + "32x32.png", await png(32));
writeFileSync(out + "128x128.png", await png(128));
writeFileSync(out + "128x128@2x.png", await png(256));
writeFileSync(out + "icon.png", await png(512));
// ICO : en-tête + répertoire + images PNG embarquées (supporté depuis Vista)
// 256 en premier : Tauri prend la première image comme icône de fenêtre et de barre des tâches (sinon 16 px étirés)
const sizes = [256, 128, 64, 48, 32, 24, 16];
const imgs = await Promise.all(sizes.map(png));
const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dir = Buffer.concat(sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(s === 256 ? 0 : s, 0); e.writeUInt8(s === 256 ? 0 : s, 1);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(imgs[i].length, 8); e.writeUInt32LE(offset, 12);
  offset += imgs[i].length;
  return e;
}));
writeFileSync(out + "icon.ico", Buffer.concat([header, dir, ...imgs]));
console.log("icônes générées");
