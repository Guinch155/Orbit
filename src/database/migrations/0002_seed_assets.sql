-- Actifs connus. Les autres sont créés automatiquement à la découverte
-- (sync) ou à l'import, avec coingecko_id à compléter si besoin.
INSERT OR IGNORE INTO assets(id, symbol, name, network, coingecko_id, decimals) VALUES
  ('atom',   'ATOM',   'Cosmos Hub',         'cosmoshub', 'cosmos',             6),
  ('osmo',   'OSMO',   'Osmosis',            'osmosis',   'osmosis',            6),
  ('ntrn',   'NTRN',   'Neutron',            'neutron',   'neutron-3',          6),
  ('strd',   'STRD',   'Stride',             'stride',    'stride',             6),
  ('statom', 'stATOM', 'Stride Staked ATOM', 'stride',    'stride-staked-atom', 6),
  ('tia',    'TIA',    'Celestia',           'celestia',  'celestia',           6),
  ('usdc',   'USDC',   'USD Coin',           NULL,        'usd-coin',           6),
  ('btc',    'BTC',    'Bitcoin',            'bitcoin',   'bitcoin',            8),
  ('eth',    'ETH',    'Ether',              'ethereum',  'ethereum',          18);

INSERT OR IGNORE INTO asset_denoms(network, denom, asset_id, exponent) VALUES
  ('cosmoshub', 'uatom',   'atom',   6),
  ('osmosis',   'uosmo',   'osmo',   6),
  ('neutron',   'untrn',   'ntrn',   6),
  ('stride',    'ustrd',   'strd',   6),
  ('stride',    'stuatom', 'statom', 6),
  ('celestia',  'utia',    'tia',    6),
  ('noble',     'uusdc',   'usdc',   6);
