import { useId } from "react";
import { tr } from "./i18n";
/**
 * IDENTITÉ « ORBIT »
 * Logo : une planète (dégradé violet → cyan) et son orbite avec un satellite —
 * tous tes wallets, sur toutes les blockchains, qui gravitent autour d'une seule vue.
 * Fond : constellation de nœuds reliés (réseau de blockchains), grandes orbites
 * et halos, très discrets pour ne jamais gêner la lecture.
 */
export const APP_NAME = "Orbit";

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs>
<radialGradient id="obg" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#2a1458"/><stop offset="0.55" stop-color="#120a2e"/><stop offset="1" stop-color="#05040f"/></radialGradient>
<linearGradient id="odisk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff8a3d"/><stop offset="0.35" stop-color="#ff3d9a"/><stop offset="0.7" stop-color="#8a5cff"/><stop offset="1" stop-color="#3fd6ff"/></linearGradient>
<filter id="oglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>
<rect width="64" height="64" rx="15" fill="url(#obg)"/>
<circle cx="12" cy="50" r="0.7" fill="#fff" opacity="0.7"/><circle cx="52" cy="12" r="0.6" fill="#fff" opacity="0.6"/><circle cx="46" cy="54" r="0.5" fill="#fff" opacity="0.5"/>
<g transform="rotate(-20 32 33)">
<ellipse cx="32" cy="33" rx="24" ry="7.5" fill="none" stroke="url(#odisk)" stroke-width="5" opacity="0.55" filter="url(#oglow)"/>
<path d="M8 33a24 7.5 0 0 1 48 0" fill="none" stroke="url(#odisk)" stroke-width="2.6" opacity="0.7"/>
</g>
<path d="M21.5 30a10.5 10.5 0 0 1 21 0" fill="none" stroke="#ffd2a8" stroke-width="1.6" opacity="0.85" filter="url(#oglow)"/>
<circle cx="32" cy="33" r="10" fill="#020107"/>
<circle cx="32" cy="33" r="10.6" fill="none" stroke="#ffe3c4" stroke-width="0.9" opacity="0.9"/>
<g transform="rotate(-20 32 33)">
<path d="M56 33a24 7.5 0 0 1 -48 0" fill="none" stroke="url(#odisk)" stroke-width="2.8"/>
</g>
<path d="M51 13.5l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#fff"/>
</svg>`;

export const LOGO_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`;

export function Logo({ size = 30 }: { size?: number }) {
  return <img src={LOGO_DATA_URI} width={size} height={size} alt="" aria-hidden="true" style={{ display: "block", borderRadius: size * 0.25, flex: "none" }} />;
}

/**
 * Lettrage « Orbit » en calligraphie, traversé par une ÉTOILE FILANTE : la traînée part du
 * bas à gauche, souligne le mot et file vers une étoile brillante en haut à droite.
 * Écriture manuscrite système (Segoe Script sous Windows, repli sur les cursives
 * disponibles) ; dégradé aux couleurs du logo, contour sombre, léger relief.
 */
export function Wordmark({ height = 30 }: { height?: number }) {
  const u = useId().replace(/:/g, "");
  const W = 236, H = 96;
  const font = "\"Segoe Script\", \"Brush Script MT\", \"Lucida Handwriting\", \"Ink Free\", \"Dancing Script\", cursive";
  const word = (props: Record<string, unknown>) => (
    <text x="14" y="62" fontFamily={font} fontWeight={700} fontStyle="italic" fontSize="52" letterSpacing="0.5" {...props}>{tr("Orbit")}</text>
  );
  const TAIL = "M4 82 C 70 92, 150 78, 214 20";
  return (
    <svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`} aria-label={tr("Orbit")} role="img" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={`gf${u}`} x1="0" y1="18" x2="0" y2="70" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff0dc" />
          <stop offset="0.3" stopColor="#ffb066" />
          <stop offset="0.62" stopColor="#ff4da0" />
          <stop offset="1" stopColor="#8a5cff" />
        </linearGradient>
        <linearGradient id={`gt${u}`} x1="4" y1="82" x2="214" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8a5cff" stopOpacity="0" />
          <stop offset="0.45" stopColor="#ff4da0" stopOpacity="0.75" />
          <stop offset="0.85" stopColor="#ffd2a8" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <radialGradient id={`gg${u}`}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#ffe9c9" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* traînée de l'étoile filante : large et diffuse, puis fine et vive */}
      <path d={TAIL} fill="none" stroke={`url(#gt${u})`} strokeWidth="9" strokeLinecap="round" opacity="0.28" />
      <path d={TAIL} fill="none" stroke={`url(#gt${u})`} strokeWidth="4.5" strokeLinecap="round" opacity="0.6" />
      <path d={TAIL} fill="none" stroke={`url(#gt${u})`} strokeWidth="1.8" strokeLinecap="round" />
      {/* le mot : relief, contour, remplissage, reflet */}
      <g transform="translate(3 3)">{word({ fill: "#2a1458" })}</g>
      {word({ fill: "none", stroke: "#0b0618", strokeWidth: 4.5, strokeLinejoin: "round" })}
      {word({ fill: `url(#gf${u})` })}
      {word({ fill: "none", stroke: "#fff", strokeWidth: 0.7, opacity: 0.5 })}
      {/* tête de l'étoile filante */}
      <circle cx="214" cy="20" r="17" fill={`url(#gg${u})`} />
      <path d="M214 3 l3.2 13.8 13.8 3.2 -13.8 3.2 -3.2 13.8 -3.2 -13.8 -13.8 -3.2 13.8 -3.2z" fill="#fff" />
      {/* poussières d'étoile le long de la traînée */}
      <path d="M176 44l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#ffe9c9" />
      <path d="M132 70l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#ffd2f0" opacity="0.9" />
      <circle cx="96" cy="84" r="1.3" fill="#fff" opacity="0.8" />
      <circle cx="198" cy="34" r="1.2" fill="#fff" />
    </svg>
  );
}

/** Constellation déterministe (mêmes positions à chaque affichage). */
function constellation(): string {
  const rnd = rng(7);
  const pts = Array.from({ length: 46 }, () => [rnd() * 1600, rnd() * 1000, 0.6 + rnd() * 1.8] as const);
  let lines = "";
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const [x1, y1] = pts[i]!, [x2, y2] = pts[j]!;
      const d = Math.hypot(x1 - x2, y1 - y2);
      if (d < 170) lines += `<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${x2.toFixed(0)}" y2="${y2.toFixed(0)}" stroke-opacity="${(0.35 * (1 - d / 170)).toFixed(2)}"/>`;
    }
  }
  const dots = pts.map(([x, y, r]) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}"/>`).join("");
  return `<g stroke="#8fa3ff" stroke-width="0.8">${lines}</g><g fill="#c7d0ff" opacity="0.7">${dots}</g>`;
}

/** Générateur pseudo-aléatoire déterministe (même ciel à chaque affichage). */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** Champ d'étoiles : beaucoup de petites, quelques brillantes avec reflets en croix. */
function stars(): string {
  const r = rng(42);
  let out = "";
  for (let i = 0; i < 260; i++) {
    const x = r() * 1600, y = r() * 1000, s = r() < 0.9 ? 0.3 + r() * 0.7 : 0.9 + r() * 0.9;
    out += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(2)}" fill="${r() < 0.15 ? "#ffd9b8" : r() < 0.3 ? "#bfe9ff" : "#ffffff"}" opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`;
  }
  for (const [x, y, k] of [[260, 140, 1], [1520, 420, 0.8], [880, 70, 0.7], [1090, 930, 0.9], [60, 380, 0.7]] as const) {
    out += `<g opacity="0.75"><circle cx="${x}" cy="${y}" r="${1.6 * k}" fill="#fff"/><path d="M${x - 9 * k} ${y}h${18 * k}M${x} ${y - 9 * k}v${18 * k}" stroke="#fff" stroke-width="0.6" stroke-opacity="0.6"/></g>`;
  }
  return out;
}

/** Supernova : cœur éblouissant, rayons, onde de choc. */
function supernova(x: number, y: number): string {
  const r = rng(9);
  let rays = "";
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + r() * 0.3, len = 30 + r() * 80;
    rays += `<line x1="${x}" y1="${y}" x2="${(x + Math.cos(a) * len).toFixed(0)}" y2="${(y + Math.sin(a) * len).toFixed(0)}" stroke="#ffd7a1" stroke-width="${(1 + r() * 2).toFixed(1)}" stroke-opacity="${(0.06 + r() * 0.12).toFixed(2)}"/>`;
  }
  return `<g>
<circle cx="${x}" cy="${y}" r="230" fill="url(#snGlow)"/>
<g filter="url(#soft)">${rays}</g>
<circle cx="${x}" cy="${y}" r="125" fill="none" stroke="#ff9d5c" stroke-opacity="0.1" stroke-width="10" filter="url(#soft)"/>
<circle cx="${x}" cy="${y}" r="16" fill="url(#snCore)"/>
</g>`;
}

/** Trou noir : disque d'accrétion incandescent, anneau de photons, arc de lentille. */
function blackHole(x: number, y: number, k: number): string {
  return `<g>
<circle cx="${x}" cy="${y}" r="${150 * k}" fill="url(#bhHalo)"/>
<g transform="rotate(-14 ${x} ${y})">
<ellipse cx="${x}" cy="${y}" rx="${130 * k}" ry="${30 * k}" fill="none" stroke="url(#bhDisk)" stroke-width="${16 * k}" opacity="0.35" filter="url(#soft)"/>
<path d="M${x - 130 * k} ${y}a${130 * k} ${30 * k} 0 0 1 ${260 * k} 0" fill="none" stroke="url(#bhDisk)" stroke-width="${5 * k}" opacity="0.6"/>
</g>
<path d="M${x - 58 * k} ${y - 6 * k}a${58 * k} ${58 * k} 0 0 1 ${116 * k} 0" fill="none" stroke="#ffcf9e" stroke-width="${3 * k}" opacity="0.45" filter="url(#soft)"/>
<circle cx="${x}" cy="${y}" r="${52 * k}" fill="#010005"/>
<circle cx="${x}" cy="${y}" r="${54 * k}" fill="none" stroke="#ffe0bd" stroke-width="${1.6 * k}" opacity="0.7"/>
<g transform="rotate(-14 ${x} ${y})">
<path d="M${x + 130 * k} ${y}a${130 * k} ${30 * k} 0 0 1 ${-260 * k} 0" fill="none" stroke="url(#bhDisk)" stroke-width="${6 * k}" opacity="0.85"/>
</g>
</g>`;
}

/** Quelques planètes discrètes (couleurs originales, sans logo de marque). */
function planets(): string {
  const P = [
    { x: 1480, y: 880, r: 34, c1: "#8ff0ff", c2: "#1f6f8f", ring: true },
    { x: 690, y: 975, r: 16, c1: "#c7b6ff", c2: "#3b2c8f" },
    { x: 1050, y: 30, r: 11, c1: "#ffb3d6", c2: "#8f2f5d" },
  ];
  return P.map((p, i) => `<radialGradient id="pl${i}" cx="0.32" cy="0.28" r="0.9"><stop offset="0" stop-color="${p.c1}"/><stop offset="1" stop-color="${p.c2}"/></radialGradient>
<g opacity="0.6">${p.ring ? `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.r * 1.9}" ry="${p.r * 0.5}" transform="rotate(-18 ${p.x} ${p.y})" fill="none" stroke="${p.c1}" stroke-opacity="0.35" stroke-width="2"/>` : ""}<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="url(#pl${i})"/></g>`).join("");
}

/**
 * Fond d'écran spatial. Version claire : le MÊME décor (nébuleuses, supernova, trou noir,
 * planètes, constellations), aux couleurs d'un ciel d'aube : nébuleuses plus soutenues,
 * étoiles et constellations en encre violette (le blanc serait invisible sur fond clair).
 */
function wallpaperSvg(light: boolean): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<radialGradient id="neb1" cx="0.18" cy="0.12" r="0.5"><stop offset="0" stop-color="#7a4dff" stop-opacity="0.42"/><stop offset="1" stop-color="#7a4dff" stop-opacity="0"/></radialGradient>
<radialGradient id="neb2" cx="0.4" cy="0.05" r="0.35"><stop offset="0" stop-color="#ff3d9a" stop-opacity="0.2"/><stop offset="1" stop-color="#ff3d9a" stop-opacity="0"/></radialGradient>
<radialGradient id="neb3" cx="0.95" cy="0.95" r="0.55"><stop offset="0" stop-color="#14b8c9" stop-opacity="0.3"/><stop offset="1" stop-color="#14b8c9" stop-opacity="0"/></radialGradient>
<radialGradient id="neb4" cx="0.05" cy="0.85" r="0.45"><stop offset="0" stop-color="#ff7a3d" stop-opacity="0.14"/><stop offset="1" stop-color="#ff7a3d" stop-opacity="0"/></radialGradient>
<radialGradient id="snGlow"><stop offset="0" stop-color="#fff4e0" stop-opacity="0.55"/><stop offset="0.12" stop-color="#ffc47a" stop-opacity="0.35"/><stop offset="0.45" stop-color="#ff5fa8" stop-opacity="0.12"/><stop offset="1" stop-color="#ff5fa8" stop-opacity="0"/></radialGradient>
<radialGradient id="snCore"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#fff1d6"/><stop offset="1" stop-color="#ffb86b" stop-opacity="0"/></radialGradient>
<radialGradient id="bhHalo"><stop offset="0.3" stop-color="#ff7a3d" stop-opacity="0.18"/><stop offset="1" stop-color="#ff3d9a" stop-opacity="0"/></radialGradient>
<linearGradient id="bhDisk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff8a3d"/><stop offset="0.4" stop-color="#ffd2a1"/><stop offset="0.7" stop-color="#ff3d9a"/><stop offset="1" stop-color="#8a5cff"/></linearGradient>
<radialGradient id="gal" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#e8e2ff" stop-opacity="0.5"/><stop offset="0.3" stop-color="#a99bff" stop-opacity="0.18"/><stop offset="1" stop-color="#a99bff" stop-opacity="0"/></radialGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0022 0.004" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.35  0 0 0 0 1  0 0 0 0.9 -0.42"/></filter>
<radialGradient id="cloudMask" cx="0.25" cy="0.2" r="0.7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
<mask id="cm"><rect width="1600" height="1000" fill="url(#cloudMask)"/></mask>
</defs>
<rect width="1600" height="1000" fill="url(#neb1)"/><rect width="1600" height="1000" fill="url(#neb2)"/><rect width="1600" height="1000" fill="url(#neb3)"/><rect width="1600" height="1000" fill="url(#neb4)"/>
<rect width="1600" height="1000" filter="url(#cloud)" mask="url(#cm)" opacity="0.55"/>
<ellipse cx="1240" cy="600" rx="90" ry="26" transform="rotate(-28 1240 600)" fill="url(#gal)"/>
${stars()}
<g opacity="0.35">${constellation()}</g>
${supernova(1470, 110)}
${blackHole(330, 905, 0.8)}
${planets()}
</svg>`;
  if (!light) return svg;
  return svg
    // nébuleuses : plus présentes sur fond clair
    .replace(/stop-color="(#[0-9a-f]{6})" stop-opacity="(0\.\d+)"\/><stop offset="1" stop-color="\1" stop-opacity="0"/g, (_m, c: string, o: string) => `stop-color="${c}" stop-opacity="${Math.min(0.75, Number(o) * 1.8).toFixed(2)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"`)
    // étoiles : encre violette au lieu du blanc
    .replace(/fill="#ffffff" opacity="/g, 'fill="#4b3f8f" opacity="0.5" data-o="')
    .replace(/fill="#ffd9b8" opacity="/g, 'fill="#b0602a" opacity="0.45" data-o="')
    .replace(/fill="#bfe9ff" opacity="/g, 'fill="#2a6f9a" opacity="0.45" data-o="')
    .replace(/fill="#fff"\/><path d="M/g, 'fill="#4b3f8f"/><path d="M')
    .replace(/stroke="#fff" stroke-width="0\.6"/g, 'stroke="#4b3f8f" stroke-width="0.6"')
    // constellations
    .replace('stroke="#8fa3ff" stroke-width="0.8"', 'stroke="#5b4fc9" stroke-width="0.8"')
    .replace('fill="#c7d0ff" opacity="0.7"', 'fill="#5b4fc9" opacity="0.6"')
    // supernova : cœur chaud (le blanc disparaîtrait), rayons plus visibles
    .replace('<stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#fff1d6"/>', '<stop offset="0" stop-color="#fff7e8"/><stop offset="0.5" stop-color="#ffb347"/>')
    .replace(/stroke="#ffd7a1" stroke-width/g, 'stroke="#ff9d5c" stroke-width')
    // petites planètes : plus nettes
    .replace(/<g opacity="0\.6">/g, '<g opacity="0.9">')
    // galaxie
    .replace('stop-color="#e8e2ff" stop-opacity="0.5"', 'stop-color="#7a6bff" stop-opacity="0.45"');
}
export const WALLPAPER_SVG = wallpaperSvg(false);
export const WALLPAPER_LIGHT_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(wallpaperSvg(true))}`;
export const WALLPAPER_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(WALLPAPER_SVG)}`;
