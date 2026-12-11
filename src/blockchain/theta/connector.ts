import { Dec } from "../../core/decimal/decimal";
import type { Transaction } from "../../domain/types";
import { ConnectorError, type BlockchainConnector, type FetchFn, type OnChainBalance, type SyncContext, type SyncResult } from "../common/connector";

/**
 * THETA NETWORK — blockchain propre (adresses 0x… comme Ethereum, mais un
 * autre réseau). Lue via l'explorateur public, gratuit et sans clé :
 *   /account/{adresse}    soldes THETA et TFUEL (en wei, 18 décimales)
 *   /stake/{adresse}      THETA stakés chez un Guardian, TFUEL chez un Edge Node
 *   /accounttx/{adresse}  historique (envois, réceptions, rewards)
 */
export const THETA_APIS = ["https://explorer-api.thetatoken.org/api", "https://explorer.thetatoken.org:8443/api"];
const WEI = Dec.from(10n ** 18n);
const coin = (wei: unknown) => Dec.from(BigInt(String(wei ?? "0").split(".")[0] || "0")).div(WEI);

type Coins = { thetawei?: string; tfuelwei?: string };
interface ThetaTx {
  hash: string;
  type: number;
  timestamp: string;
  data?: { inputs?: { address: string; coins?: Coins }[]; outputs?: { address: string; coins?: Coins }[]; fee?: Coins };
}

export class ThetaConnector implements BlockchainConnector {
  readonly network = "theta";
  private stakedFromApi = { theta: Dec.ZERO, tfuel: Dec.ZERO };
  /** stake déduit de l'historique (dépôts − retraits de stake) */
  private stakedFromHistory = { theta: Dec.ZERO, tfuel: Dec.ZERO };
  constructor(private fetchFn: FetchFn, private apis: string[] = THETA_APIS) {}

  validateAddress(a: string): boolean {
    return /^0x[0-9a-fA-F]{40}$/.test(a.trim());
  }

  private async get<T>(path: string): Promise<T> {
    let last: unknown = null;
    for (const base of this.apis) {
      try {
        const r = await this.fetchFn(`${base}${path}`, { headers: { accept: "application/json" } });
        if (r.ok) return (await r.json()) as T;
        last = new Error(`HTTP ${r.status}`);
      } catch (e) {
        last = e;
      }
    }
    throw new ConnectorError(`Explorateur Theta injoignable (${(last as Error)?.message ?? "?"})`, true);
  }

  async getBalances(address: string): Promise<OnChainBalance[]> {
    const a = address.toLowerCase();
    const acc = await this.get<{ body?: { balance?: Coins } }>(`/account/${a}`);
    // Staking : plusieurs formats de réponse acceptés (sourceRecords, holderRecords, liste brute)
    type Rec = { type?: string; amount?: string; withdrawn?: boolean | string; source?: string; holder?: string };
    const st = await this.get<{ body?: unknown }>(`/stake/${a}?types[]=vcp&types[]=gcp&types[]=eenp`).catch(() => this.get<{ body?: unknown }>(`/stake/${a}`)).catch(() => ({ body: null }));
    const body = st.body as { sourceRecords?: Rec[]; holderRecords?: Rec[] } | Rec[] | null;
    const recs: Rec[] = Array.isArray(body) ? body : [...(body?.sourceRecords ?? []), ...(body?.holderRecords ?? []).filter((r) => (r.source ?? "").toLowerCase() === a)];
    let thetaStaked = Dec.ZERO, tfuelStaked = Dec.ZERO, thetaUnbonding = Dec.ZERO, tfuelUnbonding = Dec.ZERO;
    const seen = new Set<string>();
    for (const r of recs) {
      // « withdrawn » = retrait de stake demandé : les tokens reviennent à la hauteur de bloc
      // indiquée (return_height). Toujours à toi : comptés « en cours de retour », pas perdus.
      if (r.withdrawn === true || r.withdrawn === "true") {
        if (r.source && r.source.toLowerCase() !== a) continue;
        if (r.type === "eenp") tfuelUnbonding = tfuelUnbonding.add(coin(r.amount));
        else thetaUnbonding = thetaUnbonding.add(coin(r.amount));
        continue;
      }
      if (r.source && r.source.toLowerCase() !== a) continue; // stake d'un autre vers ce nœud
      const key = `${r.type}|${r.holder}|${r.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (r.type === "eenp") tfuelStaked = tfuelStaked.add(coin(r.amount)); // TFUEL chez un Edge Node
      else thetaStaked = thetaStaked.add(coin(r.amount)); // THETA chez un Guardian / Validator
    }
    const b = acc.body?.balance ?? {};
    const out: OnChainBalance[] = [];
    const theta = coin(b.thetawei), tfuel = coin(b.tfuelwei);
    if (theta.isPos() || thetaStaked.isPos() || thetaUnbonding.isPos()) out.push({ denom: "thetawei", assetId: "theta", liquid: theta.toString(), staked: thetaStaked.toString(), unbonding: thetaUnbonding.toString(), pendingRewards: "0", ...(thetaUnbonding.isPos() ? { unbondingEntries: [{ quantity: thetaUnbonding.toString(), until: null }] } : {}) });
    if (tfuel.isPos() || tfuelStaked.isPos() || tfuelUnbonding.isPos()) out.push({ denom: "tfuelwei", assetId: "tfuel", liquid: tfuel.toString(), staked: tfuelStaked.toString(), unbonding: tfuelUnbonding.toString(), pendingRewards: "0" });
    this.stakedFromApi = { theta: thetaStaked.add(thetaUnbonding), tfuel: tfuelStaked.add(tfuelUnbonding) };
    return out;
  }

  async sync(ctx: SyncContext): Promise<SyncResult> {
    const a = ctx.address.toLowerCase();
    ctx.onProgress?.("Theta : lecture des soldes…");
    const balances = await this.getBalances(a);
    const txs: Transaction[] = [];
    let historyError: string | undefined;
    try {
      for (let page = 1; page <= 50; page++) {
        ctx.onProgress?.(`Theta : historique, page ${page}…`);
        let r = await this.get<{ body?: ThetaTx[]; totalPageNumber?: number }>(`/accounttx/${a}?type=-1&pageNumber=${page}&limitNumber=100&isEqualType=true`);
        // certaines versions de l'explorateur renvoient une liste vide sous cette forme
        if (page === 1 && !(r.body ?? []).length) r = await this.get<{ body?: ThetaTx[]; totalPageNumber?: number }>(`/accounttx/${a}?type=-1&pageNumber=1&limitNumber=100&isEqualType=false`);
        for (const t of r.body ?? []) txs.push(...this.parse(t, a, ctx));
        if (!r.totalPageNumber || page >= r.totalPageNumber) break;
      }
    } catch (e) {
      historyError = (e as Error).message;
    }
    // Repli : si l'API de staking n'a rien renvoyé mais que l'historique montre des
    // dépôts de stake, on compte ce qui est staké d'après l'historique (sinon ces
    // tokens disparaîtraient du portefeuille).
    for (const [asset, k] of [["theta", "theta"], ["tfuel", "tfuel"]] as const) {
      const fromHist = this.stakedFromHistory[k];
      if (this.stakedFromApi[k].isZero() && fromHist.isPos()) {
        const b = balances.find((x) => x.assetId === asset);
        if (b) b.staked = Dec.from(b.staked).add(fromHist).toString();
        else balances.push({ denom: `${asset}wei`, assetId: asset, liquid: "0", staked: fromHist.toString(), unbonding: "0", pendingRewards: "0" });
        historyError = `${historyError ? historyError + " · " : ""}${asset.toUpperCase()} staké déduit de l'historique (${fromHist.toString()})`;
      }
    }
    return { transactions: txs, balances, cursor: null, unknownDenoms: [], historyError };
  }

  /** Une transaction Theta → mouvements de TON adresse (envoi, réception, reward). */
  parse(t: ThetaTx, me: string, ctx: Pick<SyncContext, "walletId" | "currency">): Transaction[] {
    const ts = new Date(Number(t.timestamp) * 1000).toISOString();
    const out: Transaction[] = [];
    const base = (k: string) => ({ id: `theta:${t.hash}:${k}`, walletId: ctx.walletId, timestamp: ts, currency: ctx.currency, source: "sync:theta", externalId: `${t.hash}:${k}`, txHash: t.hash, status: "OK" as const });
    const lc = (x?: string) => (x ?? "").toLowerCase();
    const sum = (list: { address: string; coins?: Coins }[] | undefined) => {
      let th = Dec.ZERO, tf = Dec.ZERO;
      for (const x of list ?? []) if (lc(x.address) === me) (th = th.add(coin(x.coins?.thetawei))), (tf = tf.add(coin(x.coins?.tfuelwei)));
      return { th, tf };
    };
    const ins = sum(t.data?.outputs);
    const outs = sum(t.data?.inputs);
    const fee = coin(t.data?.fee?.tfuelwei);
    const iPaid = (t.data?.inputs ?? []).some((x) => lc(x.address) === me);
    const other = (list?: { address: string }[]) => (list ?? []).map((x) => x.address).find((x) => lc(x) !== me) ?? "";
    if (t.type === 0) {
      // coinbase : rewards de staking (Guardian / Edge Node)
      if (ins.tf.isPos()) out.push({ ...base("rw-tfuel"), type: "STAKING_REWARD", asset: "tfuel", quantity: ins.tf.toString(), notes: "Reward de staking Theta" });
      if (ins.th.isPos()) out.push({ ...base("rw-theta"), type: "STAKING_REWARD", asset: "theta", quantity: ins.th.toString(), notes: "Reward de staking Theta" });
      return out;
    }
    if (t.type === 8 || t.type === 10 || t.type === 9) {
      // dépôt (8, 10) ou retrait (9) de stake : on en garde la trace pour le solde staké
      const src = (t.data as { source?: { address?: string; coins?: Coins } } | undefined)?.source;
      if (src && lc(src.address) === me) {
        const sign = t.type === 9 ? -1 : 1;
        const th = coin(src.coins?.thetawei), tf = coin(src.coins?.tfuelwei);
        this.stakedFromHistory.theta = Dec.max(this.stakedFromHistory.theta.add(sign > 0 ? th : th.neg()), Dec.ZERO);
        this.stakedFromHistory.tfuel = Dec.max(this.stakedFromHistory.tfuel.add(sign > 0 ? tf : tf.neg()), Dec.ZERO);
      }
    }
    if (t.type !== 2) {
      // dépôt / retrait de stake, etc. : rien ne change de mains, seuls les frais comptent
      if (fee.isPos() && iPaid) out.push({ ...base("fee"), type: "FEE", asset: "tfuel", quantity: fee.toString(), notes: "Frais Theta" });
      return out;
    }
    // envoi : les entrées incluent les frais ; on compte le net qui change de mains
    const sentTh = outs.th.sub(ins.th), sentTf = outs.tf.sub(ins.tf).sub(iPaid ? fee : Dec.ZERO);
    let feeUsed = false;
    const feeFields = () => (iPaid && fee.isPos() && !feeUsed ? ((feeUsed = true), { feeAsset: "tfuel", feeAmount: fee.toString() }) : {});
    if (sentTh.isPos()) out.push({ ...base("out-theta"), type: "TRANSFER_OUT", asset: "theta", quantity: sentTh.toString(), ...feeFields(), notes: `Vers ${other(t.data?.outputs)}` });
    if (sentTf.isPos()) out.push({ ...base("out-tfuel"), type: "TRANSFER_OUT", asset: "tfuel", quantity: sentTf.toString(), ...feeFields(), notes: `Vers ${other(t.data?.outputs)}` });
    if (sentTh.isNeg()) out.push({ ...base("in-theta"), type: "TRANSFER_IN", asset: "theta", quantity: sentTh.neg().toString(), notes: `Depuis ${other(t.data?.inputs)}` });
    if (sentTf.isNeg()) out.push({ ...base("in-tfuel"), type: "TRANSFER_IN", asset: "tfuel", quantity: sentTf.neg().toString(), notes: `Depuis ${other(t.data?.inputs)}` });
    if (iPaid && fee.isPos() && !feeUsed) out.push({ ...base("fee"), type: "FEE", asset: "tfuel", quantity: fee.toString(), notes: "Frais Theta" });
    return out;
  }
}
