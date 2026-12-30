import { fallbackWalletName } from "../../blockchain/wallet-label";
import type { Asset, FiatCurrency, Transaction, TxStatus, TxType, Wallet } from "../../domain/types";

/**
 * Abstraction minimale d'un driver SQL. Implémentée par :
 *  - node:sqlite dans les outils de vérification
 *  - (les applications Windows et Android utilisent IndexedDB, comme la version navigateur)
 *  - (plus tard) un driver mobile ou serveur
 * Paramètres positionnels "?".
 */
export interface SqlDriver {
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
  select<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

const now = () => new Date().toISOString();

// ───────────────────────────── Transactions ──────────────────────────────

const TX_COLUMNS = [
  "id",
  "wallet_id",
  "counter_wallet_id",
  "timestamp",
  "type",
  "asset_id",
  "quantity",
  "price_at_transaction",
  "fiat_value",
  "currency",
  "counter_asset_id",
  "counter_quantity",
  "fee_asset_id",
  "fee_amount",
  "fee_value",
  "fee_kind",
  "cost_basis_override",
  "invested_override",
  "excluded",
  "tx_hash",
  "source",
  "external_id",
  "status",
  "review_reason",
  "notes",
  "import_batch_id",
  "created_at",
  "updated_at",
] as const;

interface TxRow {
  id: string;
  wallet_id: string | null;
  counter_wallet_id: string | null;
  timestamp: string;
  type: TxType;
  asset_id: string;
  quantity: string;
  price_at_transaction: string | null;
  fiat_value: string | null;
  currency: FiatCurrency;
  counter_asset_id: string | null;
  counter_quantity: string | null;
  fee_asset_id: string | null;
  fee_amount: string | null;
  fee_value: string | null;
  fee_kind: Transaction["feeKind"];
  cost_basis_override: string | null;
  invested_override: string | null;
  excluded: number | null;
  tx_hash: string | null;
  source: string;
  external_id: string | null;
  status: TxStatus;
  review_reason: string | null;
  notes: string | null;
  import_batch_id: string | null;
}

export function rowToTx(r: TxRow): Transaction {
  return {
    id: r.id,
    walletId: r.wallet_id,
    counterWalletId: r.counter_wallet_id,
    timestamp: r.timestamp,
    type: r.type,
    asset: r.asset_id,
    quantity: r.quantity,
    priceAtTransaction: r.price_at_transaction,
    fiatValue: r.fiat_value,
    currency: r.currency,
    counterAsset: r.counter_asset_id,
    counterQuantity: r.counter_quantity,
    feeAsset: r.fee_asset_id,
    feeAmount: r.fee_amount,
    feeValue: r.fee_value,
    feeKind: r.fee_kind,
    costBasisOverride: r.cost_basis_override,
    investedOverride: r.invested_override,
    excluded: !!r.excluded,
    txHash: r.tx_hash,
    source: r.source,
    externalId: r.external_id,
    status: r.status,
    reviewReason: r.review_reason,
    notes: r.notes,
    importBatchId: r.import_batch_id,
  };
}

function txToParams(t: Transaction, ts = now()): unknown[] {
  return [
    t.id,
    t.walletId ?? null,
    t.counterWalletId ?? null,
    t.timestamp,
    t.type,
    t.asset,
    t.quantity,
    t.priceAtTransaction ?? null,
    t.fiatValue ?? null,
    t.currency,
    t.counterAsset ?? null,
    t.counterQuantity ?? null,
    t.feeAsset ?? null,
    t.feeAmount ?? null,
    t.feeValue ?? null,
    t.feeKind ?? null,
    t.costBasisOverride ?? null,
    t.investedOverride ?? null,
    t.excluded ? 1 : 0,
    t.txHash ?? null,
    t.source,
    t.externalId ?? null,
    t.status,
    t.reviewReason ?? null,
    t.notes ?? null,
    t.importBatchId ?? null,
    ts,
    ts,
  ];
}

export interface TxFilter {
  from?: string;
  to?: string;
  asset?: string;
  walletId?: string;
  network?: string;
  types?: TxType[];
  /** Origines (ex. ["manual"] : les saisies) */
  sources?: string[];
  status?: TxStatus;
  /** Tokens à ne pas afficher (spam masqué) */
  excludeAssets?: string[];
  /** Wallets suivis sans appartenir à l'utilisateur : hors de la vue globale. */
  excludeWallets?: string[];
  /** Monnaie des montants (ex. « USD » : achats et ventes non comptés dans « Tu as versé ») */
  currency?: string;
  /** Recherche : hash de transaction ou token */
  search?: string;
  limit?: number;
  offset?: number;
}

export class TransactionRepository {
  constructor(private db: SqlDriver) {}

  async all(): Promise<Transaction[]> {
    const rows = await this.db.select<TxRow>(
      "SELECT * FROM transactions WHERE deleted_at IS NULL ORDER BY timestamp, id",
    );
    return rows.map(rowToTx);
  }

  async page(f: TxFilter): Promise<{ rows: Transaction[]; total: number }> {
    const where: string[] = ["t.deleted_at IS NULL"];
    const p: unknown[] = [];
    if (f.from) (where.push("t.timestamp >= ?"), p.push(f.from));
    if (f.to) (where.push("t.timestamp <= ?"), p.push(f.to));
    if (f.asset) (where.push("(t.asset_id = ? OR t.counter_asset_id = ?)"), p.push(f.asset, f.asset));
    if (f.walletId) (where.push("(t.wallet_id = ? OR t.counter_wallet_id = ?)"), p.push(f.walletId, f.walletId));
    if (f.search?.trim()) {
      const q = `%${f.search.trim().toLowerCase()}%`;
      where.push("(LOWER(COALESCE(t.tx_hash, '')) LIKE ? OR LOWER(t.asset_id) LIKE ? OR LOWER(COALESCE(t.counter_asset_id, '')) LIKE ?)");
      p.push(q, q, q);
    }
    if (f.network) (where.push("w.network = ?"), p.push(f.network));
    if (f.status) (where.push("t.status = ?"), p.push(f.status));
    if (f.currency) (where.push("t.currency = ?"), p.push(f.currency));
    if (f.types?.length) (where.push(`t.type IN (${f.types.map(() => "?").join(",")})`), p.push(...f.types));
    if (f.sources?.length) (where.push(`t.source IN (${f.sources.map(() => "?").join(",")})`), p.push(...f.sources));
    if (f.excludeWallets?.length) (where.push(`(t.wallet_id IS NULL OR t.wallet_id NOT IN (${f.excludeWallets.map(() => "?").join(",")}))`), p.push(...f.excludeWallets));
    if (f.excludeAssets?.length) (where.push(`t.asset_id NOT IN (${f.excludeAssets.map(() => "?").join(",")})`), p.push(...f.excludeAssets));
    const w = where.join(" AND ");
    const join = "FROM transactions t LEFT JOIN wallets w ON w.id = t.wallet_id";
    const [{ n }] = (await this.db.select<{ n: number }>(`SELECT COUNT(*) AS n ${join} WHERE ${w}`, p)) as [
      { n: number },
    ];
    const rows = await this.db.select<TxRow>(
      `SELECT t.* ${join} WHERE ${w} ORDER BY t.timestamp DESC, t.id DESC LIMIT ? OFFSET ?`,
      [...p, f.limit ?? 100, f.offset ?? 0],
    );
    return { rows: rows.map(rowToTx), total: n };
  }

  /**
   * Insertion par lots, idempotente : une transaction déjà connue (même
   * source + external_id, ou même id) est ignorée, jamais écrasée.
   * Renvoie le nombre de lignes réellement insérées.
   */
  async insertMany(txs: readonly Transaction[], chunk = 200): Promise<number> {
    let inserted = 0;
    const cols = TX_COLUMNS.join(", ");
    const one = `(${TX_COLUMNS.map(() => "?").join(", ")})`;
    for (let i = 0; i < txs.length; i += chunk) {
      const part = txs.slice(i, i + chunk);
      const sql = `INSERT OR IGNORE INTO transactions (${cols}) VALUES ${part.map(() => one).join(", ")}`;
      const ts = now();
      const res = await this.db.execute(sql, part.flatMap((t) => txToParams(t, ts)));
      inserted += res.rowsAffected;
    }
    return inserted;
  }

  async update(t: Transaction): Promise<void> {
    const sets = TX_COLUMNS.filter((c) => c !== "id" && c !== "created_at")
      .map((c) => `${c} = ?`)
      .join(", ");
    const params = txToParams(t);
    // retire id et created_at ; id en fin pour le WHERE
    const values = params.filter((_, i) => i !== 0 && i !== TX_COLUMNS.indexOf("created_at"));
    await this.db.execute(`UPDATE transactions SET ${sets} WHERE id = ?`, [...values, t.id]);
  }

  async softDelete(id: string): Promise<void> {
    await this.db.execute("UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE id = ?", [now(), now(), id]);
  }

  /** Supprime définitivement tout ce qui vient d'un import (pour réimporter proprement). */
  async purgeImports(): Promise<number> {
    const r = await this.db.execute("DELETE FROM transactions WHERE source LIKE 'import:%'");
    await this.db.execute("DELETE FROM import_batches");
    return r.rowsAffected;
  }

  /** Rétablit toutes les transactions d'un import annulé. */
  async restoreBatch(batchId: string): Promise<number> {
    const r = await this.db.execute("UPDATE transactions SET deleted_at = NULL, updated_at = ? WHERE import_batch_id = ? AND deleted_at IS NOT NULL", [now(), batchId]);
    return r.rowsAffected;
  }

  /**
   * Ré-import d'un fichier dont l'import avait été annulé : ses transactions
   * (supprimées logiquement, donc encore « connues ») sont réactivées.
   * Seules celles d'un import ANNULÉ le sont — jamais celles écartées par un rapprochement.
   */
  async reviveUndone(txs: readonly Transaction[], batchId: string): Promise<number> {
    let n = 0;
    for (const t of txs) {
      if (!t.externalId) continue;
      const r = await this.db.execute(
        "UPDATE transactions SET deleted_at = NULL, import_batch_id = ?, updated_at = ? WHERE source = ? AND external_id = ? AND deleted_at IS NOT NULL AND ((import_batch_id IS NULL AND source LIKE 'import:%') OR import_batch_id IN (SELECT id FROM import_batches WHERE undone_at IS NOT NULL))",
        [batchId, now(), t.source, t.externalId],
      );
      if (r.rowsAffected) {
        // valeurs du fichier relu, pas celles de l'import annulé (un lecteur corrigé doit corriger les données)
        const [row] = await this.db.select<{ id: string }>("SELECT id FROM transactions WHERE source = ? AND external_id = ? AND import_batch_id = ? AND deleted_at IS NULL", [t.source, t.externalId, batchId]);
        if (row) await this.update({ ...t, id: row.id, importBatchId: batchId });
      }
      n += r.rowsAffected;
    }
    return n;
  }

  /** Réimport d'un CSV Orbit annulé : même identifiant exact, y compris les saisies sans externalId.
   * Ne réactive pas les lignes supprimées manuellement ni écartées par un rapprochement. */
  async reviveOrbitCsvUndone(txs: readonly Transaction[], batchId: string): Promise<number> {
    let n = 0;
    const ids = new Set((await this.db.select<{ id: string }>("SELECT id FROM transactions WHERE deleted_at IS NOT NULL AND import_batch_id IN (SELECT id FROM import_batches WHERE undone_at IS NOT NULL AND mapping = ?)", [JSON.stringify({ orbitCsv: true })])).map(t => t.id));
    if (!ids.size) return 0;
    for (const t of txs) {
      if (!ids.has(t.id)) continue;
      const r = await this.db.execute(
        "UPDATE transactions SET deleted_at = NULL, import_batch_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL AND import_batch_id IN (SELECT id FROM import_batches WHERE undone_at IS NOT NULL AND mapping = '{\"orbitCsv\":true}')",
        [batchId, now(), t.id],
      );
      if (r.rowsAffected) await this.update({ ...t, importBatchId: batchId });
      n += r.rowsAffected;
    }
    return n;
  }

  /** Annule une suppression logique. */
  async restore(id: string): Promise<void> {
    await this.db.execute("UPDATE transactions SET deleted_at = NULL, updated_at = ? WHERE id = ?", [now(), id]);
  }

  /** Annule un import complet (suppression logique, réversible). */
  async softDeleteBatch(batchId: string): Promise<number> {
    const r = await this.db.execute(
      "UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE import_batch_id = ? AND deleted_at IS NULL",
      [now(), now(), batchId],
    );
    return r.rowsAffected;
  }

  /** Supprime définitivement les transactions synchronisées d'un wallet (re-téléchargeables). */
  async deleteSynced(walletId: string): Promise<number> {
    const r = await this.db.execute("DELETE FROM transactions WHERE wallet_id = ? AND source LIKE 'sync:%'", [walletId]);
    return r.rowsAffected;
  }

  async needsReviewCount(): Promise<number> {
    const r = await this.db.select<{ n: number }>(
      "SELECT COUNT(*) AS n FROM transactions WHERE status = 'NEEDS_REVIEW' AND deleted_at IS NULL",
    );
    return r[0]?.n ?? 0;
  }

  async existingExternalIds(source: string): Promise<Set<string>> {
    const r = await this.db.select<{ external_id: string }>(
      "SELECT external_id FROM transactions WHERE source = ? AND external_id IS NOT NULL",
      [source],
    );
    return new Set(r.map((x) => x.external_id));
  }
}

// ───────────────────────────── Wallets ───────────────────────────────────

interface WalletRow {
  id: string;
  name: string;
  network: string;
  address: string | null;
  is_owned: number;
  created_at: string;
  last_sync: string | null;
  sync_cursor: string | null;
}
const rowToWallet = (r: WalletRow): Wallet => ({
  id: r.id,
  // wallet dont on a effacé le nom : réseau + adresse abrégée, jamais une ligne vide à l'écran
  name: r.name?.trim() || fallbackWalletName(r.network, r.address),
  network: r.network,
  address: r.address,
  isOwned: !!r.is_owned,
  createdAt: r.created_at,
  lastSync: r.last_sync,
  syncCursor: r.sync_cursor,
});

export class WalletRepository {
  constructor(private db: SqlDriver) {}
  async all(): Promise<Wallet[]> {
    return (await this.db.select<WalletRow>("SELECT * FROM wallets WHERE archived = 0 ORDER BY created_at")).map(
      rowToWallet,
    );
  }
  /** Wallets archivés (retirés de la liste, historique conservé). */
  async archived(): Promise<Wallet[]> {
    return (await this.db.select<WalletRow>("SELECT * FROM wallets WHERE archived = 1 ORDER BY created_at")).map(rowToWallet);
  }
  async get(id: string): Promise<Wallet | null> {
    const r = await this.db.select<WalletRow>("SELECT * FROM wallets WHERE id = ?", [id]);
    return r[0] ? rowToWallet(r[0]) : null;
  }
  async insert(w: Wallet): Promise<void> {
    await this.db.execute(
      "INSERT INTO wallets (id, name, network, address, is_owned, created_at, last_sync, sync_cursor) VALUES (?,?,?,?,?,?,?,?)",
      [w.id, w.name, w.network, w.address, w.isOwned ? 1 : 0, w.createdAt, w.lastSync, w.syncCursor],
    );
  }
  async rename(id: string, name: string, isOwned: boolean): Promise<void> {
    await this.db.execute("UPDATE wallets SET name = ?, is_owned = ? WHERE id = ?", [name, isOwned ? 1 : 0, id]);
  }
  async markSynced(id: string, cursor: string | null): Promise<void> {
    await this.db.execute("UPDATE wallets SET last_sync = ?, sync_cursor = ? WHERE id = ?", [now(), cursor, id]);
  }
  /** Wallet existant pour ce réseau + adresse, y compris archivé. */
  async findByAddress(network: string, address: string): Promise<(Wallet & { archived: boolean }) | null> {
    const r = await this.db.select<WalletRow & { archived: number }>("SELECT * FROM wallets WHERE network = ? AND address = ?", [network, address]);
    return r[0] ? { ...rowToWallet(r[0]), archived: !!r[0].archived } : null;
  }
  async unarchive(id: string, name: string): Promise<void> {
    await this.db.execute("UPDATE wallets SET archived = 0, name = ? WHERE id = ?", [name, id]);
  }
  /** Archive (l'historique de transactions est conservé). */
  async archive(id: string): Promise<void> {
    await this.db.execute("UPDATE wallets SET archived = 1 WHERE id = ?", [id]);
  }
  /** Suppression définitive : le wallet, ses transactions et ses soldes. */
  async delete(id: string): Promise<void> {
    await this.db.execute("DELETE FROM wallet_balances WHERE wallet_id = ?", [id]);
    await this.db.execute("UPDATE transactions SET counter_wallet_id = NULL WHERE counter_wallet_id = ?", [id]);
    await this.db.execute("DELETE FROM transactions WHERE wallet_id = ?", [id]);
    await this.db.execute("DELETE FROM wallets WHERE id = ?", [id]);
  }
}

// ───────────────────────────── Assets ────────────────────────────────────

interface AssetRow {
  id: string;
  symbol: string;
  name: string;
  network: string | null;
  contract_address: string | null;
  coingecko_id: string | null;
  decimals: number;
}
export class AssetRepository {
  constructor(private db: SqlDriver) {}
  async all(): Promise<Asset[]> {
    return (await this.db.select<AssetRow>("SELECT * FROM assets ORDER BY symbol")).map((r) => ({
      id: r.id,
      symbol: r.symbol,
      name: r.name,
      network: r.network,
      contractAddress: r.contract_address,
      coingeckoId: r.coingecko_id,
      decimals: r.decimals,
    }));
  }
  async upsert(a: Asset): Promise<void> {
    await this.db.execute(
      `INSERT INTO assets (id, symbol, name, network, contract_address, coingecko_id, decimals) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET symbol=excluded.symbol, name=excluded.name,
         coingecko_id=COALESCE(excluded.coingecko_id, assets.coingecko_id)`,
      [a.id, a.symbol, a.name, a.network, a.contractAddress, a.coingeckoId, a.decimals],
    );
  }
  async ensure(id: string, symbol = id.toUpperCase()): Promise<void> {
    await this.db.execute("INSERT OR IGNORE INTO assets (id, symbol, name, decimals) VALUES (?,?,?,6)", [
      id,
      symbol,
      symbol,
    ]);
  }
  async denoms(network: string): Promise<Map<string, { assetId: string; exponent: number }>> {
    const rows = await this.db.select<{ denom: string; asset_id: string; exponent: number }>(
      "SELECT denom, asset_id, exponent FROM asset_denoms WHERE network = ?",
      [network],
    );
    return new Map(rows.map((r) => [r.denom, { assetId: r.asset_id, exponent: r.exponent }]));
  }
  /** Oublie les identifications mises en cache (elles seront refaites). */
  async clearDenoms(): Promise<void> {
    await this.db.execute("DELETE FROM asset_denoms");
  }
  async saveDenom(network: string, denom: string, assetId: string, exponent: number): Promise<void> {
    await this.db.execute(
      "INSERT OR REPLACE INTO asset_denoms (network, denom, asset_id, exponent) VALUES (?,?,?,?)",
      [network, denom, assetId, exponent],
    );
  }
}

// ───────────────────────────── Prices ────────────────────────────────────

export interface PriceRow {
  asset_id: string;
  timestamp: string;
  price: string;
  currency: string;
  source: string;
}
export class PriceRepository {
  constructor(private db: SqlDriver) {}
  async save(rows: PriceRow[]): Promise<void> {
    for (let i = 0; i < rows.length; i += 300) {
      const part = rows.slice(i, i + 300);
      await this.db.execute(
        `INSERT OR REPLACE INTO price_snapshots (asset_id, timestamp, price, currency, source) VALUES ${part
          .map(() => "(?,?,?,?,?)")
          .join(",")}`,
        part.flatMap((r) => [r.asset_id, r.timestamp, r.price, r.currency, r.source]),
      );
    }
  }
  async latest(assetId: string, currency: string): Promise<PriceRow | null> {
    const r = await this.db.select<PriceRow>(
      "SELECT * FROM price_snapshots WHERE asset_id = ? AND currency = ? ORDER BY timestamp DESC LIMIT 1",
      [assetId, currency],
    );
    return r[0] ?? null;
  }
  /** Prix le plus proche dans une fenêtre autour de `ts`. */
  async nearest(assetId: string, currency: string, ts: string, windowMs: number): Promise<PriceRow | null> {
    const t = Date.parse(ts);
    const from = new Date(t - windowMs).toISOString();
    const to = new Date(t + windowMs).toISOString();
    const rows = await this.db.select<PriceRow>(
      "SELECT * FROM price_snapshots WHERE asset_id = ? AND currency = ? AND timestamp BETWEEN ? AND ?",
      [assetId, currency, from, to],
    );
    let best: PriceRow | null = null;
    let bestD = Infinity;
    for (const r of rows) {
      const d = Math.abs(Date.parse(r.timestamp) - t);
      if (d < bestD) (best = r), (bestD = d);
    }
    return best;
  }
  async series(currency: string, from: string, asset?: string): Promise<PriceRow[]> {
    if (asset) return this.db.select<PriceRow>("SELECT * FROM price_snapshots WHERE currency = ? AND asset_id = ? AND timestamp >= ? ORDER BY timestamp", [currency, asset, from]);
    return this.db.select<PriceRow>(
      "SELECT * FROM price_snapshots WHERE currency = ? AND timestamp >= ? ORDER BY asset_id, timestamp",
      [currency, from],
    );
  }
}

// ───────────────────────────── Snapshots & settings ──────────────────────

export interface PortfolioSnapshotRow {
  timestamp: string;
  currency: string;
  total_value: string;
  invested_capital: string;
  realized_pnl: string;
  unrealized_pnl: string;
  staking_value: string;
  complete: number;
}
export class SnapshotRepository {
  constructor(private db: SqlDriver) {}
  async save(s: PortfolioSnapshotRow): Promise<void> {
    await this.db.execute(
      `INSERT OR REPLACE INTO portfolio_snapshots VALUES (?,?,?,?,?,?,?,?)`,
      [s.timestamp, s.currency, s.total_value, s.invested_capital, s.realized_pnl, s.unrealized_pnl, s.staking_value, s.complete],
    );
  }
  async range(currency: string, from: string): Promise<PortfolioSnapshotRow[]> {
    return this.db.select<PortfolioSnapshotRow>(
      "SELECT * FROM portfolio_snapshots WHERE currency = ? AND timestamp >= ? ORDER BY timestamp",
      [currency, from],
    );
  }
}

export type Settings = {
  currency: FiatCurrency;
  theme: "dark" | "light" | "custom";
  price_provider: string;
  auto_sync_minutes: string;
  cost_basis_method: "AVERAGE_COST" | "FIFO" | "LIFO";
  coingecko_api_key?: string;
  [k: string]: string | undefined;
};

export class SettingsRepository {
  constructor(private db: SqlDriver) {}
  async all(): Promise<Settings> {
    const rows = await this.db.select<{ key: string; value: string }>("SELECT key, value FROM settings");
    return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Settings;
  }
  async set(key: string, value: string): Promise<void> {
    await this.db.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", [key, value]);
  }
}

export class ImportBatchRepository {
  constructor(private db: SqlDriver) {}
  async create(id: string, fileName: string, rowCount: number, mapping: unknown = {}): Promise<void> {
    await this.db.execute("INSERT INTO import_batches (id, file_name, imported_at, row_count, mapping) VALUES (?,?,?,?,?)", [
      id,
      fileName,
      now(),
      rowCount,
      JSON.stringify(mapping),
    ]);
  }
  async all() {
    return this.db.select<{ id: string; file_name: string; imported_at: string; row_count: number; undone_at: string | null }>(
      "SELECT id, file_name, imported_at, row_count, undone_at FROM import_batches ORDER BY imported_at DESC",
    );
  }
  async markUndone(id: string, undone: boolean): Promise<void> {
    await this.db.execute("UPDATE import_batches SET undone_at = ? WHERE id = ?", [undone ? now() : null, id]);
  }
  /** Retire l'import de la liste (ses transactions ont été annulées avant). */
  async delete(id: string): Promise<void> {
    // les transactions (déjà annulées) sont détachées : un réimport les rattachera au nouveau lot
    await this.db.execute("UPDATE transactions SET import_batch_id = NULL WHERE import_batch_id = ?", [id]);
    await this.db.execute("DELETE FROM import_batches WHERE id = ?", [id]);
  }
}

export interface BalanceRow {
  wallet_id: string;
  asset_id: string;
  liquid: string;
  staked: string;
  unbonding: string;
  pending_rewards: string;
  updated_at: string;
  /** JSON : [{ denom, liquid, staked, unbonding }] — dénominations qui composent la ligne */
  detail?: string | null;
}
export class BalanceRepository {
  constructor(private db: SqlDriver) {}
  async replaceForWallet(walletId: string, rows: Omit<BalanceRow, "wallet_id" | "updated_at">[]): Promise<void> {
    await this.db.execute("DELETE FROM wallet_balances WHERE wallet_id = ?", [walletId]);
    const ts = now();
    for (const r of rows) {
      await this.db.execute(
        "INSERT INTO wallet_balances (wallet_id, asset_id, liquid, staked, unbonding, pending_rewards, updated_at, detail) VALUES (?,?,?,?,?,?,?,?)",
        [walletId, r.asset_id, r.liquid, r.staked, r.unbonding, r.pending_rewards, ts, r.detail ?? null],
      );
    }
  }
  async all(): Promise<BalanceRow[]> {
    return this.db.select<BalanceRow>("SELECT * FROM wallet_balances");
  }
}

export interface Repositories {
  transactions: TransactionRepository;
  wallets: WalletRepository;
  assets: AssetRepository;
  prices: PriceRepository;
  snapshots: SnapshotRepository;
  settings: SettingsRepository;
  imports: ImportBatchRepository;
  balances: BalanceRepository;
}

export function createRepositories(db: SqlDriver): Repositories {
  return {
    transactions: new TransactionRepository(db),
    wallets: new WalletRepository(db),
    assets: new AssetRepository(db),
    prices: new PriceRepository(db),
    snapshots: new SnapshotRepository(db),
    settings: new SettingsRepository(db),
    imports: new ImportBatchRepository(db),
    balances: new BalanceRepository(db),
  };
}
