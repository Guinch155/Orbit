import { taxDoc, type DocLang } from "./tax-lang";
import { orRecord } from "./errors";
import { Dec } from "../core/decimal/decimal";
import { computePortfolio } from "../core/index";
import type { Transaction } from "../domain/types";
import { isPerpPnl, perpPlatform, type PortfolioApp } from "./app";
import { isNolusLease, nolusUnderlying, type NolusLease } from "../blockchain/cosmos/nolus";
import { explorerTxUrl } from "./explorers";
import { makeZip, type ZipEntry } from "./zip";
import { yearBounds, yearOf, monthKey } from "../core/dates";
import { requireCompleteTax } from "../core/tax/france";
import { TAX_LABELS, TAX_ESTIMATE_LABELS } from "../core/tax/operations";
import { PdfDoc } from "./pdf";

/**
 * DOSSIER DE JUSTIFICATIFS FISCAUX d'une année : ce que l'administration peut
 * demander lors d'un contrôle, en un seul fichier ZIP. Tout est recalculé à
 * partir des données d'Orbit ; les relevés d'origine sont joints tels quels.
 */

const STABLES = new Set(["usdc", "usdt", "dai", "fdusd", "busd", "eurc", "eure", "usde", "pyusd", "tusd", "usdp", "noble-usdc"]);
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
  f: ReturnType<typeof taxDoc>;
}

export interface DossierOptions {
  /**
   * Adresses masquées : chaque adresse devient « Adresse n°k (réseau) », les
   * hashes et liens d'explorateur sont retirés (un hash suffit à retrouver une
   * adresse), les notes sont nettoyées, les relevés d'origine ne sont pas joints.
   */
  anonymize?: boolean;
  /** Langue des documents (celle d'Orbit) ; français par défaut. */
  lang?: DocLang;
  /** Traducteur de l'interface, pour les notes et motifs composés par les services. */
  translate?: (s: string) => string;
}
/** Adresses (bech32 Cosmos, 0x EVM) et hashes de transaction dans un texte libre. */
const ADDR_RE = /\b[a-z]{2,12}1[02-9ac-hj-np-z]{38,90}\b|\b0x[0-9a-fA-F]{40}\b/g;
const HASH_RE = /\b(0x)?[0-9a-fA-F]{64}\b/g;
export const scrub = (s: string) => s.replace(HASH_RE, "[hash masqué]").replace(ADDR_RE, "[adresse masquée]");

/** Rapport PDF lisible : ce qu'il faut déclarer, puis les justificatifs, en langage simple. */
function taxPdf(x: Gathered): Uint8Array {
  const { year, report } = x;
  const Y = String(year);
  const { t, loc, dec, nice, day, shortDay, signedQty, eur } = x.f;
  const recus = (n: number) => recusIn(x.f, n);
  const doc = new PdfDoc(t`Orbit · dossier fiscal ${Y}${x.anon ? t(" · adresses masquées") : ""} · établi le ${new Date().toLocaleDateString(loc, { timeZone: "Europe/Paris" })}`);
  doc.h1(t`Dossier fiscal ${Y} — cryptomonnaies`);
  if (x.anon) doc.p(t("Version aux adresses masquées : tes adresses publiques sont remplacées par « Adresse n°… », sans hash ni lien d'explorateur. Tes wallets personnels (auto-garde) n'ont pas à être déclarés ; les comptes étrangers concernés se déclarent (3916-bis)."), { size: 9, color: "#3b2f8f" });
  doc.p(t`Revenus ${Y}, à déclarer au printemps ${year + 1}. Document établi par Orbit à partir de tes adresses publiques et de tes relevés de plateformes. Il t'aide à déclarer et à justifier, mais ne remplace pas l'avis d'un professionnel.`, { color: "#555560" });

  // ── En résumé ──
  const taxable = report.exempt ? 0 : report.lines.length;
  const exempt = report.exempt && report.lines.length > 0;
  const r = report.rates;
  const rateLabel = t`${(Number(r.total.mul(1000).toFixed(0)) / 10).toLocaleString(loc)} % (prélèvement forfaitaire unique : ${(Number(r.ir.mul(1000).toFixed(0)) / 10).toLocaleString(loc)} % d'impôt + ${(Number(r.ps.mul(1000).toFixed(0)) / 10).toLocaleString(loc)} % de prélèvements sociaux)`;
  const summary = [
    exempt ? t`Cessions exonérées : ligne 51 = ${eur(report.totalCessions)} (seuil de 305 €).` : taxable
      ? t`Cessions imposables : ${taxable} cession${taxable > 1 ? "s" : ""}. Résultat net : ${eur(report.net)} — ${report.net.isNeg() ? t("une moins-value (case 3BN)") : t("une plus-value (case 3AN), imposée à ") + rateLabel}.`
      : t("Cessions imposables : aucune. Aucune vente ou paiement en crypto qualifié cette année : rien à reporter sur l'annexe 2086 au titre de ces cessions."),
    t`Échanges entre cryptos : ${x.swaps.length} (dont ${x.swaps.filter((r) => r.stable).length} vers des stablecoins). Ils ne sont PAS imposables : rien à déclarer pour eux.`,
    report.exchanges.length ? t`Comptes à déclarer (formulaire 3916-bis) : ${report.exchanges.map((e) => e.name).join(", ")}. Un formulaire par compte, même sans aucune vente.` : t("Aucun compte étranger confirmé dans Orbit."),
    report.derivatives.events ? t`Futures et perpétuels : ${report.derivatives.eur.isNeg() ? t("perte") : t("gain")} de ${eur(report.derivatives.eur.abs())} au cours de chaque jour (${report.derivatives.byPlatform.map((p) => `${p.platform} ${signedQty(p.net)} ${p.asset}`).join(", ")})${report.derivatives.unpriced ? t` — ${report.derivatives.unpriced} jour(s) sans cours, non convertis` : ""}. Ce ne sont pas des ventes de cryptos (hors annexe 2086), mais ces gains sont en principe imposables, selon un régime propre (bénéfices non commerciaux ou plus-values sur instruments financiers, selon ta situation) : à déclarer à part, à vérifier avec un professionnel (détail jour par jour : fichier 09).` : t("Futures et perpétuels : aucun cette année."),
    report.income.count
      ? report.income.mode === "income"
        ? t`Rewards de staking et airdrops : ${recus(report.income.count)}, ${eur(report.income.value)} à leur valeur du jour. Méthode choisie : revenus à la réception — à déclarer en case 5KU (base imposable après abattement de 34 %, au moins 305 € : ${eur(report.income.taxableBase)}).`
        : t`Rewards de staking et airdrops : ${recus(report.income.count)} (valeur à la réception : ${eur(report.income.value)}). Méthode choisie : prix d'acquisition 0 € — l’administration classe le staking en BNC ; ce choix s’en écarte.`
      : t("Rewards de staking et airdrops : aucun reçu cette année."),
    t`Prix total d'acquisition (fin ${Y}) : ${eur(report.acquisitionTotal)} (achats en euros, frais compris, dons reçus${report.income.mode === "income" ? t(", et rewards déclarés en revenus") : ""}) ; déjà imputé sur tes cessions et dons faits : ${eur(report.acquisitionUsed)} ; reste pour tes prochaines cessions : ${eur(report.acquisitionRemaining)}.`,
  ];
  doc.box(t("En résumé"), summary.map((l) => `•  ${l}`));

  // ── Ce que tu dois reporter ──
  doc.h2(t("Ce que tu dois reporter sur ta déclaration"));
  if (taxable) {
    doc.p(t("1. Formulaire 2086 (annexe) : une colonne par cession, avec les montants du tableau « Tes cessions imposables » ci-dessous (cases 211 à 224)."), { indent: 6 });
    doc.p(t`2. Déclaration de revenus (2042 C) : ${report.net.isNeg() ? t`case 3BN, ${eur(report.net.abs())} de moins-value` : t`case 3AN, ${eur(report.net)} de plus-value`}.`, { indent: 6 });
  } else if (exempt) doc.p(t("Annexe 2086 : uniquement les lignes 213 à 218 et 51 (cessions exonérées)."), { indent: 6 });
  else doc.p(t("Aucune cession à reporter sur le formulaire 2086."), { indent: 6 });
  let n = taxable ? 3 : 1;
  if (report.income.mode === "income" && report.income.count) {
    doc.p(t`${n}. Déclaration complémentaire (2042-C-PRO), revenus non commerciaux non professionnels, case 5KU (régime micro-BNC) : ${eur(report.income.value)} — la valeur de tes rewards le jour de leur réception. L'administration applique elle-même l'abattement de 34 % (au moins 305 €).`, { indent: 6 });
    n++;
  }
  if (report.exchanges.length) {
    doc.p(t`${n}. Formulaire 3916-bis : un par compte, même sans vente, même clos dans l'année (et case 8UU). Ce qui compte est la société nommée dans tes conditions générales :`, { indent: 6 });
    for (const e of report.exchanges) doc.p(t`• ${e.name} : ouverture ${e.opened || t("à compléter")}${e.closed ? t(", clôture ") + e.closed : ""}${e.platform?.listed ? t` — à choisir dans la liste du site : ${e.platform.listed.name}` : ""}${e.platform?.entity ? t` — proposition : ${[e.platform.entity, e.platform.address, t(e.platform.country ?? "")].filter(Boolean).join(", ")}` : ""}${e.platform?.note ? `. ${t(e.platform.note)}` : ""}`, { indent: 10 });
    doc.p(t`Propositions d'après le nom du compte (liste vérifiée le ${day(report.platformsChecked)}) : vérifie la société, son adresse et son pays dans les documents du compte, et ajoute ton identifiant.`, { indent: 10 });
  }
  if (report.unclassifiedAccounts.length) doc.p(t`Comptes à vérifier : ${report.unclassifiedAccounts.map(e => e.name).join(", ")}. Liste 3916-bis non confirmée.`, { indent: 6 });
  if (report.giftsReceived.length || report.giftsOut.length) {
    doc.p(t("Dons (hors plus-values) : droits de donation éventuels à vérifier séparément."), { indent: 6 });
    for (const g of report.giftsReceived) doc.p(t`Don reçu ${day(g.date)} : ${g.value ?? "?"} EUR (acquisition).`, { indent: 10 });
    for (const g of report.giftsOut) doc.p(t`Don fait ${day(g.date)} : ${eur(g.price)}, fraction de capital retirée ${g.fraction ? eur(g.fraction) : "?"}.`, { indent: 10 });
  }
  if (report.derivatives.events) doc.p(t`Produits dérivés (futures, perpétuels) : résultat de l'année ${report.derivatives.eur.isNeg() ? "−" : "+"}${eur(report.derivatives.eur.abs())}. En principe imposable, hors annexe 2086, selon un régime propre qui dépend de ta situation : montre la page « Ton trading » à un professionnel.`, { indent: 6 });

  // ── Ventes imposables ──
  doc.h2(exempt ? t("Tes cessions exonérées") : t("Tes cessions imposables"));
  if (taxable) {
    doc.table(
      [{ title: "Date", width: 70 }, { title: t("Prix de cession"), width: 80, align: "right" }, { title: t("Valeur de tout ton portefeuille"), width: 110, align: "right" }, { title: t("Prix d'acquisition"), width: 90, align: "right" }, { title: t("Plus ou moins-value"), width: 95, align: "right" }],
      report.lines.map((l) => [shortDay(l.l211), eur(l.l213), eur(l.l212), eur(l.l223), eur(l.l224)]),
      { totalRow: [t("Total"), "", "", "", eur(report.net)] },
    );
    doc.p(t("En France, la plus-value se calcule sur l'ensemble de ton portefeuille : prix de cession net − (prix d'acquisition net × prix de cession ÷ valeur globale juste avant la cession)."), { size: 8.5, color: "#666670" });
  }
  if (report.lines.length) {
    // Annexe 2086 telle qu'à l'écran de impots.gouv : une colonne par cession, en euros entiers
    doc.h2(t("Annexe 2086 à recopier, case par case"));
    doc.p(t`Nombre de cessions : ${report.lines.length}. Montants en euros, arrondis à l'unité comme sur la déclaration. Cases 216 et 222 (soultes) : 0.`, { size: 9.5 });
    const whole = (d: Dec | null) => (d === null ? t("à compléter") : Math.round(d.toNumber()).toLocaleString(loc));
    const CASES: [string, (l: (typeof report.lines)[number]) => string][] = [
      [t("211 Date de la cession"), (l) => shortDay(l.l211)],
      [t("212 Valeur globale du portefeuille"), (l) => whole(l.l212)],
      [t("213 Prix de cession"), (l) => whole(l.l213)],
      [t("214 Frais de cession"), (l) => whole(l.l214)],
      [t("215 Prix net de frais"), (l) => whole(l.l215)],
      [t("216 Soulte reçue ou versée"), () => "0"],
      [t("217 Prix net de soulte"), (l) => whole(l.l217)],
      [t("218 Prix net de frais et de soulte"), (l) => whole(l.l218)],
      [t("220 Prix total d'acquisition"), (l) => whole(l.l220)],
      [t("221 Fractions de capital déjà imputées"), (l) => whole(l.l221)],
      [t("222 Soultes reçues antérieurement"), () => "0"],
      [t("223 Prix total d'acquisition net"), (l) => whole(l.l223)],
      [t("224 Plus ou moins-value"), (l) => whole(l.l224)],
    ];
    for (let i = 0; i < report.lines.length; i += 3) {
      const chunk = report.lines.slice(i, i + 3);
      doc.table(
        [{ title: t("Case"), width: 190 }, ...chunk.map((_, j) => ({ title: t`Cession ${i + j + 1}`, width: 95, align: "right" as const }))],
        CASES.filter(([label]) => !exempt || /^21[3-8] /.test(label)).map(([label, f]) => [label, ...chunk.map(f)]),
      );
    }
    doc.p(t`Ligne 51 : ${whole(report.totalCessions)} € (total des lignes 218).`, { size: 9.5 });
    if (!exempt) doc.p(t`Report automatique en ligne : ${report.net.isNeg() ? t`case 3BN = ${whole(report.net.abs())}` : t`case 3AN = ${whole(report.net)}`} (déclaration 2042 C). ${year >= 2023 ? t("Barème au lieu de la flat tax : cocher la case 3CN (option globale).") : ""}`, { size: 9.5 });
  } else doc.p(t("Aucune vente contre des euros (ni achat d'un bien ou d'un service avec des cryptos) en ") + Y + ".");

  // ── Échanges non imposables ──
  doc.h2(t("Tes échanges entre cryptos (non imposables)"));
  doc.p(t("Échanger une crypto contre une autre — y compris contre un stablecoin comme l'USDC ou l'USDT — n'est pas imposable en France (sursis d'imposition, article 150 VH bis du CGI). Ils sont listés ici pour le prouver en cas de contrôle."), { size: 9.5 });
  if (x.swaps.length) doc.table(
    [{ title: "Date", width: 70 }, { title: t("Cédé"), width: 120 }, { title: t("Reçu"), width: 120 }, { title: t("Valeur"), width: 70, align: "right" }, { title: t("Où"), width: 90 }],
    x.swaps.map((r) => [r.date, r.out, r.in + (r.stable ? " *" : ""), eur(r.value), r.where]),
  );
  if (x.swaps.some((r) => r.stable)) doc.p(t("* reçu en stablecoin (USDC, USDT…) : échange entre cryptos, non imposable."), { size: 8.5, color: "#666670" });
  else doc.p(t("Aucun échange cette année."));

  // ── Rewards de staking ──
  if (report.income.count) {
    const inc = report.income;
    doc.h2(t("Tes rewards de staking et airdrops"));
    doc.p(inc.mode === "income"
      ? t("Méthode choisie : revenus imposables à la réception (bénéfices non commerciaux). Chaque reward est compté pour sa valeur en euros le jour où il est arrivé dans ton wallet ; cette valeur s'ajoute ensuite à ton prix d'acquisition, pour ne pas être taxée une deuxième fois à la vente.")
      : t("Méthode choisie : prix d'acquisition 0 €. L’administration classe le staking en BNC à la mise à disposition ; ce choix s’en écarte. Le détail ci-dessous est fourni pour information et pour justifier les quantités détenues."), { size: 9.5 });
    doc.table(
      [{ title: t("Mois"), width: 120 }, { title: t("Réceptions"), width: 80, align: "right" }, { title: t("Valeur à la réception"), width: 120, align: "right" }],
      inc.byMonth.map((m) => [new Date(m.key + "-15").toLocaleDateString(loc, { month: "long", year: "numeric" }), String(m.count), eur(m.value)]),
      { totalRow: [t("Total"), String(inc.count), eur(inc.value)] },
    );
    doc.table(
      [{ title: "Token", width: 90 }, { title: t("Quantité reçue"), width: 120, align: "right" }, { title: t("Valeur à la réception"), width: 120, align: "right" }],
      inc.byToken.map((t) => [x.sym(t.key), nice(t.qty), eur(t.value)]),
    );
    if (inc.unpriced) doc.p(t`${inc.unpriced} réception(s) sans cours connu ne sont pas comptées dans ces totaux (voir le fichier 10 du dossier complet).`, { size: 8.5, color: "#666670" });
  }

  // ── Euros versés ──
  doc.h2(t("Les euros que tu as versés"));
  doc.p(t`Suivi de trésorerie : chaque achat payé en euros (frais compris, en plus) et chaque vente encaissée (en moins), depuis le début. Ce n'est PAS ton prix d'acquisition fiscal : celui-ci (case 220) inclut notamment les achats et dons reçus (${eur(report.acquisitionTotal)} fin ${Y}), diminué des fractions de capital des cessions et dons faits (case 221).`, { size: 9.5 });
  doc.table(
    [{ title: "Date", width: 70 }, { title: t("Opération"), width: 150 }, { title: t("Montant"), width: 80, align: "right" }, { title: t("Total versé"), width: 85, align: "right" }, { title: t("Plateforme"), width: 85 }],
    x.fiat.map((r) => [r.date, r.label, eur(r.amount), eur(r.cumul), r.where]),
    { totalRow: ["", t("Investi net (achats − ventes)"), "", eur(x.fiatCumul), ""] },
  );

  // ── Soldes au 31/12 ──
  doc.h2(t`Ce que tu détenais au 31 décembre ${Y}`);
  doc.table(
    [{ title: "Token", width: 70 }, { title: t("Où"), width: 150 }, { title: t("Quantité"), width: 95, align: "right" }, { title: t("Prix ce jour-là"), width: 85, align: "right" }, { title: t("Valeur"), width: 85, align: "right" }],
    x.yearEnd.map((r) => [r.token, r.where, r.qty, r.price ? eur(r.price) : t("inconnu"), eur(r.value)]),
    { totalRow: [t("Total des actifs"), "", "", "", eur(x.yearEndTotal)] },
  );
  if (x.yearEndDebt.isPos()) doc.p(t`Dette des leases Nolus encore ouverts (capital emprunté, hors intérêts courus) : −${eur(x.yearEndDebt)} ; valeur nette : ${eur(x.yearEndTotal.sub(x.yearEndDebt))}. La dette n'est pas déduite de la valeur du portefeuille de l'annexe 2086 (case 212).`, { size: 9 });

  // ── Wallets et comptes ──
  doc.h2(t("Tes wallets et comptes"));
  doc.table(
    [{ title: t("Nom"), width: 95 }, { title: "Type", width: 110 }, { title: t("Adresse publique"), width: 170 }, { title: t("Activité"), width: 110 }],
    x.wallets.map((w) => [w.name, w.kind, w.address || "—", w.period]),
  );

  // ── Produits dérivés ──
  if (x.perpMonths.length) {
    doc.h2(t("Ton trading de futures et perpétuels"));
    doc.p(t("Résultat de tes positions à levier (gains et pertes à la clôture, frais, financement, liquidations), tel que calculé par chaque plateforme dans la monnaie du contrat, regroupé par mois ; chaque résultat est converti en euros au cours de sa monnaie (USDT, BTC…) le jour où il a été réalisé (cours de chaque jour dans le fichier 09 ; ici, le cours moyen du mois). Ce ne sont pas des ventes de cryptos (hors annexe 2086). Détail jour par jour : fichier 09."), { size: 9.5 });
    doc.table([{ title: t("Mois"), width: 84 }, { title: t("Plateforme"), width: 70 }, { title: t("Résultat"), width: 104, align: "right" }, { title: t("Cours moyen"), width: 80, align: "right" }, { title: t("En euros"), width: 84, align: "right" }], x.perpMonths.map((m) => [m.month, m.platform, m.usdc, m.rate, m.eur]));
  }

  // ── Méthode et lexique ──
  doc.h2(t("Comment c'est calculé (méthode, à joindre en cas de contrôle)"));
  doc.p(t("Les données viennent directement des blockchains (lecture de tes adresses publiques) et des relevés de tes plateformes, joints au dossier complet tels qu'importés. Les valeurs en euros utilisent le cours du jour de chaque opération."), { size: 9.5 });
  doc.p(t("Base légale : article 150 VH bis du Code général des impôts (cessions d'actifs numériques par un particulier), déclarées sur l'annexe 2086 ; comptes tenus par une plateforme établie à l'étranger : article 1649 bis C (formulaire 3916-bis)."), { size: 9.5 });
  doc.p(t("Plus ou moins-value de chaque cession (méthode du portefeuille global) = prix de cession net de frais − [prix total d'acquisition net × prix de cession ÷ valeur globale du portefeuille juste avant la cession]. Le prix total d'acquisition est la somme des euros versés pour acquérir des actifs numériques (frais d'achat compris), diminuée des fractions déjà imputées lors des cessions précédentes (cases 220, 221, 223)."), { size: 9.5 });
  doc.p(t`Valeur globale du portefeuille (case 212) : quantités détenues sur tous tes wallets et comptes une seconde avant la cession × cours du marché à ce moment (sources : CoinGecko, DefiLlama, Binance, et les pools d'Osmosis pour les tokens Cosmos), sauf valeur saisie par toi (indiquée « saisie »). Elle ne peut pas être inférieure au prix de cession.`, { size: 9.5 });
  doc.p(t`Ne sont pas des cessions imposables : les échanges entre actifs numériques, stablecoins compris (sursis d'imposition), et les transferts entre tes propres wallets et comptes. Exonération si le total des cessions de l'année du foyer ne dépasse pas 305 €. Les contrats perpétuels (produits dérivés) sont présentés à part, hors annexe 2086. Rewards de staking : ${report.income.mode === "income" ? t("imposés à la réception (BNC, case 5KU) à leur valeur du jour ; cette valeur s'ajoute au prix d'acquisition") : t("comptés pour 0 € dans ce mode, qui s’écarte du traitement BNC retenu par l’administration")}.`, { size: 9.5 });
  doc.p(t`Taux appliqués aux plus-values de ${Y} : ${dec((report.rates.ir.toNumber() * 100).toFixed(1))} % d'impôt + ${dec((report.rates.ps.toNumber() * 100).toFixed(1))} % de prélèvements sociaux (flat tax), ${year >= 2023 && !report.exempt ? t("ou barème progressif sur option (case 3CN).") : "."} Montants arrondis à l'euro sur la déclaration.`, { size: 9.5 });
  if (report.rates.provisional) doc.p(t`Taux de ${Y} provisoires : une loi peut encore les changer avant ta déclaration.`, { size: 9.5 });
  if (report.inputWarnings.length || report.nearbyPrices.length) doc.p(t`À vérifier : ${[report.inputWarnings.length ? t`${report.inputWarnings.length} opération(s) avec des frais ou une récompense sans cours en euros, non comptés` : "", report.nearbyPrices.length ? t`${report.nearbyPrices.length} cours pris au dernier jour connu (3 jours avant au plus), faute de cours le jour même` : ""].filter(Boolean).join(" ; ")}.`, { size: 9 });
  if (report.estimates.length) {
    doc.h2(t("Prix introuvables : tes estimations"));
    doc.p(t("Aucun cours fiable n'existe pour ces cas (token disparu, date trop ancienne). La valeur ci-dessous a été choisie par le contribuable, faute de mieux."), { size: 9.5 });
    doc.table([{ title: t("Date"), width: 80 }, { title: "Token", width: 80 }, { title: t("Prix retenu (1 token)"), width: 110, align: "right" }, { title: t("Comment"), width: 200 }],
      report.estimates.map((e) => [shortDay(e.date), e.symbol, e.price === null ? "" : `${nice(e.price)} €`, t(TAX_ESTIMATE_LABELS[e.how]) + (e.how === "last" && e.priceDate ? ` (${shortDay(e.priceDate)})` : "")]));
  }
  doc.p(t("Limites : Orbit est un outil d'aide, pas un conseil fiscal. Les données manquantes ne sont jamais inventées : un coût d'acquisition inconnu est signalé, un cours introuvable est indiqué comme tel. Ce rapport ne remplace pas l'avis d'un professionnel."), { size: 9 });
  doc.p(t`Lexique — Cession : vente contre des euros, ou achat d'un bien ou d'un service avec des cryptos. Prix d'acquisition : total des achats payés en euros, frais compris, et acquisitions à titre gratuit (case 220), diminué des fractions de capital imputées sur les cessions et dons faits (case 221). Stablecoin : crypto dont le cours suit le dollar ou l'euro (USDC, USDT…). Staking : rémunération reçue pour bloquer des cryptos ; ${report.income.mode === "income" ? t("déclarée en revenus à sa valeur du jour de réception, cette valeur s'ajoute à ton prix d'acquisition") : t("reçue gratuitement, elle entre pour 0 € dans ton prix d'acquisition")}.`, { size: 9 });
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
const recusIn = ({ t }: ReturnType<typeof taxDoc>, n: number) => (n > 1 ? t`${n} reçus` : t`${n} reçu`);

const CSS = "body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:32px auto;color:#111;padding:0 16px}h1{font-size:22px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #ccc;padding-bottom:4px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ddd;padding:4px 6px;text-align:left}th{background:#f4f4f4}.r{text-align:right}.muted{color:#666;font-size:12px}@media print{body{margin:0}}";

export async function buildTaxDossier(app: PortfolioApp, year: number, opts: DossierOptions = {}): Promise<{ name: string; zip: Uint8Array; pdf: Uint8Array; files: string[] }> {
  const anon = !!opts.anonymize;
  const Y = String(year);
  const f = taxDoc(opts.lang ?? "fr", opts.translate);
  const { t: tx, th, loc, dec, n2, nq, day, shortDay, nice, signedQty, csv } = f;
  const recus = (n: number) => recusIn(f, n);
  const { start, end } = yearBounds(year);
  const inYear = (t: { timestamp: string }) => t.timestamp >= start && t.timestamp < end;
  const [report, all, everyWallet, d, settings, foreign] = await Promise.all([app.taxReport(year), app.activeTransactions(), app.repos.wallets.all(), app.dashboard(), app.settings(), app.foreignWallets()]);
  const wallets = everyWallet.filter((w) => w.isOwned !== false); // un wallet seulement suivi n'est pas à déclarer
  requireCompleteTax(report);
  const W = new Map(wallets.map((w) => [w.id, w]));
  const sym = (a: string | null | undefined) => (a ? d.symbols.get(a) ?? a.toUpperCase() : "");
  const wName = (id: string | null | undefined) => (id ? W.get(id)?.name ?? "" : "");
  // version masquée : une étiquette neutre par adresse, stable dans tout le dossier
  const alias = new Map(wallets.filter((w) => w.address).map((w, i) => [w.id, tx`Adresse n°${i + 1} (${w.network})`]));
  const wAddr = (id: string | null | undefined) => (id ? (anon ? (W.get(id)?.address ? alias.get(id)! : "") : W.get(id)?.address ?? "") : "");
  const hashOf = (t: Transaction) => (anon ? "" : t.txHash ?? "");
  const noteOf = (t: Transaction) => { const n = (t.notes ?? "").replace(/\s+/g, " "); const m = opts.lang === "en" && opts.translate ? opts.translate(n) : n; return anon ? scrubbed(m) : m; };
  const net = (t: Transaction) => (t.source.startsWith("sync:") ? t.source.slice(5) : t.walletId ? W.get(t.walletId)?.network ?? "" : "");
  const link = (t: Transaction) => (!anon && t.txHash && net(t) ? explorerTxUrl(net(t), t.txHash, t.externalId) ?? "" : "");
  const origin = (t: Transaction) => t.source === "manual" ? tx("saisie manuelle") : t.source.startsWith("import:binance") ? tx("relevé Binance") : t.source.startsWith("import:swissborg") ? tx("relevé SwissBorg") : t.source.startsWith("import:ledger") ? tx("export Ledger Live") : t.source.startsWith("import:chain") ? tx("export d'adresse") : t.source.startsWith("import") ? "import" : t.source.startsWith("sync:") ? tx("blockchain (lecture directe)") : isPerpPnl(t) ? tx`résultat de trading (${perpPlatform(t)})` : t.source;
  const files: ZipEntry[] = [];
  const scrubbed = (s: string) => scrub(s).replaceAll("[hash masqué]", tx("[hash masqué]")).replaceAll("[adresse masquée]", tx("[adresse masquée]"));
  const yearTx = all.filter(inYear);

  // 02 · annexe 2086, ligne par ligne
  files.push({ name: tx`02_annexe-2086-${Y}.csv`, data: await app.exportForm2086Csv(year, { lang: opts.lang }) });

  // 03 · toutes les cessions et tous les échanges de l'année, imposables ou non
  // les résultats de futures / perpétuels n'en sont pas (ni cession ni échange) : fichier 09
  const disposals = yearTx.filter((t) => (t.type === "SELL" || t.type === "SWAP" || report.operations.get(t.id)?.kind === "payment" || report.operations.get(t.id)?.kind === "gift_sent") && !isPerpPnl(t));
  files.push({
    name: tx`03_cessions-et-echanges-${Y}.csv`,
    data: csv([
      [tx("Date (heure de Paris)"), tx("Nature"), tx("Imposable (annexe 2086)"), tx("Token cédé"), tx("Quantité cédée"), tx("Token reçu"), tx("Quantité reçue"), tx("Valeur en € au moment de l'opération"), tx("Wallet / plateforme"), tx("Adresse"), "Hash", tx("Lien explorateur"), tx("Source de la donnée")],
      ...disposals.map((t) => {
        const perp = isPerpPnl(t);
        const toStable = t.type === "SWAP" && STABLES.has(t.counterAsset ?? "");
        const op = report.operations.get(t.id);
        const nature = op ? tx(TAX_LABELS[op.kind]) : perp ? tx("Résultat de trading de produits dérivés") : t.type === "SELL" ? tx("Vente contre des euros") : toStable ? tx("Échange contre un stablecoin (crypto → crypto)") : tx("Échange crypto → crypto");
        const taxable = op?.kind === "gift_sent" ? tx("Non (don)") : op?.kind === "payment" ? report.exempt ? tx("Non (seuil de 305 €)") : tx("Oui") : perp ? tx("Non (produits dérivés, régime distinct)") : t.type === "SELL" ? report.exempt ? tx("Non (seuil de 305 €)") : tx("Oui") : tx("Non (sursis d'imposition, art. 150 VH bis)");
        return [day(t.timestamp), nature, taxable, sym(t.asset), nq(t.quantity), t.type === "SWAP" ? sym(t.counterAsset) : t.type === "SELL" ? "EUR" : "", t.type === "SWAP" ? nq(t.counterQuantity) : t.type === "SELL" ? (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? tx("cours EUR à compléter") : n2(report.euroValues.get(t.id)?.value ?? null)) : "", (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? tx("cours EUR à compléter") : n2(report.euroValues.get(t.id)?.value ?? null)), wName(t.walletId), wAddr(t.walletId), hashOf(t), link(t), origin(t)];
      }),
    ]),
  });

  // 04 · journal complet de l'année, tous wallets confondus
  files.push({
    name: tx`04_journal-des-transactions-${Y}.csv`,
    data: csv([
      [tx("Date (heure de Paris)"), "Type", "Token", tx("Quantité"), tx("Token reçu (échange)"), tx("Quantité reçue"), tx("Valeur en €"), tx("Frais"), tx("Token des frais"), "Wallet", tx("Réseau"), tx("Adresse"), tx("Vers / depuis (wallet)"), "Hash", tx("Lien explorateur"), tx("Source de la donnée"), tx("Note")],
      ...yearTx.map((t) => [day(t.timestamp), (report.operations.has(t.id) ? tx(TAX_LABELS[report.operations.get(t.id)!.kind]) : tx(typeFr(t))), sym(t.asset), nq(t.quantity), sym(t.counterAsset), nq(t.counterQuantity), (report.euroValues.get(t.id)?.value == null && t.fiatValue != null ? tx("cours EUR à compléter") : n2(report.euroValues.get(t.id)?.value ?? null)), nq(t.feeAmount), t.feeAsset ? (/^[A-Z]{3}$/.test(t.feeAsset) ? t.feeAsset : sym(t.feeAsset)) : "", wName(t.walletId), net(t), wAddr(t.walletId), wName(t.counterWalletId), hashOf(t), link(t), origin(t), noteOf(t)]),
    ]),
  });

  // 05 · euros versés et récupérés depuis le début (suivi de trésorerie, PAS le prix d'acquisition fiscal)
  const fiat = all.filter((t) => t.timestamp < end && report.euroValues.get(t.id)?.value != null && !isPerpPnl(t) && (t.type === "BUY" || t.type === "SELL"));
  let cum = Dec.ZERO;
  files.push({
    name: tx`05_versements-en-euros-jusqu-a-fin-${Y}.csv`,
    data: csv([
      [tx("Date (heure de Paris)"), tx("Sens"), tx("Montant en € (frais compris)"), tx("Cumul versé net"), "Token", tx("Quantité"), tx("Plateforme"), tx("Source de la donnée")],
      ...fiat.map((t) => {
        const fee = report.euroValues.get(t.id)!.fee ?? Dec.ZERO;
        const v = t.type === "BUY" ? report.euroValues.get(t.id)!.value!.add(fee) : report.euroValues.get(t.id)!.value!.sub(fee).neg();
        cum = cum.add(v);
        return [day(t.timestamp), t.type === "BUY" ? tx("Achat (euros versés)") : tx("Vente (euros récupérés)"), n2(v.abs()), n2(cum), sym(t.asset), nq(t.quantity), wName(t.walletId), origin(t)];
      }),
    ]),
  });

  // 06 · comptes ouverts auprès de plateformes (formulaire 3916-bis)
  const accountRows = [...report.exchanges, ...report.unclassifiedAccounts].map((e) => {
    const own = all.filter(t => t.walletId === e.id || t.counterWalletId === e.id).map(t => t.timestamp).sort();
    return [e.status === "foreign" ? tx("oui") : tx("à vérifier"), tx("Compte d'actifs numériques"), tx("Titulaire du compte"), e.platform?.listed ? `${e.platform.listed.name} (${e.platform.listed.code})` : "", e.platform?.entity ?? "", e.platform?.address ?? "", tx(e.platform?.country ?? ""), e.platform?.url ?? "", opts.anonymize ? "" : e.ref ?? "", e.opened || (e.firstOperation ? tx`à compléter (au plus tard ${day(e.firstOperation)})` : tx("à compléter")), e.closed && e.closed <= `${year}-12-31` ? e.closed : "", tx("Privé"), e.name, own[own.length - 1] ? day(own[own.length - 1]!) : "", own.filter(x => yearOf(x) === year).length, [tx("Organisme et pays proposés d'après le nom : à confirmer dans les documents du compte"), tx(e.platform?.note ?? "")].filter(Boolean).join(". ")];
  });
  files.push({ name: tx`06_comptes-3916-bis-${Y}.csv`, data: csv([[tx("À déclarer ?"), tx("Nature du compte"), tx("Modalité de détention"), tx("Plateforme dans la liste du site (code)"), tx("Désignation de l'organisme gestionnaire"), tx("Adresse"), tx("Pays"), tx("URL du site"), tx("Numéro de compte"), tx("Date d'ouverture saisie"), tx("Date de clôture (si clos)"), tx("Usage"), tx("Plateforme (Orbit)"), tx("Dernière opération connue"), tx`Opérations en ${Y}`, tx("Note")], ...accountRows]) });
  files.push({ name: tx`11_dons-${Y}.csv`, data: csv([["Date", tx("Nature"), "Token", tx("Valeur en euros"), tx("Valeur globale du portefeuille"), tx("Fraction de capital retirée")],
    ...report.giftsReceived.map(g => [day(g.date), tx("Don reçu"), sym(g.asset), n2(g.value ? Dec.from(g.value) : null), "", ""]),
    ...report.giftsOut.map(g => [day(g.date), tx("Don fait"), sym(g.asset), n2(g.price), n2(g.portfolioValue), n2(g.fraction)])]) });

  // 07 · wallets et adresses (auto-garde et plateformes)
  files.push({
    name: tx("07_wallets-et-adresses.csv"),
    data: csv([
      [tx("Nom"), "Type", tx("Réseau"), tx("Adresse publique"), tx("Première activité connue"), tx("Dernière activité connue"), tx`Opérations en ${Y}`],
      ...wallets.map((w) => {
        const own = all.filter((t) => t.walletId === w.id || t.counterWalletId === w.id).map((t) => t.timestamp).sort();
        return [w.name, w.address ? tx("Auto-garde (adresse publique)") : tx("Wallet manuel (statut fiscal dans le fichier 06)"), w.network, anon ? (w.address ? alias.get(w.id)! : "") : w.address ?? "", own[0] ? day(own[0]) : "", own[own.length - 1] ? day(own[own.length - 1]!) : "", own.filter((x) => yearOf(x) === year).length];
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
      const where = wName(b.walletId) || (b.walletId === "__unassigned__" ? tx("retiré d'une plateforme vers ton adresse") : "");
      yeRows.push([sym(p.asset), where, nq(b.quantity), pr ? n2(Dec.from(pr.price)) : tx("prix inconnu"), n2(v)]);
      yeData.push({ token: sym(p.asset), where, qty: b.quantity, price: pr ? Dec.from(pr.price) : null, value: v });
    }
  }
  // dette des leases Nolus encore ouverts au 31/12 (capital emprunté, au cours de ce jour-là)
  let yeDebt = Dec.ZERO;
  for (const [k, v] of Object.entries(settings)) {
    if (!k.startsWith("nolus_leases:") || foreign.has(k.slice(13))) continue;
    let leases: NolusLease[] = [];
    try { leases = JSON.parse(v || "[]") as NolusLease[]; } catch { /* illisible */ }
    for (const l of leases) {
      if (!l.openedAt || l.openedAt > ye || (l.close && l.close.at <= ye)) continue;
      const pr = await app.repos.prices.nearest(l.loan.asset, "EUR", ye, 5 * 86400000).catch(orRecord("tax-dossier.ts:dette", null));
      if (pr) yeDebt = yeDebt.add(Dec.from(l.loan.quantity).mul(pr.price));
    }
  }
  files.push({ name: tx`08_soldes-au-31-12-${Y}.csv`, data: csv([["Token", "Wallet", tx("Quantité"), tx`Prix au 31/12/${Y} (€)`, tx("Valeur (€)")], ...yeRows, ["", "", "", tx("Total des actifs"), n2(yeTotal)],
    ...(yeDebt.isPos() ? [[tx("Dette des leases Nolus (capital emprunté, hors intérêts courus)"), "", "", "", n2(yeDebt.neg())], ["", "", "", tx("Valeur nette"), n2(yeTotal.sub(yeDebt))]] : [])]) });

  // 09 · produits dérivés (futures, perpétuels), jour par jour, avec leur valeur en € au cours du jour
  const perps = yearTx.filter(isPerpPnl);
  // chaque résultat est converti au cours de SA monnaie (USDT, BTC…) le jour où il a été réalisé ; les deux montants et le cours sont donnés
  const perpRate = await app.perpRates(perps, "EUR");
  const perpEur = new Map(perps.map((t) => [t.id, perpRate.get(t.id)?.eur ?? null]));
  const perpTotal = Dec.sum(perps.map((t) => perpEur.get(t.id) ?? Dec.ZERO));
  const rateTxt = (d: Dec) => dec(d.cmp(Dec.from(100)) >= 0 ? d.toFixed(2) : d.toFixed(6).replace(/0+$/, "").replace(/\.$/, ""));
  files.push({
    name: tx`09_produits-derives-${Y}.csv`,
    data: csv([[tx("Date (heure de Paris)"), tx("Plateforme"), tx("Nature"), tx("Résultat"), tx("Monnaie"), tx("Cours de la monnaie en € (jour du résultat)"), tx("Valeur en €"), tx("Détail"), "Wallet"],
      ...perps.map((t) => { const r = perpRate.get(t.id); return [day(t.timestamp), perpPlatform(t), t.type === "SELL" ? tx("Perte") : tx("Gain"), nq(t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity)), sym(t.asset), r ? rateTxt(r.rate) : tx("sans cours"), r ? n2(r.eur) : "", noteOf(t), wName(t.walletId)]; }),
      ...(perps.length ? [["", "", "", "", "", "", "", "", ""], [tx("Total de l'année"), "", "", "", "", "", n2(perpTotal), perps.some((t) => perpEur.get(t.id) == null) ? tx("hors jours sans cours") : "", ""]] : [])]),
  });

  // 10 · rewards de staking et airdrops reçus (une ligne par réception, totaux par mois et par token)
  if (report.income.count) files.push({ name: tx`10_rewards-staking-${Y}.csv`, data: "\uFEFF" + (anon ? scrubbed(await app.exportRewardsCsv(year, opts.lang)) : await app.exportRewardsCsv(year, opts.lang)) });

  // relevés d'origine, tels qu'importés
  const imports = await app.repos.imports.all();
  const originals: string[] = [];
  for (const b of anon ? [] : imports.filter((x) => !x.undone_at)) {
    const f = await app.getImportFile(b.id);
    if (!f) continue;
    const bin = atob(f.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const name = tx`releves/${f.name}`;
    files.push({ name: originals.includes(name) ? tx`releves/${b.id}-${f.name}` : name, data: bytes });
    originals.push(name);
  }
  const missingOriginals = anon ? 0 : imports.filter((x) => !x.undone_at).length - originals.length;

  // 01 · récapitulatif lisible et imprimable
  const html = th`<!doctype html><html lang="${f.lang}"><head><meta charset="utf-8"><title>Récapitulatif fiscal ${Y}</title>
<style>${CSS}</style></head><body>
<h1>Récapitulatif fiscal ${Y} — actifs numériques</h1>
<p class="muted">Établi par Orbit le ${new Date().toLocaleString(loc, { timeZone: "Europe/Paris" })}. Document de travail : il ne remplace pas ta déclaration ni l'avis d'un professionnel.</p>
<h2>Plus-values de cession (formulaire 2086, régime de l'article 150 VH bis)</h2>
${!report.lines.length ? th("<p>Aucune cession à reporter sur le formulaire 2086.</p>") : report.exempt ? th`<p>Cessions exonérées — ligne 51 : <strong>${n2(report.totalCessions)} €</strong>.</p><table><tr><th>213</th><th>214</th><th>215</th><th>216</th><th>217</th><th>218</th></tr>${report.lines.map(l => th`<tr>${[l.l213,l.l214,l.l215,l.l216,l.l217,l.l218].map(v=>th`<td>${n2(v)}</td>`).join("")}</tr>`).join("")}</table>` : th`<p>${report.lines.length} cession${report.lines.length > 1 ? "s" : ""} imposable${report.lines.length > 1 ? "s" : ""} (vente contre des euros ou paiement d'un bien/service). Résultat net : <strong>${esc(n2(report.net))} €</strong> ${report.net.isNeg() ? tx("(moins-value, case 3BN)") : tx("(plus-value, case 3AN)")}.</p>
${report.lines.length ? th`<table><tr><th>Date</th><th class="r">Prix de cession</th><th class="r">Valeur globale du portefeuille</th><th class="r">Prix total d'acquisition net</th><th class="r">Plus ou moins-value</th></tr>${report.lines.map((l) => th`<tr><td>${shortDay(l.l211)}</td><td class="r">${n2(l.l213)}</td><td class="r">${n2(l.l212)}</td><td class="r">${n2(l.l223)}</td><td class="r">${n2(l.l224)}</td></tr>`).join("")}</table>` : th("<p>Aucune cession imposable cette année : rien à reporter sur l'annexe 2086.</p>")}<p>Ligne 51 : ${n2(report.totalCessions)} €.</p>`}
<p class="muted">Les échanges entre actifs numériques, y compris contre des stablecoins, sont en sursis d'imposition : ils figurent dans le fichier 03 pour justification, sans être imposés.</p>
<h2>Comptes d'actifs numériques ouverts à l'étranger (formulaire 3916-bis)</h2>
${report.exchanges.length ? th`<ul>${report.exchanges.map(e => th`<li><strong>${esc(e.name)}</strong> — ouverture ${esc(e.opened || tx("à compléter"))}${e.closed ? tx(", clôture ") + esc(e.closed) : ""}</li>`).join("")}</ul>` : th("<p>Aucun compte étranger confirmé.</p>")}
${report.unclassifiedAccounts.length ? th`<p>Comptes à vérifier : ${esc(report.unclassifiedAccounts.map(e => e.name).join(", "))}.</p>` : ""}
<p>Vérifie la société et son pays dans les documents du compte (fichier 06).</p>
<p>Dons reçus ou faits : ${report.giftsReceived.length + report.giftsOut.length} (fichier 11, hors plus-values ; droits de donation à vérifier séparément).</p>
<h2>Rewards de staking et airdrops</h2>
${report.income.count ? th`<p>${recus(report.income.count)} en ${Y}, valeur le jour de la réception : <strong>${esc(n2(report.income.value))} €</strong>. ${report.income.mode === "income" ? th`Méthode choisie : <strong>revenus à la réception</strong> — case 5KU de la 2042-C-PRO : <strong>${esc(n2(report.income.value))} €</strong> (base imposable après abattement de 34 %, au moins 305 € : ${esc(n2(report.income.taxableBase))} €). Cette valeur s'ajoute au prix d'acquisition.` : th("Méthode choisie : <strong>prix d'acquisition 0 €</strong> — l’administration classe le staking en BNC ; ce choix s’en écarte.")}</p><table><tr><th>Mois</th><th class="r">Réceptions</th><th class="r">Valeur (€)</th></tr>${report.income.byMonth.map((m) => th`<tr><td>${esc(new Date(m.key + "-15").toLocaleDateString(loc, { month: "long", year: "numeric" }))}</td><td class="r">${m.count}</td><td class="r">${esc(n2(m.value))}</td></tr>`).join("")}</table><p class="muted">Détail ligne par ligne : fichier 10.</p>` : th("<p>Aucun reward reçu cette année.</p>")}
<h2>Produits dérivés (futures, perpétuels)</h2>
<p>${report.derivatives.events ? th`${report.derivatives.events} jours de résultat · net <strong>${report.derivatives.eur.isNeg() ? "−" : "+"}${esc(n2(report.derivatives.eur.abs()))} €</strong> au cours de chaque jour (${report.derivatives.byPlatform.map((p) => `${esc(p.platform)} ${signedQty(p.net)} ${esc(p.asset)}`).join(" · ")})${report.derivatives.unpriced ? tx` ; ${report.derivatives.unpriced} jour(s) sans cours, non convertis` : ""}. Positions à levier : ni ventes ni échanges de cryptos, hors annexe 2086 ; résultat en principe imposable selon un régime distinct (à vérifier avec un professionnel). Détail jour par jour : fichier 09.` : tx("Aucun cette année.")}</p>
<h2>Méthode</h2>
<p class="muted">Prix total d'acquisition (case 220, fichier 02) : inclut les achats payés en euros, frais compris, et acquisitions à titre gratuit ; les fractions imputées lors des cessions et dons faits sont retranchées (case 221). Le fichier 05 n'est qu'un suivi de trésorerie (achats − ventes). Valeur globale du portefeuille : valeur de l'ensemble des actifs numériques détenus juste avant chaque cession, au cours du jour. Données lues directement sur les blockchains (adresses publiques) et dans les relevés des plateformes, joints tels qu'importés (dossier « releves »).</p>
<h2>Contenu du dossier</h2>
<table>${[["02", tx("Annexe 2086 ligne par ligne")], ["03", tx("Toutes les cessions et tous les échanges de l'année, imposables ou non")], ["04", tx("Journal complet des transactions de l'année, tous wallets confondus")], ["05", tx("Euros versés et récupérés depuis le début")], ["06", tx("Comptes de plateformes (3916-bis)")], ["07", tx("Wallets et adresses")], ["08", tx`Soldes au 31/12/${Y}`], ["09", tx("Produits dérivés, jour par jour")], ["10", tx("Rewards de staking et airdrops reçus, avec leur valeur le jour de la réception")], ["11", tx("Dons reçus et faits, fractions de capital")], [tx("releves/"), tx`Relevés d'origine (${originals.length} fichier${originals.length > 1 ? "s" : ""})`]].map(([a, b]) => th`<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table>
</body></html>`;
  files.unshift({ name: tx`01_recapitulatif-fiscal-${Y}.html`, data: html });

  files.push({
    name: tx("LISEZMOI.txt"),
    data: [
      tx`Dossier de justificatifs fiscaux ${Y} — établi par Orbit le ${new Date().toLocaleString(loc, { timeZone: "Europe/Paris" })}`,
      "",
      tx`À LIRE EN PREMIER : Orbit-rapport-fiscal-${Y}.pdf — ce que tu dois déclarer, expliqué simplement.`,
      ...(anon ? ["", tx("VERSION AUX ADRESSES MASQUÉES : adresses remplacées par « Adresse n°… », hashes et liens d'explorateur retirés,"), tx("relevés d'origine non joints. Garde la version complète pour toi : c'est ta meilleure preuve en cas de contrôle.")] : []),
      "",
      tx("Dans « donnees-detaillees » (tableaux pour un comptable ou en cas de demande de l'administration) :"),
      tx("01  Récapitulatif lisible : ouvre-le dans un navigateur, puis Imprimer > Enregistrer en PDF."),
      tx("02  Annexe 2086 : ligne 51 et lignes de cession requises ; report sur 2042-C uniquement si non exonéré."),
      tx("03  Toutes les cessions et tous les échanges de l'année, avec la colonne « Imposable »."),
      tx("    Les échanges crypto → crypto (y compris vers des stablecoins) sont en sursis d'imposition."),
      tx("04  Journal complet de l'année : date, type, quantités, valeur, frais, wallet, adresse, hash, lien explorateur."),
      tx("05  Euros versés (achats) et récupérés (ventes) depuis le début : suivi de trésorerie. Le prix total d'acquisition fiscal (case 220) est dans le fichier 02."),
      tx("11  Dons reçus et faits : détail fiscal hors plus-values."),
      tx("06  Comptes de plateformes à déclarer (3916-bis) : dates saisies, comptes à vérifier ; complète la société, son pays et ton identifiant."),
      tx("07  Tes wallets et adresses publiques, avec leur période d'activité."),
      tx`08  Tes soldes au 31/12/${Y}, au prix de ce jour-là.`,
      tx("09  Produits dérivés (contrats perpétuels), résultat jour par jour."),
      tx("10  Rewards de staking et airdrops reçus : une ligne par réception, avec le cours et la valeur en euros ce jour-là, totaux par mois et par token (et montant de la case 5KU si tu les déclares en revenus)."),
      tx`releves/  Tes relevés d'origine, tels qu'importés (${originals.length} fichier(s)).`,
      ...(missingOriginals > 0 ? [tx`          ${missingOriginals} relevé(s) importé(s) avec une ancienne version ne sont pas joints : Importer > Tes imports > « Joindre le fichier d'origine ».`] : []),
      "",
      tx("Fichiers CSV : séparateur « ; », virgule décimale (ouverture directe dans Excel ou LibreOffice)."),
      tx("Conserve ce dossier au moins jusqu'à la fin du délai de contrôle (en général 3 ans ; davantage en cas de compte étranger non déclaré)."),
    ].join("\r\n"),
  });

  // Données pour le PDF (mêmes chiffres que les tableaux)
  let cumP = Dec.ZERO;
  const g: Gathered = {
    f, year, report,
    swaps: disposals.filter((t) => t.type === "SWAP").map((t) => ({ date: shortDay(t.timestamp), out: `${nice(t.quantity)} ${sym(t.asset)}`, in: `${nice(t.counterQuantity)} ${sym(t.counterAsset)}`, value: report.euroValues.get(t.id)?.value ?? null, where: wName(t.walletId) || "—", stable: STABLES.has(t.counterAsset ?? "") })),
    fiat: fiat.map((t) => {
      const fee = report.euroValues.get(t.id)!.fee ?? Dec.ZERO;
      const v = t.type === "BUY" ? report.euroValues.get(t.id)!.value!.add(fee) : report.euroValues.get(t.id)!.value!.sub(fee).neg();
      cumP = cumP.add(v);
      return { date: shortDay(t.timestamp), label: t.type === "BUY" ? tx`Achat de ${sym(t.asset)}` : tx`Vente de ${sym(t.asset)} (euros récupérés)`, amount: v, cumul: cumP, where: wName(t.walletId) || origin(t) };
    }),
    fiatCumul: cumP,
    yearEnd: yeData.map((r) => ({ token: r.token, where: r.where, qty: nice(r.qty), price: r.price, value: r.value })),
    yearEndTotal: yeTotal,
    yearEndDebt: yeDebt,
    wallets: wallets.map((w) => {
      const own = all.filter((t) => t.walletId === w.id || t.counterWalletId === w.id).map((t) => t.timestamp).sort();
      return { name: w.name, kind: w.address ? tx("Adresse personnelle (auto-garde)") : tx("Wallet manuel (statut fiscal dans le fichier 06)"), address: anon ? (w.address ? tx`masquée (${alias.get(w.id)})` : "") : w.address ?? "", period: own.length ? `${shortDay(own[0]!)} -> ${shortDay(own[own.length - 1]!)}` : "—" };
    }),
    perpMonths: [...perps.reduce((m, t) => {
      const k = `${monthKey(t.timestamp)}|${perpPlatform(t)}|${t.asset}`;
      const e = m.get(k) ?? { q: Dec.ZERO, eur: Dec.ZERO };
      e.q = e.q.add(t.type === "SELL" ? Dec.from(t.quantity).neg() : Dec.from(t.quantity));
      e.eur = e.eur.add(perpEur.get(t.id) ?? Dec.ZERO);
      m.set(k, e);
      return m;
    }, new Map<string, { q: Dec; eur: Dec }>())]
      .sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ({ month: new Date(k.slice(0, 7) + "-15").toLocaleDateString(loc, { month: "long", year: "numeric" }), platform: k.split("|")[1]!, usdc: signedQty(v.q) + " " + sym(k.split("|")[2]!), eur: (v.eur.isNeg() ? "-" : "+") + n2(v.eur.abs()) + " €", rate: v.q.isZero() ? "" : `${rateTxt(v.eur.div(v.q).abs())} €` })),
    anon,
    usdc: (d: Dec) => d.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, " "),
    sym: (a: string) => sym(a),
  };
  const pdf = taxPdf(g);
  // Le PDF en tête du dossier ; les tableaux détaillés rangés à part (pour un comptable)
  const finalFiles: ZipEntry[] = [{ name: tx`Orbit-rapport-fiscal-${Y}.pdf`, data: pdf }, ...files.map((f) => (/^\d\d_/.test(f.name) ? { ...f, name: tx`donnees-detaillees/${f.name}` } : f))];
  const suffix = anon ? tx("-adresses-masquees") : "";
  if (anon) finalFiles[0] = { ...finalFiles[0]!, name: tx`Orbit-rapport-fiscal-${Y}${suffix}.pdf` };
  return { name: tx`Orbit-dossier-fiscal-${Y}${suffix}.zip`, zip: makeZip(finalFiles), pdf, files: finalFiles.map((f) => f.name) };
}
