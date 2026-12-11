-- Actifs supplémentaires (identifiants CoinGecko vérifiables dans Réglages)
INSERT OR IGNORE INTO assets(id, symbol, name, network, coingecko_id, decimals) VALUES
  ('steth', 'stETH', 'Lido Staked Ether', 'ethereum', 'staked-ether',  18),
  ('link',  'LINK',  'Chainlink',          'ethereum', 'chainlink',     18),
  ('theta', 'THETA', 'Theta Network',      NULL,       'theta-token',   18),
  ('akt',   'AKT',   'Akash',              'akash',    'akash-network',  6),
  ('dydx',  'DYDX',  'dYdX',               'dydx',     'dydx-chain',    18),
  ('atone', 'ATONE', 'AtomOne',            'atomone',  NULL,             6),
  ('elys',  'ELYS',  'Elys Network',       'elys',     NULL,             6);
