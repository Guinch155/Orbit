# Suivi public, fiscalité privée

| Dépôt | Contenu |
|---|---|
| `Orbit` (public) | tout le suivi, les versions à télécharger, les listes publiées (`data/`) |
| `Orbit-fiscalite` (privé) | le dossier `src/fiscal/` : règles, rapport, dossier PDF, écrans, leurs tests |

**Pourquoi dans ce sens** : les applications déjà installées cherchent leurs mises à jour et leurs listes dans `Orbit`. Il doit rester public.

## Construire depuis le seul dépôt public
Tout fonctionne sauf la page Fiscalité, remplacée par `src/fiscal-absent/`. Tests : `npm test`.

## Construire l'application officielle
Les constructions tournent dans `Orbit`. L'étape `.github/actions/fiscal` dépose la partie privée, à la version exacte de `fiscal.ref`, grâce à une clé **de lecture seule** (`FISCAL_DEPLOY_KEY`). Si elle manque, la construction s'arrête. Les journaux sont publics : les tests fiscaux n'y écrivent que leur résultat.

## Livrer
1. Dans `src/fiscal` : enregistrer et pousser.
2. Écrire cette version dans `fiscal.ref` : `git -C src/fiscal rev-parse HEAD > fiscal.ref`.
3. Livrer `Orbit` comme d'habitude.

## À savoir
- Le code fiscal jusqu'à la V1.46 reste visible dans l'historique public.
- Une application installée contient toujours ses calculs, sous forme réduite : ce n'est pas un coffre-fort.
