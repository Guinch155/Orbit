-- Capital réellement versé pour un solde d'ouverture (peut différer de son coût)
ALTER TABLE transactions ADD COLUMN invested_override TEXT;
