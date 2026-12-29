/**
 * Tokens de staking liquide (LST) du Cosmos Hub, créés par des contrats (« factory/{contrat}/{nom} »).
 *
 * Moonkitt (MKUltra) : une seule USINE crée tous les tokens ; le contrat de chaque token (taux, dépôts) et celui de son
 * ENGAGEMENT (ATOM ou tokens bloqués par le créateur) sont à d'autres adresses, données par l'usine. Tout nouveau token
 * de l'usine est donc reconnu sans mise à jour d'Orbit. Adresses relevées sur la blockchain et docs.moonkitt.com (12/2026).
 */
export const MOONKITT_FACTORIES: readonly string[] = [
  "cosmos1mkultracv97ee93jcg7xn22xxg6nxm3l4k40g3ukrnqurm753n8s4z5j4n", // prelaunch.moonkitt.com
  "cosmos1vhkk8tjffvkct34drdzvm666rrp7qazaxm0c24gh0d3z8wvjts2syqrlj5", // adresse de la documentation
];
export type LstIssuer = "Moonkitt" | "Hydro" | "vATOM" | "liATOM";
export interface LstInfo { symbol: string; name: string; issuer: LstIssuer }

const MK = MOONKITT_FACTORIES[0]!;
/** Noms exacts lus sur la blockchain. Les autres tokens de l'usine suivent la même forme (voir `generic`). */
const KNOWN: Record<string, LstInfo> = {
  [`factory/${MK}/ggatom`]: { symbol: "ggATOM", name: "Governed by Guinch ATOM", issuer: "Moonkitt" },
  [`factory/${MK}/hsatom`]: { symbol: "hsATOM", name: "High Stakes ATOM", issuer: "Moonkitt" },
  [`factory/${MK}/cratom`]: { symbol: "crATOM", name: "Cosmos Rescue ATOM", issuer: "Moonkitt" },
  [`factory/${MK}/ibsatom`]: { symbol: "ibsATOM", name: "Inter Blockchain Services ATOM", issuer: "Moonkitt" },
  [`factory/${MK}/atomh3`]: { symbol: "ATOMH3", name: "Tritium", issuer: "Moonkitt" },
  "factory/cosmos1uwn9dv2tqzw5kzqyvksjygukkguwdpqwyu5u0fn239jaeckczltq960spc/hatom": { symbol: "hATOM", name: "Hydro Staked ATOM", issuer: "Hydro" },
  "factory/cosmos1htlzknjhgrltv9aksleejstawsq6x64rq3075gjlhhz8qlmllv8qnx5lfv/uvatom": { symbol: "vATOM", name: "Liquid Staked ATOM (vATOM)", issuer: "vATOM" },
  "factory/cosmos13mqp6tqu0pu4eeexshkx3k20hplf6z6z6pfkec3dqhdl73hg45mqmc79z0/liatom": { symbol: "liATOM", name: "Liquid Staked ATOM (liATOM)", issuer: "liATOM" },
};
/** Même identifiant que `factoryInfo` (connector.ts) : nom + 6 derniers caractères du créateur. */
export const factoryAssetId = (denom: string) => { const [, creator = "", ...rest] = denom.split("/"); return `tf:${(rest.join("/") || "token").toLowerCase()}:${creator.slice(-6)}`; };
const BY_ID = new Map(Object.entries(KNOWN).map(([d, i]) => [factoryAssetId(d), i]));
const MK_ENDS = new Set(MOONKITT_FACTORIES.map((f) => f.slice(-6)));
const generic = (sub: string): LstInfo => { const symbol = sub.replace(/atom/i, "ATOM"); return { symbol, name: `${symbol} (Moonkitt)`, issuer: "Moonkitt" }; };

/** Usine et nom court d'un token Moonkitt, ou null. */
export function moonkittDenom(denom: string): { factory: string; sub: string } | null {
  const m = /^factory\/(cosmos1[a-z0-9]{58})\/([A-Za-z0-9._-]{1,44})$/.exec(denom);
  return m && MOONKITT_FACTORIES.includes(m[1]!) ? { factory: m[1]!, sub: m[2]! } : null;
}
export function lstOfDenom(denom: string): LstInfo | null {
  const mk = moonkittDenom(denom);
  return KNOWN[denom] ?? (mk ? generic(mk.sub) : null);
}
/** `exact` : nom connu d'avance ; sinon le nom lu sur la blockchain passe devant. */
export function lstOfAsset(id: string): (LstInfo & { exact: boolean }) | null {
  const k = BY_ID.get(id);
  if (k) return { ...k, exact: true };
  const m = /^tf:([^:]+):([a-z0-9]{6})$/.exec(id);
  return m && MK_ENDS.has(m[2]!) ? { ...generic(m[1]!), exact: false } : null;
}
/** Part de staking tokenisée (module LSM du Hub) : 1 part ≈ 1 ATOM. */
export const isStakeShare = (denom: string) => /^cosmosvaloper1[02-9ac-hj-np-z]{38,}\/\d+$/.test(denom);

export interface MoonkittToken { denom: string; token: string; econ: string | null }
type Smart = (contract: string, msg: unknown) => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>;
const registry = new Map<string, { at: number; list: MoonkittToken[] }>();
/** Pour les tests. */
export const resetMoonkitt = () => registry.clear();

/** Tous les tokens d'une usine Moonkitt, avec leurs contrats (relu au plus une fois par heure). Lecture incomplète : erreur. */
export async function moonkittTokens(smart: Smart, factory: string, now = Date.now()): Promise<MoonkittToken[]> {
  const hit = registry.get(factory);
  if (hit && now - hit.at < 3600_000) return hit.list;
  const list: MoonkittToken[] = [];
  let after: string | undefined;
  for (let page = 0; page < 100; page++) {
    const r = await smart(factory, { list_lsds: { limit: 30, ...(after ? { start_after: after } : {}) } });
    if (!r.ok) throw new Error(`Liste des tokens Moonkitt illisible (${r.error.slice(0, 80)})`);
    const rows = (Array.isArray(r.data) ? r.data : []) as { address?: string; subdenom?: string; denom?: string; econ?: string | null }[];
    for (const x of rows) if (x.address && x.denom) list.push({ denom: x.denom, token: x.address, econ: x.econ ?? null });
    const last = rows.at(-1)?.subdenom;
    if (!last || last === after || !rows.length) break;
    after = last;
  }
  registry.set(factory, { at: now, list });
  return list;
}
