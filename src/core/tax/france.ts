import { yearOf } from "../dates";
import { Dec } from "../decimal/decimal";

/**
 * FISCALITÉ FRANÇAISE DES ACTIFS NUMÉRIQUES — particuliers (art. 150 VH bis CGI)
 *
 *  - Seules les cessions contre des euros (ou un bien / service) sont imposables.
 *    Les échanges crypto → crypto sans soulte sont en sursis d'imposition.
 *  - Méthode du portefeuille global, ligne par ligne comme l'annexe 2086 :
 *      PV = prix de cession net − PTA net × prix de cession / valeur globale du portefeuille
 *  - Exonération si le total des cessions de l'année du foyer ≤ 305 €.
 *  - Moins-value : imputable seulement sur les plus-values de la même année,
 *    jamais reportable.
 *  - Taux : PFU 12,8 % + prélèvements sociaux (18,6 % depuis la LFSS 2026,
 *    applicable aux plus-values déclarées à partir de 2026 ; 17,2 % avant),
 *    ou option pour le barème (case 3CN).
 * Module pur : aucune entrée/sortie, testé indépendamment.
 */

export interface TaxAcquisition {
  date: string;
  /** Euros payés (frais compris) — augmente le prix total d'acquisition */
  amount: Dec;
}

export interface TaxCessionInput {
  kind?: "payment" | "gift_sent";
  txId: string;
  date: string;
  asset: string;
  quantity: Dec;
  /** Ligne 213 : prix de cession */
  price: Dec;
  /** Ligne 214 : frais de cession */
  fees: Dec;
  /** Ligne 212 : valeur globale du portefeuille juste avant la cession (null = inconnue) */
  portfolioValue: Dec | null;
  portfolioValueSource: "calculée" | "estimée" | "saisie" | "inconnue";
  missingPrices?: string[];
}

/** Une colonne de l'annexe 2086 (soultes à 0 : non suivies). */
export interface Form2086Line extends TaxCessionInput {
  l211: string; // date
  l212: Dec | null; // valeur globale du portefeuille
  l213: Dec; // prix de cession
  l214: Dec; // frais
  l215: Dec; // prix net de frais
  l216: Dec; // soulte (0)
  l217: Dec; // prix net de soulte
  l218: Dec; // prix net de frais et de soulte
  l220: Dec; // prix total d'acquisition
  l221: Dec; // fractions de capital initial déjà imputées
  l222: Dec; // soultes antérieures (0)
  l223: Dec; // prix total d'acquisition net
  l224: Dec | null; // plus ou moins-value (null si 212 inconnue)
}

export interface TaxYearResult {
  year: number;
  acquisitionTotal: Dec;
  acquisitionUsed: Dec;
  acquisitionRemaining: Dec;
  lines: Form2086Line[];
  giftsOut: (TaxCessionInput & { fraction: Dec | null })[];
  totalCessions: Dec;
  exempt: boolean; // ≤ 305 €
  gains: Dec;
  losses: Dec;
  net: Dec; // PV − MV de l'année
  firstMissingYear: number | null;
  complete: boolean; // toutes les valeurs de portefeuille connues
  rates: { ir: Dec; ps: Dec; total: Dec };
  /** Impôt estimé au PFU (0 si exonéré ou moins-value) */
  pfu: Dec;
  /** Impôt estimé au barème pour une tranche marginale donnée (+ prélèvements sociaux) */
  bareme: (tmiPercent: number) => Dec;
}

export const EXEMPTION_THRESHOLD = Dec.from(305);

/**
 * Taux applicables aux plus-values de cession d'actifs numériques réalisées l'année `year`
 * (déclarées l'année suivante) — source unique, datée :
 *  - impôt (PFU) : 12,8 % ;
 *  - prélèvements sociaux : 17,2 % jusqu'aux gains 2024 ; 18,6 % à partir des gains 2025
 *    (LFSS 2026 : CSG portée de 9,2 % à 10,6 % sur les revenus du patrimoine, applicable aux
 *    revenus de 2025 recouvrés par voie de rôle en 2026 — vérifié le 07/11/2026).
 */
export function ratesFor(year: number) {
  const ir = Dec.from("0.128");
  const ps = year >= 2025 ? Dec.from("0.186") : Dec.from("0.172");
  return { ir, ps, total: ir.add(ps) };
}

export function computeFrenchTax(acquisitions: readonly TaxAcquisition[], cessions: readonly TaxCessionInput[], year: number, invalidFrom?: string): TaxYearResult {
  // L'historique complet compte : le prix total d'acquisition se construit depuis le début
  type Ev = { t: string; kind: 0 | 1; a?: TaxAcquisition; c?: TaxCessionInput };
  const evs: Ev[] = [
    ...acquisitions.map((a) => ({ t: a.date, kind: 0 as const, a })),
    ...cessions.map((c) => ({ t: c.date, kind: 1 as const, c })),
  ].sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : x.kind - y.kind)); // à date égale : achat avant cession

  let pta = Dec.ZERO; // ligne 220 (cumul des acquisitions)
  let used = Dec.ZERO; // ligne 221 (fractions déjà imputées)
  let firstMissingYear: number | null = null;
  const lines: Form2086Line[] = [];
  const giftsOut: TaxYearResult["giftsOut"] = [];
  // état à la fin de l'année : prix total d'acquisition et fractions déjà imputées (reste pour la suite)
  let ptaEnd = Dec.ZERO, usedEnd = Dec.ZERO;
  for (const e of evs) {
    if (yearOf(e.t) > year) continue;
    if (invalidFrom && e.t >= invalidFrom) firstMissingYear ??= yearOf(invalidFrom);
    if (e.kind === 0) {
      pta = pta.add(e.a!.amount);
      if (yearOf(e.t) <= year) ptaEnd = pta;
      continue;
    }
    const c = e.c!;
    const l215 = c.price.sub(c.fees);
    const usedBefore = used; // ligne 221 : fractions imputées lors des cessions précédentes
    const l223 = Dec.max(pta.sub(usedBefore), Dec.ZERO);
    // La valeur du portefeuille ne peut pas être inférieure au prix de cession
    const vgp = c.portfolioValue?.isPos() ? (c.portfolioValue.gte(c.price) ? c.portfolioValue : null) : null;
    let pv: Dec | null = null;
    let fraction: Dec | null = null;
    // Une fraction manquante rend toutes les fractions suivantes indéterminées.
    if (!vgp) firstMissingYear ??= yearOf(c.date);
    if (vgp && firstMissingYear === null) {
      fraction = l223.mul(c.price).div(vgp);
      pv = l215.sub(fraction);
      used = used.add(fraction);
    }
    if (yearOf(c.date) <= year) { ptaEnd = pta; usedEnd = used; }
    if (yearOf(c.date) === year) {
      if (c.kind === "gift_sent") giftsOut.push({ ...c, portfolioValue: vgp, fraction });
      else lines.push({
        ...c,
        l211: c.date,
        l212: vgp,
        l213: c.price,
        l214: c.fees,
        l215,
        l216: Dec.ZERO,
        l217: c.price,
        l218: l215,
        l220: pta,
        l221: usedBefore,
        l222: Dec.ZERO,
        l223,
        l224: pv,
      });
    }
  }
  if (invalidFrom && yearOf(invalidFrom) <= year) firstMissingYear ??= yearOf(invalidFrom);
  const yearLines = lines;
  const totalCessions = Dec.sum(yearLines.map((l) => l.l218));
  const exempt = totalCessions.lte(EXEMPTION_THRESHOLD);
  const gains = Dec.sum(yearLines.map((l) => (l.l224 && l.l224.isPos() ? l.l224 : Dec.ZERO)));
  const losses = Dec.sum(yearLines.map((l) => (l.l224 && l.l224.isNeg() ? l.l224.neg() : Dec.ZERO)));
  const net = gains.sub(losses);
  const rates = ratesFor(year);
  const taxable = exempt || !net.isPos() ? Dec.ZERO : net;
  return {
    year,
    /** prix total d'acquisition au 31/12 (case 220 de la prochaine cession), fractions déjà imputées, reste */
    acquisitionTotal: ptaEnd,
    acquisitionUsed: usedEnd,
    acquisitionRemaining: Dec.max(ptaEnd.sub(usedEnd), Dec.ZERO),
    lines: yearLines,
    giftsOut,
    totalCessions,
    exempt,
    gains,
    losses,
    net,
    firstMissingYear,
    complete: firstMissingYear === null,
    rates,
    pfu: taxable.mul(rates.total).round(2),
    bareme: (tmi: number) => taxable.mul(Dec.from(tmi).div(100).add(rates.ps)).round(2),
  };
}


export function requireCompleteTax(report: Pick<TaxYearResult, "complete">): void {
  if (!report.complete) throw new Error("Calcul incomplet. Corrige les opérations et les valeurs manquantes avant de continuer.");
}

/** Saisie de la case 212 : montant strictement positif, français ou point décimal. */
export function parseTaxPortfolioValue(value: string): Dec | null {
  const clean = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(clean) || clean.length > 60) return null;
  const amount = Dec.tryFrom(clean);
  return amount?.isPos() ? amount : null;
}
