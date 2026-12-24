/**
 * Allègement des cours enregistrés. Orbit note un cours par token à chaque actualisation (toutes les minutes) : sans
 * tri, la base grossit sans fin (200 000 lignes en quelques mois) et chaque calcul les relit toutes.
 *
 * Gardé, pour que les résultats passés ne bougent pas :
 *  - tout ce qui a moins de `RECENT_MS` ;
 *  - pour chaque instant utile (tes opérations), le cours juste avant et juste après ;
 *  - le cours d'un jour avant le dernier connu (variation 24 h) ;
 *  - le premier et le dernier cours de chaque jour (UTC et Paris) ; sur 30 jours, le dernier de chaque tranche de 6 h.
 */
export interface ThinRow { timestamp: string; source: string }
export const RECENT_MS = 48 * 3600_000;
const SLOT = 6 * 3600_000, SLOT_DAYS = 30 * 86400_000;
const paris = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const parisDay = new Map<number, string>(); // par heure pleine : le formatage de date est lent
const dayOf = (t: number): string => {
  const h = Math.floor(t / 3600_000);
  let d = parisDay.get(h);
  if (!d) { d = paris.format(h * 3600_000); parisDay.set(h, d); }
  return d;
};

/** `rows` et `instants` triés dans le temps. Rend les lignes à garder (la même liste si rien n'est à retirer). */
export function thinPrices<T extends ThinRow>(rows: T[], instants: readonly number[], now: number): T[] {
  const limit = now - RECENT_MS, n = rows.length;
  if (n < 3) return rows;
  const at = rows.map((r) => Date.parse(r.timestamp));
  const keep = new Uint8Array(n);
  let old = 0;
  while (old < n && at[old]! < limit) old++;
  if (old < 3) return rows;
  keep.fill(1, old);
  keep[0] = 1; keep[old - 1] = 1;
  for (let i = 1; i < old; i++) {
    const a = at[i - 1]!, b = at[i]!;
    if (Math.floor(a / 86400_000) !== Math.floor(b / 86400_000) || dayOf(a) !== dayOf(b)) keep[i - 1] = keep[i] = 1;
    else if (b > now - SLOT_DAYS && Math.floor(a / SLOT) !== Math.floor(b / SLOT)) keep[i - 1] = 1;
  }
  const mark = (i: number) => {
    if (i > 0) keep[i - 1] = 1;
    // plusieurs cours au même instant (deux services) : tous gardés
    for (let k = i; k < n && at[k] === at[i]; k++) keep[k] = 1;
    for (let k = i - 1; k >= 0 && at[k] === at[i - 1]; k--) keep[k] = 1;
  };
  let i = 0;
  for (const t of instants) {
    while (i < n && at[i]! < t) i++; // première ligne à t ou après
    mark(i);
  }
  // token au cours ancien : sa variation 24 h se lit un jour avant son dernier cours
  const dayBefore = at.findIndex((t) => t >= at[n - 1]! - 86400_000);
  if (dayBefore >= 0) mark(dayBefore);
  const out = rows.filter((_, k) => keep[k]);
  return out.length === n ? rows : out;
}
