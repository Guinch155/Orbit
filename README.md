<div align="center">

<img src="docs/images/logo-orbit.webp" alt="Orbit" width="640">

**Ton portefeuille crypto, chez toi.**
Suivi personnel et local, en lecture seule — Windows · Android · Linux · Mac · navigateur.

[![Dernière version](https://img.shields.io/github/v/release/Guinch155/Orbit?label=version&color=7c5cff)](https://github.com/Guinch155/Orbit/releases/latest)
[![Licence](https://img.shields.io/badge/licence-PolyForm%20Noncommercial-2ea44f)](LICENSE.md)
![Plateformes](https://img.shields.io/badge/plateformes-Windows%20%C2%B7%20Android%20%C2%B7%20Linux%20%C2%B7%20Mac%20%C2%B7%20HTML-555)
![Langues](https://img.shields.io/badge/langues-fran%C3%A7ais%20%C2%B7%20anglais-555)

### [⬇️ Télécharger la dernière version](https://github.com/Guinch155/Orbit/releases/latest)

<img src="docs/images/dashboard.webp" alt="Tableau de bord d'Orbit (données fictives du mode démo)" width="900">

<sub>Toutes les captures montrent le <b>mode démo</b> : wallets, montants et opérations sont inventés.</sub>

</div>

---

Tu ajoutes tes wallets par leurs **adresses publiques** — lecture seule : jamais de clé privée, de phrase secrète ni de PIN. Orbit lit tes transactions, les valorise et calcule ton **prix de revient**, ce que tu as **réellement versé**, ton **résultat**, tes **rewards de staking** et ta **fiscalité française**. Pas de compte, pas de serveur Orbit : tes données restent sur ton appareil, et la sauvegarde est un fichier que tu gardes où tu veux.

## Sommaire

- [Aperçu](#apercu)
- [Installer](#installer)
- [Ce que fait Orbit](#fonctions) — [portefeuille](#portefeuille) · [staking et DeFi](#staking) · [fiscalité française](#fiscalite) · [calculs justes](#calculs) · [confort](#confort)
- [Réseaux pris en charge](#reseaux)
- [Confidentialité et sécurité](#confidentialite)
- [Essayer sans rien installer (mode démo)](#demo)
- [Questions fréquentes](#faq)
- [Développement](#developpement) · [Structure](#structure) · [Licence](#licence)

<a id="apercu"></a>

## 📸 Aperçu

<table>
<tr>
<td width="50%"><img src="docs/images/token.webp" alt="Fiche d'un token"><br><b>Fiche d'un token</b> — où sont tes tokens (disponibles, stakés), ton prix de revient, et ce que le staking fait baisser.</td>
<td width="50%"><img src="docs/images/transactions.webp" alt="Transactions"><br><b>Transactions</b> — tous tes wallets ensemble ou un par un, filtres, recherche, import de relevés, export CSV.</td>
</tr>
<tr>
<td><img src="docs/images/fiscalite.webp" alt="Fiscalité"><br><b>Fiscalité</b> — plus ou moins-value de l'année, choix du traitement des rewards, liste à faire et déclaration pas à pas.</td>
<td><img src="docs/images/wallets.webp" alt="Wallets"><br><b>Wallets</b> — adresses publiques uniquement, valeur par wallet, synchronisation quand tu la demandes.</td>
</tr>
</table>

<p align="center"><img src="docs/images/mobile.webp" alt="Orbit sur téléphone" width="260"><br><sub>Sur téléphone (Android) : la même appli, pensée pour le pouce.</sub></p>

<a id="installer"></a>

## ⬇️ Installer

| Appareil | Fichier à prendre dans [la dernière version](https://github.com/Guinch155/Orbit/releases/latest) | |
|---|---|---|
| **Windows** | `Orbit_x.y.z_x64-setup.exe` | Si Windows affiche « Windows a protégé votre ordinateur » : *Informations complémentaires* → *Exécuter quand même*. |
| **Android** | `Orbit_…_android.apk` | Ouvre-le sur le téléphone et autorise l'installation (« sources inconnues »). |
| **Linux** | `Orbit_…_amd64.AppImage` (toutes distributions) ou `Orbit_…_amd64.deb` (Ubuntu, Debian, Mint…) | AppImage : clic droit → *Propriétés* → *Autoriser l'exécution*, puis double-clic. .deb : double-clic pour l'installer. |
| **Mac** | `Orbit_…_universal.dmg` (Intel et Apple Silicon) | Glisse Orbit dans *Applications*. Premier lancement : clic droit → *Ouvrir* → *Ouvrir* (application non signée par Apple). |
| **Navigateur** | `Orbit.html` | Sans installation : ouvre-le dans Chrome, Edge ou Firefox. |

**Mettre à jour** : installe simplement la nouvelle version **par-dessus** l'ancienne — tes données sont conservées. Sur Android, **ne désinstalle pas** Orbit avant : ça efface tout. Par précaution, fais une sauvegarde juste avant.

> ⚠️ **Android, si tu viens d'une version antérieure à la V1.21.12** (nouvelle clé de sécurité) : sauvegarde dans Orbit → désinstalle → installe la nouvelle version → restaure ta sauvegarde. Une seule fois.

Pas à pas détaillé : [GUIDE-INSTALLATION.md](GUIDE-INSTALLATION.md).

<a id="fonctions"></a>

## ✨ Ce que fait Orbit

<a id="portefeuille"></a>

### Ton portefeuille
- **Accueil en blocs** que tu ranges à ta main : chiffres clés (valeur, argent versé, résultat, gagnés ce mois-ci), évolution, tes tokens, staking, rewards par mois, répartition.
- **Fiche de chaque token** : où il se trouve (wallet par wallet, disponible / staké), prix de revient, gain ou perte, et la courbe « ce que te coûte chaque token » avec et sans tes rewards.
- **Wallets en lecture seule** et **comptes d'exchange** (Binance, OKX, Coinbase…) d'après leurs relevés, avec contrôle des soldes déclarés.
- **Import** Excel / ODS / CSV, **relevés PDF** (même de comptes clôturés) et **export CoinMarketCap** : colonnes devinées, prix en dollars convertis en euros, aperçu, doublons détectés, annulation possible.
- **Collection** : tes NFT (Stargaze, réseaux EVM), à part de la valeur du portefeuille.

<a id="staking"></a>

### Staking et DeFi
- Vue **Staking** : staké, disponible, rewards reçus, à réclamer, **rendement réel**, rythme estimé, effet sur ton prix de revient, détail par wallet.
- Staking liquide, vaults, **Aave** (dépôts, intérêts, dettes déduites du total), Hyperliquid, dYdX.

<a id="fiscalite"></a>

### Fiscalité française
- **Plus-value de l'année** selon l'art. 150 VH bis (méthode du portefeuille global), flat tax ou barème, rewards à 0 € ou en revenus (case 5KU) — au choix.
- **Déclarer pas à pas** sur impots.gouv.fr : les écrans dans l'ordre, et à chaque case la valeur à recopier avec un bouton « Copier ».
- **3916-bis pré-rempli** : société, adresse et pays de chaque plateforme (registre européen) ; ce qui est incertain est marqué « à vérifier », jamais inventé.
- **Exports calqués sur les formulaires** : annexe 2086 case par case (CSV et PDF), comptes à l'étranger, dossier complet avec la méthode de calcul à joindre en cas de contrôle.
- **Corriger en un appui** les opérations à vérifier, et **simulateur** « et si je vendais aujourd'hui ? ».

<a id="calculs"></a>

### Calculs justes
- Décimal exact sur 18 chiffres ; **coût moyen pondéré** frais inclus, coût reporté dans les échanges.
- **Rien d'inventé** : un coût manquant est signalé, un écart non expliqué est affiché, l'incertain est marqué « à vérifier » ou « estimé ».
- Prix : CoinGecko, DefiLlama, Binance pour l'historique ancien ; cache local et fonctionnement hors ligne.

<a id="confort"></a>

### Confort
- **Synchronisation seulement quand tu la demandes** (bouton, ou tirer vers le bas sur téléphone) — rien ne se lance tout seul.
- **Mode discret** : montants, quantités et adresses masqués d'un clic, pour montrer l'écran sans rien dévoiler.
- Tokens de spam masqués, notifications dans la cloche, bloc-notes, thèmes clair et sombre.
- **Téléphone** : gestes modernes (glisser depuis le bord pour le menu, vers le bas pour fermer, tirer pour synchroniser) et guide pas à pas au premier lancement.
- **Français et anglais.**

<a id="reseaux"></a>

## 🌐 Réseaux pris en charge

| Famille | Réseaux |
|---|---|
| **Cosmos** | Cosmos Hub, Osmosis, Injective (historique complet via l'indexeur officiel, pont Peggy), Celestia, Stride, Neutron, dYdX, Stargaze, Nolus… — historique ancien lu sur des nœuds d'archive |
| **EVM** | Ethereum, Arbitrum, Base et autres réseaux compatibles |
| **Autres** | Bitcoin, Hyperliquid, Bittensor (saisie manuelle) |
| **Exchanges** | relevés Binance, OKX, Coinbase, Kraken… importés en fichier |

<a id="confidentialite"></a>

## 🔒 Confidentialité et sécurité

- **Lecture seule** : Orbit ne demande jamais de clé privée, de phrase secrète ni de signature. Il ne peut rien envoyer depuis tes wallets.
- **Local** : pas de compte, pas de serveur Orbit. Tes données restent sur ton appareil ; Orbit ne contacte que les services publics de prix et de blockchains.
- **Sauvegarde** : un fichier, chiffrable par mot de passe, restaurable sur PC comme sur téléphone.
- **APK Android signé** avec une clé conservée hors du code : personne d'autre ne peut publier une « mise à jour » d'Orbit sur ton téléphone.
- **Ce dépôt** ne contient aucune adresse, aucun hash de transaction ni aucun montant réel : les tests utilisent des données inventées.

> Orbit est un outil de suivi personnel. **Ce n'est pas un conseil financier ni fiscal.**

<a id="demo"></a>

## 🧪 Essayer sans rien installer

Ouvre `Orbit.html` (dans [la dernière version](https://github.com/Guinch155/Orbit/releases/latest)) en ajoutant **`?demo`** à la fin de l'adresse dans le navigateur : Orbit se remplit de wallets et d'opérations **fictifs**, entièrement hors ligne. Rien n'est enregistré.

<a id="faq"></a>

## ❓ Questions fréquentes

**Orbit peut-il toucher à mes cryptos ?** Non. Il ne connaît que des adresses publiques, comme un explorateur de blocs : impossible d'envoyer ou de signer quoi que ce soit.

**Où sont mes données ?** Sur ton appareil uniquement. Pour changer d'appareil : *Réglages → Tes données → Sauvegarder*, puis restaurer sur l'autre.

**Pourquoi Windows ou macOS affichent un avertissement ?** Orbit n'est pas signé par un certificat payant. Le code est ici, public, et chaque fichier publié a son empreinte SHA-256 dans la release.

**C'est un conseil fiscal ?** Non : Orbit t'aide à calculer et à remplir, mais la déclaration reste la tienne. Pour des montants importants, demande l'avis d'un professionnel.

**Une question, un bug ?** Telegram **@Guinch_Roze**.

<a id="developpement"></a>

## 🛠️ Développement

```bash
npm install
npx tsx --test tests/*.test.ts                 # tests (réseau simulé ; en deux moitiés si c'est long)
npx tsc --noEmit -p tsconfig.json              # typage
node scripts/build-single.mjs                  # dist-single/Orbit.html
node tests/e2e/home.mjs                        # parcours navigateur (après le build)
npm run app:dev                                # application Tauri en développement
```

<a id="structure"></a>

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
src-tauri/       application Windows / Android / Linux / Mac (Tauri 2)
tests/           tests automatisés et parcours navigateur (tests/e2e)
docs/            architecture, moteur financier, feuille de route
```

Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/FINANCIAL_ENGINE.md](docs/FINANCIAL_ENGINE.md) · [CHANGELOG.md](CHANGELOG.md)

<a id="licence"></a>

## 📄 Licence

**[PolyForm Noncommercial 1.0.0](LICENSE.md)**

- ✅ **Gratuit pour un usage non commercial** : lire, utiliser, modifier et partager Orbit pour toi, ta famille, tes amis, une association, la recherche ou l'enseignement — en gardant les lignes « Required Notice » et le texte de la licence.
- ❌ **Usage commercial uniquement avec accord** : vendre Orbit ou une version modifiée, l'intégrer à un produit ou service payant… demande une licence commerciale séparée. Contact : Telegram **@Guinch_Roze**.

Nouveautés version par version : [CHANGELOG.md](CHANGELOG.md).
