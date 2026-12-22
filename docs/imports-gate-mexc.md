# Gate.io et MEXC — formats de relevés vérifiés

Base : `02d262d` (Claude, branche `claude/imports`). Les exemples des tests
sont inventés. Le nom de fichier ou celui de la plateforme ne suffit pas
à prouver un format. Une ligne reconnue mais ambiguë est à vérifier,
sans effet sur le portefeuille. Les titres ci-dessous sont normalisés
(casse et espaces), pas traduits ou extrapolés.

## Gate.io

| Historique | Titres de colonnes documentés | Source |
|---|---|---|
| Exécutions spot | No, Time, Trade type, Role, Market, Deal price, Deal amount, Total, Fee | [Cryptolinc — relevés spot et journaux Gate](https://support.cryptolinc.com/hc/ja/articles/8029904903311-gate-io-%E3%82%B2%E3%83%BC%E3%83%88%E3%82%A4%E3%82%AA%E3%83%BC-%E3%81%AE%E7%8F%BE%E7%89%A9%E5%8F%96%E5%BC%95%E5%B1%A5%E6%AD%B4%E3%81%AE%E3%83%80%E3%82%A6%E3%83%B3%E3%83%AD%E3%83%BC%E3%83%89%E6%96%B9%E6%B3%95) |
| Variante spot | No., Time, Market, Side, Price, Amount, Total, Fee ; colonnes facultatives Fee Currency / Fee Coin / Fee Unit / Trade ID | [TaxChain — exemples Gate](https://taxchain.eu/en/sources/gateio), [Koinly — frais avec unité dans la cellule](https://discuss.koinly.io/t/gate-io-csv-import-does-not-contain-trade-fees/6701) |
| Ancien historique d'ordres, reconnu mais à vérifier | No., Time, Pair, Type, Order Price, Order Amount, Price, Amount, Total, Fee, status | [TaxChain — exemples Gate](https://taxchain.eu/en/sources/gateio) |
| Journal de compte | no, account type, time, action type, currency, order id, change amount, amount, additional info | [Exemple d'en-tête Koinly](https://discuss.koinly.io/t/csv-importing-errors-gate-io/8493) ; [Fiscal Cripto — types d'opérations](https://atendimento.fiscalcripto.com.br/help/pt-br/35-adicionando-operacoes-via-planilha-padrao/42-exemplos-de-preenchimento-da-planilha-padrao) |
| Anciens journaux sans monnaie, à vérifier | no, time, action_desc, action_data, change_amount, amount, additional_info ; No, Account Type, Time, Action type, Order id, Change amount, Amount, Additional Info | [Cryptolinc](https://support.cryptolinc.com/hc/ja/articles/8029904903311-gate-io-%E3%82%B2%E3%83%BC%E3%83%88%E3%82%A4%E3%82%AA%E3%83%BC-%E3%81%AE%E7%8F%BE%E7%89%A9%E5%8F%96%E5%BC%95%E5%B1%A5%E6%AD%B4%E3%81%AE%E3%83%80%E3%82%A6%E3%83%B3%E3%83%AD%E3%83%BC%E3%83%89%E6%96%B9%E6%B3%95) |

- Spot : Buy/Sell, quantité, prix, contrepartie et frais explicites. Une
  contrepartie EUR est un achat/vente, une autre crypto un swap. Vérifier
  l'égalité quantité × prix avec le total (tolérance d'arrondi existante).
  Pas de devise de frais supposée. Des exécutions identiques
  comptent chacune ; un identifiant contradictoire est à contrôler.
- Journal : uniquement `Exchange account`, `Deposits` positifs et
  `Staking Interest Income` positifs (libellés documentés par Cryptolinc et
  Koinly). Les transferts internes, jambes d'ordres et frais d'ordre
  restent à vérifier pour éviter leur double comptage avec le spot.
- Retraits (`Withdrawals` négatifs) : le débit du journal est compté tel quel,
  sans séparer les frais réseau, que le journal ne distingue pas.
  [Gate — export des relevés](https://www.gate.com/help/guide/faq/22376/how-to-download-billing-history)
  et [Cryptact — exports séparés](https://support.cryptact.com/hc/en-us/articles/360062465251-How-to-download-files-from-gate-io)
  ne prouvent pas les en-têtes complets de ce format séparé.
- Futures : le moteur existant interprète déjà Closed PNL comme net
  selon [Gate — terminologie](https://www.gate.com/help/futures/futures-operation-tutorial/27251/futures-trading-terminology).
  Aucun nouveau schéma CSV de futures n'a été validé.
- Earn : seuls les intérêts de staking du journal ci-dessus sont pris en
  charge. Les souscriptions, rachats, prêts et récompenses d'autres formats
  ne le sont pas. [CoinLedger — limites des relevés Gate](https://help.coinledger.io/en/articles/2897126-gate-file-import-guide)
  signale que certains exports ne distinguent pas spot et marge et que les
  frais POINT peuvent être affichés en USDT ; utiliser un relevé spot
  vérifié et corriger ces cas manuellement. Un achat fiat exporté comme
  dépôt n'est pas reconstitué automatiquement.

## MEXC

| Historique | Titres de colonnes documentés | Source |
|---|---|---|
| Exécutions spot | UID (facultatif), Pairs, Time, Side, Filled Price, Executed Amount, Total, Fee, Role | [Daybook — exemples de formats MEXC](https://www.jsdelivr.com/package/npm/%40gfargo/daybook) ; [TaxChain — MEXC](https://taxchain.eu/en/sources/mexc) |
| Variante spot | Pairs, Side, Filled Price, Filled Qty, Filled Amount, Fee, Role, Trade Time ; Fee Currency / Fee Coin facultatifs | [TaxChain — MEXC](https://taxchain.eu/en/sources/mexc) |
| Ordres, à vérifier | Pairs, Type, Direction, Average Filled Price, Filled Quantity, Order Amount, Status, Time | [Daybook](https://www.jsdelivr.com/package/npm/%40gfargo/daybook) |
| Dépôts | UID, Status, Time, Crypto, Network, Deposit Amount, TxID, Progress | [Daybook](https://www.jsdelivr.com/package/npm/%40gfargo/daybook) |
| Retraits | UID, Status, Time, Crypto, Network, Request Amount, Withdrawal Address, memo, TxID, Trading Fee, Settlement Amount, Withdrawal Descriptions | [Daybook](https://www.jsdelivr.com/package/npm/%40gfargo/daybook) |

- Spot : mêmes contrôles et mêmes limites de devise que Gate.
  Les ordres ne sont pas des exécutions et leurs frais ne sont pas prouvés.
- Seuls `Credited Successfully` / `Withdrawal Successful` sont validés,
  avec une monnaie cohérente (TxID facultatif) ; retrait = Settlement Amount net
  + Trading Fee, égalité à l'arrondi près avec Request Amount. Ne pas déduire deux
  fois les frais. Ni l'UID ni l'adresse de retrait ne sont nécessaires
  au calcul. [Guide officiel dépôts/retraits](https://www.mexc.com/support/article/how-to-export-deposit-and-withdrawal-history-440650570690650112)
  confirme le parcours d'export, pas le schéma complet ; celui-ci vient de
  la source tierce Daybook.
- Futures : [terminologie officielle MEXC](https://www.mexc.co/support/article/futures-trading-page-terminology-guide-7951093588505)
  précise que le Realized PNL de l'historique de positions inclut les frais
  et le funding, hors exceptions de coupons/déductions MX. Dans le moteur
  générique existant, ne pas redéduire ces frais si MEXC, nom de fichier
  Position History et colonnes Realized PNL + Close Time.
  [Guide d'export des positions](https://www.mexc.com/learn/article/how-to-export-futures-position-history-data/1).
  Les tests de ce point sont synthétiques, pas une validation du CSV complet
  ni des exceptions. Aucun adaptateur futures supplémentaire.
- Earn : [export officiel des données de compte](https://www.mexc.com/support/article/how-to-use-mexc-s-account-data-export-function-410103096834075648)
  et [guide spot statement](https://www.mexc.com/support/article/how-to-use-the-spot-statement-441167547314136064)
  attestent de l'existence des historiques, sans en prouver les titres,
  libellés, principal et rendement. Pas d'adaptateur natif Earn ajouté.
  Il faut un exemple d'en-tête public et sans données personnelles.

## Contrôles communs

Les dates absolues ou avec indication de fuseau sont lues ; une date sans
zone doit utiliser le fuseau confirmé par l'utilisateur (aucun UTC supposé).
Les signatures reconnues passent avant le lecteur générique ; les lignes
d'autres formats restent soumises à son comportement préexistant.
Les sources tierces (TaxChain et Daybook) documentent des exemples, ne
garantissent pas toutes les générations de relevés. Les tests de réimport
et de conservation utilisent exclusivement des données inventées ;
aucun compte utilisateur ou montant réel. Les formats non prouvés sont
une tâche restante, pas une promesse de couverture.
