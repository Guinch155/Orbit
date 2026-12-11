# Jeu de données de référence

Fichier : `tests/fixtures/reference.ts` · capture : `tests/fixtures/capture.ts` · instantané figé : `tests/fixtures/reference.snapshot.json` · test : `tests/characterization.test.ts`.
« Maintenant » figé au 06/11/2026 12:00 UTC. Aucun réseau : cours simulés.

## Opérations
| # | Date | Wallet | Opération | Cas couvert |
|---|---|---|---|---|
| r01 | 10/01/2023 | Binance | Achat 100 ATOM, 1 000 € + 5 € de frais (EUR) | versement, frais inclus |
| r02 | 15/01/2023 | Binance | Achat 0,05 BNB, 12,50 € | |
| r03 | 01/02/2023 | Binance | Achat 1 ETH, 1 500 €, frais 0,01 BNB | frais payés en BNB |
| r04-r05 | 01/03/2023 | Binance → Keplr Hub | Retrait 59,99 ATOM + 0,01 ATOM de frais (même hash) | transfert interne |
| r06-r07 | 01/04 et 01/05/2023 | Keplr Hub | Rewards 2 ATOM (20 €) et 3 ATOM (27 €) | staking |
| r08-r09 | 01/06/2023 | Hub → Osmosis | IBC 10 ATOM | transfert interne IBC |
| r10 | 01/07/2023 | Osmosis | Échange 10 ATOM → 200 OSMO | crypto ↔ crypto (non imposable) |
| r11 | 01/08/2023 | Binance | Vente 0,5 ETH, 1 000 €, 1 € de frais | cession imposable (2086) |
| r12 | 01/09/2023 | Keplr Hub | Airdrop 50 TOKENX (aucun cours) | prix manquant |
| — | aujourd'hui | Keplr Hub | Solde réel 69,99 ATOM stakés (+ 0,5 à réclamer) | 15 ATOM d'origine inconnue = coût manquant |

Cours actuels : ATOM 8 €, ETH 2 000 €, BNB 300 €, OSMO 0,50 €, TOKENX aucun. Cours au 01/08/2023 : ATOM 9 €, ETH 1 800 €, BNB 230 €, OSMO 0,40 €.

## Calcul à la main (indépendant d'Orbit, script `docs/refonte/expected.py`)
Règles : coût moyen pondéré ; frais inclus dans le coût (y compris en BNB) ; rewards et airdrops à 0 € ; échange = report du coût ; formule 2086 : PV = (C − frais) − PTA × C ÷ V.
```
ATOM total                                   109.99
dont origine inconnue (coût manquant)       15.00
ETH                                          0.5
BNB                                          0.04
OSMO                                         200
TOKENX (sans cours)                          50
Valeur actuelle (hors TOKENX)                1991.92
Euros versés (achats, frais compris)        2517.50
Euros récupérés (vente nette)             999.00
Versé net                                   1518.50
Résultat = valeur − versé net            473.42
Coût ATOM (lots connus)                     909.19
Quantité ATOM à coût connu                94.99
PRU ATOM (lots connus)                       9.5714
Coût OSMO (reporté de l'ATOM)              95.71
PRU OSMO                                     0.478569
Coût ETH (frais BNB inclus)                 1502.50
PRU ETH restant                              1502.50
Plus-value réalisée ETH (suivi)            247.75
Coût BNB restant                            10.00
PRU BNB                                      250.00
2086 · prix de cession                      1000.00
2086 · frais                                1.00
2086 · valeur globale V                     2744.11
2086 · PTA                                  2517.50
2086 · fraction de PTA                      917.42
2086 · plus-value                           81.58
2086 · PTA restant                          1600.08
2086 · variante : V avec les 15 ATOM        2879.11
2086 · variante : plus-value                124.60
```

## Comparaison avec Orbit (état initial, figé par la caractérisation)
| Indicateur | Attendu | Orbit | Statut |
|---|---|---|---|
| Versé net | 1 518,50 € | 1 518,50 € | OK |
| PRU ATOM (lots connus) | 9,5714 € | 9,5714 € | OK |
| PRU « payé » ATOM | 10,05 € | 10,05 € | OK |
| Plus-value 2086 (V hors 15 ATOM) | 81,58 € | 81,58 € | OK |
| Valeur actuelle | 1 991,92 € | 659,92 € | **KO** — avoirs restés sur Binance (40 ATOM, 0,5 ETH, 0,04 BNB) retirés du calcul (`WITHDRAWAL` d'ajustement) |
| Résultat | 473,42 € | −858,58 € | **KO** — conséquence de la ligne précédente |
| Plus-value réalisée ETH (suivi) | 247,75 € | 249,00 € | **KO** — frais payés en BNB (2,50 €) absents du coût de l'ETH |
| 15 ATOM d'origine inconnue | « coût d'acquisition manquant » | relié à l'ATOM restant sur Binance (`INTERNAL_TRANSFER` d'ajustement) | **KO** — aucun retrait Binance ne le justifie |

## Question ouverte pour la Phase 2
La date d'arrivée des 15 ATOM d'origine inconnue change V : plus-value 81,58 € (hors V) ou 124,60 € (dans V). La date est inconnue par définition : à trancher avec l'utilisateur.
