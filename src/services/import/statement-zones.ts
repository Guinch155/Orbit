import { absoluteImportDate, detectUsDates, headerScore, parseDate, type Cell } from "./importer";
import { frenchHeaderScore } from "./french";
import { normalizeBinanceStatement } from "./binance";
import { zoneOffset } from "./adapters";

const CONFLICT = "Fuseaux horaires incompatibles dans le relevé. Vérifie le fuseau du fichier avant de l'importer.";
const INVALID = "Fuseau horaire du relevé illisible ou non pris en charge.";
/** Décalage fixe en minutes, ou fuseau nommé (« Europe/Paris ») dont le décalage suit la date. */
type Zone = number | string;
const token = /\b(?:UTC|GMT)(?:\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?)?(?![\w:+-])/gi;

/** Décalage fixe explicite. Zéro est un fuseau, pas une absence d'information. */
function offsets(text: string): number[] {
  return [...text.matchAll(token)].map(m => {
    const h = Number(m[2] ?? 0), min = Number(m[3] ?? 0);
    if (h > 14 || min > 59 || h === 14 && min !== 0) throw new Error(INVALID);
    return (m[1] === "-" ? -1 : 1) * (h * 60 + min);
  });
}
function unique<T extends Zone>(values: T[]): T | null {
  const valuesSet = new Set(values);
  if (valuesSet.size > 1) throw new Error(CONFLICT);
  return valuesSet.values().next().value ?? null;
}
const text = (v: Cell) => String(v ?? "").trim();
const name = (v: Cell) => text(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/_/g," ");
const label = /(?:\bperiod\b|\bperiode\b|\btime[ _-]?zone\b|\bfuseau(?: horaire)?\b)/i;
const explicitMarker = /(?:UTC|GMT)(?:\s*[+-]|\b)/i;
const zoneText = (n: number) => n === 0 ? "UTC" : "UTC" + (n < 0 ? "-" : "+") + Math.floor(Math.abs(n) / 60) + (n % 60 ? ":" + String(Math.abs(n) % 60).padStart(2,"0") : "");

/** Uniquement préambules et feuilles de métadonnées, jamais une note d'opération. */
function metadataOffset(lines: string[]): Zone | null {
  const values: Zone[] = [];
  for (const line of lines) {
    const s = name(line);
    if (!label.test(s)) continue;
    if (explicitMarker.test(line)) {
      const o = offsets(line);
      if (!o.length) throw new Error(INVALID);
      values.push(...o);
    } else {
      const named = /(?:time[ _-]?zone|fuseau(?: horaire)?)\W{0,4}([a-z]+\/[a-z_]+(?:\/[a-z_]+)?|[a-z]{2,5}\s*$)/i.exec(line.trim())?.[1]?.trim();
      if (!named) continue;
      // « Europe/Paris » : heure d'été comprise. Une abréviation (CET, EST…) ne dit pas si elle suit l'heure d'été : pas devinée.
      if (!named.includes("/") || zoneOffset(named, "2025-01-01T12:00:00Z") === null) throw new Error(INVALID);
      values.push(named);
    }
  }
  return unique(values);
}
function filenameOffset(filename: string): number | null {
  // Seulement un décalage signé. « UTC » seul n'apprend rien : téléphones et navigateurs réécrivent « (UTC+2) » en « _UTC_2_ ».
  const base = filename.replace(/\.[^.]+$/, "").replace(/_/g, " ");
  return /(?:UTC|GMT)\s*[+-]\s*\d/i.test(base) ? unique(offsets(base)) : null;
}
function headerOffset(h: Cell): number | null {
  const raw=text(h).replace(/_/g," ");
  const values=offsets(raw);
  if(/\b(?:UTC|GMT)\s*[+-]/i.test(raw) && !values.length) throw new Error(INVALID);
  if (values.some(v=>v!==0)) return unique(values.filter(v=>v!==0));
  return unique(values);
}
const dateName = (h: Cell) => name(h).replace(/\s*\((?:utc|gmt)[^)]*\)\s*$/i,"").replace(/\s+(?:in )?(?:utc|gmt)(?:\s*[+-]\s*\d{1,2}(?::?\d{2})?)?$/i,"").trim();
const dateTitle = /^(?:date|time|timestamp|datetime|utc time|heure utc|temps utc|date utc|heure|temps|horodatage|date et heure|date & time|date \/ time|operation date|date operation|date de l.operation|transaction date|transaction time|trade time|filled time|order time|created time|created at|create time|time of update|updated time|update time|close time|closed time|closing time|close date|exit time|end time|date d.achat|date achat|jour|date de l.operation|date de transaction|date de cloture)$/;
function dateCols(h: Cell[]): number[] {
  return h.flatMap((v,i) => dateTitle.test(dateName(v)) ? [i] : []);
}
function tableHeader(grid: Cell[][]): number {
  let best = -1, score = 0;
  for (let i=0;i<Math.min(60,grid.length);i++) {
    const h=grid[i]!;
    if (!dateCols(h).length || h.filter(c=>text(c)).length<3) continue;
    const s=Math.max(headerScore(h),frenchHeaderScore(h));
    if (s>score) { score=s;best=i; }
  }
  return best;
}

/**
 * Normalise les instants locaux avant le choix du lecteur. Les dates UTC explicites,
 * horodatages Unix, montants et notes restent inchangés. Le titre reste celui du lecteur,
 * sauf suffixe de décalage retiré une fois la date convertie (la colonne devient UTC).
 * Binance garde son chemin dédié et son garde-fou de réimport.
 */
export function prepareStatementGrid(grid: Cell[][], extra: string[] = [], filename = ""): Cell[][] {
  const hr=tableHeader(grid);
  if(hr<0) return grid;
  const h=grid[hr]!;
  const cols=dateCols(h);
  // Bitvavo : date et heure séparées, fuseau par ligne déjà traité par son lecteur.
  if(h.some(c=>/^time ?zone$/.test(name(c))) && cols.some(i=>dateName(h[i])==="date") && cols.some(i=>dateName(h[i])==="time")) return grid;
  if(h.some(c=>text(c)==="Orbit JSON v1")) return grid;
  const global=unique([metadataOffset([...extra,...grid.slice(0,hr).map(r=>r.map(text).join(" "))]),filenameOffset(filename)].filter((v):v is Zone=>v!==null));
  const zones=cols.map(i=>headerOffset(h[i])??global);
  if(global===null && zones.every(z=>z===null||z===0)) return grid;
  const rows=grid.slice(hr);
  const binance=normalizeBinanceStatement(rows);
  if(binance && cols.length===1 && typeof zones[0]!=="string") {
    const i=cols[0]!, z=zones[0];
    if(z===null||z===undefined||typeof z==="string"||headerOffset(h[i])!==null) return hr===0?grid:rows;
    return [h.map((c,j)=>i===j?`${text(c)} (${zoneText(z)})`:c),...rows.slice(1)];
  }
  const normalized=rows.slice(1).map(r=>[...r]);
  const head=[...h];
  for(let k=0;k<cols.length;k++){
    const i=cols[k]!, z=zones[k]!;
    if(z===null) continue;
    const us=detectUsDates(normalized.map(r=>r[i]));
    for(const r of normalized){
      const v=r[i];
      if(v==null||text(v)===""||absoluteImportDate(v)) continue;
      // Dates sans heure : conserver le jour, pas une heure arbitraire décalée.
      if(/^\d{4}-\d{2}-\d{2}$|^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(text(v))) continue;
      const iso=parseDate(v,us);
      // Pied de page, total, date abîmée : laissés tels quels, le lecteur signale la ligne. Un seul défaut ne bloque pas le relevé.
      if(!iso) continue;
      r[i]=toInstant(iso,z)??`heure ambiguë : ${text(v)}`;
    }
    // Les lecteurs stricts (Coinbase, Ledger, Kraken...) attendent le titre sans suffixe.
    // Les lecteurs imposant une zone reçoivent des ISO Z ; Bybit exige « Time (UTC) ».
    if(headerOffset(h[i])!==null && /\((?:UTC|GMT)\s*[+-]/i.test(text(h[i]))) head[i]=text(h[i]).replace(/\s*\((?:UTC|GMT)[^)]*\)\s*$/i,"");
    // Titre Bybit documenté : ne pas supprimer son marqueur UTC.
    if(/^(?:date & )?time(?:\s*\(utc[^)]*\))?$/i.test(text(h[i])) && h.some(c=>name(c)==="uid") && h.some(c=>["cash flow","account balance","wallet balance"].includes(name(c)))) head[i]=dateName(h[i])==="time"?"Time (UTC)":"Date & Time (UTC)";
  }
  // Les préambules ne sont plus des lignes de données pour les lecteurs stricts.
  return [head,...normalized];
}

const wall = (iso: string, min: number) => new Date(Date.parse(iso) - min * 60000).toISOString();
/** Heure locale → instant. Nuit du changement d'heure (heure répétée ou inexistante) : null, jamais choisie au hasard. */
function toInstant(iso: string, zone: Zone): string | null {
  if (typeof zone === "number") return wall(iso, zone);
  const t = Date.parse(iso), found = new Set<string>();
  for (const h of [-24, 24]) {
    const min = zoneOffset(zone, new Date(t + h * 3600_000).toISOString());
    if (min === null) return null;
    const utc = wall(iso, min);
    // l'heure locale de cet instant redonne-t-elle l'heure écrite ?
    const p = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "medium" }).format(new Date(utc));
    if (p.replace(" ", "T") === iso.slice(0, 19)) found.add(utc);
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** Une feuille sans tableau peut annoncer le fuseau du classeur entier. */
export function prepareImportSheets(sheets: Record<string,Cell[][]>,filename:string):Record<string,Cell[][]>{
  const metadata=Object.values(sheets).filter(g=>tableHeader(g)<0 && g.length<=60).flatMap(g=>g.map(r=>r.map(text).join(" ")));
  return Object.fromEntries(Object.entries(sheets).map(([name,g])=>[name,prepareStatementGrid(g,metadata,filename)]));
}
