// Liens utiles : pendant la rotation, aucune planète (corps + nom) n'en chevauche une autre,
// et rien ne sort du cadre — à plusieurs tailles d'écran et à plusieurs instants.
import { chromium } from "playwright";
const errs = []; let worst = 0, clipped = 0, samples = 0;
for (const [w, h] of [[1600, 930], [1920, 1080], [1280, 800], [1366, 768]]) {
  const b = await chromium.launch(); const page = await b.newPage({ locale: "fr-FR", viewport: { width: w, height: h } });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/^https:\/\//, (r) => r.fulfill({ status: 503, body: "" }));
  await page.goto(new URL("../../", import.meta.url).href + "dist-single/Orbit.html?demo#/liens"); await page.waitForTimeout(1500);
  await page.mouse.move(2, h - 2);
  for (let t = 0; t < 8; t++) {
    const r = await page.evaluate(() => {
      const scene = document.querySelector(".orbit-scene").getBoundingClientRect();
      const boxes = [...document.querySelectorAll(".planet")].map((p) => {
        const a = p.querySelector(".planet-body").getBoundingClientRect(), t = p.querySelector(".planet-text").getBoundingClientRect();
        return { l: Math.min(a.left, t.left), r: Math.max(a.right, t.right), t: a.top, b: t.bottom, body: a, text: t };
      });
      let worst = 0, out = 0;
      const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      for (let i = 0; i < boxes.length; i++) for (let j = 0; j < boxes.length; j++) if (i !== j) {
        // texte de l'un sur le corps ou le texte de l'autre, corps sur corps
        worst = Math.max(worst, inter(boxes[i].text, boxes[j].body) / (boxes[i].text.width * boxes[i].text.height), inter(boxes[i].text, boxes[j].text) / (boxes[i].text.width * boxes[i].text.height), inter(boxes[i].body, boxes[j].body) / (boxes[i].body.width * boxes[i].body.height));
      }
      for (const x of boxes) if (x.b > scene.bottom + 1 || x.l < scene.left - 1 || x.r > scene.right + 1 || x.t < scene.top - 1) out++;
      return { worst, out };
    });
    worst = Math.max(worst, r.worst); clipped += r.out; samples++;
    if (t === 3) await page.screenshot({ path: `/tmp/claude-0/liens-${w}.png` });
    await page.waitForTimeout(2500);
  }
  await b.close();
}
console.log(`${samples} instants · plus fort chevauchement : ${(worst * 100).toFixed(1)} % · éléments hors cadre : ${clipped}`);
if (worst > 0.03 || clipped) { console.error("ÉCHEC"); process.exitCode = 1; }
console.log(errs.length ? errs : "aucune erreur JS");
