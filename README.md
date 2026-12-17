<div align="center">

<img src="docs/images/logo-orbit.png" alt="Orbit" width="640">

**Ton portefeuille crypto, chez toi.**
Suivi personnel et local — Windows · Android · Linux · Mac · navigateur.

[![Dernière version](https://img.shields.io/github/v/release/Guinch155/Orbit?label=version&color=7c5cff)](https://github.com/Guinch155/Orbit/releases/latest)
[![Licence](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-2ea44f)](LICENSE.md)
![Plateformes](https://img.shields.io/badge/plateformes-Windows%20%C2%B7%20Android%20%C2%B7%20Linux%20%C2%B7%20Mac%20%C2%B7%20HTML-555)

### [⬇️ Télécharger la dernière version](https://github.com/Guinch155/Orbit/releases/latest)

</div>

---

Tu ajoutes tes wallets par leurs **adresses publiques** — lecture seule : jamais de clé privée, de phrase secrète ni de PIN. Orbit lit tes transactions, les valorise et calcule ton **prix de revient**, ce que tu as **réellement versé**, ton **résultat**, tes **rewards de staking** et ta **fiscalité**. Tes données restent sur ton appareil ; la sauvegarde est un fichier que tu gardes où tu veux.

## ⬇️ Installer

| Appareil | Fichier à prendre dans [la dernière version](https://github.com/Guinch155/Orbit/releases/latest) | |
|---|---|---|
| **Windows** | `Orbit_x.y.z_x64-setup.exe` | Si Windows affiche « Windows a protégé votre ordinateur » : *Informations complémentaires* → *Exécuter quand même*. |
| **Android** | `Orbit-….apk` | Ouvre-le sur le téléphone et autorise l'installation (« sources inconnues »). |
| **Linux** | `Orbit_…_amd64.AppImage` (toutes distributions) ou `Orbit_…_amd64.deb` (Ubuntu, Debian, Mint…) | AppImage : clic droit → *Propriétés* → *Autoriser l'exécution*, puis double-clic. .deb : double-clic pour l'installer. |
| **Mac** | `Orbit_…_universal.dmg` (Intel et Apple Silicon) | Glisse Orbit dans *Applications*. Premier lancement : clic droit → *Ouvrir* → *Ouvrir* (application non signée par Apple). |
| **Navigateur** | `Orbit.html` | Sans installation : ouvre-le dans Chrome, Edge ou Firefox. |

**Mettre à jour** : installe simplement la nouvelle version **par-dessus** l'ancienne — tes données sont conservées. Sur Android, **ne désinstalle pas** Orbit avant : ça efface tout. Par précaution, fais une sauvegarde juste avant.

> ⚠️ **Une seule fois, pour passer à la V1.21.12 ou plus récente sur Android** (nouvelle clé de sécurité) : sauvegarde dans Orbit → désinstalle → installe la nouvelle version → restaure ta sauvegarde. Ensuite, les mises à jour s'installent de nouveau par-dessus.

Pas à pas détaillé : [GUIDE-INSTALLATION.md](GUIDE-INSTALLATION.md).

## ✨ Ce que fait Orbit

**Ton portefeuille**
- Accueil en **blocs** que tu ranges à ta main : chiffres clés, évolution, tes tokens, staking, rewards par mois, répartition, détails.
- **Wallets en lecture seule** : chaînes Cosmos (Cosmos Hub, Osmosis, Injective, Celestia, Stride, Neutron, dYdX, Stargaze…), Ethereum et réseaux EVM (Arbitrum, Base…), Bitcoin, Hyperliquid ; comptes d'exchange (Binance, OKX…) d'après leurs relevés.
- **Import** Excel / ODS / CSV et exports d'historique, avec aperçu, doublons détectés et annulation possible.

**Staking et DeFi**
- Vue **Staking** : staké, disponible, rewards reçus, à réclamer, **rendement réel**, rythme estimé, effet sur ton prix de revient, détail par wallet.
- Staking liquide et **Aave** (dépôts, intérêts, dettes déduites du total).

**Calculs justes**
- Décimal exact sur 18 chiffres, coût moyen pondéré frais inclus, coût reporté dans les échanges.
- Rien d'inventé : un coût manquant est signalé, un écart non expliqué est affiché, l'incertain est marqué « à vérifier ».
- Prix : CoinGecko, DefiLlama, Binance pour l'historique ancien ; cache local et fonctionnement hors ligne.
- **Fiscalité française** (aide au calcul).

**Confort**
- **Synchronisation seulement quand tu la demandes** (bouton, ou tirer vers le bas sur téléphone) — rien ne se lance tout seul.
- **Mode discret** : montants, quantités et adresses masqués d'un clic, pour montrer l'écran sans rien dévoiler.
- Tokens de spam masqués un par un ou plusieurs d'un coup ; NFT ; notifications dans la cloche ; bloc-notes.
- **Téléphone** : gestes modernes (glisser depuis le bord pour le menu, vers le bas pour fermer, tirer pour synchroniser), guide pas à pas au premier lancement.
- Français et anglais.

## 🔒 Confidentialité et sécurité

- **Lecture seule** : Orbit ne demande jamais de clé privée, de phrase secrète ni de signature. Il ne peut rien envoyer depuis tes wallets.
- **Local** : pas de compte, pas de serveur Orbit. Tes données restent sur ton appareil ; Orbit ne contacte que les services publics de prix et de blockchains.
- **Sauvegarde** : un fichier, chiffrable par mot de passe, restaurable sur PC comme sur téléphone.
- **APK Android signé** avec une clé conservée hors du code : personne d'autre ne peut publier une « mise à jour » d'Orbit sur ton téléphone.
- **Ce dépôt** ne contient aucune adresse, aucun hash de transaction ni aucun montant réel : les tests utilisent des données inventées.

> Orbit est un outil de suivi personnel. **Ce n'est pas un conseil financier ni fiscal.**

## 🛠️ Développement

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

## 📄 Licence

**[PolyForm Noncommercial 1.0.0](LICENSE.md)**

- ✅ **Gratuit pour un usage non commercial** : lire, utiliser, modifier et partager Orbit pour toi, ta famille, tes amis, une association, la recherche ou l'enseignement — en gardant les lignes « Required Notice » et le texte de la licence.
- ❌ **Usage commercial uniquement avec accord** : vendre Orbit ou une version modifiée, l'intégrer à un produit ou service payant… demande une licence commerciale séparée. Contact : Telegram **@Guinch_Roze**.

Nouveautés version par version : [CHANGELOG.md](CHANGELOG.md).
