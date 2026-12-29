/**
 * Chaînes Cosmos supportées. Ajouter une chaîne = ajouter une entrée ici.
 * Les endpoints REST (LCD) sont publics ; l'utilisateur peut les remplacer
 * par les siens dans les réglages (nœud perso, fournisseur payant…).
 */
export interface CosmosChain {
  dead?: boolean;
  /** durée moyenne d'un bloc (s) ; 6 par défaut. dYdX : ~1 s, six fois plus de blocs pour la même durée */
  blockSeconds?: number;
  /** chaîne arrêtée : ce qui s'est passé (affiché à l'utilisateur) */
  deadNote?: string;
  /** nom dans le registre officiel des chaînes Cosmos */
  registry?: string;
  network: string;
  chainId: string;
  displayName: string;
  prefix: string;
  nativeDenom: string;
  nativeAsset: string;
  restEndpoints: string[];
  /**
   * Type de clé utilisé par Keplr :
   *  118 = même clé que le Cosmos Hub → adresse déduite de cosmos1… (préfixe) ;
   *   60 = clé de type Ethereum (Injective, Dymension, Evmos…) → mêmes 20 octets
   *        que l'adresse 0x… du même compte ;
   *  autre (330 Terra, 529 Secret…) → adresse propre, à copier depuis Keplr.
   */
  coinType?: number;
}

/**
 * REGISTRE DES CHAÎNES — une ligne par chaîne, tout le reste en découle
 * (préfixes, décimales, vérification d'origine des tokens IBC, actifs connus).
 * Données : chain-registry Cosmos. coingecko = null quand l'identifiant n'est
 * pas certain (mieux vaut « prix indisponible » qu'un mauvais prix).
 */
interface ChainDef {
  blockSeconds?: number;
  /** chaîne arrêtée : ce qui s'est passé (affiché à l'utilisateur) */
  deadNote?: string;
  network: string;
  registry: string; // nom dans chain-registry / cosmos.directory
  name: string;
  chainId: string;
  prefix: string;
  denom: string;
  exponent: number;
  asset: string;
  symbol: string;
  assetName: string;
  coingecko: string | null;
  coinType: number;
  publicnode?: string; // sous-domaine publicnode (…-rest.publicnode.com)
  /** autres serveurs REST publics, essayés avant cosmos.directory (ex. Neutron : serveurs repris par Solva en juillet 2026) */
  rest?: string[];
  mintscan?: string;
  /** chaîne arrêtée : plus de serveurs, plus jamais proposée ni synchronisée */
  dead?: boolean;
}

export const CHAIN_DEFS: ChainDef[] = [
  // ── Même clé que le Cosmos Hub (coin type 118) ──
  { network: "cosmoshub", registry: "cosmoshub", name: "Cosmos Hub", chainId: "cosmoshub-4", prefix: "cosmos", denom: "uatom", exponent: 6, asset: "atom", symbol: "ATOM", assetName: "Cosmos Hub", coingecko: "cosmos", coinType: 118, publicnode: "cosmos", mintscan: "cosmos", rest: ["https://cosmoshub-api.bryanlabs.net", "https://cosmos-api.polkachu.com", "https://api.cosmos.cumulo.com.es"] },
  { network: "osmosis", registry: "osmosis", name: "Osmosis", chainId: "osmosis-1", prefix: "osmo", denom: "uosmo", exponent: 6, asset: "osmo", symbol: "OSMO", assetName: "Osmosis", coingecko: "osmosis", coinType: 118, publicnode: "osmosis", mintscan: "osmosis", rest: ["https://lcd.osmosis.zone", "https://osmosis-api.polkachu.com"] },
  { network: "neutron", registry: "neutron", name: "Neutron", chainId: "neutron-1", prefix: "neutron", denom: "untrn", exponent: 6, asset: "ntrn", symbol: "NTRN", assetName: "Neutron", coingecko: "neutron-3", coinType: 118, publicnode: "neutron", mintscan: "neutron", rest: ["https://rest.neutron.solva.solutions", "https://neutron-api.polkachu.com", "https://api.neutron.citizenweb3.com", "https://rest.lavenderfive.com:443/neutron"] },
  { network: "stride", registry: "stride", name: "Stride", chainId: "stride-1", prefix: "stride", denom: "ustrd", exponent: 6, asset: "strd", symbol: "STRD", assetName: "Stride", coingecko: "stride", coinType: 118, publicnode: "stride", mintscan: "stride", rest: ["https://stride-api.polkachu.com", "https://rest.lavenderfive.com:443/stride"] },
  { network: "nolus", registry: "nolus", name: "Nolus", chainId: "pirin-1", prefix: "nolus", denom: "unls", exponent: 6, asset: "nls", symbol: "NLS", assetName: "Nolus", coingecko: "nolus", coinType: 118, mintscan: "nolus", rest: ["https://lcd.nolus.network", "https://nolus-api.polkachu.com"] },
  { network: "celestia", registry: "celestia", name: "Celestia", chainId: "celestia", prefix: "celestia", denom: "utia", exponent: 6, asset: "tia", symbol: "TIA", assetName: "Celestia", coingecko: "celestia", coinType: 118, publicnode: "celestia", mintscan: "celestia", rest: ["https://public-celestia-lcd.numia.xyz"] },
  { network: "akash", registry: "akash", name: "Akash", chainId: "akashnet-2", prefix: "akash", denom: "uakt", exponent: 6, asset: "akt", symbol: "AKT", assetName: "Akash", coingecko: "akash-network", coinType: 118, publicnode: "akash", mintscan: "akash", rest: ["https://akash-api.polkachu.com"] },
  { network: "dydx", registry: "dydx", name: "dYdX", chainId: "dydx-mainnet-1", prefix: "dydx", denom: "adydx", exponent: 18, asset: "dydx", symbol: "DYDX", assetName: "dYdX", coingecko: "dydx-chain", coinType: 118, publicnode: "dydx", mintscan: "dydx", blockSeconds: 1.1, rest: ["https://dydx-api.polkachu.com", "https://dydx-rest.kingnodes.com"] },
  { network: "atomone", registry: "atomone", name: "AtomOne", chainId: "atomone-1", prefix: "atone", denom: "uatone", exponent: 6, asset: "atone", symbol: "ATONE", assetName: "AtomOne", coingecko: "atomone", coinType: 118, mintscan: "atomone" },
  { network: "elys", registry: "elys", name: "Elys", chainId: "elys-1", prefix: "elys", denom: "uelys", exponent: 6, asset: "elys", symbol: "ELYS", assetName: "Elys Network", coingecko: null, coinType: 118, mintscan: "elys", dead: true },
  { network: "juno", registry: "juno", name: "Juno", chainId: "juno-1", prefix: "juno", denom: "ujuno", exponent: 6, asset: "juno", symbol: "JUNO", assetName: "Juno", coingecko: "juno-network", coinType: 118, publicnode: "juno", mintscan: "juno", rest: ["https://juno-api.polkachu.com"] },
  { network: "stargaze", registry: "stargaze", name: "Stargaze", chainId: "stargaze-1", prefix: "stars", denom: "ustars", exponent: 6, asset: "stars", symbol: "STARS", assetName: "Stargaze", coingecko: "stargaze", coinType: 118, mintscan: "stargaze", dead: true, deadNote: "migrée sur le Cosmos Hub en 2026 : la chaîne Stargaze est fermée, tes STARS et tes NFT sont désormais sur ton adresse cosmos1…" },
  { network: "noble", registry: "noble", name: "Noble", chainId: "noble-1", prefix: "noble", denom: "uusdc", exponent: 6, asset: "usdc", symbol: "USDC", assetName: "USD Coin", coingecko: "usd-coin", coinType: 118 },
  { network: "axelar", registry: "axelar", name: "Axelar", chainId: "axelar-dojo-1", prefix: "axelar", denom: "uaxl", exponent: 6, asset: "axl", symbol: "AXL", assetName: "Axelar", coingecko: "axelar", coinType: 118, publicnode: "axelar", mintscan: "axelar", rest: ["https://axelar-api.polkachu.com"] },
  { network: "saga", registry: "saga", name: "Saga", chainId: "ssc-1", prefix: "saga", denom: "usaga", exponent: 6, asset: "saga", symbol: "SAGA", assetName: "Saga", coingecko: "saga-2", coinType: 118, mintscan: "saga" },
  { network: "sommelier", registry: "sommelier", name: "Sommelier", chainId: "sommelier-3", prefix: "somm", denom: "usomm", exponent: 6, asset: "somm", symbol: "SOMM", assetName: "Sommelier", coingecko: "sommelier", coinType: 118 },
  { network: "umee", registry: "umee", name: "UX (Umee)", chainId: "umee-1", prefix: "umee", denom: "uumee", exponent: 6, asset: "umee", symbol: "UMEE", assetName: "UX Chain", coingecko: "umee", coinType: 118, mintscan: "umee", dead: true, deadNote: "en cours de fermeture (UX Chain, 2026) : ses serveurs ne répondent plus" },
  { network: "comdex", registry: "comdex", name: "Comdex", chainId: "comdex-1", prefix: "comdex", denom: "ucmdx", exponent: 6, asset: "cmdx", symbol: "CMDX", assetName: "Comdex", coingecko: "comdex", coinType: 118, mintscan: "comdex", dead: true },
  { network: "kujira", registry: "kujira", name: "Kujira", chainId: "kaiyo-1", prefix: "kujira", denom: "ukuji", exponent: 6, asset: "kuji", symbol: "KUJI", assetName: "Kujira", coingecko: "kujira", coinType: 118, mintscan: "kujira" },
  { network: "sei", registry: "sei", name: "Sei", chainId: "pacific-1", prefix: "sei", denom: "usei", exponent: 6, asset: "sei", symbol: "SEI", assetName: "Sei", coingecko: "sei-network", coinType: 118, publicnode: "sei" },
  { network: "regen", registry: "regen", name: "Regen", chainId: "regen-1", prefix: "regen", denom: "uregen", exponent: 6, asset: "regen", symbol: "REGEN", assetName: "Regen", coingecko: "regen", coinType: 118, mintscan: "regen" },
  { network: "archway", registry: "archway", name: "Archway", chainId: "archway-1", prefix: "archway", denom: "aarch", exponent: 18, asset: "arch", symbol: "ARCH", assetName: "Archway", coingecko: "archway", coinType: 118, mintscan: "archway" },
  { network: "migaloo", registry: "migaloo", name: "Migaloo", chainId: "migaloo-1", prefix: "migaloo", denom: "uwhale", exponent: 6, asset: "whale", symbol: "WHALE", assetName: "White Whale", coingecko: "white-whale", coinType: 118 },
  { network: "quicksilver", registry: "quicksilver", name: "Quicksilver", chainId: "quicksilver-2", prefix: "quick", denom: "uqck", exponent: 6, asset: "qck", symbol: "QCK", assetName: "Quicksilver", coingecko: null, coinType: 118 },
  // ── Clé de type Ethereum (coin type 60) : adresse = mêmes octets que 0x… ──
  { network: "injective", registry: "injective", name: "Injective", chainId: "injective-1", prefix: "inj", denom: "inj", exponent: 18, asset: "inj", symbol: "INJ", assetName: "Injective", coingecko: "injective-protocol", coinType: 60, publicnode: "injective", mintscan: "injective" },
  { network: "dymension", registry: "dymension", name: "Dymension", chainId: "dymension_1100-1", prefix: "dym", denom: "adym", exponent: 18, asset: "dym", symbol: "DYM", assetName: "Dymension", coingecko: "dymension", coinType: 60, publicnode: "dymension", mintscan: "dymension" },
  { network: "evmos", registry: "evmos", name: "Evmos", chainId: "evmos_9001-2", prefix: "evmos", denom: "aevmos", exponent: 18, asset: "evmos", symbol: "EVMOS", assetName: "Evmos", coingecko: "evmos", coinType: 60, mintscan: "evmos", dead: true, deadNote: "arrêtée le 18 mai 2026 après un vote de fermeture : plus aucun bloc, plus aucun serveur" },
  { network: "canto", registry: "canto", name: "Canto", chainId: "canto_7700-1", prefix: "canto", denom: "acanto", exponent: 18, asset: "canto", symbol: "CANTO", assetName: "Canto", coingecko: "canto", coinType: 60 },
  // ── Autres types de clé : adresse propre, à copier depuis Keplr ──
  { network: "terra2", registry: "terra2", name: "Terra", chainId: "phoenix-1", prefix: "terra", denom: "uluna", exponent: 6, asset: "luna", symbol: "LUNA", assetName: "Terra", coingecko: "terra-luna-2", coinType: 330 },
  { network: "secret", registry: "secretnetwork", name: "Secret", chainId: "secret-4", prefix: "secret", denom: "uscrt", exponent: 6, asset: "scrt", symbol: "SCRT", assetName: "Secret", coingecko: "secret", coinType: 529, mintscan: "secret" },
  { network: "kava", registry: "kava", name: "Kava", chainId: "kava_2222-10", prefix: "kava", denom: "ukava", exponent: 6, asset: "kava", symbol: "KAVA", assetName: "Kava", coingecko: "kava", coinType: 459, mintscan: "kava" },
  { network: "cryptoorg", registry: "cryptoorgchain", name: "Cronos POS (Crypto.org)", chainId: "crypto-org-chain-mainnet-1", prefix: "cro", denom: "basecro", exponent: 8, asset: "cro", symbol: "CRO", assetName: "Cronos", coingecko: "crypto-com-chain", coinType: 394, mintscan: "crypto-org" },
  { network: "band", registry: "bandchain", name: "Band", chainId: "laozi-mainnet", prefix: "band", denom: "uband", exponent: 6, asset: "band", symbol: "BAND", assetName: "Band Protocol", coingecko: "band-protocol", coinType: 494, mintscan: "band" },
  { network: "agoric", registry: "agoric", name: "Agoric", chainId: "agoric-3", prefix: "agoric", denom: "ubld", exponent: 6, asset: "bld", symbol: "BLD", assetName: "Agoric", coingecko: "agoric", coinType: 564, mintscan: "agoric" },
  { network: "persistence", registry: "persistence", name: "Persistence", chainId: "core-1", prefix: "persistence", denom: "uxprt", exponent: 6, asset: "xprt", symbol: "XPRT", assetName: "Persistence", coingecko: "persistence", coinType: 750, mintscan: "persistence" },
];

export const COSMOS_CHAINS: Record<string, CosmosChain> = Object.fromEntries(
  CHAIN_DEFS.map((d) => [
    d.network,
    {
      network: d.network,
      chainId: d.chainId,
      displayName: d.name,
      prefix: d.prefix,
      nativeDenom: d.denom,
      nativeAsset: d.asset,
      restEndpoints: [...(d.publicnode ? [`https://${d.publicnode}-rest.publicnode.com`] : []), ...(d.rest ?? []), `https://rest.cosmos.directory/${d.registry}`],
      coinType: d.coinType,
      dead: d.dead,
      blockSeconds: d.blockSeconds,
      deadNote: d.deadNote,
      registry: d.registry,
    },
  ]),
);

/**
 * Nœuds d'archive publics connus (historique complet depuis la genèse), essayés
 * en premier par la recherche de nœuds. Cosmos Hub : Citizen Web3 (10 000 blocs au plus par
 * recherche depuis fin 2026). CryptoCrew retiré : sa recherche d'historique est fermée au public.
 */
export const ARCHIVE_REST: Record<string, string[]> = {
  // Citizen Web3 : archive complète de cosmoshub-4 (depuis le bloc 5 200 791, février 2021),
  // listée dans le registre officiel des chaînes Cosmos
  cosmoshub: ["https://api.cosmoshub-4-archive.citizenweb3.com"],
  // Osmosis Labs : archive officielle depuis la genèse (snapshots.osmosis.zone)
  osmosis: ["https://lcd.archive.osmosis.zone"],
};

/** Archives qui limitent chaque recherche à N blocs (relevé fin décembre 2026). */
export const ARCHIVE_SPAN: Record<string, number> = { "https://api.cosmoshub-4-archive.citizenweb3.com": 10_000 };

/** Premier bloc gardé par ces archives : rien à demander en dessous. */
export const ARCHIVE_START: Record<string, number> = { "https://api.cosmoshub-4-archive.citizenweb3.com": 5_200_791 };

/** Anciennes archives dont la recherche d'historique est fermée : un classement mémorisé ne les remet pas en tête. */
export const CLOSED_ARCHIVES = new Set(["https://rest.cosmoshub-main.ccvalidators.com"]);

/** Chaînes arrêtées connues (déclarées dans le registre). */
export const DEAD_NETWORKS = new Set(CHAIN_DEFS.filter((d) => d.dead).map((d) => d.network));

/** Chaînes dont l'adresse Keplr se déduit de l'adresse cosmos1… */
export const sameKeyChains = () => Object.values(COSMOS_CHAINS).filter((c) => (c.coinType ?? 118) === 118 && !c.dead);
/** Chaînes dont l'adresse Keplr se déduit de l'adresse Ethereum 0x… du même compte */
export const ethKeyChains = () => Object.values(COSMOS_CHAINS).filter((c) => c.coinType === 60 && !c.dead);
/** Chaînes à clé propre : adresse à copier depuis Keplr */
export const ownKeyChains = () => Object.values(COSMOS_CHAINS).filter((c) => c.coinType !== 118 && c.coinType !== 60 && !c.dead);

/**
 * Chaîne d'origine de chaque token connu. Un token reçu par IBC n'est le
 * VRAI token que s'il vient directement (un seul saut) de cette chaîne.
 * N'importe qui peut créer une chaîne dont le token s'appelle « uatom » et
 * l'envoyer par IBC : c'est une technique de spam courante.
 */
export const HOME_CHAIN: Record<string, string> = {
  ...Object.fromEntries(CHAIN_DEFS.map((d) => [d.denom, d.chainId])),
  stuatom: "stride-1",
};

export const BASE_DENOMS: Record<string, { assetId: string; exponent: number }> = {
  ...Object.fromEntries(CHAIN_DEFS.map((d) => [d.denom, { assetId: d.asset, exponent: d.exponent }])),
  stuatom: { assetId: "statom", exponent: 6 },
};

/**
 * Tokens Solana arrivés par IBC (Nolus, depuis son passage sur Solana) : leur « base denom » est
 * l'adresse du token (mint) sur Solana. Reconnus directement (pas de chaîne Cosmos d'origine).
 */
export const SOLANA_MINTS: Record<string, { assetId: string; exponent: number }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { assetId: "usdc", exponent: 6 },
  So11111111111111111111111111111111111111112: { assetId: "sol", exponent: 9 },
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { assetId: "cbbtc", exponent: 8 },
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": { assetId: "eth", exponent: 8 },
};

/** Actifs natifs des chaînes du registre (pour la table des actifs). */
export const CHAIN_ASSETS = CHAIN_DEFS.map((d) => ({ id: d.asset, symbol: d.symbol, name: d.assetName, network: d.network, contractAddress: null, coingeckoId: d.coingecko, decimals: d.exponent }));

/** Slug Mintscan par réseau (absent = pas de lien) */
export const MINTSCAN_SLUGS: Record<string, string> = Object.fromEntries(CHAIN_DEFS.filter((d) => d.mintscan).map((d) => [d.network, d.mintscan!]));

export interface Coin {
  denom: string;
  amount: string; // unités de base (entier)
}

/** Parse "1000uatom,5ibc/27394…" → Coin[] */
export function parseCoins(s: string | undefined | null): Coin[] {
  if (!s) return [];
  const out: Coin[] = [];
  for (const part of s.split(",")) {
    const m = /^\s*(\d+)([a-zA-Z][a-zA-Z0-9/:._-]{1,127})\s*$/.exec(part);
    if (m) out.push({ amount: m[1]!, denom: m[2]! });
  }
  return out;
}
