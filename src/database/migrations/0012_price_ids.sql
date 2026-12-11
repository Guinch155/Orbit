-- Identifiants de prix manquants (AtomOne, Saga)
UPDATE assets SET coingecko_id = 'atomone' WHERE id = 'atone' AND coingecko_id IS NULL;
UPDATE assets SET coingecko_id = 'saga-2' WHERE id = 'saga' AND coingecko_id IS NULL;
