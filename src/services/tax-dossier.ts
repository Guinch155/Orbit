import { taxCsvCell } from "../core/tax/values";
import { orRecord } from "./errors";
import { Dec } from "../core/decimal/decimal";
import { computePortfolio } from "../core/index";
import type { Transaction } from "../domain/types";
import { isPerpPnl, perpPlatform, type PortfolioApp } from "./app";
import { isNolusLease, nolusUnderlying, type NolusLease } from "../blockchain/cosmos/nolus";
import { explorerTxUrl } from "./explorers";
import { makeZip, type ZipEntry } from "./zip";
import { yearBounds, yearOf, monthKey } from "../core/dates";
import { ratesFor, requireCompleteTax } from "../core/tax/france";
import { PLATFORMS_3916_CHECKED } from "../core/tax/platforms";
import { TAX_LABELS } from "../core/tax/operations";
import { PdfDoc } from "./pdf";

/**
 * DOSSIER DE JUSTIFICATIFS FISCAUX d'une année : ce que l'administration peut
 * demander lors d'un contrôle, en un seul fichier ZIP. Tout est recalculé à
 * partir des données d'Orbit ; les relevés d'origine sont joints tels quels.
 */

const STABLES = new Set(["usdc", "usdt", "dai", "fdusd", "busd", "eurc", "eure", "usde", "pyusd", "tusd", "usdp", "noble-usdc"]);
const n2 = (d: Dec | null | undefined) => (d ? d.toFixed(2).replace(".", ",") : "");
/** quantité signée lisible : 2 décimales au-delà de 1, sinon les chiffres utiles (0,00053 BTC, pas « 0,00 ») */
const signedQty = (d: Dec) => (d.isNeg() ? "-" : "+") + (d.abs().cmp(Dec.ONE) >= 0 ? d.abs().toFixed(2) : d.abs().toString()).replace(".", ",");
const nq = (d: Dec | string | null | undefined) => (d === null || d === undefined || d === "" ? "" : Dec.from(d).toString().replace(".", ","));
const day = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
/** CSV au format français (séparateur « ; », virgule décimale), avec BOM pour Excel. */
const csv = (rows: (string | number)[][]) => "\uFEFF" + rows.map((r) => r.map(taxCsvCell).join(";")).join("\r\n");
/** Quantité lisible : au plus 6 chiffres significatifs, sans zéros inutiles (ex. 0,086300 → 0,0863). */
const nice = (d: Dec | string | null | undefined) => {
  if (d === null || d === undefined || d === "") return "";
  const x = Number(Dec.from(d).toString());
  const r = Math.abs(x) >= 1000 ? x.toFixed(2) : x.toPrecision(6);
  return Number(r).toLocaleString("fr-FR", { maximumFractionDigits: 6 }).replace(/\u202f/g, " ");
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface Gathered {
  year: number;
  report: Awaited<ReturnType<PortfolioApp["taxReport"]>>;
  swaps: { date: string; out: string; in: string; value: Dec | null; where: string; stable: boolean }[];
  fiat: { date: string; label: string; amount: Dec; cumul: Dec; where: string }[];
  fiatCumul: Dec;
  yearEnd: { token: string; where: string; qty: string; price: Dec | null; value: Dec | null }[];
  yearEndTotal: Dec;
  yearEndDebt: Dec;
  wallets: { name: string; kind: string; address: string; period: string }[];
  perpMonths: { month: string; platform: string; usdc: string; eur: string; rate: string }[];
  usdc: (d: Dec) => string;
  sym: (a: string) => string;
  anon: boolean;
}

export interface DossierOptions {
  /**
   * Adresses masquées : chaque adresse devient « Adresse n°k (réseau) », les
   * hashes et liens d'explorateur sont retirés (un hash suffit à retrouver une
   * adresse), les notes sont nettoyées, les relevés d'origine ne sont pas joints.
   */
  anonymize?: boolean;
}
/** Adresses (bech32 Cosmos, 0x EVM) et hashes de transaction dans un texte libre. */
const ADDR_RE = /\b[a-z]{2,12}1[02-9ac-hj-np-z]{38,90}\b|\b0x[0-9a-fA-F]{40}\b/g;
const HASH_RE = /\b(0x)?[0-9a-fA-F]{64}\b/g;
export const scrub = (s: string) => s.replace(HASH_RE, "[hash masqué]").replace(ADDR_RE, "[adresse masquée]");

/** Rapport PDF lisible : ce qu'il faut déclarer, puis les justificatifs, en langage simple. */
function taxPdf(x: Gathered): Uint8Array {
  const { year, report } = x;
  const Y = String(year);
  const eur = (d: Dec | null | undefined) => (d ? `${d.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €` : "—");
  const doc = new PdfDoc(`Orbit · dossier fiscal ${Y}${x.anon ? " · adresses masquées" : ""} · établi le ${new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`);
  doc.h1(`Dossier fiscal ${Y} — cryptomonnaies`);
  if (x.anon) doc.p("Version aux adresses masquées : tes adresses publiques sont remplacées par « Adresse n°… », sans hash ni lien d'explorateur. Tes wallets personnels (auto-garde) n'ont pas à être déclarés ; les comptes étrangers concernés se déclarent (3916-bis).", { size: 9, color: "#3b2f8f" });
  doc.p(`Revenus ${Y}, à déclarer au printemps ${year + 1}. Document établi par Orbit à partir de tes adresses publiques et de tes relevés de plateformes. Il t'aide à déclarer et à justifier, mais ne remplace pas l'avis d'un professionnel.`, { color: "#555560" });

  // ── En résumé ──
  const taxable = report.exempt ? 0 : report.lines.length;
  const exempt = report.exempt && report.lines.length > 0;
  const r = ratesFor(year);
  const rateLabel = `${(Number(r.total.mul(1000).toFixed(0)) / 10).toLocaleString("fr-FR")} % (prélèvement forfaitaire unique : ${(Number(r.ir.mul(1000).toFixed(0)) / 10).toLocaleString("fr-FR")} % d'impôt + ${(Number(r.ps.mul(1000).toFixed(0)) / 10).toLocaleString("fr-FR")} % de prélèvements sociaux)`;
  const summary = [
    exempt ? `Cessions exonérées : ligne 51 = ${eur(report.totalCessions)} (seuil de 305 €).` : taxable
      ? `Cessions imposables : ${taxable} cession${taxable > 1 ? "s" : ""}. Résultat net : ${eur(report.net)} — ${report.net.isNeg() ? "une moins-value (case 3BN)" : "une plus-value (case 3AN), imposée à " + rateLabel}.`
      : "Cessions imposables : aucune. Aucune vente ou paiement en crypto qualifié cette année : rien à reporter sur l'annexe 2086 au titre de ces cessions.",
    `Échanges entre cryptos : ${x.swaps.length} (dont ${x.swaps.filter((r) => r.stable).length} vers des stablecoins). Ils ne sont PAS imposables : rien à déclarer pour eux.`,
    report.exchanges.length ? `Comptes à déclarer (formulaire 3916-bis) : ${report.exchanges.map((e) => e.name).join(", ")}. Un formulaire par compte, même sans aucune vente.` : "Aucun compte étranger confirmé dans Orbit.",
    report.derivatives.events ? `Futures et perpétuels : ${report.derivatives.eur.isNeg() ? "perte" : "gain"} de ${eur(report.derivatives.eur.abs())} au cours de chaque jour (${report.derivatives.byPlatform.map((p) => `${p.platform} ${signedQty(p.net)} ${p.asset}`).join(", ")})${report.derivatives.unpriced ? ` — ${report.derivatives.unpriced} jour(s) sans cours, non convertis` : ""}. Ce ne sont pas des ventes de cryptos (hors annexe 2086), mais ces gains sont en principe imposables, selon un régime propre (bénéfices non commerciaux ou plus-values sur instruments financiers, selon ta situation) : à déclarer à part, à vérifier avec un professionnel (détail jour par jour : fichier 09).` : "Futures et perpétuels : aucun cette année.",
    report.income.count
      ? report.income.mode === "income"
        ? `Rewards de staking et airdrops : ${recus(report.income.count)}, ${eur(report.income.value)} à leur valeur du jour. Méthode choisie : revenus à la réception — à déclarer en case 5KU (base imposable après abattement de 34 %, au moins 305 € : ${eur(report.income.taxableBase)}).`
        : `Rewards de staking et airdrops : ${recus(report.income.count)} (valeur à la réception : ${eur(report.income.value)}). Méthode choisie : prix d'acquisition 0 € — l’administration classe le staking en BNC ; ce choix s’en écarte.`
      : "Rewards de staking et airdrops : aucun reçu cette année.",
    `Prix total d'acquisition (fin ${Y}) : ${eur(report.acquisitionTotal)} (achats en euros, frais compris, dons reçus${report.income.mode === "income" ? ", et rewards déclarés en revenus" : ""}) ; déjà imputé sur tes cessions et dons faits : ${eur(report.acquisitionUsed)} ; reste pour tes prochaines cessions : ${eur(report.acquisitionRemaining)}.`,
  ];
  doc.box("En résumé", summary.map((l) => `•  ${l}`));

  // ── Ce que tu dois reporter ──
  doc.h2("Ce que tu dois reporter sur ta déclaration");
  if (taxable) {
    doc.p("1. Formulaire 2086 (annexe) : une colonne par cession, avec les montants du tableau « Tes cessions imposables » ci-dessous (cases 211 à 224).", { indent: 6 });
    doc.p(`2. Déclaration de revenus (2042 C) : ${report.net.isNeg() ? `case 3BN, ${eur(report.net.abs())} de moins-value` : `case 3AN, ${eur(report.net)} de plus-value`}.`, { indent: 6 });
  } else if (exempt) doc.p("Annexe 2086 : uniquement les lignes 213 à 218 et 51 (cessions exonérées).", { indent: 6 });
  else doc.p("Aucune cession à reporter sur le formulaire 2086.", { indent: 6 });
  let n = taxable ? 3 : 1;
  if (report.income.mode === "income" && report.income.count) {
    doc.p(`${n}. Déclaration complémentaire (2042-C-PRO), revenus non commerciaux non professionnels, case 5KU (régime micro-BNC) : ${eur(report.income.value)} — la valeur de tes rewards le jour de leur réception. L'administration applique elle-même l'abattement de 34 % (au moins 305 €).`, { indent: 6 });
    n++;
  }
  if (report.exchanges.length) {
    doc.p(`${n}. Formulaire 3916-bis : un par compte, même sans vente, même clos dans l'année (et case 8UU). Ce qui compte est la société nommée dans tes conditions générales :`, { indent: 6 });
    for (const e of report.exchanges) doc.p(`• ${e.name} : ouverture ${e.opened || "à compléter"}${e.closed ? ", clôture " + e.closed : ""}${e.platform?.entity ? ` — proposition : ${[e.platform.entity, e.platform.address, e.platform.country].filter(Boolean).join(", ")}` : ""}${e.platform?.note ? `. ${e.platform.note}` : ""}`, { indent: 10 });
    doc.p(`Propositions d'après le nom du compte (${PLATFORMS_3916_CHECKED}) : vérifie la société, son adresse et son pays dans les documents du compte, et ajoute ton identifiant.`, { indent: 10 });
  }
  if (report.unclassifiedAccounts.length) doc.p(`Comptes à vérifier : ${report.unclassifiedAccounts.map(e => e.name).join(", ")}. Liste 3916-bis non confirmée.`, { indent: 6 });
  if (report.giftsReceived.length || report.giftsOut.length) {
    doc.p("Dons (hors plus-values) : droits de donation éventuels à vérifier séparément.", { indent: 6 });
    for (const g of report.giftsReceived) doc.p(`Don reçu ${day(g.date)} : ${g.value ?? "?"} EUR (acquisition).`, { indent: 10 });
    for (const g of report.giftsOut) doc.p(`Don fait ${day(g.date)} : ${eur(g.price)}, fraction de capital retirée ${g.fraction ? eur(g.fraction) : "?"}.`, { indent: 10 });
  }
  if (report.derivatives.events) doc.p(`Produits dérivés (futures, perpétuels) : résultat de l'année ${report.derivatives.eur.isNeg() ? "−" : "+"}${eur(report.derivatives.eur.abs())}. En principe imposable, hors annexe 2086, selon un régime propre qui dépend de ta situation : montre la page « Ton trading » à un professionnel.`, { indent: 6 });

  // ── Ventes imposables ──
  doc.h2(exempt ? "Tes cessions exonérées" : "Tes cessions imposables");
  if (taxable) {
    doc.table(
      [{ title: "Date", width: 70 }, { title: "Prix de cession", width: 80, align: "right" }, { title: "Valeur de tout ton portefeuille", width: 110, align: "right" }, { title: "Prix d'acquisition", width: 90, align: "right" }, { title: "Plus ou moins-value", width: 95, align: "right" }],
      report.lines.map((l) => [new Date(l.l211).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }), eur(l.l213), eur(l.l212), eur(l.l223), eur(l.l224)]),
      { totalRow: ["Total", "", "", "", eur(report.net)] },
    );
    doc.p("En France, la plus-value se calcule sur l'ensemble de ton portefeuille : prix de cession net − (prix d'acquisition net × prix de cession ÷ valeur globale juste avant la cession).", { size: 8.5, color: "#666670" });
  }
  if (report.lines.length) {
    // Annexe 2086 telle qu'à l'écran de impots.gouv : une colonne par cession, en euros entiers
    doc.h2("Annexe 2086 à recopier, case par case");
    doc.p(`Nombre de cessions : ${report.lines.length}. Montants en euros, arrondis à l'unité comme sur la déclaration. Cases 216 et 222 (soultes) : 0.`, { size: 9.5 });
    const whole = (d: Dec | null) => (d === null ? "à compléter" : Math.round(d.toNumber()).toLocaleString("fr-FR"));
    const CASES: [string, (l: (typeof report.lines)[number]) => string][] = [
      ["211 Date de la cession", (l) => new Date(l.l211).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })],
      ["212 Valeur globale du portefeuille", (l) => whole(l.l212)],
      ["213 Prix de cession", (l) => whole(l.l213)],
      ["214 Frais de cession", (l) => whole(l.l214)],
      ["215 Prix net de frais", (l) => whole(l.l215)],
      ["216 Soulte reçue ou versée", () => "0"],
      ["217 Prix net de soulte", (l) => whole(l.l217)],
      ["218 Prix net de frais et de soulte", (l) => whole(l.l218)],
      ["220 Prix total d'acquisition", (l) => whole(l.l220)],
      ["221 Fractions de capital déjà imputées", (l) => whole(l.l221)],
      ["222 Soultes reçues antérieurement", () => "0"],
      ["223 Prix total d'acquisition net", (l) => whole(l.l223)],
      ["224 Plus ou moins-value", (l) => whole(l.l224)],
    ];
    for (let i = 0; i < report.lines.length; i += 3) {
      const chunk = report.lines.slice(i, i + 3);
      doc.table(
        [{ title: "Case", width: 190 }, ...chunk.map((_, j) => ({ title: `Cession ${i + j + 1}`, width: 95, align: "right" as const }))],
        CASES.filter(([label]) => !exempt || /^21[3-8] /.test(label)).map(([label, f]) => [label, ...chunk.map(f)]),
      );
    }
    doc.p(`Ligne 51 : ${whole(report.totalCessions)} € (total des lignes 218).`, { size: 9.5 });
    if (!exempt) doc.p(`Report automatique en ligne : ${report.net.isNeg() ? `case 3BN = ${whole(report.net.abs())}` : `case 3AN = ${whole(report.net)}`} (déclaration 2042 C). ${year >= 2023 ? "Barème au lieu de la flat tax : cocher la case 3CN (option globale)." : ""}`, { size: 9.5 });
  } else doc.p("Aucune vente contre des euros (ni achat d'un bien ou d'un service avec des cryptos) en " + Y + ".");

  // ── Échanges non imposables ──
  doc.h2("Tes échanges entre cryptos (non imposables)");
  doc.p("Échanger une crypto contre une autre — y compris contre un stablecoin comme l'USDC ou l'USDT — n'est pas imposable en France (sursis d'imposition, article 150 VH bis du CGI). Ils sont listés ici pour le prouver en cas de contrôle.", { size: 9.5 });
  if (x.swaps.length) doc.table(
    [{ title: "Date", width: 70 }, { title: "Cédé", width: 120 }, { title: "Reçu", width: 120 }, { title: "Valeur", width: 70, align: "right" }, { title: "Où", width: 90 }],
    x.swaps.map((r) => [r.date, r.out, r.in + (r.stable ? " *" : ""), eur(r.value), r.where]),
  );
  if (x.swaps.some((r) => r.stable)) doc.p("* reçu en stablecoin (USDC, USDT…) : échange entre cryptos, non imposable.", { size: 8.5, color: "#666670" });
  else doc.p("Aucun échange cette année.");

  // ── Rewards de staking ──
  if (report.income.count) {
    const inc = report.income;
    doc.h2("Tes rewards de staking et airdrops");
    doc.p(inc.mode === "income"
      ? "Méthode choisie : revenus imposables à la réception (bénéfices non commerciaux). Chaque reward est compté pour sa valeur en euros le jour où il est arrivé dans ton wallet ; cette valeur s'ajoute ensuite à ton prix d'acquisition, pour ne pas être taxée une deuxième fois à la vente."
      : "Méthode choisie : prix d'acquisition 0 €. L’administration classe le staking en BNC à la mise à disposition ; ce choix s’en écarte. Le détail ci-dessous est fourni pour information et pour justifier les quantités détenues.", { size: 9.5 });
    doc.table(
      [{ title: "Mois", width: 120 }, { title: "Réceptions", width: 80, align: "right" }, { title: "Valeur à la réception", width: 120, align: "right" }],
      inc.byMonth.map((m) => [new Date(m.key + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }), String(m.count), eur(m.value)]),
      { totalRow: ["Total", String(inc.count), eur(inc.value)] },
    );
    doc.table(
      [{ title: "Token", width: 90 }, { title: "Quantité reçue", width: 120, align: "right" }, { title: "Valeur à la réception", width: 120, align: "right" }],
      inc.byToken.map((t) => [x.sym(t.key), nice(t.qty), eur(t.value)]),
    );
    if (inc.unpriced) doc.p(`${inc.unpriced} réception(s) sans cours connu ne sont pas comptées dans ces totaux (voir le fichier 10 du dossier complet).`, { size: 8.5, color: "#666670" });
  }

  // ── Euros versés ──
  doc.h2("Les euros que tu as versés");
  doc.p(`Suivi de trésorerie : chaque achat payé en euros (frais compris, en plus) et chaque vente encaissée (en moins), depuis le début. Ce n'est PAS ton prix d'acquisition fiscal : celui-ci (case 220) inclut notamment les achats et dons reçus (${eur(report.acquisitionTotal)} fin ${Y}), diminué des fractions de capital des cessions et dons faits (case 221).`, { size: 9.5 });
  doc.table(
    [{ title: "Date", width: 70 }, { title: "Opération", width: 150 }, { title: "Montant", width: 80, align: "right" }, { title: "Total versé", width: 85, align: "right" }, { title: "Plateforme", width: 85 }],
    x.fiat.map((r) => [r.date, r.label, eur(r.amount), eur(r.cumul), r.where]),
    { totalRow: ["", "Investi net (achats − ventes)", "", eur(x.fiatCumul), ""] },
  );

  // ── Soldes au 31/12 ──
  doc.h2(`Ce que tu détenais au 31 décembre ${Y}`);
  doc.table(
    [{ title: "Token", width: 70 }, { title: "Où", width: 150 }, { title: "Quantité", width: 95, align: "right" }, { title: "Prix ce jour-là", width: 85, align: "right" }, { title: "Valeur", width: 85, align: "right" }],
    x.yearEnd.map((r) => [r.token, r.where, r.qty, r.price ? eur(r.price) : "inconnu", eur(r.value)]),
    { totalRow: ["Total des actifs", "", "", "", eur(x.yearEndTotal)] },
  );
  if (x.yearEndDebt.isPos()) doc.p(`Dette des leases Nolus encore ouverts (capital emprunté, hors intérêts courus) : −${eur(x.yearEndDebt)} ; valeur nette : ${eur(x.yearEndTotal.sub(x.yearEndDebt))}. La dette n'est pas déduite de la valeur du portefeuille de l'annexe 2086 (case 212).`, { size: 9 });

  // ── Wallets et comptes ──
  doc.h2("Tes wallets et comptes");
  doc.table(
    [{ title: "Nom", width: 95 }, { title: "Type", width: 110 }, { title: "Adresse publique", width: 170 }, { title: "Activité", width: 110 }],
    x.wallets.map((w) => [w.name, w.kind, w.address || "—", w.period]),
  );

  // ── Produits dérivés ──
  if (x.perpMonths.length) {
    doc.h2("Ton trading de futures et perpétuels");
    doc.p("Résultat de tes positions à levier (gains et pertes à la clôture, frais, financement, liquidations), tel que calculé par chaque plateforme dans la monnaie du contrat, regroupé par mois ; chaque résultat est converti en euros au cours de sa monnaie (USDT, BTC…) le jour où il a été réalisé (cours de chaque jour dans le fichier 09 ; ici, le cours moyen du mois). Ce ne sont pas des ventes de cryptos (hors annexe 2086). Détail jour par jour : fichier 09.", { size: 9.5 });
    doc.table([{ title: "Mois", width: 84 }, { title: "Plateforme", width: 70 }, { title: "Résultat", width: 104, align: "right" }, { title: "Cours moyen", width: 80, align: "right" }, { title: "En euros", width: 84, align: "right" }], x.perpMonths.map((m) => [m.month, m.platform, m.usdc, m.rate, m.eur]));
  }

  // ── Méthode et lexique ──
  doc.h2("Comment c'est calculé (méthode, à joindre en cas de contrôle)");
  doc.p("Les données viennent directement des blockchains (lecture de tes adresses publiques) et des relevés de tes plateformes, joints au dossier complet tels qu'importés. Les valeurs en euros utilisent le cours du jour de chaque opération.", { size: 9.5 });
  doc.p("Base légale : article 150 VH bis du Code général des impôts (cessions d'actifs numériques par un particulier), déclarées sur l'annexe 2086 ; comptes tenus par une plateforme établie à l'étranger : article 1649 bis C (formulaire 3916-bis).", { size: 9.5 });
  doc.p("Plus ou moins-value de chaque cession (méthode du portefeuille global) = prix de cession net de frais − [prix total d'acquisition net × prix de cession ÷ valeur globale du portefeuille juste avant la cession]. Le prix total d'acquisition est la somme des euros versés pour acquérir des actifs numériques (frais d'achat compris), diminuée des fractions déjà imputées lors des cessions précédentes (cases 220, 221, 223).", { size: 9.5 });
  doc.p(`Valeur globale du portefeuille (case 212) : quantités détenues sur tous tes wallets et comptes une seconde avant la cession × cours du marché à ce moment (sources : CoinGecko, DefiLlama, Binance, et les pools d'Osmosis pour les tokens Cosmos), sauf valeur saisie par toi (indiquée « saisie »). Elle ne peut pas être inférieure au prix de cession.`, { size: 9.5 });
  doc.p(`Ne sont pas des cessions imposables : les échanges entre actifs numériques, stablecoins compris (sursis d'imposition), et les transferts entre tes propres wallets et comptes. Exonération si le total des cessions de l'année du foyer ne dépasse pas 305 €. Les contrats perpétuels (produits dérivés) sont présentés à part, hors annexe 2086. Rewards de staking : ${report.income.mode === "income" ? "imposés à la réception (BNC, case 5KU) à leur valeur du jour ; cette valeur s'ajoute au prix d'acquisition" : "comptés pour 0 € dans ce mode, qui s’écarte du traitement BNC retenu par l’administration"}.`, { size: 9.5 });
  doc.p(`Taux appliqués aux plus-values de ${Y} : ${(ratesFor(year).ir.toNumber() * 100).toFixed(1).replace(".", ",")} % d'impôt + ${(ratesFor(year).ps.toNumber() * 100).toFixed(1).replace(".", ",")} % de prélèvements sociaux (flat tax), ${year >= 2023 && !report.exempt ? "ou barème progressif sur option (case 3CN)." : "."} Montants arrondis à l'euro sur la déclaration.`, { size: 9.5 });
  if (report.inputWarnings.length || report.nearbyPrices.length) doc.p(`À vérifier : ${[report.inputWarnings.length ? `${report.inputWarnings.length} opération(s) avec des frais ou une récompense sans cours en euros, non comptés` : "", report.nearbyPrices.length ? `${report.nearbyPrices.length} cours pris au dernier jour connu (3 jours avant au plus), faute de cours le jour même` : ""].filter(Boolean).join(" ; ")}.`, { size: 9 });
  doc.p("Limites : Orbit est un outil d'aide, pas un conseil fiscal. Les données manquantes ne sont jamais inventées : un coût d'acquisition inconnu est signalé, un cours introuvable est indiqué comme tel. Ce rapport ne remplace pas l'avis d'un professionnel.", { size: 9 });
  doc.p(`Lexique — Cession : vente contre des euros, ou achat d'un bien ou d'un service avec des cryptos. Prix d'acquisition : total des achats payés en euros, frais compris, et acquisitions à titre gratuit (case 220), diminué des fractions de capital imputées sur les cessions et dons faits (case 221). Stablecoin : crypto dont le cours suit le dollar ou l'euro (USDC, USDT…). Staking : rémunération reçue pour bloquer des cryptos ; ${report.income.mode === "income" ? "déclarée en revenus à sa valeur du jour de réception, cette valeur s'ajoute à ton prix d'acquisition" : "reçue gratuitement, elle entre pour 0 € dans ton prix d'acquisition"}.`, { size: 9 });
  return doc.render();
}

/** Nature d'une opération, en français, pour le journal (04) : un contrôleur ne lit pas « TRANSFER_IN ». */
const TYPE_FR: Record<string, string> = {
  BUY: "Achat", SELL: "Vente", SWAP: "Échange", TRANSFER_IN: "Réception", TRANSFER_OUT: "Envoi", INTERNAL_TRANSFER: "Transfert entre tes comptes",
  STAKING_REWARD: "Récompense (staking, intérêts)", AIRDROP: "Airdrop", FEE: "Frais", DEPOSIT: "Dépôt", WITHDRAWAL: "Retrait",
  DELEGATE: "Délégation (staking)", UNDELEGATE: "Fin de délégation", REDELEGATE: "Redélégation", OTHER: "Autre",
};
const typeFr = (t: Transaction) => (isPerpPnl(t) ? (t.type === "SELL" ? "Perte de trading (futures, perpétuels)" : "Gain de trading (futures, perpétuels)") : TYPE_FR[t.type] ?? t.type);
/** « 1 reçu », « 3 reçus » */
const recus = (n: number) => `${n} reçu${n > 1 ? "s" : ""}`;

export async function buildTaxDossier(app: PortfolioApp, year: number, opts: DossierOptions = {}): Promise<{ name: string; zip: Uint8Array; pdf: Uint8Array; files: string[] }> {
  const anon = !!opts.anonymize;
  const Y = String(year);
  const { start, end } = yearBounds(year);
  const inYear = (t: { timestamp: string }) => t.timestamp >= start && t.timestamp < end;
  const [report, all, wallets, d, settings] = await Promise.all([app.taxReport(year), app.activeTransactions(), app.repos.wallets.all(), app.dashboard(), app.settings()]);
  requireCompleteTax(report);
  const W = new Map(wallets.map((w) => [w.id, w]));
  const sym = (a: string | null | undefined) => (a ? d.symbols.get(a) ?? a.toUpperCase() : "");
  const wName = (id: string | null | undefined) => (id ? W.get(id)?.name ?? "" : "");
  // version masquée : une étiquette neutre par adresse, stable dans tout le dossier
  const alias = new Map(wallets.filter((w) => w.address).map((w, i) => [w.id, `Adresse n°${i + 1} (${w.network})`]));
  const wAddr = (id: string | null | undefined) => (id ? (anon ? (W.get(id)?.address ? alias.get(id)! : "") : W.get(id)?.address ?? "") : "");
  const hashOf = (t: Transaction) => (anon ? "" : t.txHash ?? "");
  const noteOf = (t: Transaction) => { const n = (t.notes ?? "").replace(/\s+/g, " "); return anon ? scrub(n) : n; };
  const net = (t: Transaction) => (t.source.startsWith("sync:") ? t.source.slice(5) : t.walletId ? W.get(t.walletId)?.network ?? "" : "");
  const link = (t: Transaction) => (!anon && t.txHash && net(t) ? explorerTxUrl(net(t), t.txHash) ?? "" : "");
  const origin = (t: Transaction) => t.source === "manual" ? "saisie manuelle" : t.source.startsWith("import:binance") ? "relevé Binance" : t.source.startsWith("import:swissborg") ? "relevé SwissBorg" : t.source.startsWith("import:ledger") ? "export Ledger Live" : t.source.startsWith("import:chain") ? "export d'adresse" : t.source.startsWith("import") ? "import" : t.source.startsWith("sync:") ? "blockchain (lecture directe)" : isPerpPnl(t) ? `résultat de trading (${perpPlatform(t)})` : t.source;
  const files: ZipEntry[] = [];
  const yearTx = all.filter(inYear);

  // 02 · annexe 2086, ligne par ligne
  files.push({ name: `02_annexe-2086-${Y}.csv`, data: await app.exportForm2086Csv(year) });

  // 03 · toutes les cessions et tous les échanges de l'année, imposables ou non
  // les résultats de futures / perpétuels n'en sont pas (ni cession ni échange) : fichier 09
  const disposals = yearTx.filter((t) => (t.type === "SELL" || t.type === "SWAP" || report.operations.get(t.id)?.kind === "payment" || report.operations.get(t.id)?.kind === "gift_sent") && !isPerpPnl(t));
  files.push({
    name: `03_cessions-et-echanges-${Y}.csv`,
    data: csv([
      ["Date (heure de Paris)", "Nature", "Imposable (annexe 2086)", "Token cédé", "Quantité cédée", "Token reçu", "Quantité reçue", "Valeur en € au moment de l'opération", "Wallet / plateforme", "Adresse", "Hash", "Lien explorateur", "Source de la donnée"],
      ...disposals.map((t) => {
        const perp = isPerpPnl(t);
        const toStable = t.type === "SWAP" && STABLES.has(t.counterAsset ?? "");
        const op = report.operations.get(t.id);
        const nature = op ? TAX_LABELS[op.kind] : perp ? "Résultat de trading de produits dérivés" : t.type === "SELL" ? "Vente contre des euros" : toStable ? "Échange contre un stablecoin (crypto → crypto)" : "Échange crypto → crypto";
        const taxable = op?.kind === "gift_sent" ? "Non (don)" : op?.kind === "payment" ? report.exempt ? "Non (seuil de 305 €)" : "Oui" : perp ? "Non (produits dérivés, régime distinct)" : t.type === "SELL" ? report.exempt ? "Non (seuil de 305 €)" : "Oui" : "Non (sursis d'imposition, art. 150 VH bis)";
        return [day(t.timestamp), nature, taxable, sym(t.asset), nq(t.quantity), t.type === "SWAP" ? sym(t.counterAsset) : t.type === "SELL" ? "EUR" : "", t.type === "SWAP" ? nq(t.counterQuantity) : t.type === "SELL" ? (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? "cours EUR à compléter" : n2(report.euroValues.get(t.id)?.value ?? null)) : "", (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? "cours EUR à compléter" : n2(report.euroValues.get(t.id)?.value ?? null)), wName(t.walletId), wAddr(t.walletId), hashOf(t), link(t), origin(t)];
      }),
    ]),
  });

  // 04 · journal complet de l'année, tous wallets confondus
  files.push({
    name: `04_journal-des-transactions-${Y}.csv`,
    data: csv([
      ["Date (heure de Paris)", "Type", "Token", "Quantité", "Token reçu (échange)", "Quantité reçue", "Valeur en €", "Frais", "Token des frais", "Wallet", "Réseau", "Adresse", "Vers / depuis (wallet)", "Hash", "Lien explorateur", "Source de la donnée", "Note"],
      ...yearTx.map((t) => [day(t.timestamp), (report.operations.has(t.id) ? TAX_LABELS[report.operations.get(t.id)!.kind] : typeFr(t)), sym(t.asset), nq(t.quantity), sym(t.counterAsset), nq(t.counterQuantity), (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? "cours EUR à compléter" : n2(report.euroValues.get(t.id)?.value ?? null)), nq(t.feeAmount), t.feeAsset ? (/^[A-Z]{3}$/.test(t.feeAsset) ? t.feeAsset : sym(t.feeAsset)) : "", wName(t.walletId), net(t), wAddr(t.walletId), wName(t.counterWalletId), hashOf(t), link(t), origin(t), noteOf(t)]),
    ]),
  });

  // 05 · euros versés et récupérés depuis le début (suivi de trésorerie, PAS le prix d'acquisition fiscal)
  const fiat = all.filter((t) => t.timestamp < end && report.euroValues.get(t.id)?.value != null && !isPerpPnl(t) && (t.type === "BUY" || t.type === "SELL"));
  let cum = Dec.ZERO;
  files.push({
    name: `05_versements-en-euros-jusqu-a-fin-${Y}.csv`,
    data: csv([
      ["Date (heure de Paris)", "Sens", "Montant en € (frais compris)", "Cumul versé net", "Token", "Quantité", "Plateforme", "Source de la donnée"],
      ...fiat.map((t) => {
        const fee = report.euroValues.get(t.id)!.fee ?? Dec.ZERO;
        const v = t.type === "BUY" ? report.euroValues.get(t.id)!.value!.add(fee) : report.euroValues.get(t.id)!.value!.sub(fee).neg();
        cum = cum.add(v);
        return [day(t.timestamp), t.type === "BUY" ? "Achat (euros versés)" : "Vente (euros récupérés)", n2(v.abs()), n2(cum), sym(t.asset), nq(t.quantity), wName(t.walletId), origin(t)];
      }),
    ]),
  });

  // 06 · comptes ouverts auprès de plateformes (formulaire 3916-bis)
  const accountRows = [...report.exchanges, ...report.unclassifiedAccounts].map((e) => {
    const own = all.filter(t => t.walletId === e.id || t.counterWalletId === e.id).map(t => t.timestamp).sort();
    return [e.status === "foreign" ? "oui" : "à vérifier", "Compte d'actifs numériques", "Titulaire du compte", e.platform?.entity ?? "", e.platform?.address ?? "", e.platform?.country ?? "", e.platform?.url ?? "", "", e.opened || (e.firstOperation ? `à compléter (au plus tard ${day(e.firstOperation)})` : "à compléter"), e.closed && e.closed <= `${year}-12-31` ? e.closed : "", "Privé", e.name, own[own.length - 1] ? day(own[own.length - 1]!) : "", own.filter(x => yearOf(x) === year).length, ["Organisme et pays proposés d'après le nom : à confirmer dans les documents du compte", e.platform?.note].filter(Boolean).join(". ")];
  });
  files.push({ name: `06_comptes-3916-bis-${Y}.csv`, data: csv([["À déclarer ?", "Nature du compte", "Modalité de détention", "Désignation de l'organisme gestionnaire", "Adresse", "Pays", "URL du site", "Numéro de compte", "Date d'ouverture saisie", "Date de clôture (si clos)", "Usage", "Plateforme (Orbit)", "Dernière opération connue", `Opérations en ${Y}`, "Note"], ...accountRows]) });
  files.push({ name: `11_dons-${Y}.csv`, data: csv([["Date", "Nature", "Token", "Valeur en euros", "Valeur globale du portefeuille", "Fraction de capital retirée"],
    ...report.giftsReceived.map(g => [day(g.date), "Don reçu", sym(g.asset), n2(g.value ? Dec.from(g.value) : null), "", ""]),
    ...report.giftsOut.map(g => [day(g.date), "Don fait", sym(g.asset), n2(g.price), n2(g.portfolioValue), n2(g.fraction)])]) });

  // 07 · wallets et adresses (auto-garde et plateformes)
  files.push({
    name: "07_wallets-et-adresses.csv",
    data: csv([
      ["Nom", "Type", "Réseau", "Adresse publique", "Première activité connue", "Dernière activité connue", `Opérations en ${Y}`],
      ...wallets.map((w) => {
        const own = all.filter((t) => t.walletId === w.id || t.counterWalletId === w.id).map((t) => t.timestamp).sort();
        return [w.name, w.address ? "Auto-garde (adresse publique)" : "Wallet manuel (statut fiscal dans le fichier 06)", w.network, anon ? (w.address ? alias.get(w.id)! : "") : w.address ?? "", own[0] ? day(own[0]) : "", own[own.length - 1] ? day(own[own.length - 1]!) : "", own.filter((x) => yearOf(x) === year).length];
      }),
    ]),
  });

  // 08 · soldes au 31 décembre, au prix de ce jour-là
  const ye = new Date(Date.parse(end) - 1).toISOString();
  // lease Nolus ouvert : son token est à toi, en dépôt (daté de l'ouverture) ; sa dette est donnée à part
  const leaseAdj = [...(await app.dashboard()).adjustments.filter((t) => isNolusLease(t.asset)), ...(await app.closedLeaseEntries())].filter((t) => t.timestamp <= ye);
  const ledger = computePortfolio([...all.filter((t) => t.timestamp <= ye), ...leaseAdj], new Map(), app.engineOpts(settings));
  const yeRows: (string | number)[][] = [];
  const yeData: { token: string; where: string; qty: Dec; price: Dec | null; value: Dec | null }[] = [];
  let yeTotal = Dec.ZERO;
  for (const p of ledger.positions.filter((x) => x.quantity.gt("0.000001"))) {
    const pr = await app.repos.prices.nearest(isNolusLease(p.asset) ? nolusUnderlying(p.asset) : p.asset, "EUR", ye, 5 * 86400000).catch(orRecord("tax-dossier.ts:248", null));
    for (const b of p.byWallet.filter((x) => x.quantity.gt("0.000001"))) {
      const v = pr ? b.quantity.mul(pr.price) : null;
      if (v) yeTotal = yeTotal.add(v);
      const where = wName(b.walletId) || (b.walletId === "__unassigned__" ? "retiré d'une plateforme vers ton adresse" : "");
      yeRows.push([sym(p.asset), where, nq(b.quantity), pr ? n2(Dec.from(pr.price)) : "prix inconnu", n2(v)]);
      yeData.push({ token: sym(p.asset), where, qty: b.quantity, price: pr ? Dec.from(pr.price) : null, value: v });
    }
  }
  // dette des leases Nolus encore ouverts au 31/12 (capital emprunté, au cours de ce jour-là)
  let yeDebt = Dec.ZERO;
  for (const [k, v] of Object.entries(settings)) {
    if (!k.startsWith("nolus_leases:")) continue;
    let leases: NolusLease[] = [];
    try { leases = JSON.parse(v || "[]") as NolusLease[]; } catch { /* illisible */ }
    for (const l of leases) {
      if (!l.openedAt || l.openedAt > ye || (l.close && l.close.at <= ye)) continue;
      const pr = await app.repos.prices.nearest(l.loan.asset, "EUR", ye, 5 * 86400000).catch(orRecord("tax-dossier.ts:dette", null));
      if (pr) yeDebt = yeDebt.add(Dec.from(l.loan.quantity).mul(pr.price));
    }
  }
  files.push({ name: `08_soldes-au-31-12-${Y}.csv`, data: csv([["Token", "Wallet", "Quantité", `Prix au 31/12/${Y} (€)`, "Valeur (€)"], ...yeRows, ["", "", "", "Total des actifs", n2(yeTotal)],
    ...(yeDebt.isPos() ? [["Dette des leases Nolus (capital emprunté, hors intérêts courus)", "", "", "", n2(yeDebt.neg())], ["", "", "", "Valeur nette", n2(yeTotal.sub(yeDebt))]] : [])]) });

  // 09 · produits dérivés (futures, perpétuels), jour par jour, avec leur valeur en € au cours du jour
  const perps = yearTx.filter(isPerpPnl);
  // chaque résultat est converti au cours de SA monnaie (USDT, BTC…) le jour où il a été réalisé ; les deux montants et le cours sont donnés
  const perpRate = await app.perpRates(perps, "EUR");
  const perpEur = new Map(perps.map((t) => [t.id, perpRate.get(t.id)?.eur ?? null]));
  const perpTotal = Dec.sum(perps.map((t) => perpEur.get(t.id) ?? Dec.ZERO));
  const rateTxt = (d: Dec) => (d.cmp(Dec.from(100)) >= 0 ? d.toFixed(2) : d.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")).replace(".", ",");
  files.push({
    name: `09_produits-derives-${Y}.csv`,
    data: csv([["Date (heure de Paris)", "Plateforme", "Nature", "Résultat", "Monnaie", "Cours de la monnaie en € (jour du résultat)", "Valeur en €", "Détail", "Wallet"],
      ...perps.map((t) => { const r = perpRate.get(t.id); return [day(t.timestamp), perpPlatform(t), t.type === "SELL" ? "Perte" : "Gain", nq(t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity)), sym(t.asset), r ? rateTxt(r.rate) : "sans cours", r ? n2(r.eur) : "", noteOf(t), wName(t.walletId)]; }),
      ...(perps.length ? [["", "", "", "", "", "", "", "", ""], ["Total de l'année", "", "", "", "", "", n2(perpTotal), perps.some((t) => perpEur.get(t.id) == null) ? "hors jours sans cours" : "", ""]] : [])]),
  });

  // 10 · rewards de staking et airdrops reçus (une ligne par réception, totaux par mois et par token)
  if (report.income.count) files.push({ name: `10_rewards-staking-${Y}.csv`, data: "\uFEFF" + (anon ? scrub(await app.exportRewardsCsv(year)) : await app.exportRewardsCsv(year)) });

  // relevés d'origine, tels qu'importés
  const imports = await app.repos.imports.all();
  const originals: string[] = [];
  for (const b of anon ? [] : imports.filter((x) => !x.undone_at)) {
    const f = await app.getImportFile(b.id);
    if (!f) continue;
    const bin = atob(f.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const name = `releves/${f.name}`;
    files.push({ name: originals.includes(name) ? `releves/${b.id}-${f.name}` : name, data: bytes });
    originals.push(name);
  }
  const missingOriginals = anon ? 0 : imports.filter((x) => !x.undone_at).length - originals.length;

  // 01 · récapitulatif lisible et imprimable
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Récapitulatif fiscal ${Y}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:32px auto;color:#111;padding:0 16px}h1{font-size:22px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #ccc;padding-bottom:4px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ddd;padding:4px 6px;text-align:left}th{background:#f4f4f4}.r{text-align:right}.muted{color:#666;font-size:12px}@media print{body{margin:0}}</style></head><body>
<h1>Récapitulatif fiscal ${Y} — actifs numériques</h1>
<p class="muted">Établi par Orbit le ${new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}. Document de travail : il ne remplace pas ta déclaration ni l'avis d'un professionnel.</p>
<h2>Plus-values de cession (formulaire 2086, régime de l'article 150 VH bis)</h2>
${!report.lines.length ? "<p>Aucune cession à reporter sur le formulaire 2086.</p>" : report.exempt ? `<p>Cessions exonérées — ligne 51 : <strong>${n2(report.totalCessions)} €</strong>.</p><table><tr><th>213</th><th>214</th><th>215</th><th>216</th><th>217</th><th>218</th></tr>${report.lines.map(l => `<tr>${[l.l213,l.l214,l.l215,l.l216,l.l217,l.l218].map(v=>`<td>${n2(v)}</td>`).join("")}</tr>`).join("")}</table>` : `<p>${report.lines.length} cession${report.lines.length > 1 ? "s" : ""} imposable${report.lines.length > 1 ? "s" : ""} (vente contre des euros ou paiement d'un bien/service). Résultat net : <strong>${esc(n2(report.net))} €</strong> ${report.net.isNeg() ? "(moins-value, case 3BN)" : "(plus-value, case 3AN)"}.</p>
${report.lines.length ? `<table><tr><th>Date</th><th class="r">Prix de cession</th><th class="r">Valeur globale du portefeuille</th><th class="r">Prix total d'acquisition net</th><th class="r">Plus ou moins-value</th></tr>${report.lines.map((l) => `<tr><td>${new Date(l.l211).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</td><td class="r">${n2(l.l213)}</td><td class="r">${n2(l.l212)}</td><td class="r">${n2(l.l223)}</td><td class="r">${n2(l.l224)}</td></tr>`).join("")}</table>` : "<p>Aucune cession imposable cette année : rien à reporter sur l'annexe 2086.</p>"}<p>Ligne 51 : ${n2(report.totalCessions)} €.</p>`}
<p class="muted">Les échanges entre actifs numériques, y compris contre des stablecoins, sont en sursis d'imposition : ils figurent dans le fichier 03 pour justification, sans être imposés.</p>
<h2>Comptes d'actifs numériques ouverts à l'étranger (formulaire 3916-bis)</h2>
${report.exchanges.length ? `<ul>${report.exchanges.map(e => `<li><strong>${esc(e.name)}</strong> — ouverture ${esc(e.opened || "à compléter")}${e.closed ? ", clôture " + esc(e.closed) : ""}</li>`).join("")}</ul>` : "<p>Aucun compte étranger confirmé.</p>"}
${report.unclassifiedAccounts.length ? `<p>Comptes à vérifier : ${esc(report.unclassifiedAccounts.map(e => e.name).join(", "))}.</p>` : ""}
<p>Vérifie la société et son pays dans les documents du compte (fichier 06).</p>
<p>Dons reçus ou faits : ${report.giftsReceived.length + report.giftsOut.length} (fichier 11, hors plus-values ; droits de donation à vérifier séparément).</p>
<h2>Rewards de staking et airdrops</h2>
${report.income.count ? `<p>${recus(report.income.count)} en ${Y}, valeur le jour de la réception : <strong>${esc(n2(report.income.value))} €</strong>. ${report.income.mode === "income" ? `Méthode choisie : <strong>revenus à la réception</strong> — case 5KU de la 2042-C-PRO : <strong>${esc(n2(report.income.value))} €</strong> (base imposable après abattement de 34 %, au moins 305 € : ${esc(n2(report.income.taxableBase))} €). Cette valeur s'ajoute au prix d'acquisition.` : "Méthode choisie : <strong>prix d'acquisition 0 €</strong> — l’administration classe le staking en BNC ; ce choix s’en écarte."}</p><table><tr><th>Mois</th><th class="r">Réceptions</th><th class="r">Valeur (€)</th></tr>${report.income.byMonth.map((m) => `<tr><td>${esc(new Date(m.key + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }))}</td><td class="r">${m.count}</td><td class="r">${esc(n2(m.value))}</td></tr>`).join("")}</table><p class="muted">Détail ligne par ligne : fichier 10.</p>` : "<p>Aucun reward reçu cette année.</p>"}
<h2>Produits dérivés (futures, perpétuels)</h2>
<p>${report.derivatives.events ? `${report.derivatives.events} jours de résultat · net <strong>${report.derivatives.eur.isNeg() ? "−" : "+"}${esc(n2(report.derivatives.eur.abs()))} €</strong> au cours de chaque jour (${report.derivatives.byPlatform.map((p) => `${esc(p.platform)} ${signedQty(p.net)} ${esc(p.asset)}`).join(" · ")})${report.derivatives.unpriced ? ` ; ${report.derivatives.unpriced} jour(s) sans cours, non convertis` : ""}. Positions à levier : ni ventes ni échanges de cryptos, hors annexe 2086 ; résultat en principe imposable selon un régime distinct (à vérifier avec un professionnel). Détail jour par jour : fichier 09.` : "Aucun cette année."}</p>
<h2>Méthode</h2>
<p class="muted">Prix total d'acquisition (case 220, fichier 02) : inclut les achats payés en euros, frais compris, et acquisitions à titre gratuit ; les fractions imputées lors des cessions et dons faits sont retranchées (case 221). Le fichier 05 n'est qu'un suivi de trésorerie (achats − ventes). Valeur globale du portefeuille : valeur de l'ensemble des actifs numériques détenus juste avant chaque cession, au cours du jour. Données lues directement sur les blockchains (adresses publiques) et dans les relevés des plateformes, joints tels qu'importés (dossier « releves »).</p>
<h2>Contenu du dossier</h2>
<table>${[["02", "Annexe 2086 ligne par ligne"], ["03", "Toutes les cessions et tous les échanges de l'année, imposables ou non"], ["04", "Journal complet des transactions de l'année, tous wallets confondus"], ["05", "Euros versés et récupérés depuis le début"], ["06", "Comptes de plateformes (3916-bis)"], ["07", "Wallets et adresses"], ["08", `Soldes au 31/12/${Y}`], ["09", "Produits dérivés, jour par jour"], ["10", "Rewards de staking et airdrops reçus, avec leur valeur le jour de la réception"], ["11", "Dons reçus et faits, fractions de capital"], ["releves/", `Relevés d'origine (${originals.length} fichier${originals.length > 1 ? "s" : ""})`]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table>
</body></html>`;
  files.unshift({ name: `01_recapitulatif-fiscal-${Y}.html`, data: html });

  files.push({
    name: "LISEZMOI.txt",
    data: [
      `Dossier de justificatifs fiscaux ${Y} — établi par Orbit le ${new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`,
      "",
      `À LIRE EN PREMIER : Orbit-rapport-fiscal-${Y}.pdf — ce que tu dois déclarer, expliqué simplement.`,
      ...(anon ? ["", "VERSION AUX ADRESSES MASQUÉES : adresses remplacées par « Adresse n°… », hashes et liens d'explorateur retirés,", "relevés d'origine non joints. Garde la version complète pour toi : c'est ta meilleure preuve en cas de contrôle."] : []),
      "",
      "Dans « donnees-detaillees » (tableaux pour un comptable ou en cas de demande de l'administration) :",
      "01  Récapitulatif lisible : ouvre-le dans un navigateur, puis Imprimer > Enregistrer en PDF.",
      "02  Annexe 2086 : ligne 51 et lignes de cession requises ; report sur 2042-C uniquement si non exonéré.",
      "03  Toutes les cessions et tous les échanges de l'année, avec la colonne « Imposable ».",
      "    Les échanges crypto → crypto (y compris vers des stablecoins) sont en sursis d'imposition.",
      "04  Journal complet de l'année : date, type, quantités, valeur, frais, wallet, adresse, hash, lien explorateur.",
      "05  Euros versés (achats) et récupérés (ventes) depuis le début : suivi de trésorerie. Le prix total d'acquisition fiscal (case 220) est dans le fichier 02.",
      "11  Dons reçus et faits : détail fiscal hors plus-values.",
      "06  Comptes de plateformes à déclarer (3916-bis) : dates saisies, comptes à vérifier ; complète la société, son pays et ton identifiant.",
      "07  Tes wallets et adresses publiques, avec leur période d'activité.",
      `08  Tes soldes au 31/12/${Y}, au prix de ce jour-là.`,
      "09  Produits dérivés (contrats perpétuels), résultat jour par jour.",
      "10  Rewards de staking et airdrops reçus : une ligne par réception, avec le cours et la valeur en euros ce jour-là, totaux par mois et par token (et montant de la case 5KU si tu les déclares en revenus).",
      `releves/  Tes relevés d'origine, tels qu'importés (${originals.length} fichier(s)).`,
      ...(missingOriginals > 0 ? [`          ${missingOriginals} relevé(s) importé(s) avec une ancienne version ne sont pas joints : Importer > Tes imports > « Joindre le fichier d'origine ».`] : []),
      "",
      "Fichiers CSV : séparateur « ; », virgule décimale (ouverture directe dans Excel ou LibreOffice).",
      "Conserve ce dossier au moins jusqu'à la fin du délai de contrôle (en général 3 ans ; davantage en cas de compte étranger non déclaré).",
    ].join("\r\n"),
  });

  // Données pour le PDF (mêmes chiffres que les tableaux)
  const short = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  let cumP = Dec.ZERO;
  const g: Gathered = {
    year, report,
    swaps: disposals.filter((t) => t.type === "SWAP").map((t) => ({ date: short(t.timestamp), out: `${nice(t.quantity)} ${sym(t.asset)}`, in: `${nice(t.counterQuantity)} ${sym(t.counterAsset)}`, value: report.euroValues.get(t.id)?.value ?? null, where: wName(t.walletId) || "—", stable: STABLES.has(t.counterAsset ?? "") })),
    fiat: fiat.map((t) => {
      const fee = report.euroValues.get(t.id)!.fee ?? Dec.ZERO;
      const v = t.type === "BUY" ? report.euroValues.get(t.id)!.value!.add(fee) : report.euroValues.get(t.id)!.value!.sub(fee).neg();
      cumP = cumP.add(v);
      return { date: short(t.timestamp), label: t.type === "BUY" ? `Achat de ${sym(t.asset)}` : `Vente de ${sym(t.asset)} (euros récupérés)`, amount: v, cumul: cumP, where: wName(t.walletId) || origin(t) };
    }),
    fiatCumul: cumP,
    yearEnd: yeData.map((r) => ({ token: r.token, where: r.where, qty: nice(r.qty), price: r.price, value: r.value })),
    yearEndTotal: yeTotal,
    yearEndDebt: yeDebt,
    wallets: wallets.map((w) => {
      const own = all.filter((t) => t.walletId === w.id || t.counterWalletId === w.id).map((t) => t.timestamp).sort();
      return { name: w.name, kind: w.address ? "Adresse personnelle (auto-garde)" : "Wallet manuel (statut fiscal dans le fichier 06)", address: anon ? (w.address ? `masquée (${alias.get(w.id)})` : "") : w.address ?? "", period: own.length ? `${short(own[0]!)} -> ${short(own[own.length - 1]!)}` : "—" };
    }),
    perpMonths: [...perps.reduce((m, t) => {
      const k = `${monthKey(t.timestamp)}|${perpPlatform(t)}|${t.asset}`;
      const e = m.get(k) ?? { q: Dec.ZERO, eur: Dec.ZERO };
      e.q = e.q.add(t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity));
      e.eur = e.eur.add(perpEur.get(t.id) ?? Dec.ZERO);
      m.set(k, e);
      return m;
    }, new Map<string, { q: Dec; eur: Dec }>())]
      .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ({ month: new Date(k.slice(0, 7) + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" }), platform: k.split("|")[1]!, usdc: signedQty(v.q) + " " + sym(k.split("|")[2]!), eur: (v.eur.isNeg() ? "-" : "+") + n2(v.eur.abs()) + " €", rate: v.q.isZero() ? "" : `${rateTxt(v.eur.div(v.q).abs())} €` })),
    anon,
    usdc: (d: Dec) => d.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, " "),
    sym: (a: string) => sym(a),
  };
  const pdf = taxPdf(g);
  // Le PDF en tête du dossier ; les tableaux détaillés rangés à part (pour un comptable)
  const finalFiles: ZipEntry[] = [{ name: `Orbit-rapport-fiscal-${Y}.pdf`, data: pdf }, ...files.map((f) => (/^\d\d_/.test(f.name) ? { ...f, name: `donnees-detaillees/${f.name}` } : f))];
  const suffix = anon ? "-adresses-masquees" : "";
  if (anon) finalFiles[0] = { ...finalFiles[0]!, name: `Orbit-rapport-fiscal-${Y}${suffix}.pdf` };
  return { name: `Orbit-dossier-fiscal-${Y}${suffix}.zip`, zip: makeZip(finalFiles), pdf, files: finalFiles.map((f) => f.name) };
}
