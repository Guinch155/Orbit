-- Token de frais de la blockchain Theta
INSERT OR IGNORE INTO assets(id, symbol, name, network, coingecko_id, decimals) VALUES
  ('tfuel', 'TFUEL', 'Theta Fuel', 'theta', 'theta-fuel', 18);
UPDATE assets SET coingecko_id = 'theta-fuel' WHERE id = 'tfuel' AND coingecko_id IS NULL;
