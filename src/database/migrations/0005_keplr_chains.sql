-- Chaînes supplémentaires utilisées depuis Keplr
INSERT OR IGNORE INTO assets(id, symbol, name, network, coingecko_id, decimals) VALUES
  ('dym', 'DYM', 'Dymension', 'dymension', 'dymension', 18);
INSERT OR IGNORE INTO asset_denoms(network, denom, asset_id, exponent) VALUES
  ('akash',     'uakt',   'akt',   6),
  ('dydx',      'adydx',  'dydx', 18),
  ('atomone',   'uatone', 'atone', 6),
  ('elys',      'uelys',  'elys',  6),
  ('dymension', 'adym',   'dym',  18);
