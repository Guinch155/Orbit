import { aaveToken } from "../../core/aave";
import { readEvmHistory } from "./history";
import { readLogHistory } from "./log-history";
import { evmRpc, fallbackHoldings } from "./sources";
import { Dec } from "../../core/decimal/decimal";
import {
  fetchJson,
  type BlockchainConnector,
  type FetchFn,
  type OnChainBalance,
  type SyncContext,
  type SyncResult,
} from "../common/connector";

/**
 * Connecteur EVM (Ethereum, Arbitrum, Base) — soldes.
 *
 * 1. ETH natif : JSON-RPC public (eth_getBalance).
 * 2. Tous les tokens ERC-20 : indexeur Blockscout (gratuit, sans clé), qui
 *    fournit aussi le logo officiel, la réputation (spam) et un prix en USD.
 * 3. Filet de sécurité : lecture directe sur la blockchain (balanceOf) des
 *    contrats officiels des principaux tokens — tes stETH restent visibles
 *    même si l'indexeur est indisponible.
 *
 * L'historique des transactions EVM n'est pas encore lu (voir docs/ROADMAP.md) :
 * les quantités affichées sont les soldes réels du wallet.
 */
export interface EvmChain {
  /** nom affiché */
  label: string;
  rpc: string[];
  native: string;
  /** Blockscout : soldes de tous les tokens ET historique complet (gratuit, sans clé) */
  blockscout: string | null;
  /** identifiant de plateforme Trust Wallet (logos) */
  platform: string;
  /** explorateur public, pour les liens */
  explorer: string;
  /** identifiant de chaîne EVM */
  chainId: number;
  /**
   * Pas d'indexeur public : historique reconstruit à partir des journaux (eth_getLogs) du RPC,
   * par tranches de blocs, en remontant jusqu'à ce bloc (ouverture publique du réseau).
   */
  logsFrom?: number;
}

/** Réseaux EVM lus : soldes et historique complet par Blockscout (clé gratuite) ou un relais, voir sources.ts. */
export const EVM_CHAINS: Record<string, EvmChain> = {
  ethereum: { label: "Ethereum", chainId: 1, rpc: ["https://ethereum-rpc.publicnode.com"], native: "eth", blockscout: "https://eth.blockscout.com", platform: "ethereum", explorer: "https://etherscan.io" },
  arbitrum: { label: "Arbitrum", chainId: 42161, rpc: ["https://arbitrum-one-rpc.publicnode.com"], native: "eth", blockscout: "https://arbitrum.blockscout.com", platform: "arbitrum", explorer: "https://arbiscan.io" },
  base: { label: "Base", chainId: 8453, rpc: ["https://base-rpc.publicnode.com"], native: "eth", blockscout: "https://base.blockscout.com", platform: "base", explorer: "https://basescan.org" },
  optimism: { label: "Optimism", chainId: 10, rpc: ["https://optimism-rpc.publicnode.com"], native: "eth", blockscout: "https://optimism.blockscout.com", platform: "optimism", explorer: "https://optimistic.etherscan.io" },
  scroll: { label: "Scroll", chainId: 534352, rpc: ["https://scroll-rpc.publicnode.com"], native: "eth", blockscout: "https://scroll.blockscout.com", platform: "scroll", explorer: "https://scrollscan.com" },
  unichain: { label: "Unichain", chainId: 130, rpc: ["https://unichain-rpc.publicnode.com"], native: "eth", blockscout: "https://unichain.blockscout.com", platform: "unichain", explorer: "https://uniscan.xyz" },
  // Arc (Circle) : gaz payé en USDC ; explorateur derrière une protection anti-robot, donc RPC seul
  // (bloc 21 000 000 ≈ ouverture publique du 16/09/2026)
  arc: { label: "Arc", chainId: 5042, rpc: ["https://rpc.mainnet.arc.io", "https://rpc.quicknode.mainnet.arc.io", "https://arc.gateway.tenderly.co"], native: "usdc", blockscout: null, platform: "arc", explorer: "https://explorer.arc.io", logsFrom: 21_000_000 },
};

/** Contrats officiels des principaux tokens sur Ethereum (adresses vérifiées). */
export const KNOWN_ERC20: Record<string, { assetId: string; symbol: string; name: string; decimals: number; coingeckoId: string }> = {
  "0xae7ab96520de3a18e5e111b5eaab095312d7fe84": { assetId: "steth", symbol: "stETH", name: "Lido Staked Ether", decimals: 18, coingeckoId: "staked-ether" },
  "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0": { assetId: "wsteth", symbol: "wstETH", name: "Wrapped stETH", decimals: 18, coingeckoId: "wrapped-steth" },
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { assetId: "usdc", symbol: "USDC", name: "USD Coin", decimals: 6, coingeckoId: "usd-coin" },
  "0xdac17f958d2ee523a2206206994597c13d831ec7": { assetId: "usdt", symbol: "USDT", name: "Tether", decimals: 6, coingeckoId: "tether" },
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { assetId: "weth", symbol: "WETH", name: "Wrapped Ether", decimals: 18, coingeckoId: "weth" },
  "0x514910771af9ca656af840dff83e8264ecf986ca": { assetId: "link", symbol: "LINK", name: "Chainlink", decimals: 18, coingeckoId: "chainlink" },
  "0x6b175474e89094c44da98b954eedeac495271d0f": { assetId: "dai", symbol: "DAI", name: "Dai", decimals: 18, coingeckoId: "dai" },
  "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599": { assetId: "wbtc", symbol: "WBTC", name: "Wrapped Bitcoin", decimals: 8, coingeckoId: "wrapped-bitcoin" },
  "0xae78736cd615f374d3085123a210448e74fc6393": { assetId: "reth", symbol: "rETH", name: "Rocket Pool ETH", decimals: 18, coingeckoId: "rocket-pool-eth" },
  "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984": { assetId: "uni", symbol: "UNI", name: "Uniswap", decimals: 18, coingeckoId: "uniswap" },
  "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9": { assetId: "aave", symbol: "AAVE", name: "Aave", decimals: 18, coingeckoId: "aave" },
};

type KnownToken = { assetId: string; symbol: string; name: string; decimals: number; coingeckoId: string | null };
/** Tokens officiels d'Arc (docs.arc.io, adresses des contrats). L'USDC y est le jeton natif. */
export const ARC_TOKENS: Record<string, KnownToken> = {
  "0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1": { assetId: "eurc", symbol: "EURC", name: "Euro Coin", decimals: 6, coingeckoId: "euro-coin" },
  "0x8a5d989bbb96929f689b0200f435f53da42bf490": { assetId: "erc20:usyc:2bf490", symbol: "USYC", name: "US Yield Coin", decimals: 6, coingeckoId: null },
  "0x171a4217b86a807a64eb94757db6849fb4bdbaa0": { assetId: "erc20:cirbtc:bdbaa0", symbol: "cirBTC", name: "Circle Bitcoin", decimals: 8, coingeckoId: null },
  "0x128cc466b61f542da60c70e3aa11c10e19b84edb": { assetId: "weth", symbol: "WETH", name: "Wrapped Ether", decimals: 18, coingeckoId: "weth" },
};
/** Token officiel connu d'un réseau (adresse en minuscules). */
export function knownToken(network: string, contract: string): KnownToken | undefined {
  return (network === "ethereum" ? KNOWN_ERC20 : network === "arc" ? ARC_TOKENS : undefined)?.[contract.toLowerCase()];
}

interface BlockscoutBalance {
  value: string;
  token: {
    address_hash?: string;
    address?: string;
    symbol?: string | null;
    name?: string | null;
    decimals?: string | null;
    icon_url?: string | null;
    type?: string;
    exchange_rate?: string | null;
    reputation?: string | null;
  };
}

export class EvmConnector implements BlockchainConnector {
  constructor(
    readonly network: string,
    private fetchFn: FetchFn,
  ) {}

  validateAddress(a: string) {
    return /^0x[0-9a-fA-F]{40}$/.test(a);
  }

  private rpc<T>(body: unknown): Promise<T> {
    return evmRpc<T>(this.fetchFn, this.network, body, { retries: 1 });
  }

  /** L'indexeur n'a pas répondu à la dernière lecture : la liste des tokens est partielle. */
  private tokensUnread = false;
  /** Liste illisible : tokens lus quand même, un par un, y compris ceux dont le solde est zéro. */
  private readAssets = new Set<string>();

  async getBalances(address: string, held: SyncContext["heldTokens"] = []): Promise<OnChainBalance[]> {
    this.tokensUnread = false; this.readAssets = new Set();
    const cfg = EVM_CHAINS[this.network]!;
    const out: OnChainBalance[] = [];
    this.readAssets.add(cfg.native);
    // 1) ETH natif — 18 décimales = échelle native de Dec
    const r = await this.rpc<{ result: string }>({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] });
    out.push({ denom: "wei", assetId: cfg.native, liquid: Dec.fromRaw(BigInt(r.result)).toString(), staked: "0", unbonding: "0", pendingRewards: "0" });

    // 2) Tous les ERC-20 via Blockscout
    const seen = new Set<string>();
    if (cfg.blockscout) {
      try {
        const list = await fetchJson<BlockscoutBalance[]>(this.fetchFn, [cfg.blockscout], `/api/v2/addresses/${address}/token-balances`, { retries: 1 })
          .catch(async (e: Error) => this.fresh(address, await fallbackHoldings(this.fetchFn, this.network, address, e)));
        for (const b of list) {
          if (b.token.type && b.token.type !== "ERC-20") continue; // NFT ignorés
          const contract = (b.token.address_hash ?? b.token.address ?? "").toLowerCase();
          if (!contract || !b.value || b.value === "0") continue;
          seen.add(contract);
          const known = knownToken(this.network, contract);
          const decimals = known?.decimals ?? Number(b.token.decimals ?? 18);
          const fullSymbol = known?.symbol ?? (b.token.symbol || "ERC20");
          const symbol = fullSymbol.slice(0, 16);
          // Aave : dépôt (aEthUSDC…) coté comme son token d'origine ; dette (variableDebt…) reconnue
          const aave = known ? null : aaveToken(fullSymbol);
          out.push({
            denom: contract,
            // symbole COMPLET, comme l'historique (sinon un symbole long donnait deux tokens différents)
            assetId: tokenAssetId(this.network, contract, fullSymbol),
            liquid: Dec.from(BigInt(b.value)).div(Dec.from(10n ** BigInt(decimals))).toString(),
            staked: "0",
            unbonding: "0",
            pendingRewards: "0",
            meta: {
              symbol,
              name: known?.name ?? b.token.name ?? symbol,
              decimals,
              contract,
              coingeckoId: known?.coingeckoId ?? aave?.coingeckoId ?? null,
              logo: b.token.icon_url || trustWalletLogo(cfg.platform, b.token.address_hash ?? b.token.address ?? ""),
              usdRate: b.token.exchange_rate ?? null,
              spam: !!b.token.reputation && b.token.reputation !== "ok",
            },
          });
        }
      } catch {
        // le filet de sécurité ci-dessous ne couvre que quelques tokens d'Ethereum : lecture signalée comme
        // partielle (sinon les tokens d'Arbitrum ou de Base disparaissaient sans un mot)
        this.tokensUnread = true;
      }
    }

    // 3) Filet de sécurité : balanceOf sur les contrats officiels non encore vus
    const listed = this.network === "ethereum" ? KNOWN_ERC20 : this.network === "arc" ? ARC_TOKENS : null;
    if (listed) {
      const todo = Object.entries(listed).filter(([c]) => !seen.has(c));
      const data = (c: string) => ({ to: c, data: "0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0") });
      try {
        const res = await this.rpc<{ id: number; result?: string }[]>(todo.map(([c], i) => ({ jsonrpc: "2.0", id: i, method: "eth_call", params: [data(c), "latest"] })));
        for (const x of Array.isArray(res) ? res : []) {
          const [contract, k] = todo[x.id] ?? [];
          if (!contract || !k || !x.result) continue;
          if (/^0x[0-9a-f]{64}$/i.test(x.result)) this.readAssets.add(k.assetId);
          if (/^0x0*$/.test(x.result)) continue;
          const raw = BigInt(x.result);
          if (raw === 0n) continue;
          out.push({
            denom: contract,
            assetId: k.assetId,
            liquid: Dec.from(raw).div(Dec.from(10n ** BigInt(k.decimals))).toString(),
            staked: "0",
            unbonding: "0",
            pendingRewards: "0",
            meta: { symbol: k.symbol, name: k.name, decimals: k.decimals, contract, coingeckoId: k.coingeckoId, logo: null, usdRate: null, spam: false },
          });
        }
      } catch {
        /* RPC indisponible */
      }
    }

    // 4) Liste illisible : les tokens déjà connus de ce wallet sont relus un par un sur la blockchain. Seul un token
    //    jamais vu peut manquer ; ni l'ETH ni les autres ne restent sur un ancien solde.
    const again = this.tokensUnread ? held.filter((h) => /^0x[0-9a-fA-F]{40}$/.test(h.contract) && !this.readAssets.has(h.assetId)) : [];
    for (let i = 0; i < again.length; i += 40) {
      const part = again.slice(i, i + 40);
      try {
        const res = await this.rpc<{ id: number; result?: string }[]>(part.map((h, id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: h.contract, data: "0x70a08231" + address.toLowerCase().replace(/^0x/, "").padStart(64, "0") }, "latest"] })));
        for (const x of Array.isArray(res) ? res : []) {
          const h = part[x.id];
          if (!h || !/^0x[0-9a-f]{64}$/i.test(x.result ?? "")) continue;
          this.readAssets.add(h.assetId);
          const raw = BigInt(x.result!);
          if (raw > 0n) out.push({ denom: h.contract.toLowerCase(), assetId: h.assetId, liquid: Dec.from(raw).div(Dec.from(10n ** BigInt(h.decimals))).toString(), staked: "0", unbonding: "0", pendingRewards: "0" });
        }
      } catch { /* ces tokens gardent leur solde précédent */ }
    }
    return out;
  }

  /**
   * Quantités relues sur la blockchain : la liste d'un indexeur de secours peut dater (et ignore la croissance
   * quotidienne du stETH). Nœud muet : quantité de l'indexeur.
   */
  private async fresh(address: string, list: BlockscoutBalance[]): Promise<BlockscoutBalance[]> {
    const who = address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
    for (let i = 0; i < list.length; i += 40) {
      const part = list.slice(i, i + 40);
      try {
        const res = await this.rpc<{ id: number; result?: string }[]>(part.map((b, id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: b.token.address_hash, data: "0x70a08231" + who }, "latest"] })));
        for (const x of Array.isArray(res) ? res : []) if (part[x.id] && /^0x[0-9a-f]{64}$/i.test(x.result ?? "")) part[x.id]!.value = BigInt(x.result!).toString();
      } catch { /* quantité de l'indexeur */ }
    }
    return list;
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    ctx.onProgress?.(`Lecture des soldes ${EVM_CHAINS[this.network]!.native.toUpperCase()} et des tokens…`);
    const balances = await this.getBalances(ctx.address, ctx.heldTokens);
    const cfg = EVM_CHAINS[this.network]!;
    const partial = this.tokensUnread ? { balancesIncomplete: true, readAssets: [...this.readAssets], partialError: `${cfg.label} : liste des tokens illisible pour le moment` } : {};
    if (cfg.logsFrom) {
      // pas d'indexeur : journaux du RPC (Arc)
      try {
        const h = await readLogHistory(this.fetchFn, cfg.rpc, this.network, cfg.logsFrom, ctx);
        return { transactions: h.transactions, balances, cursor: h.cursor, unknownDenoms: [], tokens: h.tokens, deepFrom: h.deepFrom, gaps: h.gaps };
      } catch (e) {
        return { transactions: [], balances, cursor: ctx.cursor, unknownDenoms: [], historyError: `historique indisponible (${(e as Error).message})` };
      }
    }
    if (!cfg.blockscout) return { transactions: [], balances, cursor: ctx.cursor, unknownDenoms: [] };
    // Historique (Blockscout, gratuit, sans clé) : uniquement les nouveaux blocs depuis la dernière synchro
    try {
      const h = await readEvmHistory(this.fetchFn, cfg.blockscout, this.network, ctx);
      return { transactions: h.transactions, balances, cursor: h.cursor ?? ctx.cursor, unknownDenoms: [], tokens: h.tokens, ...partial };
    } catch (e) {
      return { transactions: [], balances, cursor: ctx.cursor, unknownDenoms: [], ...partial, historyError: `historique indisponible (${(e as Error).message})` };
    }
  }
}

/** Identifiant Orbit d'un token ERC-20 : le token connu, sinon « erc20:symbole:fin-du-contrat ». */
export function tokenAssetId(network: string, contract: string, symbol: string): string {
  return knownToken(network, contract)?.assetId ?? `erc20:${symbol.toLowerCase().replace(/[^a-z0-9]/g, "") || "token"}:${contract.toLowerCase().slice(-6)}`;
}

/** Logo officiel du dépôt Trust Wallet (adresse au format d'origine). */
function trustWalletLogo(platform: string, address: string): string | null {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address) || address === address.toLowerCase()) return null; // format checksum requis
  return `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${platform}/assets/${address}/logo.png`;
}
