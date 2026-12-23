# Orbit — notes pour reprendre le projet

## Travail partagé avec Codex

Codex intervient sur la branche séparée `codex/orbit-fiabilite` depuis la V1.34.2 de Claude (`272c966`). Avant de reprendre, lire [le relais technique](docs/REPRISE-CODEX.md) et vérifier la branche active. Préserver les travaux des deux côtés. Aucun effacement de branche ni publication de version sans validation du propriétaire.

Suivi de portefeuille crypto personnel (Tauri 2 + React 19 + TypeScript strict). Lecture seule par adresses publiques : aucune clé privée, aucune seed. Interface et documents en français. Anglais (US) en option : `tr("texte français", …)` (src/ui/i18n.ts) et dictionnaire `src/ui/i18n-en.ts` (clé = texte français ; absente → français) ; réglage `lang` = auto | fr | en ; messages composés par les services traduits par morceaux (`FRAGMENTS`). Tout nouveau texte affiché passe par `tr` ; tests e2e en `locale: "fr-FR"`, `tests/e2e/lang.mjs` pour la langue.

## Équipe
Claude (leader) et Codex travaillent ensemble : lire et mettre à jour `docs/EQUIPE.md` à chaque session (sujets réservés, relecture croisée, `main` intégré par Claude seulement).

## Les trois priorités d’Orbit

1. **Calculs fiables** — relier chaque résultat à ses opérations, expliquer les écarts et signaler les données manquantes.
2. **Interface fluide et optimisée** — contrôler le défilement, la navigation et la saisie pendant la synchronisation, en particulier sur Android.
3. **Suivi de tous les types de transactions multi-hop** — retrouver le chemin complet entre départ et arrivée, même si plusieurs échanges, portefeuilles, plateformes ou réseaux interviennent. Vérifier les frais et le coût transmis sans double compte. Signaler une étape manquante ou ambiguë.

Ces principes guident chaque modification. Les sujets déjà traités dans la version de référence restent acquis sauf régression démontrée.

## Livraisons

Builds et publications : uniquement par Claude, depuis `main`, au « go » du propriétaire (voir docs/EQUIPE.md). Notes de version en français : nouveautés, corrections, limites connues. Ordre : Android, Windows, Linux, macOS.


## À vérifier chaque fin d'année (demande du propriétaire)

**Sociétés des plateformes pour le formulaire 3916-bis**, mi-décembre, avant les déclarations du printemps (dernière vérification : 23/12/2026) :
1. Liste officielle du cadre 4.2 : dernier formulaire n° 3916-3916 bis sur impots.gouv.fr (codes et noms).
2. Chaque plateforme de `src/core/tax/platforms.ts` : société qui sert les résidents français, adresse, pays (conditions générales ou mentions légales d'abord, registre ESMA ensuite ; jamais un simple blog). Nouvelles plateformes ; adresses manquantes (Bitget, Nexo, BitMEX).
3. Société changée : l'ancienne va dans `before` avec sa date de fin. Mettre à jour `PLATFORMS_3916_CHECKED`, lancer `npx tsx scripts/platforms-json.mts`, puis les tests `platform-list` et `tax-lot2`.
4. Montrer les changements au propriétaire et attendre son accord, puis pousser `data/plateformes-3916.json` sur `main` avec [skip ci] : toutes les versions d'Orbit le lisent, sans build.

## Commandes
- Tests : `tsx --test tests/*.test.ts` (réseau simulé ; > 5 min en un bloc : lancer en deux moitiés).
- Typecheck : `tsc --noEmit -p tsconfig.json` et `tsc --noEmit -p tsconfig.core.json`.
- Version HTML **abandonnée** pour les utilisateurs (22/12/2026, jamais publiée) ; le build HTML ne sert plus qu'aux tests e2e : `node scripts/build-single.mjs` → `dist-single/Orbit.html`.
- Parcours navigateur : `node tests/e2e/<nom>.mjs` après le build (home, guide, dupui, miss, nft, nfthub, nftui, tokencharts, version, charts, backupzip, liens, mobile, visualdiff…) ; `Orbit-app-sim.html` : `SIM_APP=1 node scripts/build-single.mjs`.
- Application Windows / Android : workflows GitHub (`.github/workflows/`), voir `GUIDE-INSTALLATION.md`.

- Version : `package.json` (et `src-tauri/tauri.conf.json`) → `VITE_ORBIT_VERSION`, affichée « V1.0 du <date de build> » (`versionLabel`, `versionNumber`, backup-guard.tsx). **À chaque livraison** : +0.1 (1.0.0 → 1.1.0) pour une nouveauté, +0.0.1 pour une correction, et titre du CHANGELOG « V1.x — … ».

## Confidentialité (règle de l'utilisateur)
- AUCUNE adresse de wallet, hash de transaction, montant réel, date/heure exacte d'une vraie opération ni capture d'écran de ses données dans le dépôt (code, commentaires, tests, docs, CHANGELOG, messages de commit) : exemples INVENTÉS partout (« ex. », jamais « cas réel : 97,6 ATOM »).
- Exception voulue : adresses PUBLIQUES du wallet de tips (`src/ui/tip.tsx`, wallet dédié, sans lien avec ses wallets) et son Telegram @Guinch_Roze (support).
- Tests sur ses vraies données (fichiers de /mnt/user-data, montants réels) : uniquement dans `tests/local/` (ignoré par git), lancés à la main : `tsx --test tests/local/*.test.ts`, `node tests/local/e2e/<nom>.mjs`.
- Avant chaque push : `python3 /tmp/claude-0/fullscan.py` si disponible (adresses, fragments, hash, heures réelles), sinon vérifier à la main.
- Diagnostics réels uniquement en local, hors Git. Les tests GitHub ne prennent aucune donnée utilisateur. Ne jamais utiliser cleanup.yml pour effacer une seule exécution. Conserver les branches de travail.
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
- Sauvegarde / restauration Android : `phoneBackup` tient le service par `backgroundTask` (keepalive.ts : `step`, `progress` en % au plus 1/s, `done` / `fail` → commande native `finish` = notification de fin qui reste, canal `orbit_done`, puis arrêt sauf autre tâche ; `cancel`). Kotlin : `holding` + relance de la page toutes les 4 s tant qu'Orbit est caché (`awake`). Cloche : `rememberBackupDone` (localStorage `orbit_backup_done`, 3 jours, événement `orbit:backup-done`). Tests : `tests/keepalive.test.ts`.
- Leases Nolus dans la valeur au fil du temps : ouvert = ajustement daté de `openedAt` (coût au cours USDC de ce jour) ; fermé = `app.closedLeaseEntries()` (entrée à l'ouverture, `WITHDRAWAL` à la fermeture, source `lease-history`) — utilisées pour la case 212 (`taxReportImpl`, dette NON déduite), la courbe (`history`, dette déduite par `leaseDebtAt` pendant l'ouverture), `historyBreakdown`, fichier 08 ; cours = celui du token sous-jacent (`aliasLeasePrices`). Jamais dans le résultat du Dashboard.
- « Mes versements » : `contributionReport` = valeur + espèces des comptes d'exchange actifs (`exchangeCash` : `exchange_cash:<compte>` écrit à l'import du relevé Binance, solde exact et fin d'année ; relevés qui se chevauchent → le plus long ; solde négatif ignoré). Après import Binance : question « compte toujours ouvert ? » (`AccountStillOpen`, Import.tsx).
- Variation 24 h (prix) : celle du service, sinon calculée d'après le cours enregistré il y a 24 h (`change24From`, price-engine), jamais effacée par un service qui ne la donne pas.
- Simulation complète vérifiable par un expert : `npx tsx --test tests/sim/scenario.test.ts` → `/tmp/orbit-sim/` (SCENARIO.md, entrées, outputs.json, dossier fiscal).
- Futures : valeur en € = cours de la monnaie de règlement le jour du résultat (`app.perpRates` : cours, valeur, à 5 jours près, jamais inventé) — page Transactions, fichier 09, PDF (cours moyen du mois).
- Wallets (`ui/wallet-list.tsx`) : aucun mode édition ; gestes dans `ui/press-drag.ts` (appui long = cocher, glisser = déplacer entre sections, titre = groupe entier) — pendant un geste, aucun rendu React, seulement `transform`. Réglages `wallet_view` (groups | type | network), `wallet_sort`, `wallet_fold`. Test : `tests/e2e/walletgestures.mjs`.
- Gestes téléphone : `swipe-drawer.ts` (menu), `pull-refresh.ts` (synchro), Modal (tirer vers le bas). Test : `tests/e2e/swipe.mjs`.
- Verrouillage (application Android seulement, `lockSupported()`) : `ui/lock-core.ts` (réglage `orbit_lock` en localStorage = délai + à l'ouverture, hors sauvegardes ; activité en sessionStorage ; `deviceAuth` = `plugin:biometric|authenticate` avec `allowDeviceCredential` → code, schéma ou empreinte du téléphone) et `ui/app-lock.tsx` (`AppLock` monté dans main.tsx, `#root` inert + classe `orbit-locked`, `LockSettings`, `lockNow`). Rust : tauri-plugin-biometric (cible mobile) + capabilities/mobile.json. `lock_wanted` (réglage sauvegardé) → proposer après restauration. Test : `tests/e2e/lock.mjs` (`__ORBIT_LOCK_SIM`).
- Nouvelle version : `ui/update-check.ts` (API GitHub releases/latest avec en-tête User-Agent, secours par la redirection de /releases/latest ; 3 s après l'ouverture, au retour, en fin de synchro, toutes les 30 min, au plus toutes les 5 min, 1 min après un échec ; dans l'app, annoncée seulement si le fichier de l'appareil est publié ; `orbit_update` en localStorage ; dépôt privé = rien de signalé) et `ui/update-ui.tsx` (cloche `update:<version>`, `UpdateStatus` dans Réglages, réglage `update_check`). Test : `tests/e2e/update.mjs`.
- Écart d'un compte d'exchange : `app.exchangeMovements(compte, token)` rejoue le moteur avec `PortfolioLedger.walletTrace` (observation pure de `moveWallet`) → lignes, origine (import / linked / manual / orbit), total, doublons probables ; UI `GapExplainer` (Wallets). Notification `exchange-gap:<compte>:<SYM=écart>`. Test : `tests/e2e/gapexplain.mjs`.
- Exports de plateformes : `import/adapters.ts` (`adaptExport` → tableau `STANDARD_HEADER` relu par l'import générique ; Coinbase, Crypto.com, Bitpanda, paires Bybit/OKX/KuCoin/Bitget…), appelé dans `choose()` d'Import.tsx sauf pour les formats dédiés. Lecture commune des imports dédiés : `fileReaders` (importer.ts). Bancs : `tests/import-matrix.test.ts`, `tests/import-platforms.test.ts` (dont Excel FR et .xlsx), `tests/import-dialects.test.ts`, e2e `platformimport.mjs`.
- Futures / perpétuels : `import/derivatives.ts` (`tradingResults` : un résultat par jour et par monnaie, source `perp:<plateforme>` — gain = TRANSFER_IN, perte = SELL `fiatValue "0"`, comme dYdX/Hyperliquid ; `detectDerivatives` : `pnl` | `typed` | `orders` → `ORDERS_ONLY` refusé) ; relevé Binance : comptes `DERIV_ACCOUNT` ; `app.importDerivatives` ; ledger `isTradingResult` : gain entré à son cours du jour = réalisé (sinon double compte dans `splitResult`) ; reconcile `isTradingResult` : jamais rapproché. UI : `DerivativesNote`, libellés « Gain / Perte de trading (futures) ». Tests : `tests/derivatives.test.ts`, e2e `futures.mjs`.
- Contrôle après import (`import-check.ts`) : doublons avec un autre import ou une saisie (même token, ±0,5 %, ±36 h). Fichier sans crypto (virements en euros) : `fiatOnlyFile` (Import.tsx) l'explique.
- Mode discret : tout montant passe par `money` / `qty` / `formatUnit` (ou teste `isPrivate()`). Test : `tests/e2e/privscan.mjs` (toutes les pages, démo).
- Dictionnaire anglais : clés SANS espace en bord (`tr` cherche le texte rogné) — test `tests/i18n-keys.test.ts`.
- Fiscalité : `taxReport` mémorisé (`taxCache`, clé version|année|mode, 60 s), sauf simulation.
- Synchro Cosmos ordinaire : `RECENT_BUDGET_MS` (75 s) pour les nouveautés ; au-delà, `addGap` et `budgetCut` (suite lue à la synchro suivante via `deep_gaps:<wallet>`). Première lecture : sans limite. Wallets marqués « tip » jamais « dormants » (ne pas le citer dans le CHANGELOG ni les notes de version).
- Écran tactile : effets `:hover` des boutons et du menu sous `@media (hover: hover)` (sinon l'état reste collé après un appui).
- dYdX : indexer en échec = `partialError` (n'empêche pas le curseur) ; `blockSeconds` par chaîne (`recentBlocks`).
- « Imprimer le récapitulatif » (Taxes.tsx, `PrintSummary`) = PDF de `buildTaxDossier(…, { anonymize: true })` : navigateur → onglet (`window.open` d'un blob, sinon téléchargement) ; app → `saveFile` puis `openPath(lastSavedPath)` (save-file.ts ; capability `opener:allow-open-path` `**/*.pdf`). Wallets : « tous les tokens » par section (`wallets_show_all:<section>`, ancien réglage global = défaut), clic sur une adresse = copie. Test : `tests/e2e/walletsux.mjs`.
- Fluidité téléphone (calques) : un élément `overflow` non visible = une zone défilante = un calque (+ calques « par chevauchement » de ses voisins). Sur téléphone, textes longs en `overflow: visible` (jamais `overflow-x: visible` + `overflow-y: hidden`, qui vaut `auto`) ; animations sans fin du menu coupées quand il est fermé ; `drawer-open` posé après le glissement. Mesure : `tests/local/e2e/layers.mjs` (calques par page, ~8–12 attendus hors Liens), `perfmeasure.mjs`.
- Archives Cosmos en panne (connector `readSegment`) : l'insistance de première lecture (`patient`) ne vaut que pour le serveur principal, jamais pour un serveur de secours (`recentOnly`) — sinon un serveur élagué répond « rien » et l'historique passe pour complet. Rattrapage `archiveOutageRecheckOnce` (`archive_outage_v1`). Diagnostics sans adresse : modes `archives` (état des serveurs, + `ARCHIVE_REST`) et `archprobe` (« chaine|serveur|hauteur », adresse prise dans un bloc ancien, jamais affichée).
- Doublons entre deux fichiers d'une même plateforme : `markCrossFileDuplicates` (importer.ts, appelé par `buildPreview` avec `app.importedOperations()`) — même compte, sens, tokens, ±0,5 %, ±10 s ; ordre en un bloc ↔ en morceaux ; chaque opération connue ne sert qu'une fois. Prêts d'exchange : étiquettes `[emprunt Binance]` / `[remboursement Binance]` (`exchangeLoan`), dette calculée dans `dashboard()`. Règle des lecteurs : un retrait n'est jamais refusé à cause de ses frais. Tests : `tests/import-invariants.test.ts`, `tests/import-crossfile.test.ts`.
- Fenêtres et historique (`Modal`, components.tsx) : une fenêtre qui en remplace une autre reprend son entrée (`openModals`) ; `backKeepingPage` redemande une page annulée par le retour. `dashboard()` relève `version` AVANT de lire les données (sinon résultat périmé gardé). Tests : `tests/e2e/modalnav.mjs`, `tests/dashboard-race.test.ts`.
- Documents fiscaux : textes par `t`/`tx`/`th` de `taxDoc(lang)` (tax-lang.ts), dictionnaire `tax-lang-en.ts` ; test `tests/tax-english.test.ts` (rien sans traduction). Prix introuvable : `TaxPriceAnswer` (operations.ts), test `tests/tax-missing-price.test.ts`, e2e `taxprice.mjs`.
- Mise à jour depuis Orbit : `ui/update-install.ts` + `OrbitUpdate.kt` ; `UpdateDialog` (update-ui.tsx), note embarquée `VITE_ORBIT_NOTES` (scripts/release-notes.mjs) ; e2e `updateinstall.mjs` (build SIM_APP=1). CHANGELOG : finir chaque version par « ### English ».
