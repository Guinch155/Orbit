# Orbit · Travail en équipe (Claude leader, Codex)

Le propriétaire décide de ce qui est publié. Claude coordonne : répartit les sujets, relit, intègre dans `main`, numérote les versions et lance les builds stables. Codex développe des sujets confiés, sur sa branche. Les deux assistants ne se parlent pas directement : **ce fichier est le canal**. Chacun le lit au début de chaque session et le met à jour à la fin.

## Branches et versions

- `main` : référence stable. Seul Claude y intègre (après relecture et tests). Numéros de version (`package.json`, CHANGELOG) attribués sur `main` uniquement.
- `codex/<sujet>` : travail de Codex. Partir du dernier `main`, et réintégrer `main` (merge) avant de demander une relecture.
- `claude/<sujet>` : travail de Claude quand il touche aux mêmes zones qu'un sujet de Codex en cours.
- Builds : uniquement par Claude, depuis `main`, au « go » du propriétaire.
- Aucune branche n'est supprimée par un workflow (cleanup.yml ne touche plus aux branches).

## Simplicité pour le propriétaire (règle n° 1)

- Le propriétaire ne tape **aucune commande, aucun code, aucun jeton**. Il dit « go » ou « attends », c'est tout.
- **Codex ne lance pas de build et ne publie rien.** Il termine son sujet sur sa branche (tests passés), passe la ligne en « À relire », et s'arrête là.
- **Claude relit, intègre dans `main` et lance les builds** (Android, Windows, Linux, macOS) au « go » du propriétaire — c'est Claude qui a l'accès GitHub nécessaire.
- Si un assistant est bloqué (accès, autorisation), il l'écrit dans le journal ci-dessous au lieu de demander au propriétaire de faire une manipulation.
- Réponses au propriétaire : courtes, en français, sans jargon : ce qui change pour lui, ce qui reste à faire.

## Règles

1. **Réserver avant de coder** : une ligne dans « Sujets en cours » (sujet, responsable, fichiers principaux). Pas deux assistants sur le même sujet.
2. **Fichiers chauds** (`src/services/app.ts`, `src/ui/styles.css`, `src/ui/i18n-en.ts`, `CHANGELOG.md`) : modifications courtes et ciblées, jamais de réorganisation en masse — ce sont eux qui créent les conflits.
3. **Fin de sujet** : tests unitaires (deux moitiés) + `tsc -p tsconfig.core.json` + e2e concernés + `fullscan` à 0, puis la ligne passe en « À relire » avec ce qu'il faut vérifier.
4. **Relecture croisée** : l'autre assistant relit (code, calculs, textes, confidentialité) avant l'intégration dans `main`. Un résultat modifié = snapshot + `docs/refonte/VERIFICATION_CALCULS.md`.
5. **Confidentialité** : règles de CLAUDE.md, sans exception (aucune donnée réelle sur GitHub, diagnostics réels en local).
6. Tout en français ; tout texte affiché passe par `tr` + dictionnaire anglais.

## Discussions

Les relectures et les questions passent par la **demande d'intégration (pull request) de la branche sur GitHub** : Claude y écrit ses remarques, Codex répond point par point dans le même fil, corrige sur sa branche, puis Claude revérifie. Relecture en cours : PR n° 1 (`codex/orbit-fiabilite` → `main`).

## Sujets en cours

| Sujet | Responsable | Branche | État | À vérifier ensuite |
| --- | --- | --- | --- | --- |
| Staking liquide Moonkitt | Claude, audité par Codex | `claude/suite` | Audit de Codex traité (8 points), publié en V1.44.0 | Réponse point par point dans la PR n° 1 |
| Effet de chaque opération sur le prix de revient (page Transactions) | Codex, relu par Claude | intégré dans `claude/suite` | Relu, corrigé, intégré ; attend le « go » | Retour du propriétaire sur téléphone |
| Triage parcours e2e | Codex | `codex/e2e-triage` depuis `7b9bfc1` | À relire (lot partiel) | Correction update vérifiée en unitaire; navigateur absent, triage restant |
| V1.35.0 : versements, fiscalité, imports Binance et Bitvavo | Codex + Claude | `main` | Intégrée, builds lancés | — |
| Français / anglais — exports, lecture FR, interface | Codex | `codex/fr-en-exports` depuis `565cd5c` | Point 2 — à relire ; points 1 et 3 en cours | Réimport CSV exact, Excel FR/EN, documents fiscaux en français |
| Fiscalité lot 2a (3916-bis, paiements, dons) | Codex | `codex/fiscal-lot2` depuis `7685ff5` | À relire | Vérifier la saisie et restauration réelle navigateur ; calculs, exports, sauvegardes historiques en mémoire testés |
| Fiscalité lot 1 (A1–A5, A9, A11–A12, A14, A18, A20) | Codex | `codex/fiscal-lot1` | À relire | Tests normatifs ; pas de changement du réglage staking, ni Solana |
| Imports parfaits (formats) | Codex | `codex/gate-mexc` depuis `02d262d` | À relire : Gate.io et MEXC | Formats vérifiés, limites documentées, conservation et réimport |
| Imports parfaits (moteur, maths, invariants) | Claude | `claude/imports` | Étapes 1 à 3 faites (doublons entre fichiers) | Kraken, Coinbase, SwissBorg : mêmes invariants |
| Solana : swaps multi-hop, achats par carte, DeFi (Kamino…) | Codex | `codex/orbit-fiabilite` | En pause (après les imports) | Tests simulés + compte de démonstration |
| Archives Cosmos (panne Citizen Web3), fluidité Android | Claude | `main` | Livré V1.34.1–1.34.2 | Retour sur téléphone ; retour de l'archive |
| Relecture et intégration de la branche Codex | Claude | — | En cours | — |

## Priorités du propriétaire (21/12/2026)

1. **Chantier « Imports parfaits »** : priorité absolue, pour Claude comme pour Codex (après les points 3 et 4 de la PR n° 1).
2. **Ensuite seulement : exports et fiscalité française automatisés** (dossier fiscal, 2086, 3916-bis, revenus, préremplissage), à cadrer par Claude quand le chantier 1 est terminé et vérifié.
3. Solana (multi-hop, carte, DeFi) passe après les imports.

## Chantier « Imports parfaits » (demandé par le propriétaire le 21/12/2026)

Objectif : le suivi initial doit être exact dès l'import, quel que soit le fichier (CSV, Excel, PDF) et quel que soit le produit de l'exchange. Des maths implacables : chaque token doit retomber sur son solde réel, sans double compte ni coût inventé.

**Invariants à garantir et à tester pour chaque plateforme** (fichiers d'exemple INVENTÉS, dans `tests/fixtures/imports/<plateforme>/`) :
1. Conservation : solde final par token = somme des mouvements du fichier (et = solde déclaré du relevé quand il existe ; écart affiché sinon).
2. Idempotence : réimporter le même fichier, ou un fichier qui chevauche le précédent, n'ajoute rien.
3. Indépendance de l'ordre : importer A puis B ou B puis A donne le même portefeuille, le même PRU et la même fiscalité.
4. Pas de double compte entre un import et la synchro d'un wallet (dépôt / retrait rapprochés), ni entre deux imports.
5. Chaque type de ligne est reconnu ou signalé « non reconnu » avec un exemple : jamais ignoré en silence.
6. Frais (y compris payés dans un autre token, BNB…) inclus dans le coût, une seule fois.

**Produits à couvrir** : spot, conversion/convert, dust, earn/épargne flexible et bloquée, staking (dont ETH 2.0, liquid staking), launchpool/launchpad, airdrops, parrainage/cashback/carte, dual investment, marge (intérêts, liquidation), prêts (crypto loans), futures/perpétuels, options, P2P, dépôts et retraits fiat et crypto, transferts internes entre sous-comptes (spot ↔ funding ↔ earn : jamais une vente).

**Répartition**

| Partie | Responsable |
| --- | --- |
| Moteur et maths : invariants 1 à 6 en tests automatiques (tests de propriétés), rapport de contrôle d'import (écart par token, lignes non reconnues), transferts entre sous-comptes, produits earn/marge/prêts dans le moteur | Claude |
| Formats : lecteurs PDF et Excel des relevés (Binance, OKX, Kraken, Bybit, Coinbase, Bitget, KuCoin, Crypto.com, Bitpanda, Bitvavo, Nexo, Revolut…), variantes de colonnes et de langues, fichiers d'exemple inventés couvrant chaque produit | Codex |
| Relecture croisée de chaque livraison | l'autre assistant |

Codex : branche `codex/imports`, partie du dernier `main`. Une plateforme = un commit avec ses fichiers d'exemple et ses tests. Ne pas modifier `portfolio-engine` ni `reconcile.ts` sans l'écrire d'abord dans la PR (zone de Claude).

## Journal (le plus récent en haut, une ligne par passage)

- 02/01/2027 · Claude : fiscalité sortie dans un dépôt privé (`src/fiscal/`, ignoré ici ; `docs/FISCALITE-PRIVEE.md`). Codex : ne plus travailler sur la fiscalité depuis ce dépôt, ni y remettre `src/fiscal`.
- 01/01/2027 · Claude : NFT dans la fiscalité (règle de 2026), contrôle de l'historique avant déclaration, rapport PDF corrigé, cas à faire relire par un professionnel (`scripts/expert-case.mts`). Sur `claude/suite`, non publié.
- 29/12/2026 · Claude : serveurs Cosmos relevés sur GitHub (comptes au hasard). PublicNode refuse la recherche par blocs sur toutes les chaînes ; CryptoCrew l'a fermée ; Citizen Web3 (archive du Hub) : 10 000 blocs par demande, 1 demande par seconde, état ancien lisible (`x-cosmos-block-height`). Ne répondaient à aucun serveur testé ce jour-là : Stride, Kujira, Migaloo, Quicksilver, Canto (à revoir avant de les déclarer arrêtées). À faire : première lecture du Hub, blocs récents sur les serveurs rapides avant l'archive.

- 27/12/2026 · Claude : tokens à coût inconnu suivis par le moteur (`AssetState.unknown`, `Position.unknownQuantity`), réduits au prorata à chaque sortie ; `missingCost` et `cost-steps` lisent cette valeur. Contrôle : 1 410 achats simulés identiques à de vrais achats (150 portefeuilles inventés). À faire ensuite : transmettre la part inconnue au token reçu dans un échange (aujourd'hui coût trop bas).

- 27/12/2026 · Claude : achat simulé dans la Projection d'un token (`projectCost`, `parseAmount`), page d'un token alignée sur la règle du coût inconnu. Première ouverture : 247 ms contre 257 en V1.42 (processeur ralenti 6 fois). Débordements contrôlés de 320 à 1280 px, FR et EN, nombres × 100 000 et ÷ 100 000 : aucun.

- 27/12/2026 · Claude : lot de Codex relu et intégré. Calcul gardé (dernier « après » = Portefeuille). Corrigé : mention sous le montant (liste +17 % sur téléphone, frais parfois cachés) ; achats et récompenses montrés même s'il reste des tokens à coût inconnu ; échange = toujours les deux tokens ; seules les mentions se redessinent (retour sur Transactions 116 → 86 ms, V1.42 : 83, processeur ralenti 6 fois).

- 27/12/2026 · Codex : effet PRU par opération (codex/effet-pru, base 0f61a22) : relevé du rejeu exact du Portefeuille, coût partiellement inconnu signalé sans faux mouvement, deux jambes des swaps, mode discret et FR/EN ; 56 tests ciblés verts, référence inchangée. À relire : vitesse et mise en page Android à mesurer sur appareil (Chromium local indisponible). Patch dans la PR n° 1 ; aucun build ni publication.

- 23/12/2026 · Claude : liste 3916-bis lue en ligne (`services/platform-update.ts` ← `data/plateformes-3916.json` sur `main`). Pour la mettre à jour : modifier `core/tax/platforms.ts` (sources vérifiées, ancienne société dans `before`, date `PLATFORMS_3916_CHECKED`), lancer `npx tsx scripts/platforms-json.mts`, pousser sur `main` avec [skip ci]. Refusée en entier si un champ est douteux.
- 23/12/2026 · Claude : fiche 3916-bis à copier (`ui/account-sheet.tsx`, `listed` = liste du cadre 4.2 du formulaire de mars 2026). Adresses non trouvées : Bitget, Nexo, BitMEX (dites comme telles). Liste et sociétés à revoir chaque année avant avril.
- 23/12/2026 · Claude : contrôle réel. Ethereum par Routescan : 6 comptes sur 8 entièrement justes (4 à 13 s), 2 écarts ; ETH sortis d'un compte intelligent (EIP-7702) ajoutés ensuite. Solana : 22 primes calculées sur 22 exactes ; lenteur restante = stakings clôturés, primes calculées là aussi. Ces deux corrections ne sont pas encore remesurées sur le vrai réseau.
- 23/12/2026 · Claude : page Fiscalité refaite (montant, questions « À régler », lignes repliées ; guide une étape à la fois). Critères humains mesurés par `tests/e2e/taxux.mjs` (8 profils ; WIDTH=1280, SHOTS=1) : à garder verts à chaque modification de cette page.
- 23/12/2026 · Claude : 3916-bis classé d'office à la demande du propriétaire (`classifyAccount`, platforms.ts ; société de l'année, champ `before`) ; la réponse de l'utilisateur reste prioritaire. Builds V1.38 suspendus par le propriétaire.
- 23/12/2026 · Claude : clé gratuite des L2 sans quitter Orbit (`ui/free-key.tsx`, `free-key-core.ts`, commande native `copied_key`, `openUrl(…, "inAppBrowser")`). Un texte copié qui pourrait être un mot de passe n'est jamais envoyé sans accord. Kotlin et Rust pas encore compilés. Test `tests/e2e/freekey.mjs` (SIM_APP=1).
- 23/12/2026 · Claude : `claude/suite` — vérification des versions par défaut ; sources EVM (`blockchain/evm/sources.ts` : Routescan pour Ethereum, clés gratuites Blockscout et Alchemy ajoutées par `withKeys`), Optimism / Scroll / Unichain ; Solana : récompenses par lots de 10, primes calculées d'après les soldes (`tipsFromBalances`) ; « Tout effacer » animé. Pas encore mesuré sur le vrai réseau. Build en attente du « go ».
- 22/12/2026 · Claude : les 12 derniers parcours réglés. Défauts réels corrigés : résultat périmé gardé si une opération arrive pendant un calcul (`dashboard()`), fenêtre remplacée par une autre refermée aussitôt (`Modal`), « NaN € » après zoom. Préparation de la V1.36.0.
- 22/12/2026 · Claude : tri des parcours de Codex rejoué : 19 sur 31 réparés (`docs/e2e-triage.md`). Défaut réel trouvé et corrigé dans le verrouillage (demande rouverte seule). Annonce de version : gardée si déjà vue avec son fichier.
- 22/12/2026 · Codex : triage E2E partiel sur 7b9bfc1, tableau docs/e2e-triage.md ; fixtures fictives et sélecteurs/consentement mis à jour. Correctif update natif dans patch séparé, 4 tests ciblés verts, typecheck core OK. Chromium absent, E2E à rejouer avant intégration et pistes indéterminées à reprendre. Aucun push, publication ni Solana.

- 22/12/2026 · Claude : lot fiscal 2, partie 1 de Codex relu et intégré. Catalogue 3916-bis rétabli comme proposition à confirmer (consigne de Claude trop stricte), ouverture inconnue acceptée, bloc « paiement ou don » replié. Test `tests/e2e/taxaccounts.mjs`.
- 22/12/2026 · Claude : staking, plus de choix par défaut (décision du propriétaire) : la page Fiscalité pose la question (`income.choiceNeeded`) avant tout document ; choix existants conservés. Test `tests/e2e/taxchoice.mjs`.
- 22/12/2026 · Codex : fiscalité lot 2a sur `7685ff5` (3916-bis confirmé par l’utilisateur, paiements et dons explicites), patch complet en PR n° 1 à relire. Tests unitaires 340 + 286 verts, tests ciblés relancés, simulation et vérifications TypeScript réussies ; E2E/réelle restauration navigateur à Claude. Aucun push, build, publication, ni changement staking/Solana.

- 22/12/2026 · Claude : lot fiscal 1 de Codex relu et intégré. Blocages ramenés à ce qui change le calcul (achats et ventes), frais et récompenses sans cours signalés, dernier cours connu à 3 jours au plus, dollar au cours de l'USDC. Lot 2 et choix par défaut du staking en attente.
- 22/12/2026 · Claude : audit fiscal de Codex relu, lot 1 de corrections confié à Codex (PR n° 1) ; choix par défaut du staking en attente du propriétaire. Solana : récompenses lues en parallèle, serveur rapide contrôlé. Pas encore mesuré sur le vrai réseau.
- 22/12/2026 · Codex : lot fiscal 1 préparé sur dcba478, patch transmis pour relecture PR n° 1 ; aucun build ni publication.

- 22/12/2026 · Claude : Gate.io et MEXC de Codex relus et intégrés. Corrigés : totaux arrondis refusés, exécutions identiques refusées (et perdues par l'import commun : `ImportOptions.executions`), retraits du journal Gate comptés, dépôts MEXC sans TxID acceptés.
- 22/12/2026 · Codex : Gate.io puis MEXC sur `02d262d`, patch PR n° 1 à relire : spot, journal Gate dépôts/intérêts, dépôts/retraits MEXC, PnL net conditionnel ; sources et limites dans docs/imports-gate-mexc.md. Réimport et conservation synthétiques. Retraits Gate, Earn MEXC et schémas futures complets encore non prouvés. Aucun push, build, release ni modification Solana.

- 22/12/2026 · Claude : fuseaux et Trade Republic de Codex relus et intégrés. Corrigés : « _UTC_2_ » dans un nom de fichier pris pour UTC (relevé Binance refusé), fichier entier refusé pour une ligne sans date, fuseaux nommés gérés (été/hiver), mouvements bancaires Trade Republic non documentés comptés comme ignorés. 584 tests et 4 parcours réussis, sans build.
- 22/12/2026 · Codex : fuseaux de relevés (préambule CSV/PDF, nom de fichier, feuille de métadonnées, dates absolues et décalages fractionnaires), patch PR n° 1 à relire sur base `1b2cb9c`. Tests synthétiques ; zones régionales annoncées hors tableau refusées, pas de build ni push.
- 22/12/2026 · Codex : Trade Republic CSV (achats/ventes crypto EUR, frais séparés, refus des autres lignes crypto non prouvées) à relire dans PR n° 1. Coinhouse documenté mais bloqué faute d’en-têtes CSV exacts et de convention des frais ; aucune supposition. Pas de push, build ni release.
- 22/12/2026 · Codex : exports FR/EN sur la base de Claude `565cd5c` ; CSV exact versionné, réimport idempotent et test fiscal en anglais. Patch PR n° 1, sans build ni push. E2E et Excel à vérifier en relecture.
- 22/12/2026 · Codex : relecture imports FR (point 1), correction de la reconnaissance Binance, opérations bilingues, Ledger/Nexo et en-têtes PDF. 74 tests ciblés réussis, patch PR n° 1 à relire ; pas de build ni push.
- 22/12/2026 · Codex : français/anglais, point 3 à relire (PR n° 1) : messages dynamiques, remarques d’import, affichage des nombres/dates et notifications Android. Tests ciblés sur données fictives ; compilation native et revue écran par écran laissées à Claude. Aucun push/build/release.

- 22/12/2026 · Claude : relecture du patch archives de Codex (7951695325). Pris : curseur commun, réponses incomplètes refusées, bloc de plus de 100 transactions, relais entre archives, serveurs ordinaires pour l'état présent, créneau libre dans la file, progression notée après les transactions. Refait : première lecture par étapes enregistrées (à la place du tampon brut). Refusé : archive obligatoire pour toutes les synchros (plus rien n'était lu si elle tombait), avertissement permanent sur les versements.
- 22/12/2026 · Claude : Solana (comptes de tokens, stakings clôturés), notifications vers l'endroit précis, wallets rangés par lot.
- 22/12/2026 · Claude : relevés en français (`import/french.ts`, titres et opérations traduits puis lus par les lecteurs existants ; mots inconnus signalés). Vocabulaire non vérifié sur de vrais fichiers. Codex : exports et langue de l'application (PR n° 1).
- 22/12/2026 · Claude : V1.36.0 préparée (imports, Coinbase / SwissBorg / Kraken corrigés). « Mes versements » s'ajoutent aux achats nets par défaut (`contribution_base`). Archives : première lecture 30 min, synchros courantes sur un serveur ordinaire prouvé assez profond (`everydayNodes`).
- 22/12/2026 · Claude : Nexo, Revolut, Bitpanda PDF relus et intégrés (prix « €0.00 », envois avec frais, relevé Revolut français). Doublons entre deux fichiers d'une même plateforme reconnus à l'import (`markCrossFileDuplicates`).
- 22/12/2026 · Codex : Nexo et Revolut (relevés crypto), reconstruction PDF multi-page Revolut et Bitpanda, contrôle des soldes sur scénarios inventés. Patches séparés pour relecture dans la PR n° 1 ; aucun push/build/release. PDF réels et variantes non tabulaires à vérifier ; doublons inter-formats laissés à Claude.

- 22/12/2026 · Claude : Bybit, OKX, KuCoin, Bitget relus et intégrés dans `claude/imports`. Ajouts : ordre exécuté en plusieurs fois à la même seconde regroupé, retraits Bybit et KuCoin avec frais importés, égalités à l'arrondi près.
- 22/12/2026 · Codex : journaux Bybit, OKX, KuCoin, Bitget ; 4 commits séparés, exemples fictifs, tests ciblés et parcours navigateur réussis. Choix explicite du fuseau pour les dates ambiguës ; aucune opération non reconnue convertie en achat ou vente. Patches remis dans la PR n° 1, aucun push (consigne du propriétaire), aucun build/release. Les produits complexes et la déduplication inter-formats restent à vérifier avec Claude.

- 22/12/2026 · Claude : patchs de Codex relus et appliqués (fiscalité acceptée, Bitvavo corrigé pour les montants arrondis). Imports étape 2 : réimport, ordre, prêts. 504 tests réussis. Détail dans la PR n° 1.
- 22/12/2026 · Claude : imports, étape 1 poussée sur `claude/imports` (partie de `claude/audit-v1.35` + `main`) — banc « conservation » Binance ; prêts, frais isolés et 2e token de frais n'étaient pas comptés : corrigé, dette restante déduite de la valeur. Suite : idempotence, ordre, autres plateformes.
- 21/12/2026 · Claude : corrections de la relecture V1.35.0 sur `claude/audit-v1.35` (points 1, 2 et 5 de la PR n° 1, 489 tests réussis). Chantier « Imports parfaits » réparti ci-dessus. Codex : ton envoi Git n'est pas authentifié — le propriétaire doit reconnecter GitHub dans les réglages de Codex (aucun code à saisir).

- 21/12/2026 · Claude : relecture V1.35.0 publiée dans la PR n° 1 — doublon possible Ledger ↔ synchro Cosmos (bloquant), saut de la courbe des versements, 3 questions sur la fiscalité.
- 21/12/2026 · Claude : prend le rôle de leader à la demande du propriétaire ; cleanup.yml ne supprime plus les branches ; Codex ne lance plus de builds (Claude s'en charge, rien à faire pour le propriétaire) ; relecture de `codex/orbit-fiabilite` commencée (confidentialité 0, typecheck propre).

## 23/12/2026 — Claude (après la V1.36.0, pas de build demandé)

- Documents fiscaux en anglais (`tax-lang.ts`, `tax-lang-en.ts` ; français identique à l'octet près), fiche « Les points à surveiller » (Methode.tsx, section `attention`).
- Prix introuvables : réponses de l'utilisateur (`tax_price:<token>`, `tax_price:<token>|<vente>`, `tax_estimate:<tx>`), jamais appliquées quand un cours existe, listées dans `report.estimates`.
- Mise à jour depuis Orbit : `update-install.ts`, `OrbitUpdate.kt` (dépôt d'Orbit seulement, SHA-256 donnée par GitHub, installateur du système). À COMPILER et essayer au prochain build Android.
- CHANGELOG : chaque version a une partie « ### English » (fenêtre d'Orbit en anglais et GitHub).
- EVM : Blockscout annonce une clé obligatoire depuis juillet 2026 et protège ses adresses publiques ; Routescan (sans clé) ne sert pas Arbitrum, Base ni Optimism. À vérifier en réel avant d'ajouter des L2.
- Relevé Binance (23/12) : prêts sortis du groupe horaire (`parseBinance`), prêts remboursés retirés du calcul (`withoutSettledLoans`, activeTransactions), titres inconnus reconnus au contenu, décalage d'heure prouvé par la blockchain (`detectClockShift`, `fixBinanceClock`). Tests : `tests/binance-margin.test.ts`.
- V1.37.0 publiée (23/12) : Android, Windows, Linux ; Mac en attente d'une machine GitHub. Contrôle réel : Blockscout refuse (403, protection anti-robot) depuis GitHub sur Ethereum, Base, Polygon, Gnosis, Scroll et Linea ; Routescan répond sans clé pour Ethereum seulement. Solana : refus tombés à 4 %, mais un wallet à plus de 700 transactions de staking dépasse encore 15 min.
- V1.38.0 préparée (23/12) : page Fiscalité refaite, 3916-bis automatique, clés gratuites L2, relais Ethereum. Contrôle réel sur comptes publics au hasard : ETH juste sur 15 comptes sur 16, primes Solana exactes ; corrigés ensuite sans nouvelle mesure : transactions échouées, retard de l'indexeur (`SETTLE_MS`, `settleReread`). L2 avec clé et clé copiée sur Android : à essayer sur un vrai téléphone. Pas de version Mac (décision du propriétaire).
- V1.38.1 préparée (23/12) : page d’un token sans prix d’achat (`missing-cost.tsx`, `missingCostWhere`, `rereadWallets`) ; `settleReread` ne touche plus une opération déjà reliée ; tokens nommés dans « Précision du calcul » (`missingCostRanked`), copies d'origine non prouvée comptées à zéro sans être « à vérifier », fin de Scroll chez Blockscout le 06/01/2027 (autre source gratuite à chercher). Clé Alchemy (Base) validée en réel par le propriétaire. Version Mac demandée pour celle-ci.
- 23/12 : une archive du Cosmos Hub répond 403 chez le propriétaire (cause inconnue) : une partie de son historique reste à relire. BryanLabs ajouté comme candidat (profondeur mesurée par `rankEndpoints`, jamais supposée). Pocket Network écarté : répartit les demandes entre nœuds de profondeurs différentes. Largeur unique 1720 px, `.two-cols`, fiches jusqu'à 1060 px ; contrôles e2e `widths.mjs` et `overflow.mjs`.
- V1.38.2 (23/12) : Wallets toujours sur une seule colonne (demande du propriétaire), bas des cadres alignés dans `.two-cols` et `.methode-cols`, clés côte à côte dans Réglages.
- 23/12 (V1.38.3) : trois causes de tokens « sans origine » sur Cosmos corrigées (annulation de déstaking, identifiant partagé par deux wallets, wallet ajouté après coup) ; `sharedTxRepairOnce` refait le rapprochement et propose la relecture. Reste : EVM/Solana, identifiant partagé si deux wallets reçoivent dans la même transaction.
- 23/12, contrôle anonyme de 43 serveurs Cosmos (26 pour le Hub, 17 pour Osmosis) : les refus ne viennent pas d'Orbit. Archives du Hub : CryptoCrew 403 à toute demande, Citizen Web3 502 ; archive d'Osmosis 502. Les autres serveurs répondent, mais « vide » sur les blocs les plus anciens. Aucune archive publique utilisable ce jour : à recontrôler plus tard (accord du propriétaire à chaque fois).
- V1.38.4 (23/12) : relecture avec archives en panne → `CosmosConnector.readKept` (3 serveurs ordinaires, 5 min au plus) et `missingOperations` : ajout seul, jamais une preuve d'historique complet. Tests `tests/reread-kept.test.ts`.
- 23/12, règle du propriétaire : Orbit ultra rapide et fluide, jamais moins qu'à la version précédente. Avant chaque livraison : `tests/speed.test.ts` et, avec une vraie sauvegarde locale, `tests/local/e2e/fluid.mjs` sur l'ancienne et la nouvelle version. `memory.ts` : rang par identifiant (`at`), à remettre à `null` si la liste est reconstruite.
- V1.39.0 (24/12) : onglet Wallets refait (`wallet-list.tsx`, `press-drag.ts`), écritures en mémoire indexées, sauvegardes Drive datées, projection des tokens à taux de change (`projectWorth`), roue de lecture par wallet.
- V1.39.1 (24/12) : gel d'une seconde aux appuis signalé par le propriétaire. Cause : à chaque cours, `changed()` vidait tout. Désormais `pricesMoved()` (cours seuls : opérations, rejeu et impôts gardés), `thinPricesDaily` (`prices/thin.ts`), journal `v2:pricesNew`, `updateVaultPrices` limité aux parts détenues, `screenFirst()` / `historySteps` (40 ms d'affilée au plus), `useData` un bloc à la fois (`ui/breathe.ts`). Tests `price-tick.test.ts`, e2e `pricelog.mjs` ; mesures locales `tick.mjs`, `firstminute.mjs`, égalité des résultats `dump.mts`.
- 24/12, après V1.39.1 : `pastRevision` absent de `READS` (browser-store) → dans l'app, promesse au lieu d'un nombre, impôt gardé jusqu'à 10 min malgré un cours passé ajouté. Corrigé, contrôlé par `pricelog.mjs`. Règle : toute nouvelle LECTURE d'un dépôt va dans `READS`, et se teste dans l'app réelle (méthodes enveloppées), pas seulement en mémoire.
- 24/12, essai Android intermittent : `exit-info` = « DEPENDENCY DIED », les services Google de l'émulateur redémarrent et ferment Orbit (V1.39.0 et V1.39.1 pareil). L'essai attend maintenant qu'ils soient stables. Autre cause, un vrai plantage plus ancien : `ForegroundServiceDidNotStartInTimeException`, service arrêté avant son démarrage (tâche très courte) → `KeepAliveService.launch` / `halt`. À COMPILER et essayer au prochain build Android.
- 24/12 : licence « Orbit 1.0 » à partir de la V1.39.2 = PolyForm Noncommercial 1.0.0 (texte intact) + conditions supplémentaires (pas de copie débloquée redistribuée). Dire « code public et vérifiable », jamais « open source ». Bloc `LicencePanel` en bas des Réglages ; liens vers `main` : le dépôt doit rester public.
- V1.39.2 (24/12) : les trois points ci-dessus, livrés au « go » du propriétaire.
- 24/12, après V1.39.2 : encadré « doublon » fugitif = lecture au milieu de `rebuildReconciliation` (historique remis à plat). `possibleDuplicates` attend la fin (`settled`, pas de synchro en cours) ; `deleteDuplicate` revérifie avant de supprimer. Vrai défaut derrière : `imported` ne voit pas les lignes d'import absorbées par un rapprochement, la synchro rajoutait donc la même opération → règle 000a (`readTwice`). Tests `read-twice.test.ts`.
- V1.39.3 (24/12) : le point ci-dessus, livré au « go » du propriétaire.
- 24/12, V1.39.3 annulée avant publication puis reprise avec Solana : listes `getProgramAccounts` / `getTokenAccountsByOwner` refusées → le curseur avançait et les réceptions sur les comptes de tokens étaient perdues. Curseur `|H<signature>` = d'où relister ces comptes ; `solanaHoleOnce` (une fois) ; débit et listes partagés entre étapes (`sharedOf`, `nextStep`) ; 403 = méthode mise de côté 10 min. Tests `solana-lists.test.ts`.
- À venir (24/12) : clé Alchemy sur tous ses réseaux (`alchemyUrl`, `evmRpc`, `usedOnChain`, `alchemyNfts` dans `evm/sources.ts`) ; historique Alchemy réservé à Ethereum et Base (`ALCHEMY_HISTORY` : ailleurs il n’y a pas de mouvements internes, des ETH reçus manqueraient) ; `helpfulKey`, `KEY_NETS`, `stuckWallets` (`ui/free-key-core.ts`). Pas encore essayé avec une vraie clé.
- V1.40.0 (24/12) : le point ci-dessus, livré au « go » du propriétaire.
- 24/12, build Android de la V1.40.0 : 1 essai sur 6 échoué, émulateur revenu à son écran d’accueil pendant le guide ; le script ne disait pas si Orbit tournait encore (cause non prouvée). `android-restore.sh` le dit maintenant ; 5 essais sur 5 réussis sur l’APK publié.
- 24/12, après V1.40.0 : retour d’un testeur, Solana « accès refusé » malgré une clé Alchemy acceptée. Le message citait le dernier serveur essayé (public), pas Alchemy ; et `setFreeKey` accepte une clé qui marche sur un seul réseau. Corrigé : `why` donne la réponse d’Alchemy d’abord (`KEY_CLOSED`), `alchemyClosed` vérifie chaque réseau, `KeyDialog` (`check`) montre comment l’activer. Cause chez le testeur (Solana pas activé dans son compte) probable, à confirmer.
- V1.40.1 (24/12) : le point ci-dessus, livré au « go » du propriétaire.
- 24/12 au soir, après V1.40.1 (essai du propriétaire avec une vraie clé Alchemy) : une fois Solana activé, tokens et historique lus, mais `getProgramAccounts` (staking) refusé en 429 par Alchemy aussi. Curseur Solana : `S<comptes de stake>` ; `stakesByKeys` (getMultipleAccounts), `digStakes` (anciens curseurs), `signatures` (repère `until` inconnu du serveur), `keepAssets` et `stakeUnread` (SyncResult). Tests : `tests/solana-stake-history.test.ts`.
- V1.40.2 (24/12) : le point ci-dessus, livré au « go » du propriétaire.
- 25/12, après V1.40.2 : chez un testeur, staking Solana toujours bloqué (429 Alchemy → transactions manquantes → recherche jamais lancée). `digStakes` relit aussi `h.unread`, `stakePart` (SyncResult) montre un résultat partiel sans jamais baisser le solde, débit Alchemy adaptatif (`pace`). Écran TAO : `ExchangeAccount` avec `chain`.
- 25/12, Bittensor : serveurs publics contrôlés sur GitHub avec l’accord du propriétaire (comptes au hasard, rien d’affiché, journal effacé) : 5 sur 5 répondent sans clé ; formats vérifiés dans opentensor/subtensor (version 602). Lecture ajoutée, pas encore essayée sur un vrai wallet. Historique : taostats demande une clé, à étudier.
- V1.41.0 (25/12) : Bittensor et staking Solana, livrée à la demande du propriétaire (TAO avant les builds).
- 27/12 · Claude : à la demande du propriétaire, Codex reprend du service sur « effet de chaque opération sur le prix de revient ». Claude relit, intègre et mesure ; il ne code pas ce sujet en parallèle.
- 25/12, historique Bittensor (accord du propriétaire) : contrôle anonyme des archives, puis `bittensor/history.ts`. Archive officielle et OnFinality lisent depuis le bloc 1, sans clé ; limite ≈ 140 lectures d’affilée (erreur −32004, pause 60 s). Testé sur blockchain simulée seulement ; à essayer sur de vrais comptes au hasard avant livraison (accord à demander).
- 25/12, contrôle réel de l’historique Bittensor : terminé en moins d’une minute, journal effacé par l’entretien automatique AVANT lecture, donc aucun résultat (ni bon, ni mauvais). Relire le journal dans les 10 s qui suivent la fin. Défaut trouvé ensuite par simulation et corrigé : archives en retard de quelques blocs → lecture arrêtée au départ. Nouveau contrôle à faire (accord à demander).
- 25/12, contrôles réels suivants (accord permanent du propriétaire pour les contrôles anonymes ; les builds attendent toujours son « go ») : débits mesurés, lecture réécrite, puis 8 comptes au hasard sur 8 au total exact (jusqu’à ~190 opérations). Copier le journal dès la fin : l’entretien l’efface en quelques secondes. Index public de Nova (historyElements par adresse) : complet sur 4 comptes sur 4, non utilisé (dépendance évitée), piste de secours.
- V1.42.0 (25/12/2026) : historique Bittensor, livrée au « go » conditionnel du propriétaire. Vitesse comparée à la V1.41.0 : ouverture et menu inchangés.
