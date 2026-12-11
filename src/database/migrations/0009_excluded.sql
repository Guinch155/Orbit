-- Transactions conservées pour l'historique mais hors calcul (antérieures à un solde d'ouverture)
ALTER TABLE transactions ADD COLUMN excluded INTEGER NOT NULL DEFAULT 0;
