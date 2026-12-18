# Orbit — notes pour reprendre le projet

Suivi de portefeuille crypto personnel (Tauri 2 + React 19 + TypeScript strict). Lecture seule par adresses publiques : aucune clé privée, aucune seed. Interface et documents en français. Anglais (US) en option : `tr("texte français", …)` (src/ui/i18n.ts) et dictionnaire `src/ui/i18n-en.ts` (clé = texte français ; absente → français) ; réglage `lang` = auto | fr | en ; messages composés par les services traduits par morceaux (`FRAGMENTS`). Tout nouveau texte affiché passe par `tr` ; tests e2e en `locale: "fr-FR"`, `tests/e2e/lang.mjs` pour la langue.

## Commandes
- Tests : `tsx --test tests/*.test.ts` (réseau simulé ; > 5 min en un bloc : lancer en deux moitiés).
- Typecheck : `tsc --noEmit -p tsconfig.json` et `tsc --noEmit -p tsconfig.core.json`.
- Build HTML autonome : `node scripts/build-single.mjs` → `dist-single/Orbit.html`.
- Parcours navigateur : `node tests/e2e/<nom>.mjs` après le build (home, guide, dupui, miss, nft, nfthub, nftui, tokencharts, version, charts, backupzip, liens, mobile, visualdiff…) ; `Orbit-app-sim.html` : `SIM_APP=1 node scripts/build-single.mjs`.
- Application Windows / Android : workflows GitHub (`.github/workflows/`), voir `GUIDE-INSTALLATION.md`.

- Version : `package.json` (et `src-tauri/tauri.conf.json`) → `VITE_ORBIT_VERSION`, affichée « V1.0 du <date de build> » (`versionLabel`, `versionNumber`, backup-guard.tsx). **À chaque livraison** : +0.1 (1.0.0 → 1.1.0) pour une nouveauté, +0.0.1 pour une correction, et titre du CHANGELOG « V1.x — … ».

## Confidentialité (règle de l'utilisateur)
- AUCUNE adresse de wallet, hash de transaction, montant réel, date/heure exacte d'une vraie opération ni capture d'écran de ses données dans le dépôt (code, commentaires, tests, docs, CHANGELOG, messages de commit) : exemples INVENTÉS partout (« ex. », jamais « cas réel : 97,6 ATOM »).
- Exception voulue : adresses PUBLIQUES du wallet de tips (`src/ui/tip.tsx`, wallet dédié, sans lien avec ses wallets) et son Telegram @Guinch_Roze (support).
- Tests sur ses vraies données (fichiers de /mnt/user-data, montants réels) : uniquement dans `tests/local/` (ignoré par git), lancés à la main : `tsx --test tests/local/*.test.ts`, `node tests/local/e2e/<nom>.mjs`.
- Avant chaque push : `python3 /tmp/claude-0/fullscan.py` si disponible (adresses, fragments, hash, heures réelles), sinon vérifier à la main.
- Diagnostics sur GitHub : l'adresse est passée encodée, le journal masque adresses et hash, et chaque exécution de diagnostic est SUPPRIMÉE dès la lecture (workflow « Nettoyage de l'historique »).
- Dépôt passé en public pour un build : modifications → builds → journaux supprimés → l'utilisateur remet en privé.

## Architecture
- `src/core/` : **domaine pur** (ni UI ni réseau). Décimal exact `Dec` (BigInt, 18 décimales) ; moteur de coût (`portfolio-engine`), fiscalité (`tax/france.ts`, taux datés dans `ratesFor`), dates à l'heure de Paris (`dates.ts`), PRU (`cost.ts`), origines du coût, revenus de staking, rewards estimés, données de la courbe, décomposition du résultat.
- `src/blockchain/`, `src/prices/`, `src/database/` : données (nœuds, prix, SQLite / IndexedDB).
- `src/services/app.ts` : orchestration (lit les données, appelle le domaine). `src/services/errors.ts` : erreurs non bloquantes consignées (jamais avalées).
- `src/ui/` : interface. Aucun calcul financier dans les composants.

## Décisions (détail : docs/refonte/PLAN.md)
- PRU : **une seule méthode** — coût moyen pondéré, frais inclus (y compris payés en BNB), report du coût dans les échanges. Règle « payé avec mes rewards » par token.
- Rien d'inventé en silence : coût d'acquisition manquant marqué `[coût manquant]` et exclu du PRU ; restes inexpliqués affichés « écart non expliqué » ; rewards introuvables « estimés » et étiquetés.
- Un solde on-chain n'est expliqué que par un départ prouvé (retrait réel, import sans wallet), jamais par un reste calculé sur un exchange.
- Barrière de lecture : `dashboard()` et `transactions()` attendent la fin d'un rebuild des rapprochements. Les calculs internes utilisent `allTransactions()`.
- Toute modification d'un résultat : mettre à jour `tests/fixtures/reference.snapshot.json` ET consigner avant → après dans `docs/refonte/VERIFICATION_CALCULS.md`.
- Comptes d'exchange : wallet sans adresse + réglage `exchange_active:<id>` = "1" → avoirs (calculés d'après les mouvements) comptés dans la valeur ; `exchange_declared:<id>` = soldes relevés pour contrôle. Aucun changement de schéma.
- Enregistrement navigateur : 150 ms après une action, 3 s pendant une rafale (> 20 écritures enchaînées), au moins toutes les 30 s ; et dès que l'application passe en arrière-plan.
- Envois vers un compte d'exchange : règle « 00 » de `reconcileTransfersInner` ; `cex_tx:<txId>` (association explicite) et `cex_deposit:<compteId>` (adresses de dépôt, JSON) ; destination lue par `destinationOf` dans « Vers <adresse> ».
- Réseaux sans lecture automatique : `COMPUTED_NETWORKS` (blockchain/index.ts, aujourd'hui `bittensor`) ; `isComputedAccount(w)` = exchange ou réseau sans lecture ; jamais synchronisés, actifs dès leur création.
- Saisie manuelle doublée par un import : règle « 000 » de `reconcileTransfersInner` (même compte, type, token ; ±0,5 % ; ±36 h).
- Notifications : `useAlerts()` (alerts.tsx) ; affichées uniquement dans `NotificationBell` (barre latérale) ; fermeture définitive `alert_dismissed:<id>` (l'id encode le contenu).
- Vaults : `vault_meta:<part>` (contrat, token déposé, valeur d'une part) ; `vaultPerformance` ; `declareVaultDeposits` ; réglage `reward_funded` (liste de tokens « payés avec mes rewards », lu par `engineOpts` → `PortfolioLedger.rewardFunded`).
- Nom d'un vault : `vault_name:<part>` (choix de l'utilisateur) sinon `vaultLabel` (« Hydro · <token> », jamais un libellé de contrat contradictoire) ; catalogue `HYDRO_VAULTS`. Piège de test : un wallet à `lastSync: null` ne garde pas de transactions `sync:*`, et un wallet synchronisé sans solde voit ses tokens sortir : fournir soldes et `lastSync` cohérents.
- Relecture complète (`resync_needed:<wallet>`, `resyncFromScratch`) : téléchargement d'abord, suppression ensuite ; `keepPruned` garde les transactions antérieures à la période encore couverte (`SyncResult.oldestSeen`). Jamais de suppression si `historyError`.
- NFT : `blockchain/nft.ts` (Stargaze, migré sur le Cosmos Hub en 2026 : `readStargazeNfts(…, { chain: "cosmoshub" })` sur l'adresse cosmos1…, liens à nom court via `resolveStargazeSlug` ; découverte automatique par `censusCw721` (codes → contrats CW721, `num_tokens`), mémorisée dans `nft_census:<réseau>` 24 h, sur chaque chaîne Cosmos des wallets et de même clé (`noWasm` : chaîne sans CosmWasm, 7 jours ; adresse déduite jamais utilisée : ignorée) ; Stargaze : historique → collections, détention par requête CW721 `tokens` ; EVM : Blockscout `/nft/collections`) ; `nftCollection()` mémorisé dans `nft_cache` 6 h (enregistré en cours de lecture avec `at: 0`), `status` par chaîne, `nftFollow` ; affichage : `nft_prefs` (`NftPrefs`) ; affichage seul, jamais dans la valeur ni le résultat.
- Application Tauri : même stockage que la version HTML (`openBrowserRepositories`, IndexedDB de la WebView) + `@tauri-apps/plugin-http` ; `IN_APP` (save-file.ts) : sauvegarde = fichier de données seul (plugin-dialog + plugin-fs) ; `dragDropEnabled: false` pour le glisser-déposer HTML. Plus de SQLite dans l.app (plugin retiré).
- Sauvegarde (version navigateur) : `saveBackup(app)` = vrai dossier (showDirectoryPicker ; sinon 2 téléchargements ; « zip » via `ui/zip.ts`) logiciel `Orbit-logiciel-<versionSlug>.html` + données `Orbit-donnees-<date>.json` ; version = `VITE_ORBIT_VERSION` + `VITE_ORBIT_BUILD` (AAAA-MM-JJTHH:MM, Paris), slug `v1.0_AAAA-MM-JJ_HHhMM` ; `readBackupFile` lit zip/json/html ; `droppedBackup` choisit le fichier de données parmi un dépôt (dossier ou plusieurs fichiers) ; dans les tests, « Sauvegarder » ouvre un sélecteur de dossier non automatisable (simuler `window.showDirectoryPicker` ou utiliser le .zip) ; `embeddedData` détecte les données embarquées.
- Guide strict : `GUIDE_ALLOWED` (pages par étape) et `guideCheck` (tâche par étape, `guide_later:<clé>`) dans pages/Guide.tsx ; verrou de navigation dans App.tsx quand `onboarding_active`.
- Aave : `core/aave.ts` (`aaveToken` d'après le symbole, `aaveOfAsset`) ; dépôts = intérêts dans `balanceAdjustments` ; jetons de dette retirés dans `activeTransactions`, `aaveBorrowed` (coût = valeur, hors versé) ; dette déduite dans `dashboard()` (`global.debt`, `global.debts`).
- Synchro : JAMAIS automatique (choix de l'utilisateur) ; `SyncProgress.origin` ; relectures d'archive proposées (`pendingRereads`, `runScheduledRereads`). Sauvegarde : jamais automatique ; question à la fermeture (`startAutoBackup` → `onCloseRequested`, `saveNow`). Bienvenue : `welcome_seen`.
- Gestes téléphone : `swipe-drawer.ts` (menu), `pull-refresh.ts` (synchro), Modal (tirer vers le bas). Test : `tests/e2e/swipe.mjs`.
- Verrouillage (application Android seulement, `lockSupported()`) : `ui/lock-core.ts` (réglage `orbit_lock` en localStorage = délai + à l'ouverture, hors sauvegardes ; activité en sessionStorage ; `deviceAuth` = `plugin:biometric|authenticate` avec `allowDeviceCredential` → code, schéma ou empreinte du téléphone) et `ui/app-lock.tsx` (`AppLock` monté dans main.tsx, `#root` inert + classe `orbit-locked`, `LockSettings`, `lockNow`). Rust : tauri-plugin-biometric (cible mobile) + capabilities/mobile.json. `lock_wanted` (réglage sauvegardé) → proposer après restauration. Test : `tests/e2e/lock.mjs` (`__ORBIT_LOCK_SIM`).
- Nouvelle version : `ui/update-check.ts` (API GitHub releases/latest avec en-tête User-Agent, secours par la redirection de /releases/latest ; 3 s après l'ouverture, au retour, en fin de synchro, toutes les 30 min, au plus toutes les 5 min, 1 min après un échec ; dans l'app, annoncée seulement si le fichier de l'appareil est publié ; `orbit_update` en localStorage ; dépôt privé = rien de signalé) et `ui/update-ui.tsx` (cloche `update:<version>`, `UpdateStatus` dans Réglages, réglage `update_check`). Test : `tests/e2e/update.mjs`.
- Écart d'un compte d'exchange : `app.exchangeMovements(compte, token)` rejoue le moteur avec `PortfolioLedger.walletTrace` (observation pure de `moveWallet`) → lignes, origine (import / linked / manual / orbit), total, doublons probables ; UI `GapExplainer` (Wallets). Notification `exchange-gap:<compte>:<SYM=écart>`. Test : `tests/e2e/gapexplain.mjs`.
- Contrôle après import (`import-check.ts`) : doublons avec un autre import ou une saisie (même token, ±0,5 %, ±36 h). Fichier sans crypto (virements en euros) : `fiatOnlyFile` (Import.tsx) l'explique.
- Mode discret : tout montant passe par `money` / `qty` / `formatUnit` (ou teste `isPrivate()`). Test : `tests/e2e/privscan.mjs` (toutes les pages, démo).
- Dictionnaire anglais : clés SANS espace en bord (`tr` cherche le texte rogné) — test `tests/i18n-keys.test.ts`.
- Fiscalité : `taxReport` mémorisé (`taxCache`, clé version|année|mode, 60 s), sauf simulation.
- Synchro Cosmos ordinaire : `RECENT_BUDGET_MS` (75 s) pour les nouveautés ; au-delà, `addGap` et `budgetCut` (suite lue à la synchro suivante via `deep_gaps:<wallet>`). Première lecture : sans limite. Wallets marqués « tip » jamais « dormants » (ne pas le citer dans le CHANGELOG ni les notes de version).
- Écran tactile : effets `:hover` des boutons et du menu sous `@media (hover: hover)` (sinon l'état reste collé après un appui).
- dYdX : indexer en échec = `partialError` (n'empêche pas le curseur) ; `blockSeconds` par chaîne (`recentBlocks`).
