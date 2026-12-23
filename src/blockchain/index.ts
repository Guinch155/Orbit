import type { BlockchainConnector, FetchFn } from "./common/connector";
import { CosmosConnector, type DenomStore } from "./cosmos/connector";
import { COSMOS_CHAINS } from "./cosmos/chains";
import { BitcoinConnector } from "./bitcoin/connector";
import { EvmConnector, EVM_CHAINS } from "./evm/connector";
import { ThetaConnector } from "./theta/connector";
import { HyperliquidConnector } from "./hyperliquid/connector";
import { SolanaConnector } from "./solana/connector";

export * from "./common/connector";
export * from "./cosmos/bech32";
export * from "./cosmos/chains";
export { CosmosConnector } from "./cosmos/connector";
export { BitcoinConnector } from "./bitcoin/connector";
export { EvmConnector, EVM_CHAINS } from "./evm/connector";
export { SolanaConnector, isSolanaAddress } from "./solana/connector";

export interface NetworkInfo { id: string; label: string; family: "cosmos" | "bitcoin" | "evm" | "solana" | "substrate"; placeholder: string; historySupported: boolean; /** cosmos : same = clé du Hub, eth = clé 0x, own = clé propre */ keyType?: "same" | "eth" | "own" }

export const NETWORKS: NetworkInfo[] = [
  ...Object.values(COSMOS_CHAINS).filter((c) => !c.dead).map((c) => ({ id: c.network, label: c.displayName, family: "cosmos" as const, placeholder: `${c.prefix}1…`, historySupported: true, keyType: ((c.coinType ?? 118) === 118 ? "same" : c.coinType === 60 ? "eth" : "own") as "same" | "eth" | "own" })),
  { id: "bitcoin", label: "Bitcoin", family: "bitcoin", placeholder: "bc1… ou clé publique du compte (xpub / zpub, Ledger)", historySupported: true },
  { id: "solana", label: "Solana", family: "solana", placeholder: "adresse Solana (Phantom, Solflare…)", historySupported: true },
  ...Object.keys(EVM_CHAINS).map((id) => ({ id, label: EVM_CHAINS[id]!.label, family: "evm" as const, placeholder: "0x…", historySupported: !!(EVM_CHAINS[id]!.blockscout || EVM_CHAINS[id]!.logsFrom) })),
  { id: "theta", label: "Theta", family: "evm", placeholder: "0x… (adresse Theta)", historySupported: true },
  { id: "hyperliquid", label: "Hyperliquid (contrats perpétuels)", family: "evm", placeholder: "0x… (ton adresse Ethereum / Arbitrum)", historySupported: true },
  { id: "bittensor", label: "Bittensor (TAO)", family: "substrate", placeholder: "5… (adresse Bittensor)", historySupported: false },
];

/**
 * Réseaux sans lecture automatique (aucune source publique fiable et testée) : le wallet est
 * enregistré avec son adresse, son contenu est CALCULÉ d'après les mouvements saisis ou
 * importés, et contrôlé avec le solde relevé — comme un compte d'exchange.
 */
export const COMPUTED_NETWORKS = new Set(["bittensor"]);
export function validateComputedAddress(network: string, address: string): boolean {
  if (network === "bittensor") return /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(address);
  return false;
}

export function createConnector(network: string, fetchFn: FetchFn, denomStore?: DenomStore, endpoints?: string[]): BlockchainConnector | null {
  const cosmos = COSMOS_CHAINS[network];
  if (cosmos) return new CosmosConnector(cosmos, fetchFn, denomStore, endpoints?.length ? endpoints : cosmos.restEndpoints);
  if (network === "bitcoin") return new BitcoinConnector(fetchFn);
  if (EVM_CHAINS[network]) return new EvmConnector(network, fetchFn);
  if (network === "theta") return new ThetaConnector(fetchFn);
  if (network === "solana") return new SolanaConnector(fetchFn, endpoints?.length ? endpoints : undefined);
  if (network === "hyperliquid") return new HyperliquidConnector(fetchFn);
  return null;
}
