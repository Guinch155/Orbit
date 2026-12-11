-- PortfolioX — schéma initial
-- Les montants sont stockés en TEXT (décimal exact), jamais en REAL.
-- Les dates sont en ISO 8601 UTC (TEXT), triables lexicographiquement.

CREATE TABLE IF NOT EXISTS wallets (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  network      TEXT NOT NULL,           -- cosmoshub | osmosis | ethereum | bitcoin | manual …
  address      TEXT,                    -- adresse publique uniquement
  is_owned     INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  last_sync    TEXT,
  sync_cursor  TEXT,                    -- curseur de synchronisation incrémentale (hauteur de bloc…)
  archived     INTEGER NOT NULL DEFAULT 0,
  UNIQUE (network, address)
);

CREATE TABLE IF NOT EXISTS assets (
  id               TEXT PRIMARY KEY,    -- id canonique : "atom", "btc"…
  symbol           TEXT NOT NULL,
  name             TEXT NOT NULL,
  network          TEXT,
  contract_address TEXT,
  coingecko_id     TEXT,
  decimals         INTEGER NOT NULL DEFAULT 6
);

-- Correspondance dénomination on-chain → actif canonique
-- (ex. osmosis + ibc/27394FB… → atom)
CREATE TABLE IF NOT EXISTS asset_denoms (
  network   TEXT NOT NULL,
  denom     TEXT NOT NULL,
  asset_id  TEXT NOT NULL REFERENCES assets(id),
  exponent  INTEGER NOT NULL DEFAULT 6,
  PRIMARY KEY (network, denom)
);

CREATE TABLE IF NOT EXISTS import_batches (
  id          TEXT PRIMARY KEY,
  file_name   TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  row_count   INTEGER NOT NULL,
  mapping     TEXT                       -- JSON du mapping de colonnes utilisé
);

CREATE TABLE IF NOT EXISTS transactions (
  id                   TEXT PRIMARY KEY,
  wallet_id            TEXT REFERENCES wallets(id),
  counter_wallet_id    TEXT REFERENCES wallets(id),
  timestamp            TEXT NOT NULL,
  type                 TEXT NOT NULL CHECK (type IN (
                         'BUY','SELL','SWAP','TRANSFER_IN','TRANSFER_OUT','INTERNAL_TRANSFER',
                         'STAKING_REWARD','AIRDROP','FEE','DEPOSIT','WITHDRAWAL',
                         'DELEGATE','UNDELEGATE','REDELEGATE','OTHER')),
  asset_id             TEXT NOT NULL,
  quantity             TEXT NOT NULL,
  price_at_transaction TEXT,
  fiat_value           TEXT,             -- valeur au moment de la transaction (= à réception pour rewards)
  currency             TEXT NOT NULL DEFAULT 'EUR',
  counter_asset_id     TEXT,
  counter_quantity     TEXT,
  fee_asset_id         TEXT,
  fee_amount           TEXT,
  fee_value            TEXT,
  fee_kind             TEXT,
  cost_basis_override  TEXT,
  tx_hash              TEXT,
  source               TEXT NOT NULL,     -- manual | import:<batch> | sync:<network>
  external_id          TEXT,             -- clé d'idempotence de la source
  status               TEXT NOT NULL DEFAULT 'OK' CHECK (status IN ('OK','NEEDS_REVIEW')),
  review_reason        TEXT,
  notes                TEXT,
  import_batch_id      TEXT REFERENCES import_batches(id),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  deleted_at           TEXT              -- suppression logique : rien n'est détruit
);

-- Une même transaction source ne peut être insérée deux fois (sync idempotente).
CREATE UNIQUE INDEX IF NOT EXISTS ux_tx_source_external ON transactions(source, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_tx_timestamp ON transactions(timestamp);
CREATE INDEX IF NOT EXISTS ix_tx_asset_ts  ON transactions(asset_id, timestamp);
CREATE INDEX IF NOT EXISTS ix_tx_wallet_ts ON transactions(wallet_id, timestamp);
CREATE INDEX IF NOT EXISTS ix_tx_type      ON transactions(type);
CREATE INDEX IF NOT EXISTS ix_tx_hash      ON transactions(tx_hash);
CREATE INDEX IF NOT EXISTS ix_tx_status    ON transactions(status) WHERE status <> 'OK';

CREATE TABLE IF NOT EXISTS price_snapshots (
  asset_id  TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  price     TEXT NOT NULL,
  currency  TEXT NOT NULL,
  source    TEXT NOT NULL,
  PRIMARY KEY (asset_id, currency, timestamp, source)
);
CREATE INDEX IF NOT EXISTS ix_price_lookup ON price_snapshots(asset_id, currency, timestamp);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  timestamp        TEXT NOT NULL,
  currency         TEXT NOT NULL,
  total_value      TEXT NOT NULL,
  invested_capital TEXT NOT NULL,
  realized_pnl     TEXT NOT NULL,
  unrealized_pnl   TEXT NOT NULL,
  staking_value    TEXT NOT NULL,
  complete         INTEGER NOT NULL,
  PRIMARY KEY (timestamp, currency)
);

-- Soldes observés on-chain (liquide / staké / unbonding / rewards non réclamés),
-- utilisés pour réconcilier l'historique reconstruit avec la réalité.
CREATE TABLE IF NOT EXISTS wallet_balances (
  wallet_id       TEXT NOT NULL REFERENCES wallets(id),
  asset_id        TEXT NOT NULL,
  liquid          TEXT NOT NULL DEFAULT '0',
  staked          TEXT NOT NULL DEFAULT '0',
  unbonding       TEXT NOT NULL DEFAULT '0',
  pending_rewards TEXT NOT NULL DEFAULT '0',
  updated_at      TEXT NOT NULL,
  PRIMARY KEY (wallet_id, asset_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings(key, value) VALUES
  ('currency', 'EUR'),
  ('theme', 'dark'),
  ('price_provider', 'coingecko'),
  ('auto_sync_minutes', '30'),
  ('cost_basis_method', 'AVERAGE_COST');
