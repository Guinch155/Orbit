import { useEffect, useId, useState } from "react";
import { tr } from "./i18n";
/**
 * IDENTITÉ « ORBIT »
 * Logo : une planète sombre qui se fond dans la nuit, cerclée d'un anneau néon (cyan → violet →
 * rose → or) dont la lumière se reflète sur elle — tous tes wallets gravitent autour d'une seule vue.
 * Fond : constellation de nœuds reliés (réseau de blockchains), grandes orbites
 * et halos, très discrets pour ne jamais gêner la lecture.
 */
export const APP_NAME = "Orbit";

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" ><defs>  <linearGradient id="ring" x1="60" y1="350" x2="455" y2="175" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5ff7ff"/><stop offset="0.22" stop-color="#62c8ff"/><stop offset="0.38" stop-color="#7b7cff"/><stop offset="0.55" stop-color="#d35cff"/><stop offset="0.7" stop-color="#ff6fc4"/><stop offset="0.85" stop-color="#ff9f7a"/><stop offset="1" stop-color="#ffe27a"/></linearGradient>  <radialGradient id="body" cx="0.74" cy="0.26" r="0.9">    <stop offset="0" stop-color="#2b2a1e"/><stop offset=".32" stop-color="#0c0c09"/><stop offset=".58" stop-color="#020202"/><stop offset="1" stop-color="#000"/>  </radialGradient>  <radialGradient id="rim" cx="0.80" cy="0.18" r="0.55"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".10"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient>  <clipPath id="planet"><circle cx="256" cy="262" r="150"/></clipPath>  <filter id="glow" x="-20%" y="-60%" width="140%" height="220%">    <feGaussianBlur stdDeviation="6" result="b1"/><feGaussianBlur in="SourceGraphic" stdDeviation="2" result="b2"/>    <feMerge><feMergeNode in="b1"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>  </filter>  <filter id="refl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="34"/></filter></defs><rect  rx="112" fill="#000"/><path d="M 444.7 181.9 A 205 64 -23 0 0 67.3 342.1" fill="none" stroke="url(#ring)" stroke-width="21" stroke-linecap="round" filter="url(#glow)"/><circle cx="256" cy="262" r="150" fill="url(#body)"/><g clip-path="url(#planet)">  <circle cx="256" cy="262" r="150" fill="url(#rim)"/>  <!-- reflet du néon sur la planète : l'anneau lui-même, très flouté -->  <path d="M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9" fill="none" stroke="url(#ring)" stroke-width="80" filter="url(#refl)" opacity=".6"/></g><path d="M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9" fill="none" stroke="url(#ring)" stroke-width="21" stroke-linecap="round" filter="url(#glow)"/></svg>`;

export const LOGO_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`;

export function Logo({ size = 30 }: { size?: number }) {
  return <img src={LOGO_DATA_URI} width={size} height={size} alt="" aria-hidden="true" style={{ display: "block", borderRadius: size * 0.25, flex: "none" }} />;
}

/** Le mot « Orbit », écrit d'un seul trait par l'étoile filante (tracé à la main), puis sa traînée. */
const WORD = "M 14 64 C 20 40, 46 14, 70 16 C 92 18, 96 46, 84 68 C 72 90, 40 96, 30 80 C 22 66, 34 40, 58 30 C 70 26, 80 28, 84 34 C 88 42, 94 52, 100 60 "
  + "C 103 55, 107 51, 111 52 C 115 53, 113 58, 109 58 C 107 58, 111 53, 117 53 C 122 54, 121 64, 119 74 C 118 80, 117 85, 118 88 C 120 80, 126 72, 134 70 "
  + "C 140 56, 152 22, 150 12 C 148 4, 138 10, 138 30 C 138 54, 138 76, 140 88 C 142 74, 158 62, 163 72 C 168 84, 154 92, 146 88 C 154 86, 164 72, 174 66 "
  + "C 176 64, 178 60, 180 58 C 178 70, 176 82, 182 88 C 188 90, 194 80, 198 70 "
  + "C 202 56, 206 30, 208 18 C 204 46, 202 76, 208 88 C 214 94, 228 84, 240 66 C 256 42, 282 26, 318 10";
const RING_FRONT = "M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9";
const RING_BACK = "M 444.7 181.9 A 205 64 -23 0 0 67.3 342.1";
/** l'étoile n'écrit le mot qu'une fois par lancement (pas à chaque ouverture du menu) */
let written = false;

/**
 * Logo « Orbit » : la planète sombre à l'anneau néon (qui se fond dans le noir, reflet de l'anneau
 * sur la planète), et le mot écrit en calligraphie fine par une étoile filante dont la traînée
 * repart vers le haut. À l'ouverture de l'appli, l'étoile trace le mot (1,6 s), une seule fois ;
 * rien ne bouge si le système demande de réduire les animations.
 */
export function Wordmark({ height = 30 }: { height?: number }) {
  const u = useId().replace(/:/g, "");
  const W = 480, H = 112;
  // décidé une fois pour ce logo, et noté « écrit » seulement une fois affiché (React peut dessiner deux fois)
  const [animate] = useState(() => !written && typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => { written = true; }, []);
  const D = "1.6s";
  return (
    <svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`} aria-label={tr("Orbit")} role="img" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={`r${u}`} x1="60" y1="350" x2="455" y2="175" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5ff7ff" /><stop offset=".22" stopColor="#62c8ff" /><stop offset=".38" stopColor="#7b7cff" /><stop offset=".55" stopColor="#d35cff" />
          <stop offset=".7" stopColor="#ff6fc4" /><stop offset=".85" stopColor="#ff9f7a" /><stop offset="1" stopColor="#ffe27a" />
        </linearGradient>
        <radialGradient id={`b${u}`} cx="0.74" cy="0.26" r="0.9">
          <stop offset="0" stopColor="#2b2a1e" /><stop offset=".32" stopColor="#0c0c09" /><stop offset=".58" stopColor="#020202" /><stop offset="1" stopColor="#000" />
        </radialGradient>
        <clipPath id={`c${u}`}><circle cx="256" cy="262" r="150" /></clipPath>
        <filter id={`g${u}`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="6" result="a" /><feGaussianBlur in="SourceGraphic" stdDeviation="2" result="b" /><feMerge><feMergeNode in="a" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id={`f${u}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="34" /></filter>
        <linearGradient id={`w${u}`} x1="20" y1="90" x2="318" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7fe9ff" /><stop offset=".35" stopColor="#d79bff" /><stop offset=".65" stopColor="#ff8fd0" /><stop offset=".9" stopColor="#ffe0b0" /><stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <filter id={`s${u}`} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="1.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {/* la planète (512 → 112) */}
      <g transform="translate(-4 -6) scale(0.235)">
        <path d={RING_BACK} fill="none" stroke={`url(#r${u})`} strokeWidth="21" strokeLinecap="round" filter={`url(#g${u})`} />
        <circle cx="256" cy="262" r="150" fill={`url(#b${u})`} />
        <g clipPath={`url(#c${u})`}><path d={RING_FRONT} fill="none" stroke={`url(#r${u})`} strokeWidth="80" filter={`url(#f${u})`} opacity=".6" /></g>
        <path d={RING_FRONT} fill="none" stroke={`url(#r${u})`} strokeWidth="21" strokeLinecap="round" filter={`url(#g${u})`} />
      </g>
      {/* le mot, écrit par l'étoile filante — calligraphie à la plume pointue : le même trait fin, répété
          avec un léger décalage horizontal, donne des pleins épais (descentes) et des déliés fins (liaisons) */}
      <defs>
        <path id={`p${u}`} d={WORD} pathLength={1} fill="none" stroke={`url(#w${u})`} strokeWidth="0.7" strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={animate ? "1 1" : undefined} strokeDashoffset={animate ? 1 : undefined}>
          {animate && <animate attributeName="stroke-dashoffset" from="1" to="0" dur={D} fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.25 1" />}
        </path>
      </defs>
      <g transform="translate(122 0) skewX(-18) translate(24 0)" filter={`url(#s${u})`}>
        {Array.from({ length: 14 }, (_, i) => i * 0.34).map((dx) => <use key={dx} href={`#p${u}`} x={dx} />)}
        <path d="M 186 44 C 202 40, 222 37, 238 40" fill="none" stroke={`url(#w${u})`} strokeWidth="0.9" strokeLinecap="round" opacity={animate ? 0 : 1}>
          {animate && <animate attributeName="opacity" from="0" to="1" begin="1.1s" dur="0.3s" fill="freeze" />}
        </path>
        <circle cx="185" cy="44" r="2.2" fill="#fff" opacity={animate ? 0 : 1}>
          {animate && <animate attributeName="opacity" from="0" to="1" begin="0.95s" dur="0.25s" fill="freeze" />}
        </circle>
        {/* tête de l'étoile : elle parcourt le mot, puis brille au bout de sa traînée */}
        <g transform={animate ? undefined : "translate(318 10)"}>
          {animate && <animateMotion dur={D} fill="freeze" path={WORD} calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.25 1" />}
          <circle r="9.5" fill="#fff" opacity=".2" />
          <path d="M0 -13.5 L2 -2 L13.5 0 L2 2 L0 13.5 L-2 2 L-13.5 0 L-2 -2 Z" fill="#fff" />
          <circle r="3.4" fill="#fff" />
        </g>
      </g>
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
