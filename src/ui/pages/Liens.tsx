import { useEffect, useRef, useState } from "react";
import { useApp, useData } from "../context";
import { openExternal } from "../open-external";
import { tr } from "../i18n";

/**
 * LIENS UTILES — annexe modifiable : un système de planètes. On ajoute un lien (il apparaît
 * dès qu'il est validé), on le supprime, on choisit la taille de sa planète, et on la déplace
 * en la saisissant à la souris (cliquer, glisser, lâcher sur la place voulue). Un clic simple
 * ouvre le site. Enregistré dans les réglages (et donc les sauvegardes).
 */
type Size = "" | "wide" | "tall" | "big";
interface Link { title: string; sub: string; url: string; size: Size; hue?: number }

const DEFAULTS: Link[] = [
  { title: "Keplr", sub: tr("Mon wallet Cosmos"), url: "https://wallet.keplr.app/", size: "big", hue: 0 },
  { title: "Mintscan", sub: tr("Explorateur Cosmos"), url: "https://www.mintscan.io/", size: "wide", hue: 1 },
  { title: "OKX", sub: tr("Mes soldes"), url: "https://my.okx.com/en-eu/balance/overview", size: "", hue: 2 },
  { title: "TradingView", sub: tr("Graphique ATOM/USD"), url: "https://www.tradingview.com/chart/5Oh5Jy91/?symbol=COINBASE%3AATOMUSD", size: "tall", hue: 3 },
  { title: tr("Forum Cosmos"), sub: tr("Gouvernance et discussions"), url: "https://forum.cosmos.network/", size: "", hue: 4 },
  { title: "DefiLlama", sub: tr("Données DeFi"), url: "https://defillama.com/", size: "wide", hue: 5 },
  { title: "Cosmos", sub: "cosmos.network", url: "https://cosmos.network/", size: "wide", hue: 6 },
  { title: "Bedrock", sub: tr("Silk Nodes"), url: "https://bedrock.silknodes.io/", size: "wide", hue: 7 },
];
/** Couleurs de planètes : [clair, milieu, sombre]. Une par lien, stable d'après son adresse. */
const HUES: [string, string, string][] = [
  ["#9fb6ff", "#5b6cff", "#241a6b"], ["#9ff3e4", "#22b8a0", "#0d4a44"], ["#f2f2f2", "#8a8f99", "#23262d"], ["#ffd3a1", "#ff7b39", "#6b2410"],
  ["#ffb3e0", "#d6409f", "#55103e"], ["#b9f0ff", "#3c9ad6", "#0e2f52"], ["#d7c7ff", "#7c5cff", "#1d1145"], ["#fff1a8", "#e0b52d", "#5a420a"],
  ["#ffb4a8", "#e5484d", "#5c1114"], ["#d9ffb0", "#6cc04a", "#1f4a12"], ["#ffe0c2", "#b9774a", "#3d2214"], ["#c8fff4", "#2fd3c6", "#0b4a52"],
];
/** Couleur propre à chaque planète : elle la garde quand on la déplace. */
const hueOf = (l: Link, i: number) => HUES[(l.hue ?? i) % HUES.length]!;
const SIZES: Size[] = ["", "wide", "tall", "big"];
const SIZE_LABEL: Record<Size, string> = { "": "Petite", wide: "Moyenne", tall: "Grande", big: "Géante" };
const SIZE_DOT: Record<Size, number> = { "": 10, wide: 14, tall: 18, big: 23 };

/** Place d'une planète : uniquement par transform (fluide, sans recalcul de mise en page). */
/** Planètes en orbite au plus ; les liens suivants vont dans la ceinture, sous le système. */
const MAX_PLANETS = 24;

function planetTransform(p: { x: number; y: number; scale: number }, dx = 0, dy = 0, scale = p.scale): string {
  return `translate3d(${(p.x + dx).toFixed(2)}px, ${(p.y + dy).toFixed(2)}px, 0) translate(-50%, calc(var(--d) / -2)) scale(${scale.toFixed(4)})`;
}
const zOf = (p: { depth: number }) => Math.round((p.depth + 1) * 100) + (p.depth > 0 ? 10 : 0);

function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try { const u = new URL(withScheme); return u.hostname.includes(".") ? u.toString() : null; } catch { return null; }
}

export function Liens() {
  const { app, toast } = useApp();
  const st = useData(() => app.settings());
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(""); const [url, setUrl] = useState(""); const [sub, setSub] = useState("");
  // ajout d'un lien : discret, en bas de page, replié tant qu'on ne le demande pas
  const [adding, setAdding] = useState(false);
  // glisser à la souris : planète saisie, décalage suivi, place visée
  const [drag, setDrag] = useState<{ from: number; dx: number; dy: number; target: number | null } | null>(null);
  const press = useRef<{ i: number; x: number; y: number; moved: boolean; id: number } | null>(null);
  const els = useRef<(HTMLElement | null)[]>([]);
  const tapOnly = useRef(false);
  /** taille (non agrandie) du nom + sous-titre de chaque planète, mesurée après affichage */
  const labelSize = useRef<{ w: number; h: number }[]>([]);
  // scène en 3D : planètes en orbite (vue inclinée) autour d'un soleil, rotation lente
  const scene = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(960);
  const [VH, setVH] = useState(900); // hauteur disponible sous l'en-tête : la scène occupe toute la page
  // angle de rotation : gardé hors de React ; l'animation déplace les planètes directement
  // (transform, calculé par la carte graphique) — aucun rendu de la page à chaque image
  const spinRef = useRef(0);
  const placeRef = useRef<(spin: number) => { x: number; y: number; depth: number; scale: number }[]>(() => []);
  const [hover, setHover] = useState(false);
  const [picked, setPicked] = useState<number | null>(null); // planète dont on choisit la taille
  useEffect(() => {
    const el = scene.current; if (!el) return;
    const measure = () => { setW(el.clientWidth || 960); setVH(Math.max(380, window.innerHeight - el.getBoundingClientRect().top - window.scrollY + (document.getElementById("main")?.scrollTop ?? 0) - 52)); }; // 52 : place pour « + Ajouter un lien » sous la scène
    const ro = new ResizeObserver(measure); ro.observe(el); measure();
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  useEffect(() => {
    labelSize.current = els.current.map((el) => {
      const t = el?.querySelector<HTMLElement>(".planet-text");
      return t ? { w: t.offsetWidth, h: t.offsetHeight } : { w: 0, h: 0 };
    }).map((x) => (x.w ? x : (undefined as unknown as { w: number; h: number })));
  });
  const still = hover || !!drag || editing || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (still) return;
    let raf = 0, last = performance.now();
    const depthShown: number[] = [];
    const tick = (t: number) => {
      // écart borné : un onglet remis au premier plan ne fait pas « sauter » les planètes
      spinRef.current += (Math.min(64, t - last) / 1000) * ((2 * Math.PI) / 150);
      last = t;
      const pl = placeRef.current(spinRef.current);
      els.current.forEach((el, k) => {
        const p = pl[k];
        if (!el || !p) return;
        el.style.transform = planetTransform(p);
        el.style.zIndex = String(zOf(p));
        // assombrissement selon la profondeur : mis à jour par paliers (moins de travail)
        const d = Math.round(((p.depth + 1) / 2) * 20) / 20;
        if (depthShown[k] !== d) { depthShown[k] = d; el.style.setProperty("--depth", String(d)); }
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still]);
  let links: Link[] = DEFAULTS;
  try { if (st.data?.useful_links) links = JSON.parse(st.data.useful_links) as Link[]; } catch { links = DEFAULTS; }
  // une couleur fixée pour chaque lien (les anciens liens gardent celle de leur place actuelle)
  const save = async (next: Link[]) => { next = next.map((l, k) => (l.hue === undefined ? { ...l, hue: links.indexOf(l) >= 0 ? links.indexOf(l) % HUES.length : k % HUES.length } : l)); await app.setSetting("useful_links", JSON.stringify(next)); st.reload(); };
  async function add() {
    const u = normalizeUrl(url);
    if (!u) { toast(tr("Adresse invalide : par exemple https://app.hydro.markets"), true); return; }
    const t = title.trim() || new URL(u).hostname.replace(/^www\./, "");
    const used = new Set(links.map((l, k) => (l.hue ?? k) % HUES.length));
    const hue = [...HUES.keys()].find((h) => !used.has(h)) ?? links.length % HUES.length;
    await save([...links, { title: t, sub: sub.trim() || new URL(u).hostname.replace(/^www\./, ""), url: u, size: "", hue }]);
    setTitle(""); setUrl(""); setSub(""); setAdding(false); toast(tr("« {0} » ajouté", t));
  }
  /** planète la plus proche du pointeur (hors celle qu'on déplace) */
  const nearest = (x: number, y: number, from: number): number | null => {
    let best: number | null = null, bestD = Infinity;
    els.current.forEach((el, k) => {
      if (!el || k === from) return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (d < bestD && d < Math.max(r.width, r.height) * 0.9) { bestD = d; best = k; }
    });
    return best;
  };
  const down = (i: number) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".size-pop")) return;
    press.current = { i, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    // au doigt, on ne déplace qu'en mode « Modifier » (sinon le doigt fait défiler la page) ;
    // hors de ce mode, un simple toucher ouvre le site
    if (e.pointerType === "touch" && !editing) { tapOnly.current = true; return; }
    tapOnly.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveP = (e: React.PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 6) return; // simple clic : pas un déplacement
    p.moved = true;
    if (tapOnly.current) return; // le doigt fait défiler la page : ni déplacement ni ouverture
    setDrag({ from: p.i, dx, dy, target: nearest(e.clientX, e.clientY, p.i) });
  };
  const up = (l: Link) => (e: React.PointerEvent<HTMLElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId) return;
    if (p.moved && tapOnly.current) return;
    if (p.moved) {
      const t = nearest(e.clientX, e.clientY, p.i);
      setDrag(null);
      if (t !== null) { const n2 = [...links]; [n2[p.i], n2[t]] = [n2[t]!, n2[p.i]!]; void save(n2); }
    } else if (!editing) void openExternal(l.url);
    else setPicked(picked === p.i ? null : p.i); // mode Modifier : un clic ouvre le choix de taille
  };
  // place de chaque planète : une à trois orbites (de l'intérieur vers l'extérieur), vue inclinée ;
  // profondeur = position sur l'ellipse (au fond : plus petite, plus sombre, derrière le soleil)
  // au-delà de MAX_PLANETS liens, les suivants forment une « ceinture » de pastilles sous le système
  // (la scène reste lisible) ; les planètes rapetissent un peu quand elles sont nombreuses
  const n = Math.min(links.length, MAX_PLANETS);
  const rings = n <= 4 ? 1 : n <= 9 ? 2 : n <= 16 ? 3 : 4;
  const crowd = n > 8 ? Math.max(0.6, Math.sqrt(8 / n)) : 1;
  const narrow = W < 600; // téléphone : orbite en hauteur (ellipse verticale), planètes plus petites
  // grand écran : les planètes grandissent avec la scène (jusqu'à ×1,7)
  // téléphone : la scène s'allonge avec le nombre de planètes (la page défile), jamais d'entassement
  const H = narrow ? Math.max(520, Math.min(VH, 760), 140 + n * 66) : VH;
  const kz = (narrow ? 0.6 * Math.min(1, W / 380) : Math.min(1.7, Math.max(H < 600 ? 0.72 : 1, Math.min(W / 1100, H / 640)))) * crowd;
  const k0 = kz;
  const RxOut = narrow ? Math.max(100, W / 2 - 52) : Math.max(130, W / 2 - 110 * kz);
  // marges : en haut la moitié d'une grande planète (au fond, réduite), en bas la moitié
  // d'une grande planète + son nom et son sous-titre (devant) — rien n'est rogné
  const maxD = Math.max(110, ...links.map((l) => ({ "": 110, wide: 132, tall: 156, big: 186 })[l.size] ?? 110));
  const topPad = maxD * 0.5 * kz * 0.8 + 12, bottomPad = (maxD * 0.5 + 96) * kz + 12;
  const tilt = narrow ? Math.min(2.4, Math.max(0.9, (H - topPad - bottomPad) / (2 * RxOut))) : Math.min(0.62, Math.max(0.1, (H - topPad - bottomPad) / (2 * RxOut)));
  const RxMin = Math.min(RxOut, Math.max(narrow ? RxOut * 0.5 : 170 * kz, RxOut * 0.42));
  const orbits = Array.from({ length: rings }, (_, r) => (rings === 1 ? RxOut * 0.8 : RxMin + ((RxOut - RxMin) * r) / (rings - 1)));
  // répartition : chaque orbite reçoit des planètes en proportion de sa longueur
  const per = orbits.map((R) => R / orbits.reduce((a, b) => a + b, 0));
  const counts = per.map((p) => Math.floor(p * n));
  for (let k = 0; counts.reduce((a, b) => a + b, 0) < n; k = (k + 1) % rings) counts[rings - 1 - k]! += 1;
  const cx = W / 2, cy = topPad + RxOut * tilt;
  // Aucune planète n'en cache une autre, aucun nom n'est rogné : chaque planète occupe une zone
  // (son corps + son nom dessous) ; deux zones qui se chevauchent s'écartent l'une de l'autre,
  // en douceur (le calcul ne dépend que des positions : le mouvement reste continu), et tout
  // reste dans le cadre de la scène.
  const BODY: Record<Size, number> = { "": 110, wide: 132, tall: 156, big: 186 };
  function separate(pl: { x: number; y: number; depth: number; scale: number }[]) {
    const zone = (k: number) => {
      const p = pl[k]!, d = BODY[links[k]?.size ?? ""] * p.scale;
      // taille réelle du nom et du sous-titre (mesurée), sinon estimation
      const m = labelSize.current[k];
      const label = ((m?.h ?? (links[k]?.size === "big" || links[k]?.size === "tall" ? 70 : 62)) + 10) * p.scale;
      const w = Math.max(d, (m?.w ?? d + 60) * p.scale);
      return { r: d / 2, label, R: Math.hypot(w, d + label) / 2 * 1 + 6 };
    };
    for (let it = 0; it < 40; it++) {
      for (let i = 0; i < pl.length; i++) for (let j = i + 1; j < pl.length; j++) {
        const a = pl[i]!, b = pl[j]!, za = zone(i), zb = zone(j);
        // centre de la zone : milieu entre le haut du corps et le bas du nom
        const ax = a.x, ay = a.y + za.label / 2, bx = b.x, by = b.y + zb.label / 2;
        let dx = bx - ax, dy = by - ay;
        const dist = Math.hypot(dx, dy) || 0.001;
        const over = za.R + zb.R - dist;
        if (over <= 0) continue;
        if (dist < 0.01) { dx = 1; dy = 0; }
        const ux = dx / dist, uy = dy / dist, m = over / 2;
        a.x -= ux * m; a.y -= uy * m; b.x += ux * m; b.y += uy * m;
      }
      for (let k = 0; k < pl.length; k++) {
        const p = pl[k]!, z = zone(k);
        const half = Math.max(z.r, ((BODY[links[k]?.size ?? ""] + 60) * p.scale) / 2);
        p.x = Math.min(W - half - 4, Math.max(half + 4, p.x));
        p.y = Math.min(H - z.r - z.label - 6, Math.max(z.r + 6, p.y));
      }
    }
  }
  const layout = (spin: number) => {
    const place: { x: number; y: number; depth: number; scale: number }[] = [];
    let idx = 0;
    orbits.forEach((Rx, r) => {
      for (let k = 0; k < counts[r]!; k++, idx++) {
        const a = (2 * Math.PI * k) / Math.max(1, counts[r]!) + r * 0.6 + spin * (1 + (rings - 1 - r) * 0.35);
        const depth = Math.sin(a); // −1 : au fond, +1 : devant
        place[idx] = { x: cx + Rx * Math.cos(a), y: cy + Rx * tilt * depth, depth, scale: k0 * (0.8 + 0.2 * ((depth + 1) / 2)) };
      }
    });
    separate(place);
    return place;
  };
  placeRef.current = layout;
  const place = layout(spinRef.current);
  return (
    <div className="page page-full">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Liens utiles")}</h1>
          <p className="page-sub">{editing ? tr("Clique sur une planète pour choisir sa taille (4 tailles) ou la supprimer.") : (narrow ? tr("Touche une planète pour ouvrir le site. « Modifier » pour les déplacer ou changer leur taille.") : tr("Un clic ouvre le site. Glisse une planète sur une autre pour les échanger."))}</p>
        </div>
        <button className={"btn" + (editing ? " btn-primary" : "")} onClick={() => { setEditing(!editing); setPicked(null); }}>{editing ? tr("Terminé") : tr("Modifier")}</button>
      </div>
      <div ref={scene} className={"orbit-scene" + (narrow ? " phone" : "") + (editing ? " editing" : "") + (drag ? " is-dragging" : "")} style={{ height: H }}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}
        onPointerDown={(e) => { if (!(e.target as HTMLElement).closest(".planet")) setPicked(null); }}>
        {<svg className="orbit-lines" width={W} height={H} aria-hidden="true">
          {orbits.map((Rx) => <ellipse key={Rx} cx={cx} cy={cy} rx={Rx} ry={Rx * tilt} />)}
        </svg>}
        {<span className="orbit-core" style={{ left: cx, top: cy }} aria-hidden="true" />}
        {links.slice(0, MAX_PLANETS).map((l, i) => {
          const hue = hueOf(l, i);
          const dragged = drag?.from === i;
          const p = place[i]!;
          return (
            <a key={l.url + i} ref={(el) => { els.current[i] = el; }}
              className={"planet" + (l.size ? " " + l.size : "") + (dragged ? " dragging" : "") + (drag?.target === i ? " drop-target" : "") + (picked === i ? " picked" : "")}
              href={l.url} target="_blank" rel="noopener noreferrer" draggable={false}
              onPointerDown={down(i)} onPointerMove={moveP} onPointerUp={up(l)} onPointerCancel={() => { press.current = null; setDrag(null); }}
              onClick={(e) => e.preventDefault()}
              onKeyDown={(e) => { if (e.key === "Enter") void openExternal(l.url); }}
              title={editing ? undefined : `Ouvrir ${l.title}`}
              style={{ ["--p1" as string]: hue[0], ["--p2" as string]: hue[1], ["--p3" as string]: hue[2], ["--depth" as string]: String((p.depth + 1) / 2),
                ...({ left: 0, top: 0, zIndex: dragged ? 500 : picked === i ? 600 : zOf(p),
                transform: planetTransform(p, dragged ? drag!.dx : 0, dragged ? drag!.dy : 0, dragged || picked === i ? Math.max(p.scale, narrow ? 0.7 : 0.85) : p.scale) }) }}>
              <span className={`planet-orb kind-${(l.hue ?? i) % 3}`} aria-hidden="true">
                <span className="planet-ring back" />
                <span className="planet-body"><span className="planet-bands" /></span>
                <span className="planet-ring front" />
              </span>
              <span className="planet-text"><strong>{tr(l.title)}</strong><span>{tr(l.sub)}</span></span>
              {editing && picked === i && (
                <span className="size-pop" role="dialog" aria-label={tr("Taille de {0}", l.title)} onPointerDown={(e) => e.stopPropagation()}>
                  <span className="size-pop-title">{tr("Taille")}</span>
                  <span className="size-pop-row">
                    {SIZES.map((z) => (
                      <button key={z || "s"} type="button" className={"size-opt" + (l.size === z ? " on" : "")} title={tr(SIZE_LABEL[z])}
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); const n2 = [...links]; n2[i] = { ...l, size: z }; setPicked(null); void save(n2); }}>
                        <span className="size-dot" style={{ width: SIZE_DOT[z], height: SIZE_DOT[z] }} /><span>{tr(SIZE_LABEL[z])}</span>
                      </button>
                    ))}
                  </span>
                  <button type="button" className="size-del" onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (confirm(tr("Supprimer « {0} » ?", l.title))) { setPicked(null); void save(links.filter((_, k) => k !== i)); } }}>{tr("Supprimer ce lien")}</button>
                </span>
              )}
            </a>
          );
        })}
      </div>
      {links.length > MAX_PLANETS && (
        <div className="link-belt" aria-label={tr("Autres liens")}>
          <span className="faint" style={{ fontSize: 12 }}>{tr("Ceinture (")}{links.length - MAX_PLANETS})</span>
          {links.slice(MAX_PLANETS).map((l, k) => {
            const i = MAX_PLANETS + k;
            return (
              <span key={l.url + i} className="belt-chip">
                <a href={l.url} onClick={(e) => { e.preventDefault(); void openExternal(l.url); }} title={l.sub || l.url}>{tr(l.title)}</a>
                {editing && <button type="button" className="link-btn" title={tr("Mettre en orbite (à la place de la dernière planète)")} onClick={() => { const n2 = [...links]; const [x] = n2.splice(i, 1); n2.splice(MAX_PLANETS - 1, 0, x!); void save(n2); }}>↑</button>}
                {editing && <button type="button" className="link-btn" title={tr("Supprimer")} onClick={() => { if (confirm(tr("Supprimer « {0} » ?", l.title))) void save(links.filter((_, j) => j !== i)); }}>{tr("×")}</button>}
              </span>
            );
          })}
        </div>
      )}
      {adding ? (
        <form className="link-add" onSubmit={(e) => { e.preventDefault(); void add(); }} onKeyDown={(e) => { if (e.key === "Escape") setAdding(false); }}>
          <input className="input" autoFocus placeholder={tr("Adresse (ex. app.hydro.markets)")} value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} />
          <input className="input" placeholder={tr("Titre (facultatif)")} value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="input" placeholder={tr("Sous-titre (facultatif)")} value={sub} onChange={(e) => setSub(e.target.value)} />
          <button className="btn btn-primary" type="submit" disabled={!url.trim()}>{tr("Ajouter")}</button>
          <button className="btn btn-ghost" type="button" onClick={() => setAdding(false)}>{tr("Annuler")}</button>
        </form>
      ) : (
        <p className="link-add-toggle"><button type="button" className="linklike" onClick={() => setAdding(true)}>{tr("+ Ajouter un lien")}</button></p>
      )}
      {editing && <p className="faint" style={{ fontSize: 12 }}><button className="link-btn" style={{ fontSize: 12 }} onClick={async () => { if (confirm(tr("Revenir à la liste de liens d'origine ?"))) await save(DEFAULTS); }}>{tr("Revenir aux liens d'origine")}</button></p>}
    </div>
  );
}
