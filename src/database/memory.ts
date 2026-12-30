import type { Asset, Transaction, Wallet } from "../domain/types";
import type { Repos } from "../services/app";
import { Dec } from "../core/decimal/decimal";
import { thinPrices } from "../prices/thin";
import { fallbackWalletName } from "../blockchain/wallet-label";

/** Wallet dont on a effacé le nom : réseau + adresse abrégée à l'affichage (le nom enregistré reste vide). */
const named = <W extends { name: string; network: string; address: string | null }>(w: W): W => ({ ...w, name: w.name?.trim() || fallbackWalletName(w.network, w.address) });
import type { BalanceRow, PortfolioSnapshotRow, PriceRow, Settings, TxFilter } from "./repositories";

/**
 * Implémentation en mémoire des repositories — même contrat que la version
 * SQLite. Sert au mode démo (aucune donnée écrite sur disque) et au
 * prototypage de l'interface.
 */
export interface MemoryState {
  version: 1;
  txs: unknown[];
  wallets: unknown[];
  assets: unknown[];
  denoms: [string, unknown][];
  prices: PriceRow[];
  snapshots: unknown[];
  settings: Record<string, string>;
  batches: unknown[];
  balances: unknown[];
}

/** Au-delà, la base de cours est réécrite en entier (une fois) plutôt que ses seuls ajouts. */
const PRICE_LOG_MAX = 4000;
/** Lectures rapides des cours, propres au stockage en mémoire. */
export interface PriceMemory {
  timeline(currency: string, from?: string): Promise<Map<string, { t: number; p: Dec }[]>>;
  pastRevision(): number;
  thin(instants: (asset: string) => readonly number[], now: number): Promise<number>;
}
export type PersistableRepos = Repos & {
  /** `prices: false` : cours laissés vides (enregistrés à part, voir browser-store) */
  dump(opts?: { prices?: boolean }): MemoryState;
  load(s: MemoryState): void;
  pricesSince(): PriceRow[] | null;
  pricesSaved(full: boolean): void;
  /** cours relus du disque : `log` = ajouts pas encore fondus dans la base */
  pricesLoaded(log: PriceRow[]): void;
};

export function createMemoryRepositories(seed: { assets?: Asset[]; settings?: Partial<Settings> } = {}): PersistableRepos {
  const seedAssets = seed.assets ?? [];
  let txs: (Transaction & { deleted?: boolean })[] = [];
  let wallets: (Wallet & { archived?: boolean })[] = [];
  const assets = new Map<string, Asset>((seed.assets ?? []).map((a) => [a.id, a]));
  // liste triée gardée en mémoire : le tri alphabétique (localeCompare, lent) n'est refait
  // qu'après un changement, et non à chaque lecture (des centaines de ms à chaque recalcul)
  let assetsSorted: Asset[] | null = null;
  let settingsCopy: Readonly<Record<string, string>> | null = null;
  const denoms = new Map<string, { assetId: string; exponent: number }>();
  const snapshots: PortfolioSnapshotRow[] = [];
  const defaults: Record<string, string> = {
    currency: "EUR",
    theme: "dark",
    price_provider: "coingecko",
    auto_sync_minutes: "0",
    cost_basis_method: "AVERAGE_COST",
    ...(seed.settings as Record<string, string>),
  };
  const settings = { ...defaults };
  const batches: { id: string; file_name: string; imported_at: string; row_count: number; undone_at?: string | null; mapping?: unknown }[] = [];
  let balances: BalanceRow[] = [];
  const live = () => txs.filter((t) => !t.deleted);
  // place de chaque transaction (id → rang) : sans lui, chaque écriture parcourait toute la liste, et enregistrer une
  // relecture de 10 000 opérations figeait l'application plusieurs secondes
  let ranks: Map<string, number> | null = null;
  const at = (id: string): number => {
    if (!ranks) { ranks = new Map(); for (let i = txs.length - 1; i >= 0; i--) ranks.set(txs[i]!.id, i); }
    return ranks.get(id) ?? -1;
  };
  const extKey = (t: { source: string; externalId?: string | null }) => `${t.source}\u0000${t.externalId}`;
  // index des prix, partagé avec dump/load
  const priceIdx = new Map<string, Map<string, PriceRow>>();
  const priceSorted = new Map<string, PriceRow[]>();
  const parsed = new Map<string, { t: number; p: Dec }[]>();
  // cours ajoutés depuis le dernier enregistrement complet ; `priceFull` : tout doit être réécrit
  let priceNew: PriceRow[] = [], priceFull = true;
  let priceLast = "", pricePast = 0; // dernier instant coté ; nombre de cours PASSÉS ajoutés

  return {
    /** Cours ajoutés depuis le dernier enregistrement complet (null : tout doit être réécrit). */
    pricesSince: () => (priceFull || priceNew.length > PRICE_LOG_MAX ? null : priceNew.slice()),
    pricesSaved: (full: boolean) => { priceFull = !full; if (full) priceNew = []; },
    pricesLoaded: (log: PriceRow[]) => { priceFull = false; priceNew = log.slice(); },
    dump(opts: { prices?: boolean } = {}): MemoryState {
      return {
        version: 1,
        txs: txs.slice(), // copie de la liste : l'enregistrement en cours ne voit pas les écritures suivantes
        wallets,
        assets: [...assets.values()],
        denoms: [...denoms.entries()],
        prices: opts.prices === false ? [] : [...priceIdx.values()].flatMap((m) => [...m.values()]),
        snapshots,
        settings,
        batches,
        balances,
      };
    },
    load(st: MemoryState) {
      txs = st.txs as typeof txs; ranks = null;
      wallets = st.wallets as typeof wallets;
      assets.clear(); assetsSorted = null;
      for (const a of st.assets as Asset[]) assets.set(a.id, a);
      // Une sauvegarde ancienne ne connaît pas les tokens ajoutés depuis
      // (ex. INJ) : on les ajoute, et on complète un identifiant de prix manquant.
      for (const a of seedAssets) {
        const cur = assets.get(a.id);
        if (!cur) assets.set(a.id, a);
        else if (!cur.coingeckoId && a.coingeckoId) assets.set(a.id, { ...cur, coingeckoId: a.coingeckoId });
      }
      denoms.clear();
      for (const [k, v] of st.denoms) denoms.set(k, v as { assetId: string; exponent: number });
      priceIdx.clear();
      priceSorted.clear(); parsed.clear(); priceNew = []; priceFull = true; priceLast = ""; pricePast++;
      for (const r of st.prices) {
        const k = `${r.asset_id}|${r.currency}`;
        (priceIdx.get(k) ?? priceIdx.set(k, new Map()).get(k)!).set(`${r.timestamp}|${r.source}`, r);
      }
      snapshots.splice(0, snapshots.length, ...(st.snapshots as PortfolioSnapshotRow[]));
      const restored = { ...defaults, ...st.settings };
      for (const key of Object.keys(settings)) delete settings[key];
      Object.assign(settings, restored); settingsCopy = null;
      batches.splice(0, batches.length, ...(st.batches as typeof batches));
      balances = st.balances as BalanceRow[];
    },
    transactions: {
      async all() {
        return live().sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : a.id < b.id ? -1 : 1));
      },
      async page(f: TxFilter) {
        const net = new Map(wallets.map((w) => [w.id, w.network]));
        const rows = live()
          .filter(
            (t) =>
              (!f.from || t.timestamp >= f.from) &&
              (!f.to || t.timestamp <= f.to) &&
              (!f.asset || t.asset === f.asset || t.counterAsset === f.asset) &&
              (!f.walletId || t.walletId === f.walletId || t.counterWalletId === f.walletId) &&
              (!f.network || net.get(t.walletId ?? "") === f.network) &&
              (!f.status || t.status === f.status) &&
              (!f.currency || t.currency === f.currency) &&
              (!f.types?.length || f.types.includes(t.type)) &&
              (!f.sources?.length || f.sources.includes(t.source)) &&
              (!f.excludeWallets?.length || !t.walletId || !f.excludeWallets.includes(t.walletId)) &&
              (!f.excludeAssets?.length || !f.excludeAssets.includes(t.asset)) &&
              (!f.search?.trim() || [t.txHash ?? "", t.asset, t.counterAsset ?? ""].some((x) => x.toLowerCase().includes(f.search!.trim().toLowerCase()))),
          )
          .sort((a, b) => (a.timestamp > b.timestamp ? -1 : a.timestamp < b.timestamp ? 1 : a.id > b.id ? -1 : 1));
        const off = f.offset ?? 0;
        return { rows: rows.slice(off, off + (f.limit ?? 100)), total: rows.length };
      },
      async insertMany(list) {
        let n = 0;
        const known = new Set<string>();
        if (list.length) for (const x of txs) if (x.externalId) known.add(extKey(x));
        for (const t of list) {
          if (t.externalId && known.has(extKey(t))) continue;
          const same = txs[at(t.id)];
          // Une même transaction peut toucher DEUX de tes wallets (robot REStake qui recompose les deux, envoi
          // de l'un à l'autre) : même identifiant, mais pas la même opération. Avant, la seconde était perdue.
          if (same && !(t.walletId && t.externalId && t.source.startsWith("sync:") && same.source === t.source && same.walletId !== t.walletId && same.externalId !== t.externalId)) continue;
          const id = same ? `${t.id}~${t.walletId}` : t.id;
          if (same && at(id) >= 0) continue;
          ranks!.set(id, txs.length);
          txs.push({ ...t, id });
          if (t.externalId) known.add(extKey(t));
          n++;
        }
        return n;
      },
      async update(t) {
        const i = at(t.id);
        if (i >= 0) txs[i] = { ...t };
      },
      async softDelete(id) {
        const t = txs[at(id)];
        if (t) t.deleted = true;
      },
      async purgeImports() {
        const before = txs.length;
        txs.splice(0, txs.length, ...txs.filter((t) => !t.source.startsWith("import:")));
        ranks = null;
        batches.splice(0, batches.length);
        return before - txs.length;
      },
      async restoreBatch(batchId) {
        let n = 0;
        for (const t of txs) if (t.importBatchId === batchId && t.deleted) (t.deleted = false, n++);
        return n;
      },
      async reviveUndone(list, batchId) {
        const undone = new Set(batches.filter((b) => b.undone_at).map((b) => b.id));
        const gone = new Map<string, (typeof txs)[number]>();
        for (const y of txs) if (y.deleted && y.externalId && ((y.importBatchId && undone.has(y.importBatchId)) || (!y.importBatchId && y.source.startsWith("import:"))) && !gone.has(extKey(y))) gone.set(extKey(y), y);
        if (!gone.size) return 0;
        let n = 0;
        for (const t of list) {
          const x = t.externalId ? gone.get(extKey(t)) : undefined;
          gone.delete(extKey(t));
          // valeurs du fichier relu, pas celles de l'import annulé (un lecteur corrigé doit corriger les données)
          if (x) (Object.assign(x, t, { id: x.id, importBatchId: batchId, deleted: false }), n++);
        }
        return n;
      },
      async reviveOrbitCsvUndone(list, batchId) {
        const undone = new Set(batches.filter(b => b.undone_at && JSON.stringify(b.mapping) === JSON.stringify({ orbitCsv: true })).map(b => b.id));
        if (!undone.size) return 0;
        let n = 0;
        for (const t of list) {
          const x = txs.find(y => y.deleted && y.id === t.id && y.importBatchId && undone.has(y.importBatchId));
          if (x) { Object.assign(x, t, { importBatchId: batchId, deleted: false }); n++; }
        }
        return n;
      },
      async restore(id) {
        const t = txs[at(id)];
        if (t) t.deleted = false;
      },
      async softDeleteBatch(batchId) {
        let n = 0;
        for (const t of txs) if (t.importBatchId === batchId && !t.deleted) (t.deleted = true), n++;
        return n;
      },
      async deleteSynced(walletId) {
        const before = txs.length;
        txs = txs.filter((t) => !(t.walletId === walletId && t.source.startsWith("sync:")));
        ranks = null;
        return before - txs.length;
      },
      async needsReviewCount() {
        return live().filter((t) => t.status === "NEEDS_REVIEW").length;
      },
      async existingExternalIds(source) {
        return new Set(txs.filter((t) => t.source === source && t.externalId).map((t) => t.externalId!));
      },
    },
    wallets: {
      async all() {
        return wallets.filter((w) => !w.archived).map(named);
      },
      async archived() {
        return wallets.filter((w) => w.archived).map(named);
      },
      async get(id) {
        const w = wallets.find((x) => x.id === id);
        return w ? named(w) : null;
      },
      async insert(w) {
        if (wallets.some((x) => x.network === w.network && x.address && x.address === w.address)) {
          throw new Error("Ce wallet est déjà enregistré.");
        }
        wallets.push({ ...w });
      },
      async rename(id, name, isOwned) {
        const w = wallets.find((x) => x.id === id);
        if (w) (w.name = name), (w.isOwned = isOwned);
      },
      async markSynced(id, cursor) {
        const w = wallets.find((x) => x.id === id);
        if (w) (w.lastSync = new Date().toISOString()), (w.syncCursor = cursor);
      },
      async archive(id) {
        const w = wallets.find((x) => x.id === id);
        if (w) w.archived = true;
      },
      async delete(id) {
        for (let i = txs.length - 1; i >= 0; i--) {
          if (txs[i]!.walletId === id) { txs.splice(i, 1); ranks = null; }
          else if (txs[i]!.counterWalletId === id) txs[i] = { ...txs[i]!, counterWalletId: null };
        }
        for (let i = balances.length - 1; i >= 0; i--) if (balances[i]!.wallet_id === id) balances.splice(i, 1);
        const k = wallets.findIndex((x) => x.id === id);
        if (k >= 0) wallets.splice(k, 1);
      },
      async findByAddress(network, address) {
        const w = wallets.find((x) => x.network === network && x.address === address);
        return w ? { ...w, archived: !!w.archived } : null;
      },
      async unarchive(id, name) {
        const w = wallets.find((x) => x.id === id);
        if (w) (w.archived = false), (w.name = name);
      },
    },
    assets: {
      async all() {
        if (!assetsSorted) { const coll = new Intl.Collator(); assetsSorted = [...assets.values()].sort((a, b) => coll.compare(a.symbol, b.symbol)); }
        return [...assetsSorted];
      },
      async upsert(a) {
        assetsSorted = null;
        assets.set(a.id, { ...assets.get(a.id), ...a, coingeckoId: a.coingeckoId ?? assets.get(a.id)?.coingeckoId ?? null });
      },
      async ensure(id, symbol = id.toUpperCase()) {
        if (!assets.has(id)) (assetsSorted = null), assets.set(id, { id, symbol, name: symbol, network: null, contractAddress: null, coingeckoId: null, decimals: 6 });
      },
      async denoms(network) {
        const m = new Map<string, { assetId: string; exponent: number }>();
        for (const [k, v] of denoms) if (k.startsWith(network + "|")) m.set(k.slice(network.length + 1), v);
        return m;
      },
      async clearDenoms() {
        denoms.clear();
      },
      async saveDenom(network, denom, assetId, exponent) {
        denoms.set(`${network}|${denom}`, { assetId, exponent });
      },
    },
    prices: (() => {
      // index par actif|devise → (timestamp|source → ligne), tri paresseux
      const idx = priceIdx;
      const sorted = priceSorted;
      const list = (k: string) => {
        let l = sorted.get(k);
        if (!l) {
          l = [...(idx.get(k)?.values() ?? [])].sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
          sorted.set(k, l);
        }
        return l;
      };
      return {
        async save(rows: PriceRow[]) {
          for (const r of rows) {
            const k = `${r.asset_id}|${r.currency}`;
            const m = idx.get(k) ?? idx.set(k, new Map()).get(k)!, id = `${r.timestamp}|${r.source}`;
            // cours plus récent que tous les autres (cas de chaque actualisation) : ajouté au bout, sans tout retrier
            const l = sorted.get(k), last = l?.[l.length - 1];
            if (l && !m.has(id) && (!last || last.timestamp < r.timestamp)) { l.push(r); parsed.get(k)?.push({ t: Date.parse(r.timestamp), p: Dec.from(r.price) }); }
            else { sorted.delete(k); parsed.delete(k); }
            m.set(id, r);
            if (r.timestamp < priceLast) pricePast++; else priceLast = r.timestamp;
            priceNew.push(r);
          }
        },
        /** Change quand un cours PASSÉ est ajouté : un cours du moment, lui, ne peut rien changer aux années closes. */
        pastRevision: () => pricePast,
        /** Cours par token, prêts à calculer et gardés d'un calcul à l'autre (chaque calcul relisait toutes les lignes). */
        async timeline(c: string, from = "") {
          const out = new Map<string, { t: number; p: Dec }[]>(), t0 = from ? Date.parse(from) : -Infinity;
          for (const k of [...idx.keys()].sort()) {
            if (!k.endsWith("|" + c)) continue;
            let l = parsed.get(k);
            if (!l) { l = list(k).map((r) => ({ t: Date.parse(r.timestamp), p: Dec.from(r.price) })); parsed.set(k, l); }
            let lo = 0, hi = l.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid]!.t < t0) lo = mid + 1; else hi = mid; }
            if (lo < l.length) out.set(k.slice(0, -c.length - 1), l.slice(lo));
          }
          return out;
        },
        /** Retire les cours devenus inutiles (`thin.ts`) ; `instants` : dates utiles par token. */
        async thin(instants: (asset: string) => readonly number[], now: number) {
          let gone = 0;
          for (const [k, m] of idx) {
            const l = list(k), kept = thinPrices(l, instants(k.slice(0, k.lastIndexOf("|"))), now);
            if (kept === l) continue;
            gone += l.length - kept.length;
            m.clear();
            for (const r of kept) m.set(`${r.timestamp}|${r.source}`, r);
            sorted.set(k, kept); parsed.delete(k);
          }
          if (gone) priceFull = true;
          return gone;
        },
        async latest(a: string, c: string) {
          const l = list(`${a}|${c}`);
          return l.length ? l[l.length - 1]! : null;
        },
        async nearest(a: string, c: string, ts: string, windowMs: number) {
          const l = list(`${a}|${c}`);
          const t = Date.parse(ts);
          let lo = 0,
            hi = l.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (Date.parse(l[mid]!.timestamp) < t) lo = mid + 1;
            else hi = mid;
          }
          let best: PriceRow | null = null;
          let d = Infinity;
          for (const r of [l[lo - 1], l[lo]]) {
            if (!r) continue;
            const x = Math.abs(Date.parse(r.timestamp) - t);
            if (x <= windowMs && x < d) (best = r), (d = x);
          }
          return best;
        },
        async series(c: string, from: string, asset?: string) {
          // un seul token : lecture directe de sa liste (rapide, même avec des centaines de milliers de cours)
          if (asset) return idx.has(`${asset}|${c}`) ? list(`${asset}|${c}`).filter((r) => r.timestamp >= from) : [];
          const out: PriceRow[] = [];
          for (const k of [...idx.keys()].sort()) if (k.endsWith("|" + c)) out.push(...list(k).filter((r) => r.timestamp >= from));
          return out;
        },
      };
    })(),
    snapshots: {
      async save(s) {
        const i = snapshots.findIndex((x) => x.timestamp === s.timestamp && x.currency === s.currency);
        if (i >= 0) snapshots[i] = s;
        else snapshots.push(s);
      },
      async range(c, from) {
        return snapshots.filter((s) => s.currency === c && s.timestamp >= from).sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
      },
    },
    settings: {
      // copie figée gardée tant que rien ne change : lue des dizaines de fois par recalcul,
      // et les réglages comptent des milliers de clés (logos, alertes…)
      async all() {
        if (!settingsCopy) settingsCopy = Object.freeze({ ...settings });
        return settingsCopy as Settings;
      },
      async set(k, v) {
        if (settings[k] === v) return;
        settings[k] = v;
        settingsCopy = null;
      },
    },
    imports: {
      async create(id, file_name, row_count, mapping) {
        batches.unshift({ id, file_name, imported_at: new Date().toISOString(), row_count, mapping, undone_at: null });
      },
      async markUndone(id, undone) {
        const b = batches.find((x) => x.id === id);
        if (b) b.undone_at = undone ? new Date().toISOString() : null;
      },
      async delete(id) {
        // les transactions (déjà annulées) sont détachées : un réimport les rattachera au nouveau lot
        txs = txs.map((t) => (t.importBatchId === id ? { ...t, importBatchId: null } : t));
        const i = batches.findIndex((x) => x.id === id);
        if (i >= 0) batches.splice(i, 1);
      },
      async all() {
        return batches.map((b) => ({ ...b, undone_at: b.undone_at ?? null }));
      },
    },
    balances: {
      async replaceForWallet(walletId, rows) {
        balances = balances.filter((b) => b.wallet_id !== walletId).concat(rows.map((r) => ({ ...r, wallet_id: walletId, updated_at: new Date().toISOString() })));
      },
      async all() {
        return balances;
      },
    },
  };
}
