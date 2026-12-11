# Moteur financier

Code : `src/core/`. Pur TypeScript, sans réseau, base ni interface : le même code tourne sur Windows, Android, ou un futur serveur.

## Principe : les transactions sont la seule vérité

Aucun solde n'est stocké comme vérité. Positions, cost basis, P&L et performance sont **recalculés** en rejouant les transactions dans l'ordre chronologique (`PortfolioLedger`). Un historique incohérent ne peut donc pas produire un solde « figé » faux : corriger une transaction corrige tout.

Ordre de rejeu : date, puis entrées avant sorties à date égale, puis identifiant (déterministe).

## Arithmétique exacte

Tous les montants passent par `Dec` (BigInt, 18 décimales, arrondi au plus proche pair). Ils sont stockés en TEXT dans SQLite. Les `number` JavaScript ne servent qu'à l'affichage.

## Règles par type de transaction

| Type | Quantité | Cost basis | Capital investi | P&L |
|---|---|---|---|---|
| BUY | + | + montant payé + frais fiat | + | — |
| SELL | − | − part cédée | − produit net | réalisé = produit − frais − basis cédé |
| SWAP A → B | A −, B + | A − basis cédé ; B + valeur de marché | inchangé | réalisé sur A = valeur − basis cédé |
| STAKING_REWARD | + | **0** | **inchangé** | — (valeur à réception enregistrée) |
| AIRDROP | + | 0 | inchangé | — (catégorie séparée du staking) |
| INTERNAL_TRANSFER | répartition entre wallets | inchangé | inchangé | aucun |
| DEPOSIT / TRANSFER_IN | + | coût d'acquisition indiqué, sinon valeur de marché | + même montant | — |
| WITHDRAWAL / TRANSFER_OUT | − | − part cédée | − valeur sortie | réalisé = valeur − basis |
| DELEGATE / UNDELEGATE / REDELEGATE | inchangée (les tokens restent à toi) | — | — | frais seuls |
| FEE | − | − part consommée → frais | — | — |

**Frais.** Payés en fiat : intégrés au coût d'achat ou déduits du produit de vente. Payés en crypto : les tokens consommés sortent du pool et leur cost basis est comptabilisé en « frais ».

**Swap sans valeur connue.** Le cost basis est reporté tel quel sur l'actif reçu, sans P&L réalisé, avec un avertissement.

## La règle du staking

> Un staking reward augmente le nombre de tokens détenus, n'augmente pas le capital investi, et a un cost basis de 0 €. Sa valeur de marché à la réception est enregistrée séparément.

Exemple (testé, `tests/engine.test.ts`) :

```
4 000 ATOM achetés 20 000 €   → moyenne 5,00 €
+ 300 ATOM de staking (1 200 € à réception)
= 4 300 ATOM, capital 20 000 €, cost basis 20 000 €, moyenne 4,6512 €
```

Chaque actif suit un « seau » de revenus (staking, airdrop) : quantité reçue, valeur à réception, quantité encore détenue, produit des cessions attribuable. Lors d'une cession, ces tokens sortent **au prorata** de la quantité détenue : on ne peut pas savoir lesquels partent, et le prorata est la seule règle neutre, cohérente avec le coût moyen.

## Identité comptable (garantie)

```
valeur actuelle − capital net investi  =  P&L réalisé + P&L latent − frais
                                        =  contribution des prix
                                         + contribution du staking
                                         + contribution des airdrops
```

- Capital net investi = capital injecté (achats, dépôts) − capital récupéré (ventes, sorties).
- Contribution du staking = valeur actuelle des tokens de staking encore détenus + produit des cessions qui leur revient.
- Contribution des prix = P&L total − staking − airdrops.

Rien n'est compté deux fois : les deux décompositions ont toujours le même total. C'est vérifié sur 300 scénarios aléatoires de 40 transactions (swaps, ventes, frais, transferts internes…).

## Prix manquants

Un actif sans prix est compté **à son coût** (P&L latent nul) et le rapport est marqué incomplet. L'application ne plante jamais et n'invente jamais de prix.

## Indicateurs

- **ROI** = P&L total / capital injecté.
- **TWR** (rendement pondéré dans le temps) : sous-périodes chaînées ; les apports et retraits de capital sont neutralisés, les rewards de staking font partie du rendement.

## Ce que le moteur ne fait pas

- **Fiscalité.** Toutes les données utiles sont conservées (date, quantité, prix et valeur à réception, frais, cost basis, hash), mais aucun calcul fiscal n'est fait. Il devra rester un module séparé.
- **Plusieurs devises.** Une devise de référence par portefeuille, verrouillée dès la première transaction.
