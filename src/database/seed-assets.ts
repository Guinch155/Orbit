import type { Asset } from "../domain/types";
import { CHAIN_ASSETS } from "../blockchain/cosmos/chains";
/** Actifs connus (miroir des migrations 0002 et 0003), pour les versions sans SQLite. */
const a = (id: string, symbol: string, name: string, coingeckoId: string | null, decimals = 6, network: string | null = null): Asset => ({ id, symbol, name, network, contractAddress: null, coingeckoId, decimals });
const BASE: Asset[] = [
  a("atom", "ATOM", "Cosmos Hub", "cosmos", 6, "cosmoshub"),
  a("osmo", "OSMO", "Osmosis", "osmosis", 6, "osmosis"),
  a("ntrn", "NTRN", "Neutron", "neutron-3", 6, "neutron"),
  a("strd", "STRD", "Stride", "stride", 6, "stride"),
  a("statom", "stATOM", "Stride Staked ATOM", "stride-staked-atom", 6, "stride"),
  // autres tokens Stride cotés (cours historiques via CoinGecko / DefiLlama)
  a("stinj", "stINJ", "Stride Staked INJ", "stride-staked-injective", 18, "stride"),
  a("stosmo", "stOSMO", "Stride Staked OSMO", "stride-staked-osmo", 6, "stride"),
  a("stjuno", "stJUNO", "Stride Staked JUNO", "stride-staked-juno", 6, "stride"),
  a("ststars", "stSTARS", "Stride Staked STARS", "stride-staked-stars", 6, "stride"),
  a("stumee", "stUMEE", "Stride Staked UMEE", "stride-staked-umee", 6, "stride"),
  a("stluna", "stLUNA", "Stride Staked LUNA", "stride-staked-luna", 6, "stride"),
  a("stdydx", "stDYDX", "Stride Staked DYDX", "stride-staked-dydx", 18, "stride"),
  a("sttia", "stTIA", "Stride Staked TIA", "stride-staked-tia", 6, "stride"),
  a("stdym", "stDYM", "Stride Staked DYM", "stride-staked-dym", 18, "stride"),
  a("stsaga", "stSAGA", "Stride Staked SAGA", "stride-staked-saga", 6, "stride"),
  a("tia", "TIA", "Celestia", "celestia", 6, "celestia"),
  a("usdc", "USDC", "USD Coin", "usd-coin"),
  a("btc", "BTC", "Bitcoin", "bitcoin", 8, "bitcoin"),
  a("eth", "ETH", "Ether", "ethereum", 18, "ethereum"),
  // Solana et ses principaux tokens
  a("sol", "SOL", "Solana", "solana", 9, "solana"),
  a("jup", "JUP", "Jupiter", "jupiter-exchange-solana", 6, "solana"),
  a("jto", "JTO", "Jito", "jito-governance-token", 9, "solana"),
  a("bonk", "BONK", "Bonk", "bonk", 5, "solana"),
  a("wif", "WIF", "dogwifhat", "dogwifcoin", 6, "solana"),
  a("pyth", "PYTH", "Pyth Network", "pyth-network", 6, "solana"),
  a("ray", "RAY", "Raydium", "raydium", 6, "solana"),
  a("render", "RENDER", "Render", "render-token", 8, "solana"),
  a("hnt", "HNT", "Helium", "helium", 8, "solana"),
  a("w", "W", "Wormhole", "wormhole", 6, "solana"),
  a("msol", "mSOL", "Marinade staked SOL", "msol", 9, "solana"),
  a("jitosol", "JitoSOL", "Jito Staked SOL", "jito-staked-sol", 9, "solana"),
  a("bsol", "bSOL", "BlazeStake Staked SOL", "blazestake-staked-sol", 9, "solana"),
  a("cbbtc", "cbBTC", "Coinbase Wrapped BTC", "coinbase-wrapped-btc", 8, null),
  a("steth", "stETH", "Lido Staked Ether", "staked-ether", 18, "ethereum"),
  a("link", "LINK", "Chainlink", "chainlink", 18, "ethereum"),
  a("theta", "THETA", "Theta Network", "theta-token", 18),
  a("tfuel", "TFUEL", "Theta Fuel", "theta-fuel", 18),
  a("akt", "AKT", "Akash", "akash-network", 6, "akash"),
  a("dydx", "DYDX", "dYdX", "dydx-chain", 18, "dydx"),
  a("atone", "ATONE", "AtomOne", null, 6, "atomone"),
  a("elys", "ELYS", "Elys Network", null, 6, "elys"),
  // STARS migré de Stargaze vers le Cosmos Hub (factory/cosmos1s8qx…/ustars) : même token, même cours
  a("tf:ustars:6hkvrq", "STARS", "Stargaze (Cosmos Hub)", "stargaze", 6, "cosmoshub"),
  a("dym", "DYM", "Dymension", "dymension", 18, "dymension"),
];

/** Registre des chaînes + actifs non natifs, sans doublon (le registre prime). */
export const SEED_ASSETS: Asset[] = [...CHAIN_ASSETS, ...BASE.filter((b) => !CHAIN_ASSETS.some((c) => c.id === b.id))];
