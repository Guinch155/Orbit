# Coinhouse et Trade Republic — preuves de format (22/12/2026)

## Coinhouse — en attente de preuve de format

- [Support officiel, export de l'historique](https://support.coinhouse.com/hc/fr/articles/4410163290386-comment-exporter-l-historique-de-ses-transactions) : deux CSV, basique et avancé.
- [Politique de conservation officielle, §4.4](https://cms-www.coinhouse.com/wp-content/uploads/2026/06/Politique-%C2%B7-Conservation-Version-Publique-Mai-2026.pdf#page=10) : achats, ventes, dépôts et retraits, date, quantité crypto, montant EUR pour achat/vente, prix historique, frais, identifiant et adresse. Ce sont des informations présentes, pas la ligne d'en-tête CSV ni les valeurs techniques de type.
- [Guide Waltio](https://help.waltio.com/fr/articles/5177093-coinhouse-fichier) : exporter l'historique avancé en français. Le nom générique transaction history ne suffit pas à reconnaître la plateforme.

Aucune de ces sources ne prouve les titres exacts, la devise des frais, le sens brut/net, le statut ou le fuseau. Aucun nouvel adaptateur Coinhouse ni fixture imitant un export réel : on ne peut pas garantir les calculs avec ces seules informations. Le lecteur générique reste disponible en vérifiant les colonnes et les valeurs manuellement, sans promesse de compatibilité. Pour débloquer : ligne d'en-tête et échantillon entièrement réécrit avec valeurs fictives, types et unités conservés ; jamais de relevé de client, adresse, référence ou montant réel dans GitHub. Vérifier également les swaps, staking et commissions.

## Trade Republic — CSV de transactions, crypto uniquement

Sources de la structure (pas une API documentée par la plateforme) :

- [Trade Checker, description des colonnes et signes](https://trade-checker.de/en/guides/trade-republic-csv-export) : groupage et types TRADING/BUY/SELL ; classes STOCK/FUND/DERIVATIVE/CRYPTO/BOND ; datetime, date, account_type, category, type, asset_class, name, symbol, shares, price, amount, fee, tax, currency, transaction_id. Amount, fee et tax sont distincts et signés.
- [Smartkontoauszug, structure CSV](https://smartkontoauszug.de/blog/trade-republic-csv-export) : mêmes titres, date-heure UTC, symbole crypto, signe de quantité (vente négative), séparateur décimal point et identifiant.
- [NokxiStats, structure et types](https://www.nokxistats.com/en/trade-republic-excel/) : UTC, signe de quantité, catégories et mouvements CASH (dont INTEREST_PAYMENT, CARD_TRANSACTION, TRANSFER_IN).
- [Cryptoimpuestos, contenu de l'export](https://cryptoimpuestos.es/en/blog/how-to-download-trade-republic-history/) : achats/ventes crypto et titres, dépôts/retraits **d'espèces**, récompenses et transferts de titres ; ne pas assimiler des mouvements d'espèces à des dépôts crypto.
- [Portfolio Performance](https://forum.portfolio-performance.info/t/import-trade-republic-csv-transaktionsexport/39126) : disponibilité du CSV depuis avril 2026.
- [Waltio](https://help.waltio.com/fr/articles/13744220-trade-republic-fichier) : CSV complet dans l'application mobile et PDF individuels (ces derniers non couverts).
- [Trade Checker, import](https://trade-checker.de/en/brokers/trade-republic) : la récompense de staking peut avoir un prix, sans amount. Le type exact de ligne n'est pas prouvé par les sources consultées : reste à vérifier.

### Mapping strict
- datetime → instant ; ne jamais remplacer l'heure par date (jour de valeur).
- category TRADING, asset_class CRYPTO et type BUY ou SELL → opération crypto ; autres types crypto en erreur explicite NEEDS_REVIEW.
- symbol → ticker crypto déclaré, jamais ISIN ; shares → quantité absolue, après contrôle de signe.
- price → cours unitaire ; amount → montant brut EUR hors frais selon les sources ; fee → frais EUR positifs après contrôle que le signe est négatif ou nul dans le CSV ; tax non nul → à vérifier (pas assimilé aux frais).
- transaction_id → identifiant de rapprochement, non inventé. name, date, account_type servent à la signature ; non importés.
- Titres hors périmètre et mouvements CASH explicitement documentés sont comptés comme ignorés. Autres lignes ambiguës restent à vérifier.
- Une monnaie autre qu'EUR, un montant manquant, une erreur de signe ou un incohérent prix × quantité déclenchent une erreur ; aucun coût calculé à la place du montant manquant.
- Staking, transfert crypto, conversion, PDF individuel et variantes non prouvées non pris en charge.

Les fixtures sont générées avec transactions fictives, pas extraites des sources.
