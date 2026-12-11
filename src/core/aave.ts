/**
 * AAVE — jetons du protocole de prêt, reconnus d'après leur symbole :
 *  - dépôt : « aEthUSDC », « aArbWETH », « aBasUSDC »… (v3) ou « aUSDC » (v2). Un aToken vaut
 *    exactement 1 token d'origine ; son solde grossit chaque seconde avec les intérêts, sans
 *    transaction → la croissance est comptée comme des INTÉRÊTS (revenu, coût 0).
 *  - dette : « variableDebtEthUSDC », « stableDebtEthUSDC »… : ce que tu as emprunté (intérêts
 *    compris). Ce n'est pas un avoir : retiré de tes tokens et DÉDUIT de ta valeur.
 * Le token d'origine doit être connu (liste ci-dessous) : aucun faux positif sur un token qui
 * commencerait simplement par « a ».
 */
const UNDERLYING: Record<string, { symbol: string; coingeckoId: string }> = {
  usdc: { symbol: "USDC", coingeckoId: "usd-coin" },
  usdce: { symbol: "USDC.e", coingeckoId: "usd-coin" },
  usdbc: { symbol: "USDbC", coingeckoId: "usd-coin" },
  usdt: { symbol: "USDT", coingeckoId: "tether" },
  usdt0: { symbol: "USDT0", coingeckoId: "tether" },
  dai: { symbol: "DAI", coingeckoId: "dai" },
  usds: { symbol: "USDS", coingeckoId: "usds" },
  gho: { symbol: "GHO", coingeckoId: "gho" },
  lusd: { symbol: "LUSD", coingeckoId: "liquity-usd" },
  frax: { symbol: "FRAX", coingeckoId: "frax" },
  pyusd: { symbol: "PYUSD", coingeckoId: "paypal-usd" },
  usde: { symbol: "USDe", coingeckoId: "ethena-usde" },
  susde: { symbol: "sUSDe", coingeckoId: "ethena-staked-usde" },
  eurc: { symbol: "EURC", coingeckoId: "euro-coin" },
  eure: { symbol: "EURe", coingeckoId: "monerium-eur-money" },
  weth: { symbol: "WETH", coingeckoId: "weth" },
  wsteth: { symbol: "wstETH", coingeckoId: "wrapped-steth" },
  reth: { symbol: "rETH", coingeckoId: "rocket-pool-eth" },
  cbeth: { symbol: "cbETH", coingeckoId: "coinbase-wrapped-staked-eth" },
  weeth: { symbol: "weETH", coingeckoId: "wrapped-eeth" },
  ezeth: { symbol: "ezETH", coingeckoId: "renzo-restaked-eth" },
  rseth: { symbol: "rsETH", coingeckoId: "kelp-dao-restaked-eth" },
  oseth: { symbol: "osETH", coingeckoId: "stakewise-v3-oseth" },
  wbtc: { symbol: "WBTC", coingeckoId: "wrapped-bitcoin" },
  cbbtc: { symbol: "cbBTC", coingeckoId: "coinbase-wrapped-btc" },
  tbtc: { symbol: "tBTC", coingeckoId: "tbtc" },
  lbtc: { symbol: "LBTC", coingeckoId: "lombard-staked-btc" },
  link: { symbol: "LINK", coingeckoId: "chainlink" },
  aave: { symbol: "AAVE", coingeckoId: "aave" },
  uni: { symbol: "UNI", coingeckoId: "uniswap" },
  crv: { symbol: "CRV", coingeckoId: "curve-dao-token" },
  bal: { symbol: "BAL", coingeckoId: "balancer" },
  ldo: { symbol: "LDO", coingeckoId: "lido-dao" },
  rpl: { symbol: "RPL", coingeckoId: "rocket-pool" },
  mkr: { symbol: "MKR", coingeckoId: "maker" },
  snx: { symbol: "SNX", coingeckoId: "havven" },
  arb: { symbol: "ARB", coingeckoId: "arbitrum" },
  op: { symbol: "OP", coingeckoId: "optimism" },
  wmatic: { symbol: "WMATIC", coingeckoId: "wmatic" },
  wpol: { symbol: "WPOL", coingeckoId: "polygon-ecosystem-token" },
  wavax: { symbol: "WAVAX", coingeckoId: "wrapped-avax" },
};
/** Préfixes de chaîne des jetons Aave v3 (aEth…, aArb…, aBas…, aOpt…, aPol…, aAva…, …). */
const CHAIN = "(?:eth|arb|bas|opt|pol|ava|lin|sca|gno|zks|bnb|cel|son|met|ple|hor|sei|plasma)";
const SUPPLY = new RegExp(`^a${CHAIN}?([a-z0-9]+)$`);
const DEBT = new RegExp(`^(?:variable|stable)debt${CHAIN}?([a-z0-9]+)$`);

export interface AaveToken { kind: "supply" | "debt"; underlying: string; coingeckoId: string }

/** Jeton Aave d'après son symbole (« aEthUSDC », « variableDebtArbWETH »…), sinon null. */
export function aaveToken(symbol: string | null | undefined): AaveToken | null {
  const s = (symbol ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!s) return null;
  for (const [re, kind] of [[DEBT, "debt"], [SUPPLY, "supply"]] as const) {
    const m = re.exec(s);
    const u = m && UNDERLYING[m[1]!];
    if (u) return { kind, underlying: u.symbol, coingeckoId: u.coingeckoId };
  }
  return null;
}

/** Jeton Aave d'après l'identifiant d'actif d'Orbit (« erc20:<symbole>:<fin du contrat> »). */
export function aaveOfAsset(assetId: string): AaveToken | null {
  const m = /^erc20:([a-z0-9]+):[0-9a-f]{6}$/.exec(assetId);
  return m ? aaveToken(m[1]) : null;
}
export const isAaveSupply = (assetId: string) => aaveOfAsset(assetId)?.kind === "supply";
export const isAaveDebt = (assetId: string) => aaveOfAsset(assetId)?.kind === "debt";
