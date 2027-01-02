# Vérification des calculs (Phase 2)

Référence : jeu déterministe `tests/fixtures/reference.ts`, calcul à la main `docs/refonte/expected.py`, instantané `tests/fixtures/reference.snapshot.json` (test `tests/characterization.test.ts`). Chaque correction met à jour l'instantané et est consignée ici : avant → après, et la démonstration.

## Corrections
| # | Indicateur | Avant → Après (jeu de référence) | Démonstration | Implémentation | Test |
|---|---|---|---|---|---|
| C1 | Plus-value réalisée ETH (suivi) ; PRU frais inclus | 249,00 € → **247,75 €** | Frais d'achat payés en BNB : 0,01 BNB × PRU BNB 250 € = 2,50 € ; coût ETH = 1 500 + 2,50 = 1 502,50 € ; vente 0,5 ETH : (1 000 − 1) − 1 502,50 × 0,5 = **247,75 €** | `src/core/portfolio-engine/ledger.ts` (case BUY : frais crypto d'un autre token capitalisés) | `characterization.test.ts` |
| C2 | Année fiscale, mois (revenus de staking, dossier fiscal, 2086) | découpage UTC → **heure de Paris** ; jeu de référence inchangé (opérations à 10 h UTC) | 31/12/2023 23 h 30 Paris = 22 h 30 UTC → avant : 2023 (OK par chance) ; 01/01/2024 00 h 30 Paris = 31/12/2023 23 h 30 UTC → avant : **2023** (faux), après : **2024**. Bornes 2024 : [2023-12-31T23:00Z, 2024-12-31T23:00Z) | `src/core/dates.ts` (`yearOf`, `monthKey`, `yearBounds`) ; `src/core/tax/france.ts` ; `src/services/app.ts` (rapport fiscal) | `core-dates-result.test.ts` |
| C3 | Taux d'imposition affiché dans le rapport fiscal | « 31,4 % » écrit en dur → **taux de l'année** depuis `ratesFor(year)` : 30 % pour 2023-2024, 31,4 % à partir de 2025 | PFU = 12,8 % + prélèvements sociaux ; PS 17,2 % jusqu'aux gains 2024, 18,6 % pour les gains réalisés à partir de 2025 (LFSS 2026, CSG 10,6 % ; sources : Que Choisir, Boursorama, consultées le 07/11/2026). Le texte affichait 31,4 % pour des gains 2023 : faux | `src/core/tax/france.ts` (`ratesFor`, source unique datée) ; `src/services/tax-dossier.ts` | `taxdossier.test.ts` + contrôle du texte du PDF |
| C4 | Explication des soldes on-chain (réserve de rattachement) ; PRU ATOM, OSMO | Coût ATOM 669,90 € → **579,13 €** ; PRU ATOM 9,5714 → **8,2745 €** ; coût OSMO 95,71 → **94,79 €** ; valeur et résultat **inchangés** (659,92 €) | Les 15 ATOM en surplus sur l'adresse Hub étaient « expliqués » par un reste calculé sur Binance, sans aucun retrait pour le prouver (décision 10). Désormais seuls les départs prouvés (retrait réel dont l'arrivée n'est pas visible, import sans wallet) peuvent expliquer un solde. Le surplus d'une adresse qui stake devient « rewards estimés » (décision 6, étiquetés, étalés de la première arrivée visible à aujourd'hui) ; le reste Binance (40 ATOM) sort au coût, sans rien expliquer. Écart ATOM : 15 × 9,5714 − part des 15 rewards estimés dans la dilution = −90,77 €. OSMO : l'échange du 01/07/2023 emporte un coût moyen dilué par les rewards estimés déjà accumulés à cette date | `src/services/app.ts` (réserve `pool` des corrections on-chain) | `characterization.test.ts` (258 tests verts) |
| C5 | Tokens d'origine inconnue ; PRU | Lots à coût 0 € **sans distinction** → marqués **« [coût manquant] »**, exclus du PRU, signalés (« dont X à coût manquant », alerte « Origine à justifier ») ; restes calculés sur un exchange signalés « Écart non expliqué » au lieu d'être retirés en silence | Brief : jamais 0 € en silence. Exemple (navigateur) : adresse Osmosis à 300 OSMO pour 200 expliqués → « 100 OSMO arrivés sans achat retrouvé », PRU calculé sur les 200 connus (0,50 €) au lieu de 300 (0,33 €) | `src/services/app.ts` (`missingCost`, marqueur) ; `src/core/cost.ts` (`costSplit(p, missing)`) ; `src/ui/alerts.tsx` ; `src/ui/pages/Portfolio.tsx` | Playwright (`/tmp/miss.mjs`, sortie vérifiée) |
| C6 | Méthode de PRU | 3 méthodes (coût moyen, FIFO, LIFO) × 2 modes d'échange, au choix → **une seule** : coût moyen pondéré, frais inclus, report du coût ; anciens réglages sans effet | Décision 5 : le PRU ne doit dépendre d'aucun réglage. Jeu de référence inchangé (il utilisait déjà la méthode retenue) ; THETA obtenu avec un airdrop gratuit : 412,89 € quel que soit l'ancien réglage | `src/services/app.ts` (`engineOpts`) ; `src/ui/pages/Settings.tsx` ; page « Comment ça marche » mise à jour | `carryover.test.ts`, `characterization.test.ts` |
| C7 | Valeur du portefeuille : comptes d'exchange **actifs** | Par défaut **inchangé** (compte inactif : avoirs hors valeur, comme avant ; caractérisation identique). Compte déclaré actif : ses avoirs calculés comptent. Exemple : 60 ATOM sur l'adresse + 60 sur OKX à 5 € → 300 € → **600 €** | Un exchange ne se lit pas sur une blockchain : avoirs = entrées − sorties du compte (achat 20, transfert reçu 40). Le transfert adresse → compte garde le coût (coût total 300 + 200 = 500 €, inchangé par le transfert). Contrôle : solde relevé 55,5 → écart +4,5 signalé | `src/services/app.ts` (`outOfScopeExits`, `exchangeAccounts`, `setExchangeActive`, `setDeclaredBalance`) | `exchangeaccount.test.ts`, `tests/e2e/exchange.mjs` |
| C8 | Envois vers mon compte d'exchange | Envoi vers une adresse inconnue : **sortie** (inchangé par défaut) → si l'utilisateur l'associe à son compte, ou si l'adresse de dépôt est enregistrée : **transfert interne**. Exemple : 100 ATOM, 40 envoyés vers OKX → valeur 300 € → **500 €**, coût 300 € inchangé | Règle appliquée à chaque rebuild (réversible) : par association explicite (`cex_tx:<id>`) ou par adresse de dépôt (`cex_deposit:<compte>`), lue dans « Vers <adresse> » de l'envoi. Le second envoi vers la même adresse est reconnu sans action | `src/services/app.ts` (`destinationOf`, `markSentToOwnAccount`, règle 00 des rapprochements) | `cexdeposit.test.ts`, `tests/e2e/cex.mjs` |
| C9 | Opérations sur un compte ; saisie doublée par un import | Nouvelles : « j'ai donné / j'ai reçu » → achat (€ donnés), vente (€ reçus) ou échange (report du coût). Exemple OKX : 600 THETA (PRU 1,50 €) → 2 TAO, puis 200 € → 0,65 TAO : coût TAO **1 100 €**. Saisie puis import de la même opération : **compté une fois** (200 € versés, pas 400) | Échange : coût du token donné reporté (600 × 1,50 = 900 €) ; achat : 200 € ; total 1 100 €. Anti-doublon : même compte, même type, même token, quantité à 0,5 % près, à 36 h près → la saisie manuelle s'efface au profit de l'import (règle « 000 », réversible) | `src/services/app.ts` (`addAccountOperation`, règle 000) | `accountops.test.ts`, `tests/e2e/operation.mjs` |
| C10 | « Ton staking » : valeur par token | Valeur **totale** du token → valeur de la part **stakée**. Exemple : 630 INJ dont 200 stakés à 6,77 € : 4 265,10 € → **1 354,00 €** ; la somme des lignes égale désormais l'en-tête « X € stakés » | Le libellé et l'en-tête parlent du staké ; la ligne affichait quantité totale × cours | `src/ui/staking-status.tsx` | `tests/e2e/stakingvalue.mjs` |
| C11 | Gain latent d'une position avec des lots à coût manquant | Lots sans coût comptés à 0 € dans le gain → **exclus**. Exemple : 120 tokens dont 20 à coût manquant, cours 1,00 €, coût connu 80 € : +40 € (+50 %) → **+20 € (+25 %)** | Gain = quantité à coût connu × cours − coût = 100 × 1,00 − 80 = 20 €. Cohérent avec C5 (PRU sur les lots connus) | `src/ui/pages/Portfolio.tsx` (`knownGain`) | `tests/e2e/knowngain.mjs` |
| C12 | Vault : déposé, valeur actuelle, gagné | Nouveau. Exemple : dépôts 100 + 9,1785 USDC → 98 + 8,8945 parts ; 1 part = 1,0286 USDC : déposé **109,18**, valeur **109,95**, gagné **+0,77 USDC (+0,71 %)** | déposé = Σ dépôts − Σ retraits (token du vault) ; valeur = parts à dépôt connu × valeur d'une part (lue sur le contrat) ; gagné = valeur − déposé. Coût en euros : suit la chaîne rewards → USDC → parts (0 € si payé avec des rewards) | `src/services/app.ts` (`vaultPerformance`, `vaultDepositSymbol`) | `vaultperf.test.ts`, `tests/e2e/vault.mjs` |
| C13 | Vault alimenté par des rewards ; dépôts déclarés | Nouveau. Exemple (12 dépôts relevés sur le vault, 124,53 USDC ; 122,90 parts ; 1 part = 1,0286) : déposé **124,53**, valeur **126,41**, gagné **+1,89 USDC**. Avec la règle : coût des parts 12,50 € → **0,00 €**, coût ATOM inchangé (2 500 €), versé et valeur inchangés | Règle « payé avec mes rewards » par token PRODUIT : dans l'échange, les tokens donnés sortent à coût nul, le coût reste sur le token d'origine. Dépôts manquants : échanges « token déposé → parts », parts inexpliquées du solde réel réparties au prorata des montants | `src/core/portfolio-engine/ledger.ts` (`rewardFunded`, `disposeAsRewards`) ; `src/services/app.ts` (`declareVaultDeposits`, `setRewardFunded`) | `vaultdeposits.test.ts`, `tests/e2e/vaultdeposits.mjs` |
| C14 | Vault « alimenté par mes rewards » puis dépôt en euros | Avant : la règle s'appliquait à TOUS les dépôts, futurs compris (un dépôt en euros serait sorti à 0 €). Après : limitée à une date (dernier dépôt connu par défaut). Exemple : 200 € → 200 USDC → 194,2 parts le 01/12 : parts **200,00 €** de coût, « Tu as versé » **+200 €** | Le dépôt postérieur suit le report du coût : USDC acheté 200 € → parts à 200 € | `src/core/portfolio-engine/ledger.ts` (`rewardFunded` : token → date) ; `src/services/app.ts` (`setRewardFunded`, `setRewardFundedUntil`) | `vaultdeposits.test.ts` |
| C15 | Classement des tokens sans arrivée visible | THETA présent sur l'adresse Theta, historique non lu : « airdrop de genèse » (coût 0, compté en airdrop) → **jamais un airdrop** ; origine à justifier ou rattachement à un retrait prouvé | Une allocation de genèse n'existe que sur une chaîne Cosmos, et l'absence d'arrivée ne prouve rien si l'historique n'a pas été lu (`history_unread:<wallet>` mémorisé à chaque synchro) | `src/services/app.ts` (règle `genesis`) | `thetanoairdrop.test.ts` |
| C16 | « Rewards d'abord » par défaut sur tous les tokens ; frais compris | Avant : coût moyen, règle à activer token par token, frais toujours au coût moyen. Après : échanges **et frais** pris d'abord dans les rewards et airdrops (coût 0), sur tous les tokens (exceptions par token). Jeu de référence : coût ATOM 579,13 → **614,01 €** (PRU 8,2745 → **8,7729**) ; OSMO obtenu contre des ATOM 94,79 → **39,97 €** (PRU 0,4740 → **0,1999**) | Les ATOM échangés contre de l'OSMO viennent d'abord des rewards (0 €) : l'OSMO reprend un coût plus faible, les ATOM achetés gardent le leur | `RewardsFirstSet` (app.ts, `engineOpts`), `applyFee` (ledger.ts) | `characterization.test.ts`, `restake.test.ts` |
| C17 | Rewards de stETH (rebase Lido) | Avant : un seul « rendement estimé » sans date (écart entre le solde réel et l'historique), absent de Performance et de Fiscalité. Après : rewards **datés**, un par mois, = solde de stETH du wallet × (croissance de chaque rebase − 1). Exemple : 10 stETH reçus le 10/03, rebases ×1,0001 le 20/03 et le 02/04 : **0,001 stETH en mars, 0,0010001 en avril** (le rebase du 01/03 ne compte pas) | Événements TokenRebased du contrat stETH (Blockscout) : croissance = (éther/parts après) ÷ (éther/parts avant). Le solde réel reste la référence : l'estimation ne couvre plus que le reste (périodes avant Lido V2, mai 2023) | `src/services/app.ts` (`lidoRebases`, `syncLidoRewards`) | `lidorewards.test.ts` |
| C18 | Tokens valorisés en plus ; décimales d'allETH | Nouveau : **hATOM** (staking liquide de Hydro) = taux de change du contrat × cours de l'ATOM (ex. 1 hATOM = **1,002 ATOM** ; 4 hATOM → 4,008 ATOM). Tokens Cosmos sans fiche CoinGecko mais échangés sur Osmosis (PHOTON, SPICE, allETH…) : cours d'Osmosis en $ ÷ cours de l'euro. STARS migré sur le Cosmos Hub : cours de STARS. WHALE : cours CoinGecko. allETH lu à 6 décimales au lieu de 18 : 27 115 378 154 → **0,027115** allETH (quantités divisées par 10¹² une fois) | Requête `state` du contrat hATOM : `exchange_rate`, `bond_denom` = uatom ; taux accepté seulement entre 0,5 et 5. Osmosis : `sqs.osmosis.zone/tokens/prices`, sans historique (valeur actuelle seulement) | `src/blockchain/cosmos/vaults.ts` (`pickRate`) ; `src/prices/defillama.ts` (`sqs:`) ; `src/blockchain/cosmos/connector.ts` (`knownFactoryExponent`) ; `src/services/app.ts` (`fixKnownDecimals`) | `hatom.test.ts` |
| C19 | Plus aucun reward estimé sur le Cosmos Hub (et Osmosis) | Avant : un surplus on-chain sur une adresse qui stake devenait des « rewards estimés » (ex. un surplus de quelques centaines d'ATOM sur une adresse qui stake). Après : **0 estimé** ; le surplus devient un **écart non expliqué** à coût manquant (exclu du PRU), et une relecture complète de l'historique depuis le serveur d'archive est programmée (une fois par semaine au plus) pour retrouver les vraies transactions. Rewards ATOM comptés : uniquement ceux lus transaction par transaction ; recoupés avec un explorateur public — concordant | Réseaux avec serveur d'archive (`ARCHIVE_REST`) ; ailleurs l'estimation plafonnée reste Jeu de référence : `STAKING_REWARD atom 15` → `TRANSFER_IN atom 15 coût=0` ; ATOM coût moyen 8,772869 → 8,679421 €, coût 614,01 → 607,47 € ; token payé avec ces ATOM : 0,199858 → 0,251250 €, coût 39,97 → 50,25 € (les 15 ATOM ne sont plus des rewards gratuits utilisables par la règle « payé avec mes rewards ») | `src/services/app.ts` (ajustements, `scheduleArchiveRereads`, `archive_reread:<wallet>`) | `global.test.ts`, `scope.test.ts`, `estimatedspread.test.ts` (Akash) |
## Points vérifiés sans correction
| Point du brief | Constat | Preuve |
|---|---|---|
| Précision | Montants et quantités en décimal exact (`Dec`, BigInt, 18 décimales) dans tout le domaine ; arrondi à l'affichage. Les `Number()` restants servent aux tris, aux durées et à l'affichage (taux de conversion €→$/₿ : repli cohérent, le formatage repasse en € si le taux manque) | `src/core/decimal/decimal.ts` ; revue des 51 occurrences |
| Unités Cosmos | Exposant lu dans la métadonnée de chaque denom (uatom → 6 décimales, aevmos → 18) ; denoms IBC résolus par la trace | tests `cosmos-parser`, `denoms` existants |
| Transferts internes | Jamais achat, vente ni plus-value (retrait Binance → Keplr, IBC entre wallets) | jeu de référence : versé et plus-value inchangés par r04-r09 |
| Fiscalité 2086 | PV = (C − frais) − PTA × C ÷ V ; PTA diminué des fractions consommées ; échanges crypto ↔ crypto non imposables ; seuil 305 € (`france.ts:72`) | jeu de référence : 81,58 € attendu = obtenu |
| Versé | 1 518,50 € attendu = obtenu | caractérisation |
| Totaux | Décomposition du résultat : somme exacte | `core-dates-result.test.ts` |

## Restant (non corrigé, documenté)
- Ventilation de la valeur globale V (2086) pour les tokens d'origine à justifier : exclus (décision prise en autonomie : on ne devine pas une date), signalés par l'alerte « Origine à justifier ».
- Recoupement avec `Performances_Actifs_Financiers.ods` : à faire sur les données réelles de l'utilisateur (le tableur ne contient pas le jeu de référence).

## V1.25.0 — « Gagnés ce mois-ci » (accueil, bloc staking)
- Avant : somme des rewards REÇUS (claims datés du mois). Un claim du 3 ramassant des semaines de rewards comptait entièrement dans le mois.
- Après : réclamés depuis le 1er + à réclamer maintenant − à réclamer le 1er (relevé `pending_log` tenu à chaque synchro, un point par tranche de 3 h, 100 jours). Sans relevé à ±2 jours du 1er : mesuré depuis le premier relevé du mois et ramené au mois écoulé, marqué « estimé ». Sans aucun relevé : répartition des claims (`earnedByMonth`), « estimé ».
- Exemple inventé (tests/earned-thismonth.test.ts) : 40 à réclamer le 1er, claim de 45 le 3, 12 à réclamer le 16 → 17 gagnés (avant : 45).
- Valeur, résultat, PRU et fiscalité : inchangés (affichage seul ; snapshot de référence identique).

## V1.25.1 — Tokens gagnés par mois (graphique de l'accueil) et « Gagnés ce mois-ci »
- Avant : vue « Gagnés » = claims répartis sur la durée depuis le claim précédent du même wallet (les barres bougeaient d'un mois à l'autre).
- Après (`stakingTokensByMonth`) : par mois et par token, versés dans le mois + à réclamer en fin de mois − à réclamer en début de mois (relevé à ±36 h, sinon 0). Aucune répartition.
- Exemples inventés (tests/earned-thismonth.test.ts) : 40 à réclamer le 1er, claim de 45 le 3, 12 à réclamer le 16 → 17 ; sans relevé : 45 + 12 = 57 (≈).
- Valeur, résultat, PRU, fiscalité : inchangés.

## V1.33.0 — Gains de trading de dérivés (futures, perpétuels : dYdX, Hyperliquid, exchanges importés)
- Avant : un gain du jour entrait à 0 € (`costBasisOverride: "0"`). Les tokens gagnés apparaissaient donc DEUX fois dans la décomposition du résultat : en plus-value latente des « Tokens détenus » et dans « Trading », une ligne « Ventes et frais » négative compensant l'écart.
- Après (ledger, `isTradingResult`) : un gain de trading entre à son cours du jour (valeur remplie par la valorisation) et compte comme résultat réalisé ; aucun capital versé ajouté. Les pertes ne changent pas (tokens partis pour 0 €).
- Exemple inventé (tests/derivatives.test.ts) : 1 000 USDT achetés 900 €, +100 USDT de gain futures puis −30 USDT de perte, USDT à 0,90 € → résultat 63 € (inchangé). Décomposition avant : Tokens détenus +87,55 · Trading +63,00 · Ventes et frais −87,55 ; après : 0,00 · +63,00 · 0,00. Prix de revient des USDT : 875,45 € → 963,00 €.
- Valeur, résultat total, capital versé et fiscalité (annexe 2086, méthode du portefeuille global) : inchangés. Snapshot de référence identique (aucun dérivé dedans).
- Futures importés (relevé Binance : comptes Futures / Options ; exports de résultats Bybit, Binance, OKX, Bitget…) : un résultat par jour et par monnaie de règlement, somme exacte du fichier ; jamais rapprochés d'un transfert ; total fiscal « en dollars » limité aux stablecoins (un contrat inverse réglé en BTC est montré à part).

## V1.33.1 — Corrections après expertise indépendante (simulation inventée : tests/sim/scenario.test.ts)
Scénario inventé 2025 : Binance (spot, Earn, futures, une vente de 0,01 BTC pour 600 €), Bybit (futures), Hyperliquid (synchro simulée), lease Nolus (4 SOL, apport 100 USDC + emprunt 400), relevé bancaire factice (5 000 € versés).
- Case 212 (valeur globale avant la vente) : 5 155,84 € → **5 655,84 €** (le SOL du lease, en dépôt à ton nom, est un actif détenu ; la dette n'est pas déduite, art. 150 VH bis III). Plus-value : 78,98 € → **124,99 €**. Le lease est daté à son ouverture (avant : aujourd'hui), au cours de l'USDC de ce jour-là.
- « Mes versements » : résultat +176,30 € → **+1 303,70 €** (1 127,40 € restés en euros sur Binance comptés, solde exact d'après le relevé) ; fin 2025 −171,96 € → **+627,44 €** (dette du lease déduite de la courbe, SOL au cours du jour).
- Gain de futures importé (Bybit) : valorisé dès l'import ; décomposition du résultat 1 020,76 / 176,64 / 106,30 → **979,50 / 176,64 / 147,56** ; PRU de l'USDT 0,85 → **0,92**.
- Frais prélevés sur le token acheté (0,1 ATOM sur 100) : inclus au prix de revient (PRU frais inclus) au lieu d'une charge — coût de l'ATOM 799,20 € → **800 €** ; total coût + frais inchangé (tests/binance.test.ts : 5 800 €).
- Micro-BNC (rewards en mode « revenus ») : abattement de 34 % avec un minimum de 305 € — 10 € de rewards : base 6,60 € → **0 €**.
- Résultat total, valeur et capital versé du Dashboard : inchangés (1 303,70 € dans le scénario). Snapshot de référence : identique.

### Référence du cumul de staking

Le champ de test staking.total passait à null car la capture lisait une ancienne propriété. Il vaut désormais 47,00 sur le jeu synthétique en lisant allTime. Aucun changement de la formule du cumul.

## Imports parfaits, étape 1 — conservation des relevés Binance (22/12/2026, Claude)
Invariant testé (`tests/import-invariants.test.ts`, relevé inventé couvrant spot, convert, carte, Simple Earn, staking, launchpool, airdrop, parrainage, cashback, petits soldes, prêt crypto, frais isolés, futures) : pour chaque token, quantité retenue = somme des lignes du relevé.
- Avant → après : frais de retrait sur une ligne à part : perdus → comptés (FEE). Frais dans un 2e token ou frais d'un reward : perdus → comptés.
- Prêts (« Borrow », « Margin Loan », « Repay ») : ignorés → emprunt = entrée hors « versé », remboursement = sortie, intérêts = frais ; dette restante en fin de relevé déduite de la valeur (`exchange_debt:<compte>`, relevé le plus récent).
- Exemple inventé : emprunt 300 USDT, intérêts 1,2, remboursement 300 → USDT : 102,95 → 101,75 (= somme du relevé).

## Imports parfaits, étape 2 — réimport, ordre, prêts, Bitvavo (22/12/2026, Claude + Codex)
- Invariants 2 et 3 testés à travers toute l'application (Binance, relevé inventé) : réimport = 0 ajout ; relevés chevauchants = relevé complet ; A puis B = B puis A (quantités ET coûts).
- Dette d'un prêt : calculée sur toutes les opérations importées (emprunté − remboursé), plus sur le seul relevé le plus récent. Avant → après (inventé) : prêt 300 USDT en 2024 puis relevé 2025 sans prêt : dette 0 → 300.
- Remboursement d'un prêt : était reclassé « retrait vers un de tes wallets, toujours à toi » (tokens fantômes) → sortie réelle. Emprunt : était « coût manquant, 0 € » → coût au cours du jour.
- Bitvavo (Codex, tolérances de Claude) : montant brut déduit du montant payé, contrôlé par quantité × cours à 0,2 % près. Format réel non vérifié sur un vrai relevé.
## Relecture V1.35 — fiscalité incomplète
- Pour une cession à valorisation inconnue, y compris une année précédente, les lignes dépendantes et le report 3AN/3BN restent inconnus dans le CSV de travail ; l'export final est bloqué. La case 212 doit être strictement positive.
- Test inventé : vente de 3 ATOM dont la valeur globale manque en 2025, puis vente de 2 ATOM en 2026 ; la case 212 de 2026 est connue mais les cases 221/223/224 et le report restent à compléter jusqu'à correction de 2025.
- Les points de valorisation sont associés à leur date et les tokens dépourvus de cours sont signalés. Snapshot de caractérisation inchangé, tests ciblés réussis.

## Imports parfaits, étape 3 — même opération dans deux fichiers (22/12/2026, Claude)
- Avant → après (Bybit, inventé) : journal du compte + historique des trades → ATOM compté deux fois (19 au lieu de 12,5) → une seule fois, dans les deux ordres d'import et après réimport ; deux achats identiques à une minute d'écart restent deux achats.

## V1.36 — versements ajoutés, Coinbase, SwissBorg, Kraken (22/12/2026, Claude)
- « Mes versements » : réglage `contribution_base` (absent = ajout, "replace" = liste complète) ; l'ancien `contribution_mode` n'est plus lu. Avant → après (inventé) : 5 000 € d'achats nets + 100 € saisis → « Tu as versé » 100 € → 5 100 €. Supprimer le versement rend 5 000 €. Fiscalité, PRU et quantités inchangés.
- Espèces des exchanges : entières avec une liste complète ; en ajout, au plus à hauteur des versements ajoutés (800 € connus, 100 € ajoutés → 100 € comptés).
- Coinbase : frais comptés deux fois (51,49 € payés → 52,98 € avant, 51,49 € après) ; mise en staking = mouvement interne. SwissBorg : achat écrit avant la vente conservé. Kraken : montants en dollars convertis au cours du jour.
- Import annulé puis refait : valeurs du nouveau passage (avant : anciennes valeurs ressuscitées).
- Solana (inventé) : staking de 5 SOL puis retrait de 5,004 SOL, compte fermé → avant : envoi 5 et réception 5,004 à coût manquant ; après : aucun mouvement, 0,004 SOL de rewards. Réception de 100 USDC sur un compte de tokens déjà ouvert → avant : absente ; après : visible.

### Lot fiscal 1 — 22/12/2026 (Codex, données fictives)

| Point | Avant → après |
| --- | --- |
| A1/A2/A14 | 310 € brut, 10 € frais : seuil 310 € → 300 € (ligne 51 = somme des 218), exonéré ; 2086 limitée aux 213–218 et 51, pas de 3AN/3BN/3CN ; 3CN seulement depuis les revenus 2023. |
| A3/A20 | Achat 100 USD + frais 10 USD, taux EUR 0,8 : 110 → 88 € ; frais de cession crypto documentés 20 € : 214 = 0 → 20 € ; résultat dérivé 100 USDT à 0,8 € : 100 → 80 € même si affichage USD. Cours EUR du jour absent : à compléter, jamais parité supposée. |
| A4/A5 | Vente sans prix (0 €) → rapport incomplet ; valeur 212 saisie 200 € pour vente 400 € : 400 € inventés → à vérifier. Les fractions après une donnée bloquante sont indéterminées. |
| Cours (relecture de Claude) | Cours du jour de Paris, sinon dernier connu à 3 jours au plus avant, signalé ; jamais un jour postérieur (avant : jusqu'à 2 jours après, sans le dire). Dollar : cours de l'USDC, comme à l'import. |
| A9 | 100 € de recettes micro-BNC : estimation positive → 0 € (base nulle, abattement minimum 305 €). Reward sans cours : signalé à côté du total. Réglage staking inchangé. |
| A11/A12 | Deux ventes rapprochées : VGP 2 000 / 2 000 → 2 000 / 1 600 € ; 30 juin 22 h 30 UTC → juillet à Paris. |
| A18 | Texte CSV commençant par une formule neutralisé ; montant strictement numérique signé conservé. |
| Jeu de référence 2023 | Frais de 0,01 BNB à l'achat sans cours EUR : PV 81,58 € inchangée, frais non comptés signalés (relecture de Claude : l'oubli ne peut qu'augmenter la plus-value, il ne bloque pas). |

Sources : formulaire 2086 (notice ligne 51), CGI 150 VH bis, CGI 102 ter, FAQ DGFiP décembre 2026 p. 5–6. Tests normatifs : `tests/fiscal-lot1.test.ts`.

Limite de ce lot : une devise étrangère autre que le dollar, sans cours connu, reste à corriger dans le formulaire. Seuls les achats et ventes « à vérifier » bloquent, et seulement s'il y a une vente à calculer. Les calculs du lot 2 demeurent hors périmètre.

## Fiscalité, lot 2a — qualification explicite (22/12/2026)
- Sources : [impots.gouv.fr, comptes d'actifs numériques à l'étranger](https://www.impots.gouv.fr/actualite/modalites-de-declaration-des-comptes-dactifs-numeriques-detenus-letranger) ; [BOI-RPPM-PVBMC-30-20, § 20, 80, 100–110](https://bofip.impots.gouv.fr/bofip/11968-PGP.html/identifiant=BOI-RPPM-PVBMC-30-20-20190902). Compte ouvert, détenu, utilisé ou clos dans l'année : une déclaration par compte ; paiement : valeur réelle du bien/service ; don reçu : valeur retenue pour les DMTG ou valeur réelle à l'entrée ; don fait : fraction de capital antérieur retirée, hors cessions imposables.
- Scénario de référence additionnel, entièrement fictif (`tests/tax-lot2.test.ts`) : achat 1 000 €, don reçu 500 € → PTA 1 500 € ; don fait 600 € sur VGP 3 000 € → fraction 300 € sans plus-value ni seuil 305 ; paiement l'année suivante 800 € sur VGP 2 400 € → 800 − (1 500 − 300) × 800 / 2 400 = 400 € de PV. Avant : pas de qualification sur les simples transferts, aucune ligne 2086. Après : une seule ligne 2086 pour le paiement. Le scénario de caractérisation existant, sans qualifications, reste inchangé.
- Paramètres locaux `tax_operation:<id>` et `tax_account:<id>` persistés dans les sauvegardes ; aucune migration de schéma, aucun pays inféré, aucune valeur supposée. Les donations sont hors calcul des DMTG, à vérifier séparément. Ni soultes, ni foyer multiple, ni dérivés, ni réglage staking. Les qualifications ne modifient pas le moteur de suivi du portefeuille ; elles s'appliquent aux transactions prises en compte par le rapport fiscal.

## Cosmos : tokens « sans origine » à tort (23/12/2026)
Exemples inventés, tests `tests/shared-tx.test.ts`.
| Cas | Avant → après |
|---|---|
| Déstaking de 500 ATOM annulé (`MsgCancelUnbondingDelegation`) | Sortie de 500 + écart de 500 « sans origine » → aucune sortie, délégation de 500 |
| Robot REStake : 2 ATOM pour A et 3 pour B dans une transaction | Rewards de B perdus (même identifiant) → 2 et 3 gardés, sans doublon à la relecture |
| Envoi de 40 ATOM de A vers B, lu avant l'ajout de B | Sortie de A + 40 « sans origine » sur B → transfert interne, coût conservé |

Limite : deux wallets EVM ou Solana qui reçoivent dans la même transaction (distribution groupée) partagent encore leur identifiant.

## Réception importée puis relue par la synchro (24/12/2026, après V1.39.2)

Exemple inventé : 50 ATOM achetés 200 € sur un exchange, retirés vers un wallet, réception présente dans un fichier importé puis relue par la synchro.

| | Avant | Après |
|---|---|---|
| Réceptions comptées | 2 (transfert interne + synchro) | 1 (transfert interne) |
| Quantité affichée | 50 (ramenée au solde réel par un ajustement) | 50 |
| Coût d'acquisition | faussé : l'ajustement emportait une part du coût | 200 € |

Règle 000a de `reconcileTransfersInner` (`readTwice`) : même wallet, même transaction, même type, mêmes tokens et mêmes quantités ; une ligne importée n'en couvre qu'une. Contrôle : `tests/read-twice.test.ts`.

## Prix de revient de la page d'un token avec des tokens à coût inconnu (27/12/2026, après V1.42.0)

Exemple inventé : 100 ATOM achetés 200 €, plus 100 ATOM reçus dont le coût est inconnu.

| | Avant | Après |
|---|---|---|
| Liste des tokens | 2,00 € | 2,00 € |
| Page du token (« Tu es gagnant au-dessus de ») et Projection | 1,00 € (reçus comptés gratuits) | 2,00 € (lots connus, comme la liste) |

Sans token à coût inconnu : aucun changement. Contrôle : `tests/projection-buy.test.ts`.

### 27/12/2026 — Tokens à coût inconnu déjà vendus

Avant : quantité inconnue = cumul des entrées signalées, plafonné au solde. Le coût, lui, baissait au prorata des ventes : les deux ne correspondaient plus.
Après : la quantité inconnue baisse au même prorata que le coût, donc une vente ne change pas le prix de revient.

| Exemple inventé | Avant | Après |
|---|---|---|
| 100 inconnus, 100 vendus, 150 achetés à 2 € | 6 € | 2 € |
| 100 inconnus, 50 vendus, 150 achetés à 2 € | 3 € | 2 € |
| 100 inconnus, 100 vendus, 50 achetés à 2 € | — | 2 € |

Le gain en cours d'un token (lots connus seulement) suit la même correction. Valeur totale, résultat global, versements et impôt : inchangés (`reference.snapshot.json` identique).

### 29/12/2026 — Coût inconnu transmis dans un échange

Avant : en échangeant un token à coût inconnu, le token reçu reprenait le coût connu réparti sur TOUTE la quantité reçue ; la part inconnue disparaissait.
Après : la part inconnue suit au même prorata (échange sans valeur propre, coût reporté). Un échange à valeur connue, ou payé avec tes rewards, ne change pas.

| Exemple inventé | Avant | Après |
|---|---|---|
| 100 connus à 2 € + 100 inconnus, tout échangé contre 100 X | X à 2 € (200 € ÷ 100), aucun inconnu | X à 4 € (200 € ÷ 50 connus), 50 à coût inconnu |
| 100 inconnus échangés contre 100 X, puis 100 X achetés à 2 € | X à 1 € | X à 2 €, 100 à coût inconnu |

Valeur, coût total, versements et impôt : inchangés (`reference.snapshot.json` identique). Contrôle : `tests/moonkitt.test.ts` (audit 6).

### 30/12/2026 — Wallet suivi qui n'appartient pas à l'utilisateur

Avant : la case « Ce wallet m'appartient » décochée ne changeait que la reconnaissance des transferts ; le wallet comptait dans le total, le prix de revient, les gains, le staking et l'impôt.
Après : il en est exclu partout. Un envoi vers lui est un envoi à l'extérieur. Exemple inventé : 70 ATOM à toi et 415 ATOM suivis → total 485 avant, 70 après. Rien ne change si toutes les cases sont cochées (`reference.snapshot.json` identique).

### 02/01/2027 — Achat absent d'un relevé : le compte négatif ne retire plus rien aux autres wallets

Avant : un compte sans adresse (plateforme, saisie) ayant envoyé plus de tokens qu'il n'en avait reçu devenait négatif, et ce négatif était soustrait du total du token.
Après : l'entrée manquante est remise juste avant la sortie qui a créé le manque, à coût inconnu (`core/missing-entries.ts`). Le total d'un token est toujours la somme des soldes lus et des comptes actifs.

| Exemple inventé | Avant | Après |
|---|---|---|
| 0,1 ETH acheté (100 €), 2 ETH envoyés au coffre, 2 ETH lus sur le coffre | 0,1 ETH affiché | 2 ETH affichés, coût connu 100 €, 1,9 ETH à coût inconnu |

Impôt : même règle pour la valeur globale du portefeuille au moment d'une vente et pour les soldes au 31 décembre. Contrôle : `tests/missing-entries.test.ts`.
