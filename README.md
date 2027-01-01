<div align="center">

<img src="docs/images/logo-orbit.webp" alt="Orbit" width="640">

**Ton portefeuille crypto, chez toi.**
Suivi personnel et local, en lecture seule — Windows · Android · Linux · Mac.

[![Dernière version](https://img.shields.io/github/v/release/Guinch155/Orbit?label=version&color=7c5cff)](https://github.com/Guinch155/Orbit/releases/latest)
[![Licence](https://img.shields.io/badge/licence-code%20public%20%C2%B7%20non%20commercial-2ea44f)](LICENSE.md)
![Plateformes](https://img.shields.io/badge/plateformes-Windows%20%C2%B7%20Android%20%C2%B7%20Linux%20%C2%B7%20Mac-555)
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
- [Ce que fait Orbit](#fonctions) : [portefeuille](#portefeuille) · [staking et DeFi](#staking) · [import de relevés](#import) · [fiscalité française](#fiscalite) · [calculs](#calculs) · [confort](#confort)
- [Réseaux pris en charge](#reseaux)
- [Limites à connaître](#limites)
- [Confidentialité et sécurité](#confidentialite)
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

**Mettre à jour** : installe simplement la nouvelle version **par-dessus** l'ancienne — tes données sont conservées. Sur Android, **ne désinstalle pas** Orbit avant : ça efface tout. Par précaution, fais une sauvegarde juste avant.

> ⚠️ **Android, si tu viens d'une version antérieure à la V1.21.12** (nouvelle clé de sécurité) : sauvegarde dans Orbit → désinstalle → installe la nouvelle version → restaure ta sauvegarde. Une seule fois.

Pas à pas détaillé : [GUIDE-INSTALLATION.md](GUIDE-INSTALLATION.md).

<a id="fonctions"></a>

## ✨ Ce que fait Orbit, en détail

**En bref**

| | |
|---|---|
| 💼 **Suivre** | Wallets sur plus de 30 réseaux et comptes d'exchange, réunis dans un seul portefeuille |
| 🧮 **Comprendre** | Prix de revient, argent versé et résultat, avec l'explication de chaque chiffre |
| 🌱 **Mesurer** | Rewards de staking, rendement réel, vaults, prêts, leases et contrats perpétuels |
| 📥 **Importer** | Relevés CSV, Excel, ODS et PDF, avec aperçu, contrôle et annulation |
| 🇫🇷 **Déclarer** | Plus-values, annexe 2086, comptes 3916-bis et dossier justificatif |
| 🔒 **Protéger** | Aucune clé privée, aucun compte, données sur ton appareil, sauvegarde chiffrée |

<a id="portefeuille"></a>

### 💼 Tableau de bord et portefeuille

- **Valeur aujourd'hui** : tokens disponibles, stakés et en cours de déstaking, plus les comptes d'exchange actifs. Les emprunts sont déduits. La variation porte sur les dernières 24 heures.
- **Tu as versé** : les euros sortis de ta poche, frais compris, moins ceux que tu as récupérés, avec le détail par source.
- **Mes versements** : note tes apports en liquide ou par virement, ou importe un tableau. Tu peux modifier ou supprimer chaque ligne. Ils s'ajoutent à tes achats, ou les remplacent si tu indiques que ta liste est complète.
- **Ton résultat** : décomposé entre tokens détenus, contrats perpétuels, ventes et frais, puis token par token.
- **Évolution** : courbe de la valeur et de l'argent versé depuis ta première opération. Choisis 1 mois, 6 mois, 1 an ou tout, ou glisse sur le graphique pour zoomer.
- **Répartition** de tes tokens et **gains de staking** du mois.
- **Accueil modulable** : tu déplaces les blocs dans l'ordre que tu veux.

**La fiche de chaque token**

- Où il se trouve, wallet par wallet : disponible, staké, en déstaking avec sa date de retour, à réclamer.
- Ce que tu as **payé** en moyenne et ce qu'il te **revient** avec les rewards.
- L'évolution de ton prix de revient, avec et sans staking.
- L'historique de tes échanges sur ce token.
- Une **projection** du staking sur la durée de ton choix.

**Affichage** : euro, dollar ou bitcoin. Les petits montants et les tokens sans prix, souvent du spam, peuvent être masqués sans changer les totaux.

### 👛 Wallets et comptes

- **Une adresse suffit** : colle-la, Orbit cherche les réseaux où elle a servi et te propose de les ajouter.
- **Bitcoin complet** : adresse seule ou clé publique du compte (xpub, ypub, zpub), y compris Taproot. Utile avec un Ledger, qui répartit les bitcoins sur plusieurs adresses.
- **Comptes d'exchange** : leur contenu est calculé d'après tes relevés et tes saisies, puis comparé au solde que tu recopies.
- **Comprendre l'écart** : si les deux diffèrent, Orbit liste chaque mouvement du token, son origine et les doublons probables.
- **Groupes**, noms personnalisés, ordre au choix, comptes clôturés rangés à part.
- **Feuillets**, comme dans un tableur : ton propre tri de wallets (groupes entiers, wallets un par un, exclusions), à déplacer et renommer. Chaque feuillet a son tableau de bord, et tu choisis celui sur lequel Orbit s'ouvre.
- **Suivre un wallet qui n'est pas à toi** : décoche « Ce wallet m'appartient ». Tu vois sa valeur, mais il ne compte ni dans ton total, ni dans tes gains, ni dans ta fiscalité.
- **Relevé par wallet** : toutes ses opérations dans un fichier CSV.
- **Collection** : tes NFT sur les réseaux Cosmos (dont les collections Stargaze migrées sur le Cosmos Hub), Ethereum, Base et Arbitrum. Ils ne comptent jamais dans la valeur du portefeuille.

### 🔄 Synchronisation

- **Seulement quand tu la demandes**, avec la progression de chaque wallet et un bouton pour arrêter.
- **Première lecture sur l'archive** : sur Cosmos, Orbit interroge d'abord les serveurs d'archive connus, qui gardent les anciennes transactions. Cette première lecture dispose de 30 minutes pour l'ancien historique.
- **Ensuite, seules les nouveautés** sont lues. Un serveur ordinaire s'en charge quand il remonte assez loin.
- **Relecture manuelle** : un bouton relit tout l'historique d'une adresse Cosmos sur l'archive, quand tu veux.
- **Panne ou serveur lent** : Orbit note ce qui reste à lire et reprend à la synchro suivante. Un historique incomplet n'est pas présenté comme complet.
- **Historique conservé** : une transaction déjà lue reste chez toi, même si les serveurs publics l'effacent.
- **Sur Android**, la synchro continue en arrière-plan avec une notification.

### 🔀 Transactions et échanges multi-réseaux

Orbit relie les opérations entre elles pour ne pas confondre un déplacement avec une vente ou un achat.

- **Transferts entre tes wallets** : reconnus des deux côtés, ton prix de revient suit les tokens.
- **Retraits et dépôts d'exchange** : reliés à l'arrivée ou au départ sur tes adresses.
- **Échanges entre réseaux** : le trajet est suivi avec Skip:Go et Squid quand ces services le connaissent. Sinon, Orbit rapproche un départ et une arrivée de valeur et d'heure proches.
- **IBC** : les transferts entre chaînes Cosmos sont suivis de bout en bout quand les deux adresses sont dans Orbit.
- **Tout est vérifiable et corrigeable** : type, wallet, prix, association. Ta correction est conservée après chaque synchro.
- **Recherche** par token ou par hash, filtres, vue par wallet, lien vers l'explorateur, export CSV.
- **Saisie manuelle** d'achats, ventes, échanges et transferts. Si un relevé contient plus tard la même opération, elle ne compte qu'une fois.

<a id="staking"></a>

### 🌱 Staking

- **Staké, disponible, reçu, à réclamer** : par token et par wallet.
- **Tokens gagnés par mois** : ce que le staking t'a vraiment rapporté, réclamé ou non.
- **Rendement réel**, mesuré sur tes rewards, et non un taux affiché par un site.
- **Effet sur ton prix de revient** : les rewards entrent à 0 €, ce que tu as payé se répartit sur plus de tokens.
- **Restake automatique** : Orbit signale l'autorisation REStake active et sa date d'expiration.
- **Staking liquide** : stETH, wstETH, rETH, stATOM, hATOM… avec la hausse de leur valeur.
- **Tokens Moonkitt** du Cosmos Hub, présents et futurs : nom, logo, taux lu sur la blockchain, gains et engagement du créateur.

### 🏦 DeFi

| Produit | Ce qu'Orbit suit |
|---|---|
| **Aave** | Dépôts, intérêts accumulés, emprunts déduits de ta valeur |
| **Vaults Hydro** | Montant déposé, valeur des parts, gain dans le vault |
| **Leases Nolus** | Ce que tu détiens, ce que tu dois, valeur nette, résultat, leases fermés |
| **dYdX et Hyperliquid** | Valeur du compte et résultat jour par jour : positions, frais, financement |
| **Futures sur exchange** | Gains et pertes quotidiens d'après les exports de résultats |

Un gain ou une perte à effet de levier n'est jamais confondu avec un achat ou une vente de tokens. Chaque résultat est converti en euros au cours du jour.

<a id="import"></a>

### 📥 Import de relevés

**Fichiers acceptés** : CSV, Excel (.xlsx), ODS et PDF contenant du texte. Tu peux les glisser sur Orbit depuis n'importe quelle page.

| Source | Ce qui est reconnu |
|---|---|
| **Binance** | Relevé de compte complet : spot, conversions, carte, Earn, prêts, marge, futures, frais. Relevé PDF aussi |
| **Kraken** | Export « Ledgers », ancien et nouveau format, avec contrôle des soldes |
| **Coinbase** | Historique des transactions, ancien et nouveau format |
| **SwissBorg** | Relevé de compte Excel |
| **Bitvavo** | Historique CSV |
| **Crypto.com, Bitpanda** | Historique de l'application. Relevé PDF Bitpanda |
| **Bybit, OKX, KuCoin, Bitget** | Historique d'ordres et résultats de futures. Journal complet du compte |
| **Gate.io, MEXC** | Échanges spot, dépôts et retraits, intérêts de staking de Gate.io, résultats de futures |
| **Trade Republic** | Achats et ventes de cryptos en euros (CSV) |
| **Nexo, Revolut** | Relevé crypto, Revolut en français ou en anglais |
| **Ledger Live** | Export des opérations |
| **CoinMarketCap** | Export du portfolio |
| **Logiciels fiscaux** | Exports d'historique par adresse (stake.tax…) et CSV de type Koinly |
| **Ton propre tableau** | Colonnes devinées, réglables et retenues pour la fois suivante |

**Avant l'import**

- Aperçu de chaque ligne, total des achats et des ventes, montants anormaux signalés.
- Dates françaises, américaines ou ISO, virgule ou point décimal, fuseau horaire : détectés, ou demandés en cas de doute.
- Prix en dollars convertis en euros au cours du jour.
- Nombre de lignes non reconnues, pour qu'aucune ne disparaisse en silence.

**Après l'import**

- Période couverte, trous dans l'historique et soldes comparés à ceux du fichier.
- **Doublons** repérés dans le fichier, avec tes saisies et avec tes autres imports. Une opération présente dans deux exports du même compte ne compte qu'une fois.
- **Annulation** possible de chaque import.
- Un fichier mal lu ? « Copier un rapport anonyme » décrit le problème sans montant ni adresse.

<a id="fiscalite"></a>

### 🇫🇷 Fiscalité française

Orbit ne calcule que l'impôt français. Les taux sont relus dans une liste publique vérifiée, sans mise à jour à installer. Ailleurs, l'onglet « Autres pays » donne un fichier de tes opérations pour ton comptable.

**Calcul**

- Plus-values selon l'**article 150 VH bis**, avec la méthode du portefeuille global.
- Les échanges entre cryptos, stablecoins compris, restent en sursis d'imposition.
- Seuil d'exonération de 305 € par an sur les cessions nettes de frais, et taux propres à chaque année.
- **Paiements en crypto et dons** : tu les indiques sur l'envoi ou la réception, Orbit applique la règle.
- Comparaison entre **flat tax** et **barème**.
- Rewards de staking en revenus ou à 0 € : les deux méthodes sont chiffrées, Orbit te demande de choisir.

**Déclaration**

- **Pas à pas sur impots.gouv.fr** : les écrans dans l'ordre, et la valeur de chaque case avec un bouton « Copier ».
- **Annexe 2086** case par case, puis report en 3AN ou 3BN.
- **Comptes à l'étranger (3916-bis)** : tu dis lesquels sont concernés, Orbit propose la société, l'adresse et le pays, à confirmer.
- **Liste à faire** : les opérations douteuses se corrigent avec des réponses toutes prêtes.
- **« Et si je vendais ? »** : simule la plus-value et l'impôt d'une vente, sans rien enregistrer.

**Justificatifs**

- **Rapport PDF** de l'année : montants à déclarer, cessions, comptes, soldes au 31 décembre, produits dérivés et méthode de calcul.
- **Dossier complet** (.zip) : le rapport, les tableaux détaillés pour un comptable et tes relevés d'origine.
- **Adresses masquées** par défaut, pour partager le dossier sans exposer tes wallets.

Si une valeur manque pour une cession, Orbit nomme le token et la date, bloque l'export définitif et propose un document de travail marqué « à compléter ».

<a id="calculs"></a>

### 🧮 Des calculs vérifiables

- **Arithmétique décimale exacte**, sur 18 décimales.
- **Une seule méthode** : le coût moyen pondéré, frais inclus, même payés dans un autre token.
- **Coût reporté dans les échanges** : le token reçu reprend ce que t'avait coûté le token donné.
- **Règle « payé avec mes rewards »**, activable token par token, pour utiliser d'abord les tokens reçus gratuitement.
- **Un coût inconnu reste inconnu** : il est signalé et exclu du prix de revient, jamais compté comme gratuit.
- **Contrôle par les soldes** : après chaque synchro, l'historique est comparé à ce que tes adresses contiennent. Un écart sans explication est affiché.
- **Estimations étiquetées** : les anciens rewards introuvables sont plafonnés et marqués « estimés ».
- **Même résultat quel que soit l'ordre** dans lequel tu importes tes fichiers.
- **« Comment ça marche »** : une page explique chaque chiffre, avec la règle, un exemple et ses limites.

**Prix** : CoinGecko, DefiLlama et Binance, avec une copie locale. Hors ligne, Orbit affiche les derniers prix connus et leur ancienneté.

<a id="confort"></a>

### 📱 Confort au quotidien

- **Guide de démarrage** pas à pas : adresses, relevés, historique, synchro, vérification, sauvegarde.
- **Mode discret** : montants, quantités et adresses masqués d'un geste.
- **Verrouillage Android** : code, schéma ou empreinte du téléphone, après le délai de ton choix. Orbit est flouté dans les applis récentes.
- **Gestes sur téléphone** : glisser pour ouvrir le menu, tirer pour synchroniser ou fermer une fenêtre.
- **Notifications dans la cloche** : l'important seulement, avec un lien vers l'endroit où agir.
- **Nouvelle version** : Orbit te prévient et indique le bon fichier. Cette vérification se désactive.
- **Thème** sombre, clair ou avec ta propre image de fond.
- **Bloc-notes** et page de **liens utiles** personnalisable.
- **Atelier** : ce qui arrive dans Orbit, en cours, proposé ou livré, et un bouton pour proposer une idée.
- **Français et anglais.**

<a id="reseaux"></a>

## 🌐 Réseaux pris en charge

| Famille | Réseaux |
|---|---|
| **Cosmos** | Cosmos Hub, Osmosis, Injective, Celestia, dYdX, Neutron, Stride, Nolus, Akash, AtomOne, Juno, Noble, Axelar, Saga, Sommelier, Kujira, Sei, Regen, Archway, Migaloo, Quicksilver, Dymension, Canto, Terra, Secret, Kava, Cronos POS, Band, Agoric, Persistence |
| **EVM** | Ethereum, Arc ; Arbitrum, Base, Optimism, Scroll et Unichain avec une clé gratuite |
| **Bitcoin** | Adresses et clés publiques de compte (xpub, ypub, zpub) |
| **Solana** | SOL, tokens, staking et échanges |
| **Bittensor** | TAO, staking et jetons des sous-réseaux ; historique depuis mars 2023 |
| **Autres** | Theta, Hyperliquid |

La profondeur de l'historique dépend des serveurs publics de chaque réseau. Injective est lu depuis le lancement du réseau grâce à son indexeur officiel. Pour les chaînes Cosmos, tu peux ajouter ton propre nœud d'archive.

<a id="limites"></a>

## ⚠️ Limites à connaître

- **Pas de connexion directe aux exchanges** : Orbit ne demande aucune clé API, il lit tes relevés.
- **PDF scannés ou protégés** : ils ne peuvent pas être lus.
- **Formats de relevés** : plusieurs ont été testés avec des fichiers inventés, faute d'exemples réels. Compare toujours tes soldes après un import.
- **Bittensor** : première lecture de 20 secondes à 2 minutes, bien plus si l'adresse est très active ; les échanges de TAO faits avant mars 2023 n'existent plus sur la blockchain.
- **Solana** : le suivi est récent et testé avec des réponses simulées. Un achat par carte n'y apparaît que comme une réception : importe le relevé ou saisis le prix payé.
- **Historique ancien** : il peut manquer si aucun serveur public ne l'a conservé.
- **Produits dérivés et revente de NFT** : leur régime fiscal est particulier, Orbit ne le calcule pas ; à valider avec un professionnel. L'achat d'un NFT payé en crypto, lui, est compté comme une vente depuis 2026.

<a id="confidentialite"></a>

## 🔒 Confidentialité et sécurité

- **Lecture seule** : Orbit ne demande jamais de clé privée, de phrase secrète ni de signature. Il ne peut rien envoyer depuis tes wallets.
- **Local** : pas de compte et pas de serveur Orbit. Tes données restent sur ton appareil.
- **Services contactés** : blockchains, prix, suivi des échanges entre réseaux, GitHub, et Moonkitt pour les logos si tu détiens un de ses tokens. Pour lire un wallet, Orbit envoie son **adresse publique** au serveur interrogé, qui voit aussi ton adresse IP.
- **GitHub** : Orbit y charge les logos, les noms de tokens, la liste des serveurs des réseaux et, quand tu ouvres l'Atelier ou Fiscalité, leurs listes publiques (celle de l'Atelier aussi au lancement, au plus une fois par jour, si tu détiens un token Moonkitt). La recherche automatique de mises à jour se désactive.
- **Sauvegarde chiffrée** par mot de passe (AES-256-GCM), ou en clair si tu préfères. Elle se restaure sur PC comme sur téléphone. Un mot de passe oublié ne peut pas être récupéré.
- **Accès au disque limité** : l'application de bureau n'ouvre que ses dossiers et les fichiers que tu choisis.
- **APK Android signé** avec une clé conservée hors du code, pour que les mises à jour viennent bien d'Orbit.
- **Ce dépôt** ne contient aucune donnée d'utilisateur : les tests utilisent des exemples inventés.

> Orbit est un outil de suivi personnel. **Ce n'est pas un conseil financier ni fiscal.**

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
node scripts/build-single.mjs                  # dist-single/Orbit.html (tests seulement)
node tests/e2e/home.mjs                        # parcours navigateur (après le build)
npm run app:dev                                # application Tauri en développement
```

<a id="structure"></a>

## Structure

```
src/
  core/          moteur financier pur (décimal exact, coût moyen, fiscalité, dates de Paris)
  domain/        types métier
  blockchain/    connecteurs Cosmos, EVM, Bitcoin, Solana, Theta, Hyperliquid, NFT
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

**[Licence d'Orbit 1.0](LICENSE.md)** : PolyForm Noncommercial 1.0.0, avec des conditions supplémentaires à partir de la version 1.39.2.

- 🔍 **Code du suivi public et vérifiable** : lecture des blockchains, prix de revient, staking, performance et confidentialité. La partie fiscale n'est pas publiée ; chaque calcul est expliqué dans l'application (« Comment c'est calculé ? »).
- ✅ **Gratuit pour un usage non commercial** : lire, utiliser, compiler, modifier et partager Orbit pour toi, ta famille, tes amis, une association, la recherche ou l'enseignement — en gardant les lignes « Required Notice » et le texte de la licence.
- ❌ **Usage commercial uniquement avec accord** : vendre Orbit ou une version modifiée, l'intégrer à un produit ou service payant… demande une licence commerciale séparée. Contact : Telegram **@Guinch_Roze**.
- ❌ **Pas de copie débloquée** : si une fonction devient payante un jour, il est interdit de diffuser une version d'Orbit où elle est débloquée, ou un outil pour la débloquer. Aujourd'hui, Orbit n'a aucune fonction payante.

Les versions 1.39.1 et précédentes restent sous la seule licence PolyForm Noncommercial 1.0.0.

Nouveautés version par version : [CHANGELOG.md](CHANGELOG.md).
