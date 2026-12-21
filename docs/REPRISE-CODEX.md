# Orbit · Relais entre Claude et Codex

Codex a préparé cette série sur `codex/orbit-fiabilite`, à partir de la V1.34.2 de Claude au commit `272c966`. La V1.35.0 est une proposition de travail. Ne pas la livrer sans validation du propriétaire. La branche de référence reste `main`.

## Suivi du travail

| Sujet | Responsable de la première passe | État | Contrôle suivant |
| --- | --- | --- | --- |
| Sauvegardes et remise à zéro | Codex | Testé en simulation | Vérifier une restauration de sauvegarde ancienne factice sur Windows et Android |
| Imports, APR, Cosmos et dossiers fiscaux | Codex | Tests de régression réussis | Relire les cas d’imports partiels et de valorisations manquantes |
| Mes versements | Codex | Vérifié dans Chromium aux largeurs 390 et 1 280 px | Confirmer le choix de la base par défaut avec les utilisateurs |
| Solana et Phantom | Codex | Réponses RPC simulées | Tester sur un portefeuille de démonstration indépendant, y compris les comptes de stake fermés |
| Confidentialité et GitHub Actions | Codex | Vérification locale | Contrôler les permissions sur un dépôt de test avant activation |

À chaque reprise, vérifier la branche et le dernier commit. Mettre à jour la ligne du sujet en cours, son responsable et le test restant. Les deux assistants ne se transmettent aucun message automatiquement.

## Décisions à préserver

- La liste de versements est accessible depuis le tableau de bord et Transactions → Mes versements. Une saisie peut être corrigée ou supprimée après confirmation. L’enregistrement est attendu avant la confirmation visuelle.
- Dès la première saisie, le cumul manuel devient la référence. Si la liste est incomplète, sélectionner les achats nets. Les deux sources ne s’additionnent jamais. Supprimer la dernière saisie rétablit le calcul automatique. Le détail par token conserve sa base de coût. La saisie ne crée aucune transaction et ne change ni le solde de tokens ni le calcul fiscal.
- Les serveurs Solana sont essayés à tour de rôle. Les lacunes restent signalées. Les opérations suivantes peuvent apparaître avant la reprise de la signature manquante. Les soldes déjà en mémoire sont conservés en cas de réponse partielle. Une réception crypto ne permet pas à elle seule de connaître un achat bancaire ou son prix. Utiliser un relevé ou une saisie pour cet achat.
- L’import générique distingue les opérations selon leurs caractéristiques. Une cession sans valorisation suspend les calculs et exports qui en dépendent. Les contrôles techniques ne valident pas la conformité fiscale.
- Les mises à jour automatiques et le chargement des registres et logos GitHub ont des réglages distincts. Désactiver les registres peut limiter la découverte des réseaux et des tokens. Les requêtes vers les autres fournisseurs de prix et les nœuds publics existent toujours dans l’application standard.
- Conserver le contact et les adresses de dons du projet. Aucune adresse de test ne prouve l’identité de son propriétaire. Garder hors du dépôt les conversations, captures, sauvegardes, secrets, journaux et données des utilisateurs. Ne pas inclure de lien de session dans les commits.

## Maintenance et retour à la version de référence

L’ancien workflow de nettoyage sur `main` peut supprimer les autres branches. Ne pas l’exécuter pour effacer des tests. La variante de cette branche ne supprime plus les branches, mais sa maintenance manuelle reste destructive pour les versions et les journaux. Le nouveau fichier `cleanup-diagnostics.yml` cible les exécutions terminées de Diagnostic historique une fois présent sur la branche par défaut. Laisser `ORBIT_CLEAR_BUILD_LOGS` désactivé pour garder les journaux de builds. Aucune purge de l’historique n’est demandée.

Pour reprendre la V1.34.2, ouvrir le dossier de référence ou un autre dossier de travail à partir de `272c966`. Conserver les changements non validés sur leur branche. Ne pas réinitialiser une copie en cours de travail. Le changement de branche ne restaure aucune donnée applicative.

## Vérification reproductible

Dans un dossier de travail distinct avec Node.js 24 et les dépendances du fichier de verrouillage, exécuter les commandes suivantes.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx tsc --noEmit -p tsconfig.json
npm run typecheck
node --import tsx --test tests/*.test.ts
npm run build
node scripts/build-single.mjs
```

Dans la version navigateur, ajouter deux versements de démonstration à des jours différents. Vérifier la somme et les paliers de la ligne pointillée, puis modifier le dernier versement. Annuler une suppression, la confirmer ensuite et recharger aussitôt. Basculer entre les deux bases. Le nombre de transactions du portefeuille doit rester stable.
