import { Dec } from "../../core/decimal/decimal";
import { ConnectorError, type BlockchainConnector, type FetchFn, type OnChainBalance, type SyncContext, type SyncResult } from "../common/connector";

/**
 * BITTENSOR (TAO) — blockchain Substrate, adresses « 5… ». Lue directement sur les serveurs publics du réseau, sans clé
 * (contrôlés le 25/12/2026 ; formats vérifiés dans le code public opentensor/subtensor, version 602) :
 *   System.Account                                TAO disponibles (et réservés)
 *   StakeInfoRuntimeApi.get_stake_info_for_coldkey  staking : réseau 0 = TAO, autres = jeton « alpha » du sous-réseau
 *   SwapRuntimeApi.current_alpha_price_all        cours de chaque alpha, en TAO
 * L'historique des opérations n'est donné par aucun service gratuit et sans clé : il n'est pas lu, et c'est dit.
 */
export const BITTENSOR_RPC = ["https://entrypoint-finney.opentensor.ai", "https://bittensor-finney.api.onfinality.io/public", "https://rpc.blockmachine.io", "https://lite.chain.opentensor.ai"];
const RAO = Dec.from(10n ** 9n);
// twox128("System") + twox128("Account") ; twox128("SubtensorModule") + twox128("SubnetIdentitiesV3")
const ACCOUNT = "26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9";
const IDENTITY = "658faa385070e074c85bf6b568cf0555c7cb9786b286b680ca204a6c0920ee52";
/** Identifiant du jeton d'un sous-réseau. */
export const alphaAsset = (netuid: number) => `tao:sn${netuid}`;
export const isAlphaAsset = (id: string) => /^tao:sn\d+$/.test(id);

// ───────────── BLAKE2b (RFC 7693) : clés de lecture et contrôle d'une adresse ─────────────
const M64 = (1n << 64n) - 1n;
const IV = [0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n, 0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n];
const SIGMA = ["0123456789abcdef", "ea489fd61c02b753", "b8c052fdae367194", "7931dcbe265a40f8", "905724afe1bc683d", "2c6a0b834d75fe19", "c51fed4a0763928b", "db7ec13950f4862a", "6fe9b308c2d714a5", "a2847615fb9e3cd0"].map((s) => [...s].map((x) => parseInt(x, 16)));
export function blake2b(data: Uint8Array, size: number): Uint8Array {
  const h = [...IV]; h[0] = h[0]! ^ 0x01010000n ^ BigInt(size);
  const rot = (x: bigint, n: bigint) => ((x >> n) | (x << (64n - n))) & M64;
  const blocks = Math.max(1, Math.ceil(data.length / 128));
  for (let b = 0; b < blocks; b++) {
    const chunk = new Uint8Array(128); chunk.set(data.subarray(b * 128, b * 128 + 128));
    const view = new DataView(chunk.buffer), m = Array.from({ length: 16 }, (_, i) => view.getBigUint64(i * 8, true)), last = b === blocks - 1;
    const v = [...h, ...IV]; v[12] = v[12]! ^ BigInt(last ? data.length : (b + 1) * 128); if (last) v[14] = v[14]! ^ M64;
    const g = (a: number, b_: number, c: number, d: number, x: bigint, y: bigint) => {
      v[a] = (v[a]! + v[b_]! + x) & M64; v[d] = rot(v[d]! ^ v[a]!, 32n); v[c] = (v[c]! + v[d]!) & M64; v[b_] = rot(v[b_]! ^ v[c]!, 24n);
      v[a] = (v[a]! + v[b_]! + y) & M64; v[d] = rot(v[d]! ^ v[a]!, 16n); v[c] = (v[c]! + v[d]!) & M64; v[b_] = rot(v[b_]! ^ v[c]!, 63n);
    };
    for (let r = 0; r < 12; r++) {
      const s = SIGMA[r % 10]!, x = (i: number) => m[s[i]!]!;
      g(0, 4, 8, 12, x(0), x(1)); g(1, 5, 9, 13, x(2), x(3)); g(2, 6, 10, 14, x(4), x(5)); g(3, 7, 11, 15, x(6), x(7));
      g(0, 5, 10, 15, x(8), x(9)); g(1, 6, 11, 12, x(10), x(11)); g(2, 7, 8, 13, x(12), x(13)); g(3, 4, 9, 14, x(14), x(15));
    }
    for (let i = 0; i < 8; i++) h[i] = h[i]! ^ v[i]! ^ v[i + 8]!;
  }
  const out = new Uint8Array(64), dv = new DataView(out.buffer); h.forEach((x, i) => dv.setBigUint64(i * 8, x, true));
  return out.slice(0, size);
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** Clé publique d'une adresse « 5… », sinon null (faute de frappe comprise : somme de contrôle vérifiée). */
export function bittensorKey(address: string): Uint8Array | null {
  if (!/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(address)) return null;
  let n = 0n; for (const c of address) n = n * 58n + BigInt(B58.indexOf(c));
  const raw = new Uint8Array(35); for (let i = 34; i >= 0; i--) { raw[i] = Number(n & 255n); n >>= 8n; }
  if (n || raw[0] !== 42) return null;
  const pre = new TextEncoder().encode("SS58PRE"), all = new Uint8Array(pre.length + 33); all.set(pre); all.set(raw.subarray(0, 33), pre.length);
  const sum = blake2b(all, 64);
  return sum[0] === raw[33] && sum[1] === raw[34] ? raw.slice(1, 33) : null;
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
/** Lecture d'une réponse binaire (SCALE) : dépasse ou laisse des octets = format inconnu, donc rien n'est affiché. */
class Reader {
  i = 0;
  constructor(readonly b: Uint8Array) {}
  static of(h: string) { if (!/^0x([0-9a-f]{2})*$/i.test(h)) throw new Error("réponse illisible"); return new Reader(Uint8Array.from((h.slice(2).match(/../g) ?? []).map((x) => parseInt(x, 16)))); }
  bytes(n: number) { if (this.i + n > this.b.length) throw new Error("réponse incomplète"); const r = this.b.subarray(this.i, this.i + n); this.i += n; return r; }
  le(n: number) { let r = 0n; for (const [k, x] of this.bytes(n).entries()) r |= BigInt(x) << BigInt(8 * k); return r; }
  compact() {
    const mode = (this.b[this.i] ?? 0) & 3;
    if (mode < 3) return this.le([1, 2, 4][mode]!) >> 2n;
    return this.le(Number(this.le(1) >> 2n) + 4);
  }
  end() { if (this.i !== this.b.length) throw new Error("format inattendu"); }
}
export interface TaoStake { netuid: number; stake: bigint }
export function readStakes(h: string, me: Uint8Array): TaoStake[] {
  const r = Reader.of(h), n = Number(r.compact()), out: TaoStake[] = [];
  for (let k = 0; k < n; k++) {
    r.bytes(32); // validateur
    if (hex(r.bytes(32)) !== hex(me)) throw new Error("format inattendu"); // chaque ligne doit être à cette adresse
    const netuid = Number(r.compact()), stake = r.compact();
    for (let j = 0; j < 4; j++) r.compact(); // bloqué, émission, émission TAO, frais
    if (r.le(1) > 1n || netuid > 65535) throw new Error("format inattendu");
    out.push({ netuid, stake });
  }
  r.end();
  return out;
}
export function readPrices(h: string): Map<number, bigint> {
  const r = Reader.of(h), out = new Map<number, bigint>();
  for (let n = Number(r.compact()); n > 0; n--) out.set(Number(r.le(2)), r.le(8));
  r.end();
  return out;
}

export class BittensorConnector implements BlockchainConnector {
  readonly network = "bittensor";
  constructor(private fetchFn: FetchFn, private rpcs: string[] = BITTENSOR_RPC) {}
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

  async getBalances(address: string): Promise<OnChainBalance[]> {
    const me = bittensorKey(address.trim());
    if (!me) throw new ConnectorError("Adresse Bittensor invalide", false);
    let last: unknown = null;
    for (const url of this.rpcs) {
      try {
        // tout au même bloc : des TAO mis en staking pendant la lecture ne sont ni oubliés ni comptés deux fois
        const at = await this.call<string>(url, "chain_getFinalizedHead", []);
        const [acc, stakeHex, priceHex] = await Promise.all([
          this.call<string | null>(url, "state_getStorage", [`0x${ACCOUNT}${hex(blake2b(me, 16))}${hex(me)}`, at]),
          this.call<string>(url, "state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${hex(me)}`, at]),
          this.call<string>(url, "state_call", ["SwapRuntimeApi_current_alpha_price_all", "0x", at]),
        ]);
        let free = 0n;
        if (acc) { const r = Reader.of(acc); if (r.b.length !== 56) throw new Error("format inattendu"); r.bytes(16); free = r.le(8) + r.le(8); } // disponibles + réservés
        const prices = readPrices(priceHex), byNet = new Map<number, bigint>();
        for (const s of readStakes(stakeHex, me)) byNet.set(s.netuid, (byNet.get(s.netuid) ?? 0n) + s.stake);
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
        return out;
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
    return { transactions: [], balances: await this.getBalances(ctx.address), cursor: null, unknownDenoms: [] };
  }
}
