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
/** Ce token Orbit est-il ce denom ? (identifiant court, ou long quand deux créateurs ont pris le même nom) */
export const isFactoryAsset = (id: string, denom: string) => { const [, creator = "", ...rest] = denom.split("/"); return id === factoryAssetId(denom) || (!!creator && id === `tf:${rest.join("/").toLowerCase()}:${creator.slice(-24)}`); };
const BY_ID = new Map(Object.entries(KNOWN).map(([d, i]) => [factoryAssetId(d), i]));
const MK_ENDS = new Set(MOONKITT_FACTORIES.map((f) => f.slice(-6)));
const generic = (sub: string): LstInfo => { const symbol = sub.replace(/atom/i, "ATOM"); return { symbol, name: `${symbol} (Moonkitt)`, issuer: "Moonkitt" }; };

/** Usine et nom court d'un token Moonkitt, ou null. */
export function moonkittDenom(denom: string): { factory: string; sub: string } | null {
  const m = /^factory\/(cosmos1[a-z0-9]{58})\/([a-z0-9._-]{1,44})$/.exec(denom);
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
/** LST dont le contrat est aussi le créateur du denom (hATOM, vATOM, liATOM). */
export const KNOWN_LST_CONTRACTS: readonly MoonkittToken[] = Object.keys(KNOWN).filter((d) => !d.startsWith(`factory/${MK}/`)).map((denom) => ({ denom, token: denom.split("/")[1]!, econ: null }));
/** Part de staking tokenisée (module LSM du Hub) : 1 part ≈ 1 ATOM. */
export const isStakeShare = (denom: string) => /^cosmosvaloper1[02-9ac-hj-np-z]{38,}\/\d+$/.test(denom);

export interface MoonkittToken { denom: string; token: string; econ: string | null }
type Smart = (contract: string, msg: unknown) => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>;
const registry = new Map<string, { at: number; list: MoonkittToken[] }>();
/** Pour les tests. */
export const resetMoonkitt = () => registry.clear();

/** Tous les tokens d'une usine Moonkitt, avec leurs contrats (relu au plus une fois par heure). Lecture incomplète : erreur. */
export async function moonkittTokens(smart: Smart, factory: string, need: Iterable<string> = [], now = Date.now()): Promise<MoonkittToken[]> {
  const hit = registry.get(factory);
  // un token créé depuis la dernière lecture n'y est pas : relu (au plus une fois par minute)
  if (hit && now - hit.at < 3600_000 && (now - hit.at < 60_000 || [...need].every((d) => hit.list.some((t) => t.denom === d)))) return hit.list;
  const list: MoonkittToken[] = [];
  let after: string | undefined;
  for (let page = 0; page < 100; page++) {
    const r = await smart(factory, { list_lsds: { limit: 30, ...(after ? { start_after: after } : {}) } });
    if (!r.ok) throw new Error(`Liste des tokens Moonkitt illisible (${r.error.slice(0, 80)})`);
    // réponse d'une autre forme : jamais prise pour « aucun token »
    if (!Array.isArray(r.data)) throw new Error("Liste des tokens Moonkitt : réponse inattendue");
    const rows = r.data as { address?: unknown; subdenom?: unknown; denom?: unknown; econ?: unknown }[];
    if (!rows.length) { registry.set(factory, { at: now, list }); return list; }
    for (const x of rows) {
      if (typeof x?.address !== "string" || typeof x.subdenom !== "string" || x.denom !== `factory/${factory}/${x.subdenom}` || (x.econ != null && typeof x.econ !== "string")) throw new Error("Liste des tokens Moonkitt : réponse inattendue");
      list.push({ denom: x.denom as string, token: x.address, econ: (x.econ as string | null) ?? null });
    }
    const last = rows.at(-1)!.subdenom as string;
    if (last === after) throw new Error("Liste des tokens Moonkitt : pages illisibles");
    after = last;
  }
  throw new Error("Liste des tokens Moonkitt trop longue");
}

/**
 * Tokens d'un créateur dans le contrat d'engagement : engagés, plus ceux en déblocage. Le contrat ne dit pas si `units` contient
 * encore les seconds : le stock réel du contrat (`stock`) comparé au total engagé (`total`) le prouve à chaque lecture.
 * null = réponse inattendue ou preuve impossible : jamais un zéro ni un total supposé.
 */
export async function bondedUnits(data: unknown, proof: () => Promise<{ stock: bigint; total: bigint } | null>): Promise<bigint | null> {
  const int = (x: unknown) => (typeof x === "string" && /^\d+$/.test(x) ? BigInt(x) : null);
  const row = data as { units?: unknown; unlocking?: unknown } | null, units = int(row?.units);
  if (units === null) return null;
  const list = row!.unlocking == null ? [] : Array.isArray(row!.unlocking) ? row!.unlocking : [row!.unlocking];
  let leaving = 0n;
  for (const x of list) { const u = int((x as { units?: unknown } | null)?.units); if (u === null) return null; leaving += u; }
  if (leaving === 0n) return units;
  const p = await proof();
  if (!p) return null;
  if (p.stock >= p.total + leaving) return units + leaving; // en plus du total engagé
  return p.stock === p.total && units >= leaving ? units : null; // déjà dedans
}
