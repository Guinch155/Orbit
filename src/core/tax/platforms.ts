/**
 * Formulaire 3916-bis : la société qui tient le compte, son adresse et son pays, par plateforme.
 *
 * Sources : registre ESMA des prestataires agréés MiCA (fichier du 3 novembre 2026, relevé le
 * 5 novembre 2026) tel que repris par rufiji.capital, et tableau MiCA de bitcoinfrance.net
 * (décembre 2026). Ce qui compte pour le fisc est l'entité nommée dans TES conditions générales,
 * pas la marque : chaque fiche le rappelle. À mettre à jour chaque année avant la déclaration.
 */
export interface Platform3916 {
  /** nom affiché (marque) */
  brand: string;
  /** reconnaissance d'après le nom du compte dans Orbit */
  match: RegExp;
  /** société qui tient le compte (raison sociale) ; null = dépend de tes CGU */
  entity: string | null;
  address: string | null;
  country: string | null;
  url: string;
  /** à déclarer sur le 3916-bis ? « doubt » = les sources divergent : vérifie tes CGU, dans le doute déclare */
  declare: "yes" | "no" | "doubt";
  note?: string;
  /** société précédente, qui a tenu les comptes jusqu'à ce jour (AAAA-MM-JJ) : l'année du changement, c'est elle qui compte */
  before?: { until: string; entity: string; country: string };
}

export const PLATFORMS_3916_CHECKED = "registre ESMA, novembre 2026";

export const PLATFORMS_3916: Platform3916[] = [
  { brand: "Binance", match: /binance/i, entity: null, address: null, country: null, url: "www.binance.com", declare: "doubt",
    note: "Binance France SAS (Paris) a perdu son enregistrement PSAN le 2 juillet 2026 et ferme les comptes français au 31 décembre 2026 ; Binance n'apparaît pas au registre européen. Les avis divergent : regarde quelle société tes conditions générales nomment, et dans le doute, déclare le compte (déclarer en trop n'est pas sanctionné, l'oubli l'est)." },
  { brand: "OKX", match: /\bokx\b/i, entity: "OKX Europe Limited", address: "Piazzetta Business Plaza, Office Number 4, Floor 2, Triq Ghar il-Lembi, Sliema SLM 1562", country: "Malte", url: "www.okx.com", declare: "yes" },
  { brand: "SwissBorg", match: /swiss ?borg/i, entity: "BLOCKNODES SAS", address: "29 rue Blanche, 75009 Paris", country: "France", url: "www.swissborg.com", declare: "no",
    before: { until: "2026-06-22", entity: "SwissBorg Solutions OÜ", country: "Estonie" },
    note: "Jusqu'au 22 juin 2026, les comptes étaient tenus par SwissBorg Solutions OÜ (Estonie) : ils se déclarent pour 2026 et les années d'avant. Depuis, ils sont chez BLOCKNODES SAS, société française : un compte ouvert après cette date n'est pas concerné." },
  { brand: "Coinbase", match: /coinbase/i, entity: "Coinbase Luxembourg S.A.", address: "5, place de la Gare, L-1616 Luxembourg", country: "Luxembourg", url: "www.coinbase.com", declare: "yes" },
  { brand: "Kraken", match: /kraken/i, entity: "Payward Europe Solutions Limited", address: "70 Sir John Rogerson's Quay, Dublin 2, D02 R296", country: "Irlande", url: "www.kraken.com", declare: "yes",
    note: "Kraken utilise plusieurs sociétés : vérifie celle que nomment tes conditions générales." },
  { brand: "Bitpanda", match: /bitpanda/i, entity: "Bitpanda GmbH", address: "Stella-Klein-Löw-Weg 17, 1020 Vienne", country: "Autriche", url: "www.bitpanda.com", declare: "yes" },
  { brand: "Crypto.com", match: /crypto\.?com/i, entity: "Foris DAX MT Limited", address: "Level 7, Spinola Park, Triq Mikiel Ang Borg, San Giljan SPK 1000", country: "Malte", url: "crypto.com", declare: "yes" },
  { brand: "Bybit", match: /bybit/i, entity: "Bybit EU GmbH", address: "Donau-City-Straße 7, 1220 Vienne", country: "Autriche", url: "www.bybit.eu", declare: "yes" },
  { brand: "KuCoin", match: /kucoin/i, entity: "KuCoin EU Exchange GmbH", address: "Am Grünen Prater 2/3. Stock, 1020 Vienne", country: "Autriche", url: "www.kucoin.com", declare: "yes" },
  { brand: "Bitstamp", match: /bitstamp/i, entity: "Bitstamp Europe S.A.", address: "40, avenue Monterey, L-2163 Luxembourg", country: "Luxembourg", url: "www.bitstamp.net", declare: "yes" },
  { brand: "eToro", match: /etoro/i, entity: "eToro (Europe) Ltd", address: "4 Profiti Ilias Street, Kanika Business Centre, 7th Floor, Germasogeia, CY-4046 Limassol", country: "Chypre", url: "www.etoro.com", declare: "yes" },
  { brand: "Trade Republic", match: /trade ?republic/i, entity: "Trade Republic Bank GmbH", address: "Brunnenstraße 19-21, 10119 Berlin", country: "Allemagne", url: "traderepublic.com", declare: "yes" },
  { brand: "Revolut", match: /revolut/i, entity: "Revolut Digital Assets (Europe) Ltd", address: "Soho Embassy, Omonoias 13, 3052 Limassol", country: "Chypre", url: "www.revolut.com", declare: "yes" },
  { brand: "Bitvavo", match: /bitvavo/i, entity: "Bitvavo B.V.", address: null, country: "Pays-Bas", url: "bitvavo.com", declare: "yes" },
  { brand: "Gate", match: /\bgate(\.io)?\b/i, entity: "Gate Technology Limited", address: null, country: "Malte", url: "www.gate.com", declare: "yes" },
  { brand: "Bitget", match: /bitget/i, entity: null, address: null, country: null, url: "www.bitget.com", declare: "yes",
    note: "Bitget n'a pas de société européenne agréée (absente du registre européen, octobre 2026 ; sa filiale autrichienne « Bitget EU » attend toujours son agrément) : ton compte est tenu par la plateforme mondiale, hors de France — il se déclare, même clôturé dans l'année. Recopie la société, l'adresse et le pays indiqués dans tes conditions générales ou sur tes relevés." },
  { brand: "Nexo", match: /\bnexo\b/i, entity: null, address: null, country: null, url: "nexo.com", declare: "doubt",
    note: "Nexo n'est pas agréée MiCA : déclare le compte si la société de tes conditions générales est hors de France." },
  { brand: "Coinhouse", match: /coinhouse/i, entity: "COINHOUSE SAS", address: null, country: "France", url: "www.coinhouse.com", declare: "no" },
  { brand: "Paymium", match: /paymium/i, entity: "PAYMIUM SAS", address: null, country: "France", url: "www.paymium.com", declare: "no" },
  { brand: "Meria", match: /\bmeria\b/i, entity: "MERIA SAS", address: null, country: "France", url: "meria.com", declare: "no" },
];

/** La fiche 3916-bis d'un compte d'après son nom dans Orbit (null = plateforme inconnue du catalogue). */
export function platform3916(name: string): Platform3916 | null {
  return PLATFORMS_3916.find((p) => p.match.test(name)) ?? null;
}

/** Wallet dont l'utilisateur détient les clés : aucun organisme ne tient le compte, donc pas de 3916-bis. */
export const isSelfCustody = (name: string) => /^(ledger|trezor|keplr|metamask|phantom|rabby|tangem|leap|cosmostation|solflare|exodus|electrum)\b/i.test(name.trim());

/**
 * Classement automatique d'un compte pour une année, d'après le catalogue. « unknown » seulement en cas de vrai doute
 * (Binance, plateforme inconnue) : la réponse de l'utilisateur passe toujours avant. `platform` = la société de CETTE année.
 */
export function classifyAccount(name: string, year: number): { status: "foreign" | "other" | "unknown"; platform: Platform3916 | null } {
  if (isSelfCustody(name)) return { status: "other", platform: null };
  const p = platform3916(name);
  if (!p) return { status: "unknown", platform: null };
  if (p.before && `${year}-01-01` < p.before.until) return { status: "foreign", platform: { ...p, entity: p.before.entity, country: p.before.country, address: null, declare: "yes" } };
  return { status: p.declare === "yes" ? "foreign" : p.declare === "no" ? "other" : "unknown", platform: p };
}
