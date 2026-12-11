-- Synchro manuelle par défaut (une synchro automatique à l'ouverture seulement)
UPDATE settings SET value = '0' WHERE key = 'auto_sync_minutes' AND value = '30';
