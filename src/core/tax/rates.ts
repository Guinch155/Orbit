import { Dec } from "../decimal/decimal";

/**
 * TAUX de l'impôt français sur les plus-values, par année de revenus. La liste vérifiée est publiée dans le dépôt
 * (data/fiscalite.json) et relue par toutes les versions : un taux qui change ne demande pas de mise à jour d'Orbit.
 * Après une modification ici : `npx tsx scripts/tax-rates-json.mts`.
 *  - impôt (PFU) : 12,8 % ;
 *  - prélèvements sociaux : 17,2 % jusqu'aux gains 2024 ; 18,6 % à partir des gains 2025 (LFSS 2026 : CSG portée de 9,2 % à
 *    10,6 %, applicable aux revenus de 2025 recouvrés par voie de rôle en 2026 — vérifié le 07/11/2026).
 * `confirmed` : dernière année de revenus dont les taux sont certains. Au-delà, ils sont dits provisoires : une loi votée en
 * fin d'année peut encore les changer (c'est arrivé pour les gains 2025).
 */
export interface TaxRates { checked: string; confirmed: number; rates: { from: number; ir: string; ps: string }[] }
export const BUILT_IN_RATES: TaxRates = { checked: "2027-01-01", confirmed: 2026, rates: [{ from: 2019, ir: "0.128", ps: "0.172" }, { from: 2025, ir: "0.128", ps: "0.186" }] };
export const ratesToJson = () => ({ format: 1, ...BUILT_IN_RATES });

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, RATE = /^0\.\d{1,4}$/;
/** Liste lue en ligne : acceptée en entier, ou refusée en entier (null). */
export function parseTaxRates(raw: string | null | undefined): TaxRates | null {
  if (!raw || raw.length > 20_000) return null;
  try {
    const j = JSON.parse(raw) as { format?: unknown; checked?: unknown; confirmed?: unknown; rates?: unknown };
    if (j.format !== 1 || typeof j.checked !== "string" || !DAY.test(j.checked) || j.checked < BUILT_IN_RATES.checked || !Number.isInteger(j.confirmed) || !Array.isArray(j.rates) || !j.rates.length || j.rates.length > 50) return null;
    const confirmed = j.confirmed as number, year = Number(j.checked.slice(0, 4));
    if (confirmed < BUILT_IN_RATES.confirmed || confirmed > year) return null;
    const rates: TaxRates["rates"] = [];
    for (const x of j.rates as Record<string, unknown>[]) {
      if (!Number.isInteger(x.from) || (x.from as number) > year + 1 || (rates.length ? (x.from as number) <= rates.at(-1)!.from : x.from !== 2019)) return null;
      if (![x.ir, x.ps].every((v) => typeof v === "string" && RATE.test(v) && Number(v) <= 0.6)) return null;
      rates.push({ from: x.from as number, ir: x.ir as string, ps: x.ps as string });
    }
    return { checked: j.checked, confirmed, rates };
  } catch { return null; }
}

/** Taux applicables aux revenus d'une année ; `provisional` : la loi peut encore les changer. */
export function ratesFor(year: number, raw?: string | null) {
  const list = parseTaxRates(raw) ?? BUILT_IN_RATES, r = list.rates.filter((x) => x.from <= year).at(-1) ?? list.rates[0]!;
  const ir = Dec.from(r.ir), ps = Dec.from(r.ps);
  return { ir, ps, total: ir.add(ps), provisional: year > list.confirmed };
}
