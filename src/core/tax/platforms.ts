/**
 * Formulaire 3916-bis : la société qui tient le compte, son adresse et son pays, par plateforme.
 *
 * Sources : registre ESMA des prestataires agréés MiCA (fichier du 3 novembre 2026, relevé le
 * 5 novembre 2026) tel que repris par rufiji.capital, et tableau MiCA de bitcoinfrance.net
 * (décembre 2026) ; liste et codes du cadre 4.2 : formulaire n° 3916-3916 bis de mars 2026 (impots.gouv.fr) ; sièges
 * absents du registre : mentions légales ou conditions des plateformes, relevées le 23/12/2026 (Bitvavo, Gate, Gemini,
 * Blockchain.com, Young Platform), registre du commerce estonien (SwissBorg Solutions). Ce qui compte pour le fisc est l'entité nommée dans TES conditions générales,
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
  /** plateforme présente dans la liste du formulaire officiel (cadre 4.2) : il suffit de la choisir, sans adresse */
  listed?: { code: string; name: string };
  /** société précédente, qui a tenu les comptes jusqu'à ce jour (AAAA-MM-JJ) : l'année du changement, c'est elle qui compte */
  before?: { until: string; entity: string; country: string; address: string | null };
}

export const PLATFORMS_3916_CHECKED = "formulaire 3916 de 2026 et conditions des plateformes, décembre 2026";

export const PLATFORMS_3916: Platform3916[] = [
  { brand: "Binance", listed: { code: "001", name: "BINANCE" }, match: /binance/i, entity: null, address: null, country: null, url: "www.binance.com", declare: "doubt",
    note: "Binance France SAS (Paris) a perdu son enregistrement PSAN le 2 juillet 2026 et ferme les comptes français au 31 décembre 2026 ; Binance n'apparaît pas au registre européen. Les avis divergent : regarde quelle société tes conditions générales nomment, et dans le doute, déclare le compte (déclarer en trop n'est pas sanctionné, l'oubli l'est)." },
  { brand: "OKX", listed: { code: "025", name: "OKX" }, match: /\bokx\b/i, entity: "OKX Europe Limited", address: "Piazzetta Business Plaza, Office Number 4, Floor 2, Triq Ghar il-Lembi, Sliema SLM 1562", country: "Malte", url: "www.okx.com", declare: "yes" },
  { brand: "SwissBorg", listed: { code: "028", name: "SWISSBORG SOLUTION" }, match: /swiss ?borg/i, entity: "BLOCKNODES SAS", address: "29 rue Blanche, 75009 Paris", country: "France", url: "www.swissborg.com", declare: "no",
    before: { until: "2026-06-22", entity: "SwissBorg Solutions OÜ", country: "Estonie", address: "Pärnu mnt 12, 10148 Tallinn" },
    note: "Jusqu'au 22 juin 2026, les comptes étaient tenus par SwissBorg Solutions OÜ (Estonie) : ils se déclarent pour 2026 et les années d'avant. Depuis, ils sont chez BLOCKNODES SAS, société française : un compte ouvert après cette date n'est pas concerné." },
  { brand: "Coinbase", listed: { code: "009", name: "COINBASE EXCHANGE" }, match: /coinbase/i, entity: "Coinbase Luxembourg S.A.", address: "5, place de la Gare, L-1616 Luxembourg", country: "Luxembourg", url: "www.coinbase.com", declare: "yes" },
  { brand: "Kraken", listed: { code: "020", name: "KRAKEN" }, match: /kraken/i, entity: "Payward Europe Solutions Limited", address: "70 Sir John Rogerson's Quay, Dublin 2, D02 R296", country: "Irlande", url: "www.kraken.com", declare: "yes",
    note: "Kraken utilise plusieurs sociétés : vérifie celle que nomment tes conditions générales." },
  { brand: "Bitpanda", listed: { code: "005", name: "BITPANDA" }, match: /bitpanda/i, entity: "Bitpanda GmbH", address: "Stella-Klein-Löw-Weg 17, 1020 Vienne", country: "Autriche", url: "www.bitpanda.com", declare: "yes" },
  { brand: "Crypto.com", listed: { code: "012", name: "CRYPTO.COM" }, match: /crypto\.?com/i, entity: "Foris DAX MT Limited", address: "Level 7, Spinola Park, Triq Mikiel Ang Borg, San Giljan SPK 1000", country: "Malte", url: "crypto.com", declare: "yes" },
  { brand: "Bybit", listed: { code: "008", name: "BYBIT" }, match: /bybit/i, entity: "Bybit EU GmbH", address: "Donau-City-Straße 7, 1220 Vienne", country: "Autriche", url: "www.bybit.eu", declare: "yes" },
  { brand: "KuCoin", listed: { code: "021", name: "KUCOIN" }, match: /kucoin/i, entity: "KuCoin EU Exchange GmbH", address: "Am Grünen Prater 2/3. Stock, 1020 Vienne", country: "Autriche", url: "www.kucoin.com", declare: "yes",
    note: "Fin 2026, la société autrichienne de KuCoin n'avait pas encore le droit de démarrer : ton compte peut être tenu par une autre société du groupe, hors de France. Choisir KUCOIN dans la liste suffit." },
  { brand: "Bitstamp", listed: { code: "006", name: "BITSTAMP" }, match: /bitstamp/i, entity: "Bitstamp Europe S.A.", address: "40, avenue Monterey, L-2163 Luxembourg", country: "Luxembourg", url: "www.bitstamp.net", declare: "yes" },
  { brand: "eToro", listed: { code: "013", name: "ETORO" }, match: /etoro/i, entity: "eToro (Europe) Ltd", address: "4 Profiti Ilias Street, Kanika Business Centre, 7th Floor, Germasogeia, CY-4046 Limassol", country: "Chypre", url: "www.etoro.com", declare: "yes" },
  { brand: "Trade Republic", listed: { code: "029", name: "TRADE REPUBLIC" }, match: /trade ?republic/i, entity: "Trade Republic Bank GmbH", address: "Brunnenstraße 19-21, 10119 Berlin", country: "Allemagne", url: "traderepublic.com", declare: "yes" },
  { brand: "Revolut", match: /revolut/i, entity: "Revolut Digital Assets (Europe) Ltd", address: "Soho Embassy, Omonoias 13, 3052 Limassol", country: "Chypre", url: "www.revolut.com", declare: "yes" },
  { brand: "Bitvavo", match: /bitvavo/i, entity: "Bitvavo B.V.", address: "Keizersgracht 281, 1016 ED Amsterdam", country: "Pays-Bas", url: "bitvavo.com", declare: "yes" },
  { brand: "Gate", listed: { code: "016", name: "GATE.IO" }, match: /\bgate(\.io)?\b/i, entity: "Gate Technology Limited", address: "The Core, Triq il-Wied ta' l-Imsida, Msida", country: "Malte", url: "www.gate.com", declare: "yes" },
  { brand: "Bitget", match: /bitget/i, entity: "BTG Technology Holdings Limited", address: null, country: "Seychelles", url: "www.bitget.com", declare: "yes",
    note: "Bitget n'a pas de société européenne agréée et a fermé ses services en France au printemps 2026 : le compte se déclare pour chaque année où il a existé. Son adresse n'a pas été trouvée : recopie celle de tes relevés si tu l'as." },
  { brand: "Nexo", match: /\bnexo\b/i, entity: null, address: null, country: null, url: "nexo.com", declare: "yes",
    note: "Nexo n'a pas de société française. Recopie la société et l'adresse indiquées dans tes conditions générales." },
  { brand: "Gemini", listed: { code: "017", name: "GEMINI" }, match: /\bgemini\b/i, entity: "Gemini Intergalactic EU, Ltd", address: "Q2, Office C, Tigné Point, Sliema", country: "Malte", url: "www.gemini.com", declare: "yes" },
  { brand: "bitFlyer", listed: { code: "003", name: "BITFLYER" }, match: /bitflyer/i, entity: "bitFlyer EUROPE S.A.", address: "121 rue de Hollerich, L-1741 Luxembourg", country: "Luxembourg", url: "bitflyer.com", declare: "yes" },
  { brand: "Blockchain.com", match: /blockchain\.com/i, entity: "Blue Cube (Malta) Limited", address: "171 Triq l-Ifran, VLT 1455 La Valette", country: "Malte", url: "www.blockchain.com", declare: "yes",
    note: "Seulement pour le compte géré par Blockchain.com. Le wallet « DeFi », dont tu as la phrase secrète, n'est pas concerné." },
  { brand: "Young Platform", match: /young ?platform/i, entity: "Young Platform S.p.A.", address: "Via Francesco Cigna 96/17, 10155 Turin", country: "Italie", url: "youngplatform.com", declare: "yes" },
  { brand: "Uphold", match: /uphold/i, entity: "Uphold Digital Assets Europe, Unipessoal Lda", address: "Praça Conde Agrolongo 27, 1º, 4700-312 Braga", country: "Portugal", url: "uphold.com", declare: "yes",
    note: "Société agréée en novembre 2026. Avant, les comptes européens étaient chez Uphold Lithuania UAB (Lituanie) : vérifie celle de tes conditions générales." },
  { brand: "BitMEX", match: /bitmex/i, entity: "HDR Global Trading Limited", address: null, country: "Seychelles", url: "www.bitmex.com", declare: "yes", note: "BitMEX a cessé son activité le 23 septembre 2026 : un compte clos dans l'année se déclare encore." },
  // présentes dans la liste officielle : le nom suffit, la société n'est pas demandée
  ...([["Bitfinex", "002", "BITFINEX", /bitfinex/i, "www.bitfinex.com"], ["Bithumb", "004", "BITHUMB", /bithumb/i, "www.bithumb.com"], ["Bittrex", "007", "BITTREX", /bittrex/i, "bittrex.com"],
    ["Coincheck", "010", "COINCECK", /coincheck/i, "coincheck.com"], ["Coinone", "011", "COINONE", /coinone/i, "coinone.co.kr"], ["FTX", "015", "FTX", /\bftx\b/i, "ftx.com"],
    ["HTX (Huobi)", "018", "HUOBI GLOBAL", /huobi|\bhtx\b/i, "www.htx.com"], ["Korbit", "019", "KORBIT", /korbit/i, "www.korbit.co.kr"], ["LBank", "022", "LBANK", /lbank/i, "www.lbank.com"],
    ["LiteBit", "023", "LITEBIT", /litebit/i, "www.litebit.eu"], ["MEXC", "024", "MEXC", /\bmexc\b/i, "www.mexc.com"], ["Phemex", "026", "PHEMEX", /phemex/i, "phemex.com"],
    ["Poloniex", "027", "POLONIEX", /poloniex/i, "poloniex.com"], ["XT.com", "030", "XT.COM", /^xt(\.com)?\b/i, "www.xt.com"]] as [string, string, string, RegExp, string][])
    .map(([brand, code, name, match, url]): Platform3916 => ({ brand, listed: { code, name }, match, entity: null, address: null, country: null, url, declare: "yes" })),
  { brand: "Coinhouse", match: /coinhouse/i, entity: "COINHOUSE SAS", address: null, country: "France", url: "www.coinhouse.com", declare: "no" },
  { brand: "Paymium", match: /paymium/i, entity: "PAYMIUM SAS", address: null, country: "France", url: "www.paymium.com", declare: "no" },
  { brand: "Bitstack", match: /bitstack/i, entity: "BITSTACK SAS", address: "100 impasse des Houillères, 13590 Meyreuil", country: "France", url: "www.bitstack-app.com", declare: "no" },
  { brand: "Deblock", match: /deblock/i, entity: "DEBLOCK SAS", address: "612 rue de la Chaude Rivière, 59800 Lille", country: "France", url: "deblock.com", declare: "no" },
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
  if (p.before && `${year}-01-01` < p.before.until) return { status: "foreign", platform: { ...p, entity: p.before.entity, country: p.before.country, address: p.before.address, declare: "yes" } };
  return { status: p.declare === "yes" ? "foreign" : p.declare === "no" ? "other" : "unknown", platform: p };
}
