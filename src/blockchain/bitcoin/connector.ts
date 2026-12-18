import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import {
  fetchJson,
  type BlockchainConnector,
  type FetchFn,
  type OnChainBalance,
  type SyncContext,
  type SyncResult,
} from "../common/connector";
import { deriveAddresses, isExtendedKey, kindsFor } from "./xpub";

/**
 * Connecteur Bitcoin via une API Esplora publique (mempool.space ou
 * blockstream.info). Une adresse = un wallet.
 *
 * Wallet HD (Ledger, Electrum…) : l'« adresse » peut être la clé publique étendue du compte
 * (xpub / ypub / zpub). Les adresses utilisées sont retrouvées (réception et rendu de monnaie,
 * 20 adresses vides de suite = fin) et tout le compte est lu comme un seul wallet.
 */
interface EsploraTx {
  txid: string;
  fee: number;
  status: { confirmed: boolean; block_height?: number; block_time?: number };
  vin: Array<{ prevout?: { scriptpubkey_address?: string; value: number } }>;
  vout: Array<{ scriptpubkey_address?: string; value: number }>;
}

const SATS = Dec.from(100_000_000);

export class BitcoinConnector implements BlockchainConnector {
  readonly network = "bitcoin";
  constructor(
    private fetchFn: FetchFn,
    private endpoints = ["https://mempool.space/api", "https://blockstream.info/api"],
  ) {}

  validateAddress(a: string): boolean {
    return isExtendedKey(a) || /^(bc1[02-9ac-hj-np-z]{11,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(a);
  }

  private stats(address: string, signal?: AbortSignal) {
    return fetchJson<{ chain_stats: { funded_txo_sum: number; spent_txo_sum: number; tx_count: number } }>(this.fetchFn, this.endpoints, `/address/${address}`, { signal });
  }

  /** Adresses utilisées d'un compte HD (clé étendue) : réception puis rendu de monnaie, 20 vides de suite = fin. */
  async discover(key: string, signal?: AbortSignal, onProgress?: (m: string) => void): Promise<string[]> {
    for (const kind of kindsFor(key)) {
      const used: string[] = [];
      for (const branch of [0, 1] as const) {
        let empty = 0;
        for (let i = 0; empty < 20 && i < 2000; i += 10) {
          const batch = await deriveAddresses(key, kind, branch, i, 10);
          for (const a of batch) {
            const st = await this.stats(a, signal);
            if (st.chain_stats.tx_count > 0) { used.push(a); empty = 0; } else empty++;
            if (empty >= 20) break;
          }
          onProgress?.(`Bitcoin : ${used.length} adresse(s) utilisée(s) trouvée(s)…`);
        }
      }
      // xpub Ledger : type d'adresse deviné — le premier qui a servi est le bon
      if (used.length) return used;
    }
    return [];
  }

  async getBalances(address: string): Promise<OnChainBalance[]> {
    const list = isExtendedKey(address) ? await this.discover(address) : [address];
    let sats = 0;
    for (const a of list) { const r = await this.stats(a); sats += r.chain_stats.funded_txo_sum - r.chain_stats.spent_txo_sum; }
    return [
      { denom: "sats", assetId: "btc", liquid: Dec.from(sats).div(SATS).toString(), staked: "0", unbonding: "0", pendingRewards: "0" },
    ];
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    if (isExtendedKey(ctx.address)) return this.syncAccount(ctx);
    const r = await this.syncAddresses(ctx, [ctx.address], ctx.cursor);
    // Adresse seule déjà utilisée mais vide : sur un Ledger (ou tout wallet HD), les bitcoins sont répartis sur
    // plusieurs adresses (une nouvelle à chaque réception + adresses de « rendu de monnaie ») — on le dit
    const empty = r.balances.every((b) => Dec.from(b.liquid).isZero());
    if (empty && (r.transactions.length || ctx.cursor)) {
      return { ...r, partialError: "cette adresse ne contient plus rien, mais ton Ledger (ou autre wallet) répartit tes bitcoins sur plusieurs adresses. Ajoute plutôt la clé publique du compte (xpub) : Ledger Live → ton compte Bitcoin → ⋯ → Modifier le compte → Avancé → copie la clé « xpub » ; Orbit retrouvera toutes les adresses du compte (y compris Taproot bc1p…)." };
    }
    return r;
  }

  /** Compte HD : toutes ses adresses, lues comme un seul wallet (les mouvements entre elles s'annulent). */
  private async syncAccount(ctx: SyncContext): Promise<SyncResult> {
    const list = await this.discover(ctx.address, ctx.signal, ctx.onProgress);
    const r = await this.syncAddresses(ctx, list, null);
    return { ...r, cursor: "hd" };
  }

  private async syncAddresses(ctx: SyncContext, addresses: string[], cursor: string | null): Promise<SyncResult> {
    const own = new Set(addresses);
    const seen = new Set<string>();
    const fresh: EsploraTx[] = [];
    let firstNewest: string | null = null;
    for (const address of addresses) {
    let last: string | null = null;
    for (let page = 0; page < 400; page++) {
      const path: string = `/address/${address}/txs/chain${last ? "/" + last : ""}`;
      const txs = await fetchJson<EsploraTx[]>(this.fetchFn, this.endpoints, path, { signal: ctx.signal });
      if (page === 0 && addresses.length === 1) firstNewest = txs[0]?.txid ?? null;
      let reached = false;
      for (const t of txs) {
        if (t.txid === cursor) {
          reached = true;
          break;
        }
        if (!seen.has(t.txid)) { seen.add(t.txid); fresh.push(t); }
      }
      if (reached || txs.length < 25) break;
      last = txs[txs.length - 1]!.txid;
    }
    }
    fresh.sort((a, b) => (a.status.block_time ?? 0) - (b.status.block_time ?? 0));
    const transactions: Transaction[] = [];
    for (const t of fresh) {
      const mine = (a?: string) => !!a && own.has(a);
      const inSum = t.vin.filter((v) => mine(v.prevout?.scriptpubkey_address)).reduce((s, v) => s + v.prevout!.value, 0);
      const outSum = t.vout.filter((v) => mine(v.scriptpubkey_address)).reduce((s, v) => s + v.value, 0);
      const net = outSum - inSum;
      const base = {
        id: `bitcoin:${t.txid}:${ctx.walletId}`,
        walletId: ctx.walletId,
        timestamp: new Date((t.status.block_time ?? 0) * 1000).toISOString(),
        asset: "btc",
        currency: ctx.currency,
        txHash: t.txid,
        source: "sync:bitcoin",
        externalId: `${t.txid}:${ctx.walletId}`,
      };
      if (net > 0) {
        const src = t.vin.find((v) => !mine(v.prevout?.scriptpubkey_address))?.prevout?.scriptpubkey_address;
        if (src && ctx.ownedAddresses.has(src)) continue; // jambe réceptrice d'un transfert interne
        transactions.push({
          ...base,
          type: "TRANSFER_IN",
          quantity: Dec.from(net).div(SATS).toString(),
          status: "NEEDS_REVIEW",
          reviewReason: "Réception BTC : indique le coût d'acquisition (achat, dépôt…).",
        });
      } else if (net < 0) {
        const spentToOthers = -net - t.fee;
        const dest = t.vout.find((v) => !mine(v.scriptpubkey_address))?.scriptpubkey_address;
        const ownedWallet = dest ? ctx.ownedAddresses.get(dest) : undefined;
        transactions.push({
          ...base,
          type: ownedWallet ? "INTERNAL_TRANSFER" : "TRANSFER_OUT",
          counterWalletId: ownedWallet ?? null,
          quantity: Dec.from(Math.max(spentToOthers, 0)).div(SATS).toString(),
          feeAsset: "btc",
          feeAmount: Dec.from(t.fee).div(SATS).toString(),
          feeKind: "NETWORK",
          status: ownedWallet ? "OK" : "NEEDS_REVIEW",
          reviewReason: ownedWallet ? null : `Envoi vers ${dest ?? "?"} : vente, paiement ou wallet personnel ?`,
        });
      }
    }
    let sats = 0;
    for (const a of addresses) { const r = await this.stats(a, ctx.signal); sats += r.chain_stats.funded_txo_sum - r.chain_stats.spent_txo_sum; }
    return {
      transactions,
      balances: [{ denom: "sats", assetId: "btc", liquid: Dec.from(sats).div(SATS).toString(), staked: "0", unbonding: "0", pendingRewards: "0" }],
      cursor: firstNewest ?? cursor,
      unknownDenoms: [],
    };
  }
}
