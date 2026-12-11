# Plan de refonte

## Décisions (validées le 06/11/2026)
| # | Question | Décision |
|---|---|---|
| 1 | Version de référence | Dossier source du 06/11/2026 19:06 |
| 2 | Git | Dépôt **local**, invisible pour l'utilisateur : filet de sécurité (annuler une étape précise). `main` = état initial, travail sur `refonte/pro`. |
| 3 | Sources externes | **Ne rien supprimer qui serve la fiabilité : vérifier.** Chaque donnée externe (Skip:Go, Blockscout, exports) est recoupée avec la chaîne ; ce qui ne se recoupe pas est signalé, jamais caché. |
| 4 | Cible | **Tauri (application Windows) en priorité** : pas de restriction CORS → nœuds d'archive lisibles → historique complet. HTML autonome conservé comme sortie secondaire du même code. |
| 5 | PRU | **Une seule méthode** : coût moyen pondéré, report du coût lors des échanges. FIFO, LIFO et mode « valeur de marché » retirés. Règle « payé avec mes rewards » conservée. Page « Comment ça marche » à mettre à jour. |
| 6 | Rewards anciens introuvables | Conservés, **étiquetés « estimés »**. |
| 7 | Taux fiscaux | Vérifiés sur sources officielles, centralisés avec date d'effet. |
| 8 | Logo | Conservé dans le même esprit (orbite), **redessiné sobre et professionnel**. |
| 9 | Restes inexpliqués (ex. un reste calculé sur Binance alors que le compte est vide) | **Aucune supposition** : affichés « écart non expliqué », jamais retirés ni attribués d'office. Ils se résorbent quand un wallet ou un import les explique plus tard. |
| 10 | Tokens d'origine inconnue sur une adresse | Plus de rattachement automatique à un reste Binance. Affichés « origine à justifier » (coût d'acquisition manquant), jamais 0 € en silence. Les achats Transak sont déjà importés : ce qui reste inexpliqué vient d'ailleurs. |

## Phases
- **Phase 1 — Filet de sécurité** : jeu de données déterministe calculé à la main ; tests de caractérisation (comportement actuel figé) ; puis extraction des formules hors de `app.ts` vers `src/core` (une implémentation par formule), à comportement constant.
- **Phase 2 — Calculs** : `VERIFICATION_CALCULS.md` ; priorité aux critiques 1-3, fiscalité, recoupement avec `Performances_Actifs_Financiers.ods`.
- **Phase 3 — Fonctionnel** : matrice + Playwright + IPC Tauri simulé + mesures de temps.
- **Phase 4 — Dette** : erreurs avalées, découpage d'`app.ts`, code mort, permissions Tauri.
- **Phase 5 — Interface** : tokens de design, suppression émojis / dégradés / ombres, chiffres tabulaires, logo.

## Journal
- 06/11 — Phase 0 validée. Dépôt local créé (`b1a7ccf`). Brief, audit et plan enregistrés.
- 06/11 — Phase 1, étape 1 : jeu de référence + calcul à la main + caractérisation (255 tests verts). 4 écarts relevés (voir JEU_DE_DONNEES.md).
- 07/11 — Décisions 9 et 10 (écarts non expliqués, origine à justifier). Phase 1 étape 2 entamée : `src/core/dates.ts` et `src/core/result.ts` extraits (calcul sorti de l'UI) ; caractérisation inchangée ; 257 tests verts.
- 07/11 — Phase 1 étape 2 terminée : `core/cost.ts`, `core/cost-origins.ts`, `core/staking-income.ts`, `core/estimated.ts`, `core/history-inputs.ts` extraits d'`app.ts` (lecture des données dans le service, calcul dans le domaine). Caractérisation inchangée ; 257 tests verts ; build et pages OK.
- 07/11 — Phase 2 (C1-C6), Phase 3 (matrice + e2e), Phase 4 (erreurs consignées, Analytics, CSP), Phase 5 (interface sobre, logo) ; barrière de lecture (état intermédiaire). 260 tests verts. Rapport final : RAPPORT_FINAL.md.
