import { COSMOS_CHAINS } from "./cosmos/chains";
import { EVM_CHAINS } from "./evm/connector";

const OTHER: Record<string, string> = { bitcoin: "Bitcoin", solana: "Solana", theta: "Theta", hyperliquid: "Hyperliquid", bittensor: "Bittensor" };

/** Nom d'un réseau lisible par un humain (« Cosmos Hub », « Arbitrum »…). */
export function networkLabel(network: string): string {
  return COSMOS_CHAINS[network]?.displayName ?? EVM_CHAINS[network]?.label ?? OTHER[network] ?? network;
}

/**
 * Nom affiché d'un wallet SANS nom : réseau + début et fin de l'adresse (« Cosmos Hub · cosmos1ab…9xyz »),
 * pour que chaque wallet reste reconnaissable partout (« Où sont tes … », détail par wallet, listes).
 */
export function fallbackWalletName(network: string, address: string | null): string {
  const a = (address ?? "").trim();
  const short = a.length > 16 ? `${a.slice(0, 10)}…${a.slice(-4)}` : a;
  return short ? `${networkLabel(network)} · ${short}` : networkLabel(network);
}
