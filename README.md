# Orbit

Suivi de portefeuille crypto **personnel et local** : Windows, Android, ou un simple fichier HTML ouvert dans le navigateur.

Tu ajoutes tes wallets par leurs **adresses publiques** (lecture seule : jamais de clé privée, de phrase secrète ni de PIN). Orbit lit tes transactions, les valorise et calcule ton prix de revient, ce que tu as réellement versé, ton résultat, tes rewards de staking et ta fiscalité. Tes données restent sur ton appareil ; la sauvegarde est un fichier que tu gardes où tu veux.

> Les rewards de staking augmentent ta quantité de tokens **sans coût** : ils ne changent jamais ce que tu as versé. Leur valeur le jour de la réception est conservée à part. Voir [docs/FINANCIAL_ENGINE.md](docs/FINANCIAL_ENGINE.md).

## Ce que fait Orbit (V1.21)

- **Une page d'accueil en blocs** que tu ranges à ta main : chiffres clés, évolution, tes tokens, ton staking, rewards par mois, répartition, détails. Chaque bloc a sa petite barre de saisie en haut : il suit la souris ou le doigt en temps réel, les autres s'écartent.
- **Wallets en lecture seule** : chaînes Cosmos (Cosmos Hub, Osmosis, Injective, Celestia, Stride, Neutron, dYdX, Stargaze…), Ethereum et réseaux EVM (Arbitrum, Base, Arc…), Bitcoin, Hyperliquid ; comptes d'exchange (Binance, OKX…) d'après leurs relevés. Les chaînes arrêtées sont signalées clairement.
- **Staking** : vue dédiée dans « Tes tokens » (staké, disponible, rewards reçus, à réclamer, part stakée, détail par wallet), staking liquide, et **Aave** (dépôts, intérêts, dettes déduites du total).
- **Synchronisation uniquement quand tu la demandes** : bouton, ou tirer le bandeau vers le bas sur téléphone. Rien ne se lance tout seul. Ce qui n'est pas certain est marqué « à vérifier », jamais deviné.
- **Prix** : CoinGecko, DefiLlama, Binance pour l'historique ancien ; cache local, fonctionnement hors ligne avec les derniers prix connus.
- **Calculs exacts** (décimal sur 18 chiffres) : coût moyen pondéré frais inclus, report du coût dans les échanges ; rien d'inventé (coût manquant signalé, écart non expliqué affiché).
- **Affichage à ta main** : tokens sans prix, petits montants, positions soldées ; masquer les tokens de spam un par un ou plusieurs d'un coup (clic droit / appui long).
- **Fiscalité française** (aide au calcul), **NFT** (affichage seul), **notifications** regroupées dans la cloche, **bloc-notes**.
- **Import** Excel / ODS / CSV et exports d'historique de chaîne, avec aperçu, doublons détectés et annulation possible.
- **Sauvegarde manuelle** chiffrable (mot de passe facultatif), restaurable sur PC comme sur téléphone ; à la fermeture sur PC, Orbit te propose de sauvegarder.
- **Téléphone** : gestes modernes (glisser depuis le bord pour le menu, glisser vers le bas pour fermer une fenêtre, tirer pour synchroniser), guide pas à pas au premier lancement.

## Obtenir l'application

Les installateurs Windows (`.exe`) et Android (`.apk`) sont fabriqués par GitHub Actions : voir [GUIDE-INSTALLATION.md](GUIDE-INSTALLATION.md).

Version sans installation : `node scripts/build-single.mjs` produit `dist-single/Orbit.html`, à ouvrir dans le navigateur.

## Développement

```bash
npm install
npx tsx --test tests/*.test.ts                 # tests (réseau simulé ; en deux moitiés si c'est long)
npx tsc --noEmit -p tsconfig.json              # typage
node scripts/build-single.mjs                  # dist-single/Orbit.html
node tests/e2e/home.mjs                        # parcours navigateur (après le build)
npm run app:dev                                # application Tauri en développement
```

## Structure

```
src/
  core/          moteur financier pur (décimal exact, coût moyen, fiscalité, dates de Paris)
  domain/        types métier
  blockchain/    connecteurs Cosmos, EVM, Bitcoin, NFT
  prices/        prix (CoinGecko, DefiLlama, Binance, cache, limitation de débit)
  database/      stockage (navigateur / WebView), sauvegarde
  services/      application : synchro, import, rapprochements, portefeuille
  ui/            interface React (accueil à blocs, transactions, wallets, fiscalité…)
src-tauri/       application Windows / Android (Tauri 2)
tests/           tests automatisés et parcours navigateur (tests/e2e)
docs/            architecture, moteur financier, feuille de route
```

Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/FINANCIAL_ENGINE.md](docs/FINANCIAL_ENGINE.md) · [CHANGELOG.md](CHANGELOG.md)

## Confidentialité

Aucune adresse, aucun hash de transaction ni aucun montant réel ne figure dans ce dépôt : les tests utilisent des données inventées.

Orbit est un outil de suivi personnel. **Ce n'est pas un conseil financier ni fiscal.**

## Licence

**PolyForm Noncommercial 1.0.0** — voir [LICENSE.md](LICENSE.md).

- **Gratuit pour un usage non commercial** : tu peux lire, utiliser, modifier et partager Orbit pour toi, ta famille, tes amis, une association, la recherche ou l'enseignement — en gardant les lignes « Required Notice » et le texte de la licence.
- **Usage commercial interdit sans accord** : vendre Orbit ou une version modifiée, l'intégrer dans un produit ou un service payant, etc. demande une licence commerciale séparée, accordée par l'auteur (contact : Telegram @Guinch_Roze).
