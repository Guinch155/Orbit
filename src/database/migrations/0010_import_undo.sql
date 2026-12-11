-- Import annulé (réversible)
ALTER TABLE import_batches ADD COLUMN undone_at TEXT;
