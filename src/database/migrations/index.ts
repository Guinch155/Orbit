/** Ordre des migrations (miroir de src-tauri/src/lib.rs). */
export const MIGRATIONS = [
  { version: 1, file: "0001_init.sql", description: "schema initial" },
  { version: 2, file: "0002_seed_assets.sql", description: "actifs connus" },
  { version: 3, file: "0003_more_assets.sql", description: "actifs supplementaires" },
  { version: 4, file: "0004_invested_override.sql", description: "capital verse" },
  { version: 5, file: "0005_keplr_chains.sql", description: "chaines keplr" },
  { version: 6, file: "0006_balance_detail.sql", description: "detail des soldes" },
  { version: 7, file: "0007_keplr_registry.sql", description: "chaines keplr" },
  { version: 8, file: "0008_fill_price_ids.sql", description: "identifiants de prix" },
  { version: 9, file: "0009_excluded.sql", description: "transactions hors calcul" },
  { version: 10, file: "0010_import_undo.sql", description: "annulation des imports" },
  { version: 11, file: "0011_tfuel.sql", description: "token TFUEL (Theta)" },
  { version: 12, file: "0012_price_ids.sql", description: "prix ATONE et SAGA" },
  { version: 13, file: "0013_manual_sync.sql", description: "synchro manuelle par défaut" },
] as const;
