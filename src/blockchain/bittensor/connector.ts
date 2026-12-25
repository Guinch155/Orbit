import { Dec } from "../../core/decimal/decimal";
import { Reader, bittensorKey, blake2b, hex } from "./codec";
import { BittensorHistory, decodeStakes, type Snapshot } from "./history";
import { ConnectorError, type BlockchainConnector, type FetchFn, type OnChainBalance, type SyncContext, type SyncResult } from "../common/connector";

/**
 * BITTENSOR (TAO) — blockchain Substrate, adresses « 5… ». Lue directement sur les serveurs publics du réseau, sans clé
 * (contrôlés le 25/12/2026 ; formats vérifiés dans le code public opentensor/subtensor, version 602) :
 *   System.Account                                TAO disponibles (et réservés)
 *   StakeInfoRuntimeApi.get_stake_info_for_coldkey  staking : réseau 0 = TAO, autres = jeton « alpha » du sous-réseau
 *   SwapRuntimeApi.current_alpha_price_all        cours de chaque alpha, en TAO
 * L'historique est retrouvé d'après les soldes passés, sur les serveurs d'archives : voir history.ts.
 */
export const BITTENSOR_RPC = ["https://entrypoint-finney.opentensor.ai", "https://bittensor-finney.api.onfinality.io/public", "https://rpc.blockmachine.io", "https://lite.chain.opentensor.ai"];
const RAO = Dec.from(10n ** 9n);
// twox128("System") + twox128("Account") ; twox128("SubtensorModule") + twox128("SubnetIdentitiesV3")
const ACCOUNT = "26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9";
const IDENTITY = "658faa385070e074c85bf6b568cf0555c7cb9786b286b680ca204a6c0920ee52";
/** Identifiant du jeton d'un sous-réseau. */
export const alphaAsset = (netuid: number) => `tao:sn${netuid}`;
export const isAlphaAsset = (id: string) => /^tao:sn\d+$/.test(id);

export { bittensorKey, blake2b } from "./codec";
/** Staking par sous-réseau (réponse d'aujourd'hui). */
export const readStakes = (h: string, me: Uint8Array) => decodeStakes(Reader.of(h).b, hex(me));
export function readPrices(h: string): Map<number, bigint> {
  const r = Reader.of(h), out = new Map<number, bigint>();
  for (let n = Number(r.compact()); n > 0; n--) out.set(Number(r.le(2)), r.le(8));
  r.end();
  return out;
}

export class BittensorConnector implements BlockchainConnector {
  readonly network = "bittensor";
  constructor(private fetchFn: FetchFn, private rpcs: string[] = BITTENSOR_RPC, private history: { urls?: string[]; clock?: ConstructorParameters<typeof BittensorHistory>[4] } = {}) {}
  validateAddress(a: string): boolean { return !!bittensorKey(a.trim()); }

  private async call<T>(url: string, method: string, params: unknown[]): Promise<T> {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const r = await this.fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctrl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { result?: T; error?: { code?: number } };
      if (j.error || !("result" in j)) throw new Error(`erreur ${j.error?.code ?? "inconnue"}`);
      return j.result as T;
    } finally { clearTimeout(t); }
  }

  async getBalances(address: string): Promise<OnChainBalance[]> { return (await this.snapshot(address)).balances; }
  private async snapshot(address: string): Promise<Snapshot & { balances: OnChainBalance[] }> {
    const me = bittensorKey(address.trim());
    if (!me) throw new ConnectorError("Adresse Bittensor invalide", false);
    let last: unknown = null;
    for (const url of this.rpcs) {
      try {
        // tout au même bloc : des TAO mis en staking pendant la lecture ne sont ni oubliés ni comptés deux fois
        const at = await this.call<string>(url, "chain_getFinalizedHead", []);
        const [head, acc, stakeHex, priceHex] = await Promise.all([
          this.call<{ number?: string } | null>(url, "chain_getHeader", [at]),
          this.call<string | null>(url, "state_getStorage", [`0x${ACCOUNT}${hex(blake2b(me, 16))}${hex(me)}`, at]),
          this.call<string>(url, "state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${hex(me)}`, at]),
          this.call<string>(url, "state_call", ["SwapRuntimeApi_current_alpha_price_all", "0x", at]),
        ]);
        let free = 0n;
        if (acc) { const r = Reader.of(acc); if (r.b.length !== 56) throw new Error("format inattendu"); r.bytes(16); free = r.le(8) + r.le(8); } // disponibles + réservés
        const prices = readPrices(priceHex), byNet = readStakes(stakeHex, me);
        const block = Number(head?.number); if (!Number.isSafeInteger(block) || block < 1) throw new Error("format inattendu");
        const out: OnChainBalance[] = [{
          denom: "rao", assetId: "tao", liquid: Dec.from(free).div(RAO).toString(), staked: Dec.from(byNet.get(0) ?? 0n).div(RAO).toString(), unbonding: "0", pendingRewards: "0",
          meta: { symbol: "TAO", name: "Bittensor", decimals: 9, contract: null, coingeckoId: "bittensor", logo: null, usdRate: null, spam: false },
        }];
        for (const [netuid, stake] of [...byNet].sort((a, b) => a[0] - b[0])) {
          if (!netuid || !stake) continue;
          const price = prices.get(netuid), name = await this.subnetName(url, netuid, at);
          out.push({
            denom: `alpha:${netuid}`, assetId: alphaAsset(netuid), liquid: "0", staked: Dec.from(stake).div(RAO).toString(), unbonding: "0", pendingRewards: "0",
            meta: { symbol: `SN${netuid}`, name: `${name ? `${name} · ` : ""}Bittensor SN${netuid}`, decimals: 9, contract: null, coingeckoId: null, logo: null, usdRate: null, peg: price ? { asset: "tao", rate: Dec.from(price).div(RAO).toString() } : null, spam: false },
          });
        }
        return { block, total: free, stakes: byNet, balances: out };
      } catch (e) { last = e; }
    }
    throw new ConnectorError(`Serveurs Bittensor injoignables (${(last as Error)?.message ?? "?"})`, true);
  }

  /** Nom public du sous-réseau : seulement pour l'affichage, son absence ne bloque rien. */
  private async subnetName(url: string, netuid: number, at: string): Promise<string | null> {
    try {
      const id = Uint8Array.of(netuid & 255, netuid >> 8), raw = await this.call<string | null>(url, "state_getStorage", [`0x${IDENTITY}${hex(blake2b(id, 16))}${hex(id)}`, at]);
      if (!raw) return null;
      const r = Reader.of(raw), text = new TextDecoder().decode(r.bytes(Number(r.compact()))).replace(/[^\p{L}\p{N} .,'&()_-]/gu, "").trim();
      return text.slice(0, 32) || null;
    } catch { return null; }
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    ctx.onProgress?.("Lecture des TAO et du staking…");
    const { balances, ...head } = await this.snapshot(ctx.address);
    const past = new BittensorHistory(this.fetchFn, bittensorKey(ctx.address.trim())!, ctx, this.history.urls, this.history.clock);
    const r = await past.run(ctx.cursor, head);
    // sous-réseaux quittés depuis : fiche du jeton pour l'historique
    const seen = new Set(past.txs.flatMap((t) => [t.asset, t.counterAsset ?? ""]).filter((a) => isAlphaAsset(a) && !balances.some((b) => b.assetId === a)));
    const tokens = [...seen].map((assetId) => ({ assetId, symbol: assetId.slice(4).toUpperCase(), name: `Bittensor ${assetId.slice(4).toUpperCase()}`, decimals: 9, contract: "" }));
    return { transactions: past.txs, balances, cursor: r.cursor, unknownDenoms: [], historyError: r.error, rates: past.rates, accrued: r.pending ?? {}, tokens };
  }
}
