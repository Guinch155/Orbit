import type { BlockchainConnector, FetchFn } from "./common/connector";
import { CosmosConnector, type DenomStore } from "./cosmos/connector";
import { COSMOS_CHAINS } from "./cosmos/chains";
import { BitcoinConnector } from "./bitcoin/connector";
import { EvmConnector, EVM_CHAINS } from "./evm/connector";
import { ThetaConnector } from "./theta/connector";
import { HyperliquidConnector } from "./hyperliquid/connector";
import { SolanaConnector } from "./solana/connector";
import { BittensorConnector } from "./bittensor/connector";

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
  { id: "bittensor", label: "Bittensor (TAO)", family: "substrate", placeholder: "5… (adresse Bittensor)", historySupported: true },
];

/**
 * Réseaux longtemps calculés d'après les saisies (Bittensor, lu depuis la V1.41, historique depuis la V1.42) : tant que le wallet
 * n'a jamais été lu, son contenu reste CALCULÉ d'après les mouvements saisis (comme un compte d'exchange) ; dès la
 * première lecture réussie, la blockchain fait foi et les saisies servent à donner les coûts.
 */
export const COMPUTED_NETWORKS = new Set(["bittensor"]);

export function createConnector(network: string, fetchFn: FetchFn, denomStore?: DenomStore, endpoints?: string[]): BlockchainConnector | null {
  const cosmos = COSMOS_CHAINS[network];
  if (cosmos) return new CosmosConnector(cosmos, fetchFn, denomStore, endpoints?.length ? endpoints : cosmos.restEndpoints);
  if (network === "bitcoin") return new BitcoinConnector(fetchFn);
  if (EVM_CHAINS[network]) return new EvmConnector(network, fetchFn);
  if (network === "theta") return new ThetaConnector(fetchFn);
  if (network === "solana") return new SolanaConnector(fetchFn, endpoints?.length ? endpoints : undefined);
  if (network === "hyperliquid") return new HyperliquidConnector(fetchFn);
  if (network === "bittensor") return new BittensorConnector(fetchFn);
  return null;
}
