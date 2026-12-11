import { fetchJson, type FetchFn } from "../common/connector";

/**
 * RENDEMENT DU STAKING TEL QUE L'AFFICHENT LES WALLETS ET REStake, calculé à partir des
 * paramètres lus sur la chaîne :
 *
 *   APR = inflation × (1 − taxe communautaire) ÷ part des tokens stakés
 *         × (blocs réellement produits ÷ blocs prévus par an)   — les blocs plus lents réduisent l'émission
 *         × (1 − commission de ton validateur)                    — moyenne pondérée par tes délégations
 *   APY = (1 + APR ÷ n)^n − 1, n = nombre de réinvestissements par an (REStake : 1 par jour)
 *
 * Les frais d'un réinvestissement REStake sont payés par le validateur : rien à retirer.
 */
export interface NetworkApy {
  apr: number;
  apy: number;
  inflation: number;
  bondedRatio: number;
  communityTax: number;
  blockFactor: number;
  /** commission moyenne de tes validateurs (pondérée par tes délégations) */
  commission: number;
  validators: { address: string; moniker: string; commission: number; share: number }[];
}

const num = (x: unknown): number => (typeof x === "string" || typeof x === "number" ? Number(x) : NaN);

export async function readNetworkApy(fetchFn: FetchFn, endpoints: string[], denom: string, delegators: string[], opts: { compoundsPerYear?: number; signal?: AbortSignal } = {}): Promise<NetworkApy | null> {
  const get = <T>(path: string) => fetchJson<T>(fetchFn, endpoints, path, { retries: 1, timeoutMs: 10000, signal: opts.signal });
  const [inf, pool, supply, dist, mint] = await Promise.all([
    get<{ inflation?: string }>("/cosmos/mint/v1beta1/inflation").catch(() => null),
    get<{ pool?: { bonded_tokens?: string } }>("/cosmos/staking/v1beta1/pool").catch(() => null),
    get<{ amount?: { amount?: string } }>(`/cosmos/bank/v1beta1/supply/by_denom?denom=${encodeURIComponent(denom)}`).catch(() => null),
    get<{ params?: { community_tax?: string } }>("/cosmos/distribution/v1beta1/params").catch(() => null),
    get<{ params?: { blocks_per_year?: string } }>("/cosmos/mint/v1beta1/params").catch(() => null),
  ]);
  const inflation = num(inf?.inflation), bonded = num(pool?.pool?.bonded_tokens), total = num(supply?.amount?.amount);
  if (!(inflation > 0) || !(bonded > 0) || !(total > 0)) return null; // chaîne sans module « mint » standard
  const bondedRatio = bonded / total;
  const communityTax = Math.min(1, Math.max(0, num(dist?.params?.community_tax) || 0));
  // vitesse réelle des blocs (sur ~10 000 blocs) comparée à celle prévue par la chaîne
  let blockFactor = 1;
  const perYear = num(mint?.params?.blocks_per_year);
  if (perYear > 0) {
    try {
      const latest = await get<{ block?: { header?: { height?: string; time?: string } } }>("/cosmos/base/tendermint/v1beta1/blocks/latest");
      const h = num(latest.block?.header?.height), t = Date.parse(latest.block?.header?.time ?? "");
      const back = Math.min(10000, h - 1);
      const old = await get<{ block?: { header?: { time?: string } } }>(`/cosmos/base/tendermint/v1beta1/blocks/${h - back}`);
      const t0 = Date.parse(old.block?.header?.time ?? "");
      if (back > 100 && t > t0) {
        const actualPerYear = (back / ((t - t0) / 1000)) * 365.25 * 86400;
        blockFactor = Math.min(1.5, Math.max(0.3, actualPerYear / perYear));
      }
    } catch { /* vitesse inconnue : pas de correction */ }
  }
  // commission de tes validateurs, pondérée par tes délégations
  const byVal = new Map<string, number>();
  for (const d of delegators) {
    try {
      const r = await get<{ delegation_responses?: { delegation?: { validator_address?: string }; balance?: { amount?: string } }[] }>(`/cosmos/staking/v1beta1/delegations/${d}?pagination.limit=200`);
      for (const x of r.delegation_responses ?? []) {
        const v = x.delegation?.validator_address, a = num(x.balance?.amount);
        if (v && a > 0) byVal.set(v, (byVal.get(v) ?? 0) + a);
      }
    } catch { /* adresse illisible : ignorée */ }
  }
  const totalDel = [...byVal.values()].reduce((a, b) => a + b, 0);
  const validators: NetworkApy["validators"] = [];
  for (const [address, amount] of [...byVal].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
    try {
      const v = await get<{ validator?: { description?: { moniker?: string }; commission?: { commission_rates?: { rate?: string } } } }>(`/cosmos/staking/v1beta1/validators/${address}`);
      validators.push({ address, moniker: v.validator?.description?.moniker ?? address.slice(0, 14), commission: num(v.validator?.commission?.commission_rates?.rate) || 0, share: totalDel ? amount / totalDel : 0 });
    } catch { /* validateur illisible */ }
  }
  const shareSum = validators.reduce((a, v) => a + v.share, 0);
  const commission = shareSum > 0 ? validators.reduce((a, v) => a + v.commission * v.share, 0) / shareSum : 0.05;
  const apr = (inflation * (1 - communityTax) / bondedRatio) * blockFactor * (1 - commission);
  const n = opts.compoundsPerYear ?? 365;
  const apy = Math.pow(1 + apr / n, n) - 1;
  return { apr, apy, inflation, bondedRatio, communityTax, blockFactor, commission, validators };
}
