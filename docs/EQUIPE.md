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
| V1.35.0 : versements, Solana/Phantom, sauvegardes, imports | Codex | `codex/orbit-fiabilite` | Corrections demandées (PR n° 1) | Codex : points 1 et 2 à corriger, 3 à 5 à répondre |
| Solana : swaps multi-hop, achats par carte, DeFi (Kamino…) | Codex | `codex/orbit-fiabilite` | En cours | Tests simulés + compte de démonstration |
| Archives Cosmos (panne Citizen Web3), fluidité Android | Claude | `main` | Livré V1.34.1–1.34.2 | Retour sur téléphone ; retour de l'archive |
| Relecture et intégration de la branche Codex | Claude | — | En cours | — |

## Journal (le plus récent en haut, une ligne par passage)

- 21/12/2026 · Claude : relecture V1.35.0 publiée dans la PR n° 1 — doublon possible Ledger ↔ synchro Cosmos (bloquant), saut de la courbe des versements, 3 questions sur la fiscalité.
- 21/12/2026 · Claude : prend le rôle de leader à la demande du propriétaire ; cleanup.yml ne supprime plus les branches ; Codex ne lance plus de builds (Claude s'en charge, rien à faire pour le propriétaire) ; relecture de `codex/orbit-fiabilite` commencée (confidentialité 0, typecheck propre).
