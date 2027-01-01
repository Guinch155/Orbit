/**
 * DATES — un seul endroit pour les découpages temporels des calculs (mois, année),
 * à l'heure de PARIS (Europe/Paris, changements d'heure compris) : une opération du
 * 31/12 à 23 h 30 à Paris appartient à l'année qui se termine, pas à la suivante.
 * Les instants restent stockés en UTC ; seul le découpage se fait à l'heure de Paris.
 */
const TZ = "Europe/Paris";
const PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function ms(at: Date | number | string): number {
  return at instanceof Date ? at.getTime() : typeof at === "number" ? at : Date.parse(at);
}

/** Année, mois (1-12), jour… d'un instant, à l'heure de Paris. */
/**
 * Heure de Paris d'un instant. Le décalage avec l'heure universelle (1 ou 2 h) ne change qu'au
 * passage à l'heure d'été / d'hiver : il est calculé une fois par heure UTC puis réutilisé
 * (le formateur du navigateur, appelé des centaines de milliers de fois, coûtait plusieurs
 * secondes au calcul du portefeuille sur téléphone).
 */
const offsetByHour = new Map<number, number>();
function parisOffset(t: number): number {
  const h = Math.floor(t / 3600_000);
  let o = offsetByHour.get(h);
  if (o === undefined) {
    const p = Object.fromEntries(PARTS.formatToParts(new Date(h * 3600_000)).map((x) => [x.type, x.value]));
    o = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)) - h * 3600_000;
    if (offsetByHour.size > 200_000) offsetByHour.clear();
    offsetByHour.set(h, o);
  }
  return o;
}
function parisParts(t: number) {
  const d = new Date(t + parisOffset(t));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

/** Instant UTC (ms) de minuit, heure de Paris, au jour donné. */
function parisMidnight(y: number, m: number, d = 1): number {
  const guess = Date.UTC(y, m - 1, d);
  const p = parisParts(guess);
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - guess; // décalage de Paris à cet instant
  return guess - offset;
}

/** Date ISO en temps universel : Paris a une ou deux heures d'avance, donc même mois jusqu'au 27 inclus (aucun calcul). */
const plain = (at: unknown): at is string => typeof at === "string" && at.length > 19 && at[4] === "-" && at[at.length - 1] === "Z" && at[10] === "T" && at.slice(8, 10) < "28";

/** Année civile d'un instant, à l'heure de Paris. */
export function yearOf(at: Date | number | string): number {
  if (plain(at)) return Number(at.slice(0, 4));
  return parisParts(ms(at)).y;
}

/** Clé de mois « AAAA-MM » d'un instant, à l'heure de Paris. */
export function monthKey(at: Date | number | string): string {
  if (plain(at)) return at.slice(0, 7);
  const p = parisParts(ms(at));
  return `${p.y}-${String(p.m).padStart(2, "0")}`;
}

/** Début (heure de Paris) du mois de `at`, décalé de `delta` mois (−1 : mois précédent). */
export function monthStart(at: Date | number, delta = 0): Date {
  const p = parisParts(ms(at));
  const total = p.y * 12 + (p.m - 1) + delta;
  return new Date(parisMidnight(Math.floor(total / 12), (total % 12) + 1));
}

/** Bornes d'une année civile à l'heure de Paris : [début inclus, fin exclue), en ISO UTC. */
export function yearBounds(year: number): { start: string; end: string } {
  return { start: new Date(parisMidnight(year, 1)).toISOString(), end: new Date(parisMidnight(year + 1, 1)).toISOString() };
}

/** Dernier instant d'une année (photo « au 31 décembre » à minuit, heure de Paris). */
export function yearEnd(year: number): string {
  return new Date(parisMidnight(year + 1, 1) - 1000).toISOString();
}

/** Jour civil à Paris, indépendamment du fuseau de l'appareil. */
const parisDayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOfHour = new Map<number, string>();
/** Mémorisé par heure (le décalage de Paris ne change qu'à l'heure pile) : des dizaines de milliers de cours à dater. */
export const parisDay = (iso: string | number) => {
  const ms = typeof iso === "number" ? iso : Date.parse(iso), h = Math.floor(ms / 3600_000);
  let d = dayOfHour.get(h);
  if (d === undefined) { if (dayOfHour.size > 50_000) dayOfHour.clear(); dayOfHour.set(h, (d = parisDayFormat.format(new Date(ms)))); }
  return d;
};
