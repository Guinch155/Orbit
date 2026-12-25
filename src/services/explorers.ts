/**
 * Liens vers les explorateurs de blocs officiels : chaque transaction
 * synchronisée vient de la blockchain et peut être vérifiée en un clic.
 */
import { MINTSCAN_SLUGS } from "../blockchain/cosmos/chains";
import { EVM_CHAINS } from "../blockchain/evm/connector";

const MINTSCAN: Record<string, string> = MINTSCAN_SLUGS;
const EVM: Record<string, string> = Object.fromEntries(Object.entries(EVM_CHAINS).map(([id, c]) => [id, c.explorer]));

export function explorerName(network: string): string | null {
  if (MINTSCAN[network]) return "Mintscan";
  if (network === "bitcoin") return "mempool.space";
  if (network === "solana") return "Solscan";
  if (network === "bittensor") return "Taostats";
  if (network === "ethereum") return "Etherscan";
  if (network === "arbitrum") return "Arbiscan";
  if (network === "base") return "Basescan";
  if (network === "arc") return "Arc Explorer";
  if (EVM[network]) return new URL(EVM[network]!).hostname.replace(/^www\./, "");
  return null;
}

/** `ref` : clé enregistrée de l'opération (Bittensor se consulte par numéro « bloc-rang », pas par hash). */
export function explorerTxUrl(network: string, hash: string, ref?: string | null): string | null {
  if (MINTSCAN[network]) return `https://www.mintscan.io/${MINTSCAN[network]}/tx/${hash}`;
  if (network === "bitcoin") return `https://mempool.space/tx/${hash}`;
  if (network === "solana") return `https://solscan.io/tx/${hash}`;
  if (network === "bittensor") { const m = /:(\d+-\d+):/.exec(ref ?? ""); return m ? `https://taostats.io/extrinsic/${m[1]}` : null; }
  if (EVM[network]) return `${EVM[network]}/tx/${hash}`;
  return null;
}

export function explorerAddressUrl(network: string, address: string): string | null {
  if (MINTSCAN[network]) return `https://www.mintscan.io/${MINTSCAN[network]}/address/${address}`;
  // compte Ledger (clé publique étendue) : mempool.space ne sait pas l'afficher, Blockchair si
  if (network === "bitcoin") return /^[xyz]pub/i.test(address) ? `https://blockchair.com/bitcoin/xpub/${address}` : `https://mempool.space/address/${address}`;
  if (EVM[network]) return `${EVM[network]}/address/${address}`;
  if (network === "solana") return `https://solscan.io/account/${address}`;
  if (network === "bittensor") return `https://taostats.io/account/${address}`;
  return null;
}

/** Réseau d'une transaction d'après sa source (« sync:osmosis ») ou son wallet. */
export function txNetwork(source: string, walletNetwork?: string | null): string | null {
  const m = /^sync:(.+)$/.exec(source);
  return m ? m[1]! : walletNetwork ?? null;
}
