# Feuille de route

## Limites connues de la V1

- **EVM** : soldes ETH et de tous les tokens ERC-20 (indexeur Blockscout, avec lecture directe des contrats officiels en secours), logos et détection des spams inclus. L'historique des transactions EVM reste à faire.
- **Bitcoin** : une adresse par wallet. Il manque la prise en charge des xpub/zpub, indispensable pour un Ledger.
- **Prix historiques** : l'offre gratuite de CoinGecko est limitée à environ 365 jours. Pour un historique plus ancien, utiliser les prix importés ou une clé payante.
- **Liquid staking rebasant** (stETH) : les rewards arrivent par hausse du solde, sans transaction. Il faut une détection par écart de solde, à valider par l'utilisateur.
- **Devise** : une seule devise de référence par portefeuille.
- **Synchronisation Cosmos** : dépend de l'indexation des nœuds publics, qui élaguent parfois l'historique ancien. Les écarts sont signalés par la réconciliation.

## Prochaines étapes

1. Convertir un écart on-chain en rewards de staking (cost basis 0), en un clic et avec validation.
2. Support xpub Bitcoin.
3. Historique EVM via Etherscan v2.
4. DeFi Cosmos : positions LP Osmosis, liquid staking (stATOM), vaults.
5. Rapports fiscaux, dans un module séparé du moteur.
6. Patrimoine global : cash, actions, immobilier.
7. Android, puis synchronisation multi-appareils chiffrée.
