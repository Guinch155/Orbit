# Architecture

```
UI (React)                         src/ui
   ↓
Services applicatifs               src/services   sync · import · portefeuille · démo
   ↓
Moteur financier (pur)             src/core       ledger · cost basis · valorisation · performance
   ↓
Repositories                       src/database   SQLite (Tauri) · mémoire (démo, tests)
   ↓
SQLite                             migrations SQL partagées entre Rust et les tests

Connecteurs blockchain             src/blockchain cosmos · bitcoin · evm
Price Engine                       src/prices     CoinGecko · manuel · cache · rate limiting
```

## Choix de stack

- **Tauri 2 plutôt qu'Electron.** Installeur d'une dizaine de Mo au lieu de plus de 100, webview système, et Tauri 2 cible aussi Android et iOS : la même UI et le même moteur serviront pour la version mobile.
- **Logique en TypeScript, pas en Rust.** Le moteur doit tourner identiquement sur toutes les plateformes. Rust ne fournit que SQLite et le client HTTP natif, qui évite les blocages CORS des nœuds publics.
- **SQLite via `tauri-plugin-sql`.** Les migrations sont des fichiers `.sql` inclus par Rust (`include_str!`) **et** exécutés par les tests Node (`node:sqlite`). Le schéma testé est exactement le schéma livré.
- **Pas d'ORM.** Il y a peu de requêtes, toutes paramétrées, avec des montants en TEXT exact. Un ORM n'apporterait rien ici.
- **CSS maison et graphiques SVG maison.** Aucune dépendance UI lourde ; thème piloté par des tokens CSS (sombre et clair).

## Flux de synchronisation

1. `CosmosConnector.fetchTxs` lit les pages de transactions, de la plus récente à la plus ancienne, et s'arrête à la dernière hauteur connue (synchro incrémentale).
2. `parseCosmosTx` part du **delta réel** du solde (événements `coin_spent` / `coin_received`) et l'explique : rewards, frais, délégations, puis transferts, IBC ou swaps. Le résiduel inexpliqué devient « à vérifier ».
3. `PriceEngine.valueTransactions` valorise les rewards et swaps au prix historique, avec des requêtes regroupées (une par actif et par tranche de 90 jours).
4. Insertion idempotente : un couple (source, external_id) unique empêche tout doublon.
5. Soldes on-chain enregistrés, puis **réconciliation** avec l'historique reconstruit (écarts affichés dans Wallets).

Les transferts entre tes propres wallets sont reconnus par **adresse exacte**. `cosmos1…` et `osmo1…` d'une même clé sont deux wallets distincts : un IBC entre eux est un transfert interne. La jambe réceptrice n'est pas dupliquée.

## Performance

`npm run bench` : 100 000 transactions, 120 actifs, 10 wallets, recalcul complet en environ 0,5 s. Le résultat est mis en cache et recalculé seulement après une écriture. Si besoin plus tard : déplacer `computePortfolio` dans un Web Worker (le moteur est pur, aucun changement de code métier).

Index SQLite : date, actif + date, wallet + date, type, hash, statut.

## Vers Android

`npm run tauri android init` puis `npm run tauri android dev`. Le moteur, les services, les connecteurs et l'UI (déjà responsive) sont réutilisés tels quels. Seuls les points d'entrée (`src-tauri/src/lib.rs`, déjà annoté `mobile_entry_point`) et les permissions mobiles sont à compléter.
