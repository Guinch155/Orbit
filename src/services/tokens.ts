import type { Asset } from "../domain/types";
import { lstOfAsset } from "../blockchain/cosmos/lst";

/**
 * Noms de tokens lisibles. Les tokens « factory » et IBC ont souvent des noms
 * techniques (INFLOW_USDC_L3_USHARE, ibc/27394FB…) : on les simplifie.
 */
const simplified = new Map<string, { symbol: string; name: string }>();
/** Mémorisé : appelé pour chaque token à chaque affichage. */
export function simplifyTokenName(asset: Pick<Asset, "id" | "symbol" | "name">, vaultLabel?: string | null): { symbol: string; name: string } {
  const k = `${asset.id}\u0000${asset.symbol ?? ""}\u0000${asset.name ?? ""}\u0000${vaultLabel ?? ""}`;
  const hit = simplified.get(k);
  if (hit) return hit;
  const r = simplifyTokenNameImpl(asset, vaultLabel);
  if (simplified.size > 5000) simplified.clear();
  simplified.set(k, r);
  return r;
}
function simplifyTokenNameImpl(asset: Pick<Asset, "id" | "symbol" | "name">, vaultLabel?: string | null): { symbol: string; name: string } {
  const id = asset.id;
  // token d'Ethereum ou d'un L2 dont la fiche n'a encore que l'identifiant (« ERC20:ABC:1A2B3C ») : son symbole suffit
  if (id.startsWith("erc20:") && (!asset.symbol || asset.symbol === id.toUpperCase())) {
    const real = id.split(":")[1]!.toUpperCase();
    return { symbol: real, name: asset.name && asset.name !== id.toUpperCase() ? asset.name : real };
  }
  if (id.startsWith("unknown:")) {
    const d = id.slice(8);
    const short = d.startsWith("ibc/") ? `IBC ${d.slice(4, 10)}…` : d.length > 18 ? `${d.slice(0, 15)}…` : d;
    // Symbole court et distinct, jamais un « ? » anonyme
    const sym2 = d.startsWith("ibc/") ? `IBC·${d.slice(4, 10)}` : d.startsWith("factory/") ? d.split("/").pop()!.replace(/^u(?=[a-z]{3,})/, "").toUpperCase().slice(0, 12) : d.slice(0, 12).toUpperCase();
    return { symbol: sym2, name: `Token non identifié (${short})` };
  }
  let sym = (asset.symbol || id).trim();
  const raw = `${sym} ${asset.name ?? ""} ${id}`;
  // Parts de vault Hydro Inflow : « Inflow USDC » (+ niveau de risque)
  if (/inflow/i.test(raw)) {
    const under = /(usdc|atom|btc|eth)/i.exec(raw)?.[1]?.toUpperCase() ?? "";
    const level = /(?:risk[ _-]*level|[_ -]l)[ _-]*(\d)/i.exec(raw)?.[1];
    return { symbol: `iv${under || "VAULT"}`, name: `Vault Inflow ${under}${level ? ` · risque ${level}` : ""}`.trim() };
  }
  if (vaultLabel) return { symbol: sym.slice(0, 10).toUpperCase(), name: vaultLabel };
  // Parts de pool de liquidité Osmosis (ancien format « gamm ») : jamais un identifiant brut
  const pool = /^gamm[:/](?:osmosis[:/])?(?:pool[:/])?(\d+)$/i.exec(id) ?? /^gamm\/pool\/(\d+)$/i.exec(sym);
  if (pool) return { symbol: `LP-${pool[1]}`, name: `Part du pool Osmosis n°${pool[1]}` };
  if (id.startsWith("unverified:")) {
    const real = id.split(":")[1]!.toUpperCase();
    return { symbol: `${real}?`, name: `${real} non vérifié (origine pas encore confirmée, sans valeur en attendant)` };
  }
  if (id.startsWith("fake:")) {
    const real = id.split(":")[1]!.toUpperCase();
    return { symbol: `${real}?`, name: `Faux ${real} (imitation, sans valeur)` };
  }
  if (id.startsWith("cw20:")) {
    const [, s2 = "token", short = ""] = id.split(":");
    return s2 === "token" || sym === "CW20"
      ? { symbol: "CW20", name: `Token CW20 …${short} (non identifié)` }
      : { symbol: sym.slice(0, 12), name: `${sym} (CW20, non officiel)` };
  }
  // Staking liquide Stride : stLUNA, stINJ… (stATOM a déjà son nom)
  const st = /^st([a-z]{2,})$/.exec(id);
  if (st && !/^(steth|stars|strd|stake)$/.test(id) && (asset.name === asset.symbol || !asset.name)) {
    return { symbol: "st" + st[1]!.toUpperCase(), name: `${st[1]!.toUpperCase()} staké via Stride` };
  }
  // staking liquide reconnu (Moonkitt, Hydro…) : nom exact de la blockchain
  const lst = lstOfAsset(id);
  if (lst) {
    const named = asset.name && asset.name.toLowerCase() !== sym.toLowerCase() && asset.name.toUpperCase() !== id.toUpperCase();
    return { symbol: !lst.exact && sym.toLowerCase() === lst.symbol.toLowerCase() && sym !== sym.toUpperCase() ? sym : lst.symbol, name: !lst.exact && named ? asset.name! : lst.name };
  }
  if (id.startsWith("tf:")) {
    // factory/…/ustars → STARS (spam qui imite souvent un vrai token : on garde un suffixe)
    sym = sym.replace(/^U(?=[A-Z]{3,}$)/, "").replace(/[_-]+/g, " ").trim();
    const name = sym.length > 14 ? sym.split(" ").slice(0, 3).join(" ") : sym;
    return { symbol: name.replace(/\s+/g, "").slice(0, 10).toUpperCase(), name: `${titleCase(name)} (non officiel)` };
  }
  // Ancien nom technique (« FACTORY/OSMO1…/NINEDOLLERS ») : on garde la dernière partie
  if (/\//.test(sym) || sym.length > 20) {
    const last = sym.split("/").pop()!.replace(/^U(?=[A-Z]{3,}$)/, "");
    return { symbol: last.slice(0, 14), name: `${titleCase(last.replace(/[_-]+/g, " "))} (non officiel)` };
  }
  return { symbol: sym, name: asset.name && asset.name !== sym ? asset.name : sym };
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/**
 * Logos officiels :
 *  - tokens cotés : image fournie par l'API CoinGecko (/coins/markets) ;
 *  - autres tokens Cosmos : chain-registry (registre officiel de l'écosystème).
 */
export const CHAIN_REGISTRY = "https://raw.githubusercontent.com/cosmos/chain-registry/master";

export interface RegistryAsset {
  base: string;
  symbol?: string;
  name?: string;
  logo_URIs?: { png?: string; svg?: string };
  images?: { png?: string; svg?: string }[];
  traces?: { counterparty?: { base_denom?: string } }[];
}

export function registryLogo(a: RegistryAsset): string | null {
  return a.logo_URIs?.png ?? a.logo_URIs?.svg ?? a.images?.find((i) => i.png || i.svg)?.png ?? a.images?.find((i) => i.svg)?.svg ?? null;
}
