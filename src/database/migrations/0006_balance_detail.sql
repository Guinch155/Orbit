-- Détail des dénominations on-chain qui composent un solde (vérification)
ALTER TABLE wallet_balances ADD COLUMN detail TEXT;
