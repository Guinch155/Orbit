# Changelog

## V1.48.0 — Mes rewards, année par année (02/01/2027)

### Nouveautés
- **Mes rewards, année par année** (page Fiscalité) : pour chaque année, ce que tu as reçu en staking et airdrops, l'impôt estimé selon la règle de l'administration, et où tu en es (en cours, à déclarer au printemps, à régulariser, délai passé). Tu coches les années déjà déclarées.
- **Un seul fichier pour toutes les années** : date, quantité, valeur du jour et wallet de chaque reward, à garder ou à montrer à un comptable. Aucune adresse dedans.
- Ta tranche d'impôt est signalée comme une supposition tant que tu ne l'as pas choisie.

### Corrections
- **Fiscalité** : « détail(s) à vérifier » comptait chaque reward sans cours un par un (des milliers). Il compte maintenant une ligne par sujet.

### English
- **My rewards, year by year** (Taxes page): for each year, what you received from staking and airdrops, the estimated tax under the tax office's rule, and where you stand (in progress, to declare in spring, to correct, period over). Tick the years already declared.
- **One file for all years**: date, quantity, value on the day and wallet of each reward, to keep or show an accountant. No address inside.
- Your tax bracket is flagged as an assumption until you choose it.
- **Taxes**: “detail(s) to check” counted every reward without a price one by one (thousands). It now counts one line per topic.

## V1.47.1 — Total juste, rewards et impôt expliqués (02/01/2027)

### Corrections
- **Tableau de bord : des tokens manquaient au total.** Quand un achat ne figure pas dans les relevés importés, le compte d'où les tokens sont partis devenait négatif, et ce négatif était retiré des tokens bien présents sur tes autres wallets (ex. 2 ETH sur un Ledger, affichés 0,1). Le total est maintenant toujours celui de tes wallets. Le prix d'achat qui manque est signalé, jamais inventé.
- **Ethereum et L2** : quand la liste des tokens est illisible, l'ETH et les tokens déjà connus sont quand même relus. Avant, ils restaient tous sur leur ancien solde.
- **Fiscalité** : un reward dont le cours est connu n'est plus annoncé « sans cours ». Sa valeur manquait si la première recherche avait échoué.
- **Fiscalité, rewards imposés « seulement à la vente »** : l'écran affichait 0 € et « rien à régler », alors que l'administration impose les rewards dès leur réception. Il dit maintenant que tes rewards ne sont pas comptés, et combien cela ajouterait.
- **Fichier des rewards** (dossier fiscal) : total par wallet ajouté, en plus du détail par date, par mois et par token.
- **Arc** : l'ancien historique se lit sur trois serveurs publics à la fois, en quelques synchros au lieu de plusieurs dizaines.
- **Téléphone** : l'âge des prix n'est plus coupé en haut de l'écran.

### English
- **Dashboard: tokens were missing from the total.** When a purchase is absent from your imported statements, the account the tokens left went negative, and that negative amount was taken off tokens really held in your other wallets (e.g. 2 ETH on a Ledger shown as 0.1). The total now always matches your wallets. The missing purchase price is flagged, never made up.
- **Ethereum and L2s**: when the token list can't be read, ETH and already known tokens are still refreshed. They used to stay on their old balance.
- **Taxes**: a reward whose price is known is no longer listed as having no price.
- **Taxes, rewards taxed “only when selling”**: the screen showed €0 and “nothing to fix”, although the tax office taxes rewards on receipt. It now says your rewards are not counted, and how much they would add.
- **Rewards file** (tax folder): totals by wallet added, on top of the detail by date, month and token.
- **Arc**: old history is now read from three public servers at once, in a few syncs instead of dozens.
- **Phone**: the price age is no longer cut off at the top of the screen.

## V1.47.0 — NFT dans la fiscalité, vote de l'Atelier (02/01/2027)

### Nouveautés

- **Vote dans l'Atelier** : quand un vote est ouvert, les idées sont classées par voix, lues sur la blockchain. On vote avec un envoi minuscule fait depuis son propre wallet : Orbit ne s'y connecte pas et ne demande aucune clé. Le vote est proposé seulement à ceux dont un wallet « m'appartient » détient le token concerné : une fois dans la cloche, et sur la page du token.
- **NFT dans la fiscalité** : depuis 2026, payer un NFT en crypto compte comme une vente de cette crypto. Orbit reconnaît les achats dont il a lu le prix sur la blockchain et te demande de confirmer d'un appui. Les autres s'indiquent dans la transaction (« Paiement, NFT ou don ? »), sans valeur à saisir. La crypto reçue en vendant un NFT entre à sa valeur du jour. Le gain sur le NFT lui-même se déclare à part : Orbit ne le calcule pas et le dit.
- **Historique complet avant de déclarer** : Fiscalité signale les wallets pas synchronisés depuis le 31 décembre, ceux dont l'ancien historique n'est pas fini de lire, et les comptes de plateforme dont les opérations s'arrêtent avant la fin de l'année.
- **Points à surveiller complétés** : NFT, actions en jetons, prêts et garanties, et guichet de régularisation ouvert en 2027. Un lien mène au document officiel de décembre 2026.

### Corrections

- **Rapport fiscal (PDF)** : il pouvait écrire « Aucun échange cette année » juste sous la liste de tes échanges. Textes coupés et dates corrigés aussi.
- **Petit téléphone** : l'indicateur des prix ne recouvre plus le logo. Un appui donne toujours l'âge des prix.

### À savoir

- **Code** : le suivi (blockchains, prix de revient, staking, performance) reste public et vérifiable. La partie fiscale n'est plus publiée ; ses calculs restent expliqués dans l'application.

### English

- **Voting in the Workshop**: when a vote is open, ideas are ranked by votes read on the blockchain. You vote with a tiny transfer made from your own wallet: Orbit doesn't connect to it and asks for no key. Voting is suggested only to people whose own wallet holds the token: once in the bell, and on the token's page.
- **NFTs in Taxes**: since 2026, paying for an NFT in crypto counts as a sale of that crypto. Orbit recognizes purchases whose price it read on the blockchain and asks you to confirm with one tap. Mark the others in the transaction (“Payment, NFT or gift?”), with no value to enter. Crypto received for selling an NFT comes in at its value that day. The gain on the NFT itself is reported separately: Orbit doesn't calculate it and says so.
- **Complete history before filing**: Taxes flags wallets not synced since December 31, those whose older history isn't fully read, and platform accounts whose transactions stop before year end.
- **More points to watch**: NFTs, tokenized stocks, loans and collateral, and the 2027 correction desk. A link opens the official December 2026 document.
- **Tax report (PDF)**: it could say “No swaps this year” right under your list of swaps. Cut-off text and dates are fixed too.
- **Small phones**: the price indicator no longer covers the logo. A tap still shows how old the prices are.
- **Code**: tracking (blockchains, cost basis, staking, performance) stays public and verifiable. The tax part is no longer published; its calculations are still explained in the app.

## V1.46.0 — Atelier, fiscalité par pays (01/01/2027)

### Nouveautés

- **Atelier** (menu) : ce qui arrive dans Orbit : ce qui est en cours, les idées à venir et ce qui est déjà livré. La liste se met à jour sans installer de nouvelle version, au plus une fois par jour et seulement quand tu ouvres la page. Un bouton permet de proposer une idée sur Telegram.
- **Fiscalité par pays** : un onglet « France », avec tout ce qui existe déjà, et un onglet « Autres pays ». Celui-ci dit clairement que l'impôt français ne s'applique pas, donne un fichier de tes opérations pour ton comptable et permet de proposer ton pays. Ton choix est retenu.
- **Taux d'impôt tenus à jour sans mise à jour** : ils sont lus dans une liste publique vérifiée, au plus une fois par jour quand tu ouvres Fiscalité. Tant qu'une loi peut encore changer le taux d'une année, Orbit le dit « provisoire ».

### Corrections

- **Fichier des opérations dans Fiscalité** : il contenait aussi celles des wallets qui ne sont pas à toi. Elles n'y sont plus.

### English

- **Workshop** (menu): what's coming to Orbit: what's in progress, upcoming ideas and what's already delivered. The list updates without installing a new version, at most once a day and only when you open the page. A button lets you suggest an idea on Telegram.
- **Taxes by country**: a “France” tab, with everything that already exists, and an “Other countries” tab. It clearly says that French taxes don't apply, gives a file of your transactions for your accountant and lets you suggest your country. Your choice is remembered.
- **Tax rates kept up to date without an update**: they are read from a verified public list, at most once a day when you open Taxes. As long as a law can still change a year's rate, Orbit calls it “provisional”.
- **Transactions file in Taxes**: it also contained those of wallets that are not yours. They are no longer included.

## V1.45.1 — Feuillets plus pratiques (31/12/2026)

### Améliorations

- **Renommer un feuillet** : appui long sur son nom, puis relâche sans bouger. Le nom est déjà sélectionné : tape le nouveau. En glissant après l'appui long, tu le déplaces, comme avant. Un simple toucher ne fait plus qu'afficher le feuillet.
- **« Enregistrer » en haut** de la fenêtre d'un feuillet, toujours visible, même avec le clavier ouvert.

### Corrections

- **Token ouvert depuis un feuillet** : sa page montrait tous tes tokens, tous wallets confondus. Elle montre maintenant ceux du feuillet : quantité, valeur, gain en cours, wallets et projection. Un bouton ouvre la page complète.
- **Token détenu seulement par un wallet qui n'est pas à toi** : sa page disait « Actif introuvable ». Elle affiche maintenant la quantité et la valeur.

### English

- **Rename a sheet**: press and hold its name, then release without moving. Slide after the long press to move it, as before. A simple tap now only shows the sheet.
- **“Save” at the top** of the sheet window, always visible, even with the keyboard open.
- **Token opened from a sheet**: its page showed all your tokens, from every wallet. It now shows those of the sheet: quantity, value, unrealised gain, wallets and projection. A button opens the full page.
- **Token held only by a wallet that is not yours**: its page said “Asset not found”. It now shows the quantity and value.

## V1.45.0 — Feuillets de wallets (30/12/2026)

### Nouveautés

- **Feuillets**, comme dans un tableur, en haut de Wallets et du tableau de bord. Un feuillet est ton propre tri : des groupes entiers, des wallets un par un, avec des exclusions. Un wallet peut être dans plusieurs feuillets. Déplace-les en glissant (appui long au doigt), touche une seconde fois le feuillet affiché pour le renommer ou changer son contenu.
- **Feuillet d'ouverture** : Réglages, « Ouvrir Orbit sur le feuillet ». « Tout » par défaut.
- **Tableau de bord par feuillet** : valeur, variation sur 24 h, gain en cours, répartition et tokens de ces seuls wallets.
- **Relevé par wallet** : toutes ses opérations dans un fichier CSV (Wallets, ouvre le wallet, « Relevé (CSV) »).

### Corrections

- **« Ce wallet m'appartient »** : un wallet dont la case est décochée comptait quand même dans ton total, tes gains et ta fiscalité. Il est maintenant suivi à part : visible avec sa valeur, mais hors de tous tes calculs et de ton dossier fiscal.
- **Répartition avec un seul token** : l'anneau se dessinait de travers.

### À savoir

- Les feuillets ne changent aucun calcul : « Tout » reste ton total réel. Le prix de revient est le coût moyen sur tous tes wallets, partagé selon les quantités.
- L'impôt français se calcule sur l'ensemble de tes wallets : le relevé d'un wallet sert à vérifier, ce n'est pas un document fiscal.

### English

- **Sheets**, as in a spreadsheet, at the top of Wallets and the dashboard. A sheet is your own sorting: whole groups, single wallets, with exclusions. A wallet can be in several sheets. Drag to move them (press and hold on touch screens); tap the displayed sheet again to rename it or change its content.
- **Opening sheet**: Settings, “Open Orbit on the sheet”. “All” by default.
- **Dashboard per sheet**: value, 24-hour change, unrealised gain, allocation and tokens of those wallets only.
- **Statement per wallet**: all its operations in a CSV file.
- **“This wallet is mine”**: an unticked wallet was still counted in your total, gains and taxes. It is now tracked separately: visible with its value, but outside all your calculations and your tax file.
- **Allocation with a single token**: the ring was drawn incorrectly.

## V1.44.1 — Projection des tokens de staking liquide récents (29/12/2026)

### Corrections

- **Projection des tokens de staking liquide récents** (ggATOM et les autres tokens Moonkitt) : la colonne « Valent » restait vide pendant 7 jours. Orbit lit maintenant les anciens taux directement sur la blockchain, jusqu'à 30 jours en arrière. Le rendement et la valeur future en ATOM s'affichent dès que le token a 2 jours.
- **hATOM, vATOM, liATOM** : même lecture, donc un rendement mesuré sur 30 jours au lieu des seuls relevés faits sur ton appareil.

### À savoir

- Sous 7 jours de taux connus, la projection est indiquée « provisoire » : le rendement d'un token tout neuf bouge encore beaucoup.
- Ces anciens taux sont lus une seule fois par token, en arrière-plan.

### English

- **Projection for recent liquid staking tokens** (ggATOM and other Moonkitt tokens): the "Worth" column stayed empty for 7 days. Orbit now reads past rates directly on-chain, up to 30 days back. The yield and the future value in ATOM appear as soon as the token is 2 days old.
- **hATOM, vATOM, liATOM**: same reading, so the yield is measured over 30 days instead of only the readings made on your device.
- **Good to know**: with fewer than 7 days of known rates, the projection is marked "provisional". Past rates are read once per token, in the background.

## V1.44.0 — Tokens de staking liquide Moonkitt (29/12/2026)

### Nouveautés

- **Tokens de staking liquide Moonkitt** : ggATOM, hsATOM, crATOM, ibsATOM, ATOMH3, et tous ceux que Moonkitt créera ensuite. Orbit affiche leur vrai nom, le logo choisi par leur créateur, leur taux en ATOM lu sur la blockchain, leur valeur et ce qu'ils ont rapporté. vATOM et liATOM sont reconnus aussi.
- **Dépôts, sorties et conversions** : une seule ligne claire (ATOM → ggATOM, ggATOM → ATOM, ggATOM → hATOM), même quand l'opération passe par des parts de staking de plusieurs validateurs. Ton prix d'achat suit.
- **Créateur d'un token** : les frais de création sont comptés comme des frais, les tokens bloqués dans ton engagement restent dans ton total, et ta part sur les rewards est classée en rewards.

### Corrections

- **Échange d'un token à prix d'achat inconnu** : le token reçu paraissait en partie gratuit et son prix de revient était trop bas. La part inconnue suit maintenant l'échange, et la page du token dit d'où elle vient.
- **Plusieurs opérations dans une même transaction du Cosmos Hub** : un dépôt et un envoi sans rapport ne sont plus réunis en un seul échange.
- **Faux tokens** : un token qui imite le nom d'un token de staking liquide n'en prend plus ni le taux, ni la valeur.

### À savoir

- Les opérations déjà lues sont corrigées à la prochaine synchro du Cosmos Hub. Celles que tu as modifiées, exclues ou qualifiées pour les impôts restent telles quelles.
- Si le contrat d'engagement ne répond pas, Orbit garde le dernier montant bloqué connu et le signale.
- Ces tokens n'ont pas de cours de marché : leur valeur est le taux du contrat multiplié par le cours de l'ATOM.
- vATOM et liATOM : une sortie avec délai apparaît encore comme un envoi, puis une réception.

### English

- **Moonkitt liquid staking tokens**: ggATOM, hsATOM, crATOM, ibsATOM, ATOMH3, and every token Moonkitt creates later. Orbit shows their real name, the logo chosen by their creator, their ATOM rate read on-chain, their value and what they have earned. vATOM and liATOM are recognised too.
- **Deposits, exits and conversions**: one clear line (ATOM → ggATOM, ggATOM → ATOM, ggATOM → hATOM), even when the operation goes through staking shares of several validators. Your purchase cost follows.
- **Token creators**: creation fees count as fees, tokens locked in your commitment stay in your total, and your share of the rewards is filed as rewards.
- **Swapping a token with an unknown purchase price**: the token received looked partly free and its average cost was too low. The unknown part now follows the swap, and the token's page says where it comes from.
- **Several operations in one Cosmos Hub transaction**: a deposit and an unrelated send are no longer merged into one swap.
- **Fake tokens**: a token copying the name of a liquid staking token no longer takes its rate or value.
- **Good to know**: operations already read are corrected at the next Cosmos Hub sync; those you edited, excluded or classified for tax stay as they are. If the commitment contract does not answer, Orbit keeps the last known locked amount and says so. These tokens have no market price: their value is the contract rate times the ATOM price. For vATOM and liATOM, a delayed exit still shows as a send, then a receipt.

## V1.43.1 — Historique Cosmos : serveurs publics qui ont changé leurs règles (29/12/2026)

### Corrections

- **« Le service a refusé la demande (HTTP 403) »** : fin décembre, plusieurs serveurs publics ont fermé ou limité la recherche d'historique, sur le Cosmos Hub et d'autres réseaux Cosmos. Orbit s'arrêtait après quatre refus ; il passe maintenant aux serveurs qui répondent.
- **Archive du Cosmos Hub** : elle n'accepte plus que 10 000 blocs par demande et une demande par seconde. Orbit s'y adapte, et s'arrête à la création de ton compte au lieu de fouiller les années d'avant.
- **Aucune opération manquée en silence** : certains serveurs ne gardent que 8 jours d'historique et répondent « rien » pour le reste. Orbit vérifie désormais jusqu'où chacun remonte, et lit la suite ailleurs.
- **Synchro du Cosmos Hub plus rapide** : les nouveautés sont lues sur des serveurs rapides, l'archive ne sert qu'au reste.

### À savoir

- La première lecture d'un ancien compte du Cosmos Hub peut prendre d'une à trois heures, à cause de la nouvelle limite de l'archive. Elle avance par étapes et reprend où elle s'était arrêtée. Tes wallets déjà lus ne sont pas concernés.
- Si une synchro du Cosmos Hub a échoué ces derniers jours, relance-la : les opérations manquantes sont retrouvées.

### English

- **"The service refused the request (HTTP 403)"**: in late December, several public servers closed or limited history search, on the Cosmos Hub and other Cosmos networks. Orbit gave up after four refusals; it now moves on to the servers that answer.
- **Cosmos Hub archive**: it now accepts only 10,000 blocks per request and one request per second. Orbit adapts, and stops at your account's creation instead of searching the years before.
- **No operation silently missed**: some servers keep only 8 days of history and answer "nothing" for the rest. Orbit now checks how far back each one goes, and reads the rest elsewhere.
- **Faster Cosmos Hub sync**: new operations are read from fast servers; the archive is used only for the rest.
- **Good to know**: the first reading of an old Cosmos Hub account can take one to three hours because of the archive's new limit. It works in stages and resumes where it stopped. Wallets already read are not affected. If a Cosmos Hub sync failed in the last few days, run it again: missing operations will be found.

## V1.43.0 — Effet de chaque opération sur ton prix de revient, achat simulé (27/12/2026)

### Nouveautés

- **Effet de chaque opération sur ton prix de revient** (page Transactions) : en petit sous le montant, le prix avant, le prix après et l'écart, avec une flèche verte s'il baisse, rouge s'il monte. Pour un échange, les deux tokens. Rien ne s'affiche quand l'opération n'y change rien. Le détail est dans la fenêtre de l'opération.
- **Simuler un achat** (page d'un token, bloc Projection) : tape un montant, et un prix si tu veux. Orbit montre ton prix de revient juste après l'achat, puis avec le staking dans 1, 2, 5 et 10 ans. Rien n'est enregistré.

### Corrections

- **Prix de revient après la vente de tokens à coût inconnu** : ces tokens restaient comptés comme inconnus même une fois vendus, et le prix de revient montait à tort. Exemple : 100 tokens d'origine inconnue vendus, puis 150 rachetés à 2 € ; Orbit affichait 6 €, il affiche 2 €. Le gain en cours de ces tokens est corrigé aussi.
- **Page d'un token** : si une partie des tokens a un coût inconnu, le prix de revient les comptait comme gratuits et s'affichait trop bas. C'est maintenant le même que dans la liste de tes tokens.
- **Comment ça marche** : une phrase disait encore qu'Orbit ne lisait pas les wallets Bittensor.

### À savoir

- Le prix de revient est celui de tous tes wallets réunis, le même que dans tes tokens. Si le coût d'une partie des tokens échangés est inconnu, Orbit l'écrit au lieu de donner un chiffre faux.
- Limite connue : un token obtenu en échange d'un token à coût inconnu a encore un prix de revient trop bas. Indique le prix d'achat du premier pour le corriger.

### English

- **Effect of each operation on your cost per token** (Transactions page): in small print under the amount, the price before, the price after and the change, with a green arrow when it goes down and a red one when it goes up. Both tokens for a swap. Nothing is shown when the operation changes nothing. Details are in the operation window.
- **Simulate a purchase** (token page, Projection block): enter an amount, and a price if you like. Orbit shows your cost per token right after buying, then with staking in 1, 2, 5 and 10 years. Nothing is saved.
- **Cost per token after selling tokens of unknown cost**: they were still counted as unknown once sold, which pushed the cost per token up. Example: 100 tokens of unknown origin sold, then 150 bought at €2; Orbit showed €6, it now shows €2. The current gain on these tokens is corrected too.
- **Token page**: tokens with an unknown cost were counted as free, so the cost per token looked too low. It now matches your token list.
- **How it works**: one sentence still said Orbit did not read Bittensor wallets.
- **Good to know**: cost per token covers all your wallets together, as in your tokens. If part of the swapped tokens has an unknown cost, Orbit says so instead of showing a wrong figure.
- **Known limit**: a token received in exchange for one of unknown cost still shows a cost per token that is too low. Enter the purchase price of the first one to fix it.

## V1.42.0 — Historique Bittensor (TAO) et récompenses de staking (25/12/2026)

### Nouveautés

- **Bittensor (TAO), historique complet** : Orbit retrouve tes réceptions, envois, mises en staking, entrées et sorties de sous-réseaux depuis mars 2023, avec la date, le montant exact, les frais et l'adresse d'en face. Sans clé.
- **Récompenses de staking Bittensor** : mesurées pour les TAO et chaque sous-réseau, inscrites chaque mois et rangées dans la bonne année, au cours de ce jour-là.

### Corrections

- **Texte faux corrigé** : la V1.41 disait qu'aucun service gratuit ne donnait l'historique de Bittensor. C'était inexact.

### À savoir

- La première lecture prend de 20 secondes à 2 minutes pour un wallet ordinaire, bien plus pour une adresse à plusieurs centaines d'opérations. Elle avance par étapes et reprend où elle s'était arrêtée.
- L'historique vient surtout d'un seul serveur public gratuit. S'il est en panne, le solde reste affiché et l'historique est lu à une prochaine synchro.
- Un achat de TAO déjà saisi à la main est reconnu quand sa livraison est retrouvée : il n'est pas compté deux fois.
- Du staking reçu d'une autre adresse, s'il pèse moins de 3 % de ce que tu as déjà dans ce sous-réseau (ou s'il est petit à côté des récompenses du mois), peut être rangé avec les récompenses.

### English

- **Bittensor (TAO), full history**: Orbit finds your receipts, transfers, staking, and subnet entries and exits since March 2023, with the date, exact amount, fees and the other address. No key needed.
- **Bittensor staking rewards**: measured for TAO and each subnet, recorded monthly in the right year at that day's price.
- **Wrong text fixed**: V1.41 said no free service provided Bittensor history. That was incorrect.
- **Good to know**: the first read takes 20 seconds to 2 minutes for an ordinary wallet, much longer for addresses with hundreds of operations; it continues where it stopped. History mostly comes from one free public server: if it is down, the balance still shows and the history is read at a later sync. Purchases already entered by hand are matched, not counted twice. Stake received from another address below 3% of what you already hold in that subnet (or small next to that month's rewards) may be listed with rewards.

## V1.41.0 — Bittensor (TAO) et staking Solana (25/12/2026)

### Nouveautés

- **Bittensor (TAO) lu automatiquement** : solde, staking en TAO et jetons des sous-réseaux (alpha), avec leur valeur, sans clé. Lecture par adresse publique, comme pour les autres wallets (Nova…).
- **Coût conservé** : si tu as saisi tes achats de TAO et que tu les as placés dans un sous-réseau, leur coût suit.

### Corrections

- **Solana, staking bloqué par une seule transaction** : si une transaction n'avait pas pu être lue, tout le staking était laissé de côté et l'ancien solde restait affiché. Orbit redemande celles qui manquent, et montre le staking trouvé même si la recherche n'est pas finie. Un solde connu n'est jamais baissé par une lecture partielle.
- **Clé Alchemy, « trop de requêtes »** : Orbit ralentit quand Alchemy refuse, au lieu de continuer au même rythme.

### Limites connues

- **Bittensor, historique** : pas encore lu dans cette version. Orbit lit ce que tu détiens, mais pas tes opérations : saisis tes achats pour avoir leur coût. Les récompenses de staking ne sont pas séparées du reste.

### English

- **Bittensor (TAO) read automatically**: balance, TAO staking and subnet (alpha) tokens with their value, no key needed. Read by public address, like other wallets (Nova…).
- **Cost kept**: if you entered your TAO purchases and moved them into a subnet, their cost follows.
- **Known limit, Bittensor history**: not read yet in this version. Orbit reads what you hold, not your operations: enter your purchases to get their cost. Staking rewards are not separated from the rest.
- **Solana, staking blocked by a single transaction**: if one transaction could not be read, all staking was left out and the old balance stayed. Orbit now asks again for the missing ones, and shows the staking it found even if the search is not finished. A known balance is never lowered by a partial read.
- **Alchemy key, "too many requests"**: Orbit slows down when Alchemy refuses, instead of keeping the same pace.

## V1.40.2 — Solana : staking, tokens et historique mieux lus (24/12/2026)

### Corrections

- **Solana, staking enfin lu** : les serveurs refusent souvent de donner la liste des comptes de staking, même avec une clé. Orbit les retrouve maintenant dans l'historique du wallet, puis lit chacun directement.
- **Solana, tokens gardés** : quand seul le staking manquait, les tokens bien lus étaient jetés. Ils sont maintenant enregistrés.
- **Solana, « Transaction … not found »** : un serveur qui ne trouvait plus la dernière transaction lue bloquait toute la suite de l'historique. Orbit reprend désormais au bon endroit.
- **Staking pas encore lu** : c'est écrit ainsi sur la page du SOL, au lieu de « 0 staké ».
- **Notifications** : quand ta clé Alchemy n'ouvre pas un réseau, la cloche le dit et propose de l'activer. « Origine à justifier » a un bouton pour chaque token cité (avant : les quatre premiers). L'en-tête de la fenêtre va d'un bord à l'autre.

### Limite connue

- **Staking Solana** : si les serveurs refusent la liste, un compte de staking ouvert à ton nom par quelqu'un d'autre, sans que ton wallet y participe, peut manquer.

### English

- **Solana, staking read at last**: servers often refuse to list staking accounts, even with a key. Orbit now finds them in the wallet's history, then reads each one directly.
- **Solana, tokens kept**: when only staking was missing, tokens that had been read were thrown away. They are now saved.
- **Solana, "Transaction … not found"**: a server that could no longer find the last transaction read blocked the rest of the history. Orbit now resumes at the right place.
- **Staking not read yet**: the SOL page now says so, instead of "0 staked".
- **Known limit**: if servers refuse the list, a staking account opened in your name by someone else, without your wallet taking part, may be missing.
- **Notifications**: when your Alchemy key does not open a network, the bell says so and offers to enable it. "Origin to justify" has a button for every token listed (previously the first four). The panel header now spans the full width.

## V1.40.1 — Clé Alchemy : les réseaux à activer (24/12/2026)

### Corrections

- **Clé Alchemy et réseaux à activer** : une clé peut marcher sans ouvrir Solana ou Base, car chaque réseau s'active sur le site d'Alchemy. Orbit le vérifie dès l'enregistrement, nomme les réseaux manquants et montre comment les activer. Même contrôle dans « Clés », bouton « Vérifier mes réseaux ».
- **Solana, vraie raison d'un refus** : le message pouvait citer un serveur public alors que le problème venait de la clé. Il dit maintenant ce qu'Alchemy a répondu.

### English

- **Alchemy key and networks to enable**: a key can work without opening Solana or Base, because each network is enabled on Alchemy's site. Orbit now checks this when you save the key, names the missing networks and shows how to enable them. Same check under "Keys", "Check my networks" button.
- **Solana, real reason for a refusal**: the message could name a public server when the key was the problem. It now says what Alchemy answered.

## V1.40.0 — Une clé gratuite, tous ses réseaux (24/12/2026)

### Nouveautés

- **Solana et Ethereum, clé gratuite proposée** : quand les serveurs publics refusent, un bouton « Essayer avec une clé gratuite » apparaît sur le wallet. Elle reste facultative.
- **Une clé, tous ses réseaux** : la clé Alchemy sert maintenant aussi de secours pour Ethereum (soldes, tokens, historique) et pour les soldes, tokens et NFT d'Arbitrum, Optimism, Scroll et Unichain ; elle lit aussi les NFT sur Base.
- **Après une clé enregistrée**, Orbit propose de relire tous les wallets qu'elle peut débloquer.

### Corrections

- **Clé Alchemy** : une clé activée seulement pour un autre réseau que Base (Solana, par exemple) n'est plus refusée.

### Limite connue

- **Historique d'Arbitrum, Optimism, Scroll et Unichain** : il demande toujours la clé Blockscout. Alchemy n'y donne pas les ETH reçus d'un contrat : des réceptions manqueraient.

### English

- **Solana and Ethereum, free key offered**: when public servers refuse, a "Try with a free key" button appears on the wallet. It stays optional.
- **One key, all its networks**: the Alchemy key now also backs up Ethereum (balances, tokens, history) and balances, tokens and NFTs on Arbitrum, Optimism, Scroll and Unichain; it also reads NFTs on Base.
- **After saving a key**, Orbit offers to re-read every wallet it can unlock.
- **Alchemy key**: a key enabled only for a network other than Base (Solana, for example) is no longer rejected.
- **Known limit**: Arbitrum, Optimism, Scroll and Unichain history still needs the Blockscout key, because Alchemy does not report ETH received from a contract there.

## V1.39.3 — Doublons et lecture de Solana (24/12/2026)

### Corrections

- **Opération comptée deux fois** : une réception importée d'un fichier, puis rattachée à un retrait d'exchange, pouvait être ajoutée une seconde fois par la synchro. Orbit corrigeait la quantité, mais le prix de revient pouvait être légèrement faux. Elle compte maintenant une seule fois, et les cas existants sont réparés à la prochaine synchro.
- **Encadré « doublon probable »** : il n'apparaît plus une fraction de seconde pendant une synchro. Il ne montre que les doublons qui restent quand tout est terminé.
- **Solana, mouvements sautés** : quand la liste des tokens ou du staking ne répondait pas, Orbit pouvait ne jamais relire les tokens reçus pendant ce temps. Il retient maintenant ce qu'il reste à lire. Une vérification unique se fait à la prochaine synchro, qui peut durer quelques minutes de plus.
- **Solana, serveurs saturés** : moins de demandes répétées, un second essai dans la même synchro, et un message qui dit ce qui manque et pourquoi. Les soldes précédents sont gardés.

### English

- **Operation counted twice**: a deposit imported from a file, then linked to an exchange withdrawal, could be added a second time by the sync. Orbit corrected the quantity, but the cost basis could be slightly off. It now counts once, and existing cases are repaired at the next sync.
- **"Likely duplicate" box**: it no longer flashes during a sync. It only shows duplicates that remain once everything is finished.
- **Solana, skipped movements**: when the token or staking list did not respond, Orbit could never read again the tokens received in the meantime. It now remembers what is left to read. A one-time check runs at the next sync, which may take a few minutes longer.
- **Solana, busy servers**: fewer repeated requests, a second try within the same sync, and a message that says what is missing and why. Previous balances are kept.

## V1.39.2 — Impôts, Android et licence (24/12/2026)

### Corrections

- **Fiscalité** : quand un prix ancien manquant était retrouvé, le calcul pouvait garder l'ancien résultat jusqu'à 10 minutes (V1.39.1 seulement). Il est maintenant refait tout de suite.
- **Android** : Orbit pouvait se fermer tout seul à la fin d'une tâche très courte (restauration, sauvegarde ou synchro), quand elle finissait avant l'affichage de sa notification.

### Licence

- **Code toujours public et vérifiable, gratuit pour un usage non commercial.** Nouvelle règle à partir de cette version : interdit de diffuser une copie d'Orbit où une fonction payante serait débloquée. Orbit n'a aujourd'hui aucune fonction payante. Les règles sont affichées en bas des Réglages.

### English

- **Taxes**: when a missing past price was found, the calculation could keep the previous result for up to 10 minutes (V1.39.1 only). It is now redone right away.
- **Android**: Orbit could close by itself at the end of a very short task (restore, backup or sync), when it finished before its notification appeared.
- **License**: the code stays public and verifiable, free for noncommercial use. New rule from this version: a copy of Orbit with an unlocked paid feature may not be distributed. Orbit has no paid feature today. The rules are shown at the bottom of Settings.

## V1.39.1 — Appuis et défilement sans attente (24/12/2026)

### Corrections

- **Rapidité des appuis et du défilement** : à chaque nouveau prix (toutes les minutes), Orbit relisait et recalculait tout d'un bloc, et l'écran ne répondait plus pendant ce temps. Mesuré sur un téléphone simulé avec un gros portefeuille : le plus long blocage passe de 3,5 s à 0,2 s, et l'ouverture de 12 s à 4 s.
- **Prix enregistrés** : Orbit gardait un prix par minute et par token, sans jamais trier. Il allège maintenant cette liste une fois par jour, en gardant les prix utiles à tes opérations, à la courbe et aux impôts : les résultats ne changent pas.
- **Vaults** : seuls ceux que tu détiens encore sont relus. Avant, tous ceux croisés un jour l'étaient à chaque nouveau prix.

### English

- **Faster taps and scrolling**: with every new price (every minute), Orbit read and recalculated everything in one go, and the screen stopped responding meanwhile. Measured on a simulated phone with a large portfolio: the longest freeze drops from 3.5 s to 0.2 s, and opening from 12 s to 4 s.
- **Stored prices**: Orbit kept one price per minute and per token, forever. It now trims this list once a day, keeping the prices your operations, the chart and taxes rely on: results do not change.
- **Vaults**: only the ones you still hold are read again. Before, every vault ever seen was read with each new price.

## V1.39.0 — Wallets au doigt, enregistrement instantané (24/12/2026)

### Nouveautés

- **Wallets, tout au doigt** : appui long sur un wallet pour le cocher (les suivants d'un simple appui), appui long puis glisser pour le déplacer, même vers un autre groupe. Un appui long sur le titre déplace le groupe entier. Plus de mode « Ranger en groupes » ni de poignée ; sur PC, glisser à la souris ou clic droit pour cocher.
- **Wallets par groupes, types ou réseaux**, triés selon ton ordre, la valeur ou le nom ; groupes repliables, menu ⋯ pour chaque groupe.

### Corrections

- **Vitesse** : enregistrer une grosse relecture figeait Orbit plusieurs secondes (12 s mesurées pour 10 000 opérations). C'est maintenant presque instantané (0,03 s), et un test empêche ce ralentissement de revenir.
- **Projection du hATOM** (staking liquide) : la valeur restait figée. Elle suit maintenant le taux de change observé, en ATOM et en euros ; sans assez de relevés, Orbit n'affiche aucun chiffre.
- **Graphiques** : la dernière date ne sort plus du cadre.
- **Sauvegardes sur Drive** : chaque copie porte de nouveau sa date et son heure, la plus récente comprise.
- **Fiche d'un wallet** : une roue tourne quand Orbit lit vraiment ce wallet, avec l'étape en cours. Avant, « Historique ancien en cours de récupération » restait affiché même quand rien ne tournait ; Orbit dit maintenant si le wallet attend son tour ou si la lecture est à l'arrêt.

### English

- **Wallets, all by touch**: long-press a wallet to select it (then a simple tap for the next ones), long-press and drag to move it, even into another group. Long-press a title to move the whole group. No more "Organize into groups" mode or handle; on a PC, drag with the mouse or right-click to select.
- **Wallets by group, type or network**, sorted by your order, value or name; foldable groups, and a ⋯ menu for each group.
- **Speed**: saving a large re-read froze Orbit for several seconds (12 s measured for 10,000 operations). It is now almost instant (0.03 s), and a test keeps this slowdown from coming back.
- **hATOM projection** (liquid staking): the value stayed flat. It now follows the observed exchange rate, in ATOM and in your currency; without enough readings, Orbit shows no figure.
- **Charts**: the last date no longer runs outside the frame.
- **Drive backups**: every copy carries its date and time again, including the most recent one.
- **Wallet details**: a spinner turns while Orbit is really reading this wallet, with the current step. Before, "Old history being retrieved" stayed on screen even when nothing was running; Orbit now says whether the wallet is waiting its turn or the reading is stopped.

## V1.38.4 — Relecture sans les archives (23/12/2026)

### Corrections

- **Relecture de l'ancien historique** (Cosmos) : quand les archives sont en panne, Orbit lit aussi ce que les serveurs ordinaires gardent encore, et ajoute seulement les opérations qui manquent. Rien n'est effacé ni remplacé, et la relecture reste proposée pour la partie plus ancienne.

### English

- **Old history re-read** (Cosmos): when archives are down, Orbit also reads what regular servers still keep, and only adds the missing operations. Nothing is deleted or replaced, and the re-read is still offered for the older part.

## V1.38.3 — ATOM sans origine (23/12/2026)

### Corrections

- **Annulation d'un déstaking** (Cosmos) : elle était comptée comme une sortie, et les mêmes tokens apparaissaient ensuite « sans origine ». C'est corrigé, y compris pour les opérations déjà enregistrées.
- **Deux de tes wallets dans une même transaction** (Cosmos, par exemple un robot REStake qui recompose les deux) : une partie des opérations du second était perdue. Orbit propose une relecture de l'ancien historique pour les retrouver.
- **Wallet ajouté plus tard** : les anciens envois entre deux de tes wallets du même réseau sont reconnus comme des transferts internes, avec leur prix d'achat.
- **Relecture de l'ancien historique** : si une synchronisation tourne déjà, le bouton le dit au lieu d'annoncer une relecture lancée.
- **Fenêtre plus large que l'écran** (PC) : après un jeu ou un changement de définition, Orbit pouvait dépasser à droite, avec des pages décalées et un bloc-notes coupé. La fenêtre agrandie se remet à la bonne taille quand tu reviens dans Orbit.
- **Mode discret** : les adresses à préfixe long (Neutron, Stargaze…) sont entièrement masquées dans la liste des wallets.

### English

- **Cancelled unstaking** (Cosmos): it was counted as an outflow, and the same tokens then showed up with no known origin. Fixed, including for operations already saved.
- **Two of your wallets in one transaction** (Cosmos, e.g. a REStake bot compounding both): some of the second wallet's operations were lost. Orbit offers to re-read the old history to recover them.
- **Wallet added later**: past transfers between two of your wallets on the same network are recognised as internal, with their cost basis.
- **Old history re-read**: if a sync is already running, the button now says so instead of announcing a re-read.
- **Window wider than the screen** (PC): after a game or a resolution change, Orbit could overflow on the right, with off-centre pages and a cut notepad. A maximised window now returns to the right size when you come back to Orbit.
- **Private mode**: addresses with a long prefix (Neutron, Stargaze…) are now fully hidden in the wallet list.

## V1.38.2 — Affichage aligné (23/12/2026)

### Corrections

- **Wallets sur ordinateur** : retour à une seule colonne, à la largeur commune.
- **Pages sur deux colonnes** (Fiscalité, Réglages, Comment ça marche) : les cadres du bas finissent sur la même ligne.
- **Réglages** : les clés gratuites sont côte à côte, sur toute la largeur.

### English

- **Wallets on desktop**: back to a single column, at the common width.
- **Two-column pages** (Tax, Settings, How it works): the bottom boxes now end on the same line.
- **Settings**: the free keys sit side by side, across the full width.

## V1.38.1 — Des notifications qui aident vraiment (23/12/2026)

### Nouveautés

- **Tokens sans prix d'achat** : la page du token dit sur quel compte ils se trouvent, pourquoi leur origine manque, et propose le bon bouton : relire l'ancien historique, importer un relevé, ajouter une adresse ou indiquer le prix.
- **Clés gratuites** : bouton « Clés » dans Wallets pour retrouver tes clés, les copier, les remplacer ou retourner sur le site qui les donne.
- **Compte clôturé** : la date indiquée dans Wallets est reprise dans Fiscalité, avec un rappel : un compte étranger fermé dans l'année se déclare encore une fois, la dernière.
- **Une seule largeur sur ordinateur** : tous les onglets s'alignent sur le Tableau de bord. Fiscalité et Réglages passent sur deux colonnes.

### Corrections

- **Fiscalité, « Précision du calcul »** : les tokens concernés sont nommés, avec un lien vers leur page. Une copie de token dont l'origine n'est pas prouvée est comptée à zéro et expliquée, sans être présentée comme un point à vérifier. Les tout petits montants ne sont plus signalés.
- **« Tout masquer »** (tokens suspects) : la notification disparaît tout de suite.
- **Ethereum et L2** : un échange récent déjà relié à son arrivée sur un autre réseau n'est plus modifié par la synchro suivante.
- **Tokens Ethereum et L2** : leur vrai nom s'affiche partout, jamais un identifiant interne.
- **Relecture de l'ancien historique refusée par le serveur** : elle s'affiche comme un échec, avec un message clair, et reste proposée. Avant, elle passait pour réussie et Orbit perdait son point de reprise.
- **Messages d'erreur** : plus de lien technique, qui montrait l'adresse du wallet même en mode discret.
- **Cosmos Hub** : un serveur public de plus est essayé pour l'historique ; Orbit vérifie lui-même jusqu'où il remonte.
- **Affichage** : aucun texte ne sort de son cadre et plus aucun tableau ne défile sur le côté, du petit téléphone au grand écran.
- **Arc** : sa lecture, très lente, passe toujours en dernier et ne retient plus les autres wallets.
- **Scroll** : Orbit prévient que Blockscout arrête ce réseau le 6 janvier 2027.

### English

- **Tax page, “Calculation accuracy”**: the tokens involved are named and linked. A token copy whose origin can't be proven counts as zero and is explained, without being listed as something to check.
- **Tokens without a purchase price**: the token page says which account holds them, why the origin is missing, and offers the right button.
- **Free keys**: a “Keys” button in Wallets to find, copy or replace your keys, or go back to the site that issued them.
- **Closed accounts**: the date set in Wallets is used on the Tax page, with a reminder: a foreign account closed during the year must be declared one last time.
- **One width on desktop**: every tab now lines up with the Dashboard. Tax and Settings use two columns.
- **“Hide all”** (suspicious tokens): the notification goes away at once.
- **Ethereum and L2s**: a recent swap already matched to its arrival on another network is no longer altered by the next sync.
- **Ethereum and L2 tokens**: their real name is shown everywhere, never an internal identifier.
- **Old history re-read refused by the server**: now shown as a failure with a clear message, and still offered. Before, it looked successful and Orbit lost its resume point.
- **Error messages**: no more technical links, which showed the wallet address even in private mode.
- **Cosmos Hub**: one more public server is tried for history; Orbit checks by itself how far back it goes.
- **Display**: no text leaves its box and no table scrolls sideways, from small phones to large screens.
- **Arc**: its very slow read now always goes last, so it no longer holds up other wallets.
- **Scroll**: Orbit warns that Blockscout stops serving this network on January 6, 2027.

## V1.38.0 — Fiscalité simplifiée, Ethereum et L2 de retour (23/12/2026)

### Nouveautés

- **Vérification des nouvelles versions** : activée par défaut. Orbit interroge seulement GitHub, sans aucune donnée de ton portefeuille. Tu peux la couper dans Réglages ; si tu l'avais déjà refusée, ton choix est gardé.
- **Optimism, Scroll et Unichain** : soldes et historique, comme Arbitrum et Base.
- **Clés gratuites (Réglages)** : l'explorateur utilisé par Orbit refuse maintenant les lectures sans clé. Une clé Blockscout gratuite ouvre Arbitrum, Optimism, Scroll et Unichain ; une clé Alchemy gratuite ouvre Base et accélère Solana. Orbit te guide quand tu ajoutes un wallet concerné : sur Android, la page s'ouvre par-dessus l'application et la clé copiée est reconnue.
- **« Tout effacer »** dans les notifications : elles glissent, « Tout est effacé » s'affiche, puis le panneau se ferme seul.
- **Page Fiscalité refaite** : l'impôt estimé en haut, seulement les questions qui demandent ta réponse, puis des lignes à ouvrir si tu veux le détail (déclarer pas à pas, ventes, comptes, rewards, documents).
- **Comptes étrangers (3916-bis)** : Orbit classe seul les plateformes connues, d'après la société qui tenait les comptes cette année-là, et écarte les wallets que tu contrôles. Il ne pose une question que s'il y a un vrai doute (Binance, plateforme inconnue). Tout reste modifiable.
- **Fiche 3916-bis à copier** : pour chaque compte étranger, toutes les cases du formulaire dans l'ordre, avec un bouton « Copier ». 29 plateformes se choisissent directement dans la liste officielle ; pour les autres, la société, l'adresse et le pays sont fournis. Ton numéro de compte et la date d'ouverture se saisissent une seule fois. La liste des sociétés se met à jour toute seule, sans attendre une nouvelle version d'Orbit.

### Corrections

- **Ethereum** : une autre source gratuite, sans clé, prend le relais quand l'explorateur habituel refuse. Les quantités sont relues sur la blockchain.
- **ETH converti en WETH (ou l'inverse)** : compté comme un échange, à quantité égale. Avec la nouvelle source, le WETH reçu n'apparaissait pas.
- **SwissBorg (3916-bis)** : la société proposée pour 2026 est l'estonienne, qui tenait les comptes jusqu'au 22 juin 2026.
- **stETH** : les récompenses quotidiennes utilisent le même relais ; un échec est retenté à la synchro suivante, plus 12 heures après.
- **Transactions multi-hop** : l'arrivée sur un réseau EVM est lue directement sur la blockchain si l'explorateur refuse.
- **Dépôts d'Ethereum vers un L2** : les ETH reçus sur le L2 sont bien comptés.
- **Solana** : les récompenses sont lues par groupes de 10 époques, et les primes sont calculées exactement d'après les soldes du staking, sans lire chaque transaction, y compris pour tes stakings terminés.
- **Ethereum** : les ETH envoyés par un compte « intelligent » (EIP-7702) sont comptés.
- **Ethereum et L2** : une transaction échouée ne peut plus compter d'ETH reçu ou envoyé.
- **Ethereum et L2** : un mouvement que l'explorateur affiche avec quelques minutes de retard n'est plus oublié. La dernière demi-heure est relue à chaque synchro, sans doublon.

### Limites connues

- Base, Arbitrum, Optimism, Scroll et Unichain demandent une clé gratuite.
- Ethereum : certains jetons changent de quantité sans transaction visible (intérêts, contrats particuliers). Orbit affiche alors « écart non expliqué » au lieu d'inventer.
- Un wallet Solana avec des centaines de transactions ordinaires reste long à lire sans clé.

### English

- **Simpler tax page**: the estimated tax on top, only the questions that need your answer, then rows to open for details.
- **3916-bis values to copy**: every box of the form, in order, with a Copy button for each foreign account. The company list updates itself.
- **Foreign accounts (3916-bis)**: Orbit now sorts known platforms by itself and only asks when there is real doubt.
- **Checking for new versions** is now on by default. Orbit only contacts GitHub, with no portfolio data. You can turn it off in Settings.
- **Optimism, Scroll and Unichain**: balances and history.
- **Free keys (Settings)**: a free Blockscout key opens Arbitrum, Optimism, Scroll and Unichain; a free Alchemy key opens Base and speeds up Solana. Orbit guides you when you add such a wallet.
- **Clear all** in notifications: they slide away, "All cleared" appears, then the panel closes by itself.
- **Ethereum**: another free source takes over when the usual explorer refuses, with quantities read on chain. stETH rewards use it too.
- **ETH wrapped into WETH (or back)** is counted as a one-to-one swap. The new source did not show the WETH side.
- **Ethereum and L2s**: a failed transaction can no longer count ETH in or out, and transfers the explorer shows a few minutes late are no longer missed.
- **Known limits**: Base, Arbitrum, Optimism, Scroll and Unichain need a free key; some Ethereum tokens change quantity without a visible transaction, shown as an unexplained gap.
- **Multi-hop transactions**: arrivals on EVM networks are read on chain if the explorer refuses.
- **Ethereum deposits to an L2**: the ETH received on the L2 is now counted.
- **Solana**: rewards are read 10 epochs at a time, and tips are worked out exactly from staking balances.

## V1.37.0 — Mise à jour depuis Orbit et relevés Binance corrigés (23/12/2026)

### Nouveautés

- **Mise à jour depuis Orbit** : la nouvelle version se télécharge et s'installe sans passer par GitHub, avec la note de version dans une fenêtre d'Orbit. Le fichier est vérifié avant d'être ouvert. Sur Linux, Orbit l'enregistre où tu veux.
- **Nouveautés affichées une fois** après chaque mise à jour, et relisibles dans Réglages.
- **Prix introuvable** (token disparu, date trop ancienne) : Orbit propose le dernier cours connu, « Il ne valait plus rien », un prix à saisir, ou une estimation. Ton choix est noté dans le dossier fiscal et peut être annulé.
- **Documents fiscaux en anglais** : rapport PDF, dossier complet et exports CSV suivent la langue d'Orbit. Les numéros de cases et les principaux noms français sont gardés, pour les retrouver sur impots.gouv.
- **Fiche « Les points à surveiller »** (Comment Orbit calcule, et lien dans Fiscalité) : ce qu'Orbit ne peut pas deviner à ta place, pour le suivi et pour les impôts.
- **Paiement ou don** : la transaction précise que, sans choix de ta part, c'est un simple transfert, sans impôt calculé.

### Corrections

- **Relevé Binance avec marge** : une vente et le remboursement de prêt notés à la même seconde étaient mélangés, ce qui faussait l'échange et le prix d'achat. Un prêt remboursé ne change plus le prix de revient de tes tokens.
- **Relevé Binance en CSV** : il est de nouveau reconnu quand Binance change le titre d'une colonne.
- **Heures du relevé Binance** : quand le fichier n'indique pas son fuseau, Orbit retrouve le décalage en comparant tes retraits à la blockchain. Un relevé déjà importé se corrige en un appui, sans réimporter.
- **Ethereum, Arbitrum, Base** : si la liste des tokens est illisible, Orbit garde les soldes précédents et le signale. Avant, des tokens pouvaient disparaître sans avertissement.
- **Ethereum, Arbitrum, Base** : l'ETH reçu d'un contrat n'est plus oublié quand cette partie de l'historique est indisponible, et un très long historique n'est plus coupé.

### Limites connues

- Cette version s'installe encore à la main : la mise à jour depuis Orbit servira à partir de la suivante. Pense à activer la vérification des nouvelles versions dans Réglages.
- Solana : un wallet avec beaucoup de staking peut demander plusieurs synchros.
- Fiscalité : soultes, foyer avec plusieurs portefeuilles et régime des futures restent à vérifier avec un professionnel.

### English

- **Update from within Orbit**: the new version downloads and installs without going through GitHub, with its release notes in an Orbit window. The file is checked before it is opened. On Linux, Orbit saves it where you choose.
- **What's new** is shown once after each update, and stays available in Settings.
- **Price that can't be found** (defunct token, date too old): Orbit offers the last known price, “It was worth nothing”, a price to enter, or an estimate. Your choice is recorded in the tax file and can be undone.
- **Tax documents in English**: the PDF report, full folder and CSV exports follow Orbit's language, keeping the French box numbers.
- **“Points to watch” sheet**: what Orbit can't guess for you, for tracking and for French taxes.
- **Binance statements**: margin sales are no longer mixed with loan repayments, CSV files with new column titles are recognized again, and wrong times can be fixed in one tap.
- **Fixes for Ethereum, Arbitrum and Base**: tokens no longer vanish when the token list can't be read, and ETH received from a contract is no longer missed.

## V1.36.0 — Imports, fiscalité et calculs plus sûrs (23/12/2026)

### Nouveautés

- **Nouveaux relevés reconnus** : journaux de compte Bybit, OKX, KuCoin et Bitget, Nexo, Revolut (français et anglais) et PDF Bitpanda.
- **Fiscalité, comptes étrangers (3916-bis)** : tu indiques quels comptes sont à l'étranger, même sans mouvement ou clos dans l'année. Orbit propose la société et le pays, tu confirmes.
- **Fiscalité, paiements et dons** : sur un envoi ou une réception, indique « Paiement en crypto », « Don fait » ou « Don reçu ». Un paiement compte comme une vente ; un don ajuste ton prix d'achat, sans plus-value.
- **Trade Republic (CSV)** : achats et ventes de cryptos en euros, frais séparés. Actions, fonds et mouvements bancaires sont ignorés et comptés ; les autres lignes crypto (staking, transferts) sont à vérifier.
- **Gate.io et MEXC** : échanges spot, dépôts et retraits, plus les intérêts de staking de Gate.io. L'export d'ordres et Earn de MEXC sont signalés ou à compléter à la main.
- **Fuseau horaire des relevés** : lu aussi au-dessus du tableau, dans une feuille voisine ou dans le nom du fichier, heure d'été comprise (« Europe/Paris »). Deux fuseaux contradictoires sont refusés avec une explication.
- **Doublons entre fichiers** : une même opération présente dans deux exports du même compte n'est comptée qu'une fois.
- **Lignes non reconnues** : elles sont comptées et affichées avant l'import.
- **Export CSV des transactions** : il suit la langue d'Orbit, s'ouvre correctement dans Excel et se réimporte dans Orbit sans perte ni doublon. Les documents fiscaux restent en français.
- **Ranger ses wallets** (Wallets → « Ranger en groupes ») : coche plusieurs wallets, ou toute une section, et range-les d'un coup dans un groupe existant ou nouveau.
- **Relevés en français** : les titres et les opérations en français sont traduits avant la lecture pour Binance, Kraken, Coinbase, SwissBorg, Bitvavo, Bitpanda, Crypto.com, Ledger Live, Bybit, OKX, KuCoin, Bitget, Nexo et les exports de futures. Un mot inconnu est signalé, jamais deviné. Si le format n'est pas reconnu, Orbit conseille de télécharger le relevé en anglais.

### Corrections

- **Fiscalité, seuil de 305 €** : il est comparé au prix net de frais, comme la ligne 51 du formulaire 2086. Sous le seuil, Orbit demande seulement les lignes 213 à 218 et 51, sans report.
- **Fiscalité, ventes rapprochées** : la valeur du portefeuille est calculée juste avant chaque vente, même à la même seconde.
- **Fiscalité, montants** : une vente sans prix bloque l'export au lieu de compter 0 €. Les frais payés en crypto sont déduits, les dollars convertis en euros, et chaque point douteux est listé avec un lien pour le corriger.
- **Fiscalité, staking** : l'estimation tient compte de l'abattement minimum de 305 €, et le texte rappelle que l'administration classe le staking en BNC. Orbit demande maintenant à chacun comment déclarer ses récompenses, au lieu de les compter à 0 € d'office. Un choix déjà fait est conservé.
- **Opération ajoutée pendant un calcul** : Orbit pouvait garder l'ancien résultat, avec une quantité fausse jusqu'à la modification suivante. Le calcul repart maintenant avec toutes les opérations.
- **« Formulaire détaillé »** (Ajouter une transaction) : le lien fermait la fenêtre sans rien ouvrir.
- **Courbe « Évolution »** : après un zoom, l'infobulle pouvait afficher « NaN € ».
- **Liens utiles sur téléphone** : le défilement est plus fluide, l'animation des planètes demande moins de travail.
- **Navigation** : une page demandée juste après la fermeture d'une fenêtre pouvait être annulée. Elle s'ouvre maintenant toujours.
- **Verrouillage (Android)** : après un refus, la demande du téléphone pouvait se rouvrir toute seule et le message d'explication disparaître.
- **Nouvelle version** : elle n'est annoncée que lorsque le fichier pour ton appareil est publié.
- **Fenêtre d'une transaction sur téléphone** : les champs de droite ne dépassent plus de l'écran et l'heure est visible.
- **Fiscalité, dates** : mois et années à l'heure de Paris dans tous les fichiers. La case 3CN n'est proposée qu'à partir des revenus 2023.
- **Mes versements** : un versement saisi s'ajoute maintenant à « Tu as versé ». Avant, il remplaçait tout le montant calculé. La fenêtre, le tableau de bord et la courbe affichent le même total. Si ta liste contient tous tes virements, choisis « Liste complète » : elle remplace alors tes achats, pour ne pas compter deux fois le même argent.
- **Notifications** : un appui mène à l'endroit précis du problème (le wallet ouvert à l'écran, la fiche du token, l'écart expliqué, la fenêtre d'ajout déjà remplie), et non plus à une page générale.
- **Relevé Binance en PDF** : le fuseau horaire annoncé en haut du document est maintenant lu. Avant, toutes les heures pouvaient être décalées (2 h en été), ce qui gênait le rapprochement avec tes wallets.
- **Coinbase** : les frais ne sont plus comptés deux fois et une mise en staking n'est plus prise pour une récompense.
- **SwissBorg** : des achats écrits avant la vente correspondante ne disparaissent plus et les rendements sont reconnus.
- **Kraken** : les montants en dollars ne sont plus lus comme des euros.
- **Logos, noms de tokens et serveurs de secours** : la V1.35 ne les chargeait plus par défaut. Ils le sont de nouveau pour tout le monde, et l'option disparaît des Réglages.
- **Exécutions identiques** : un ordre exécuté en plusieurs parts égales à la même seconde n'était compté qu'une fois dans les historiques d'échanges par paire. Chaque part compte maintenant, sans doublon si tu réimportes.
- **Import annulé puis refait** : les valeurs du nouveau passage sont prises en compte.
- **Solana, lecture complète** : le serveur public limite maintenant à une lecture par seconde environ. Orbit allait trop vite et abandonnait, donc la plupart des transactions manquaient. Il respecte ce rythme et va jusqu'au bout. La première lecture est plus longue : compte 1 à 2 minutes pour 100 transactions, davantage avec un long historique de staking.
- **Solana, récompenses de staking** : plusieurs périodes sont lues à la fois sur plusieurs serveurs, au lieu d'une seule sur un seul. Le serveur le plus rapide ne sert que si ses réponses sont identiques à celles d'un serveur officiel. Le rythme de lecture s'adapte aux refus des serveurs.
- **Solana** : les tokens reçus sur un compte déjà ouvert (retrait d'un exchange, ordre exécuté plus tard) n'apparaissaient pas. Un ancien staking terminé passait pour un envoi puis une réception. Le petit supplément en SOL d'un échange compte maintenant comme des frais. Tes adresses Solana sont relues en entier une fois, à la prochaine synchro.
- **Première synchro d'une adresse Cosmos** : l'archive publique dispose de 30 minutes pour l'ancien historique, au lieu de 3. La lecture est enregistrée par étapes : si Orbit se ferme, il reprend à la dernière étape.
- **Archive en panne** : à la synchro suivante, un serveur ordinaire pouvait faire croire l'ancien historique complet. Il reste maintenant « à lire » jusqu'au retour de l'archive.
- **Synchros suivantes** : Orbit utilise un serveur ordinaire quand il remonte assez loin, et interroge l'archive plus lentement. Les soldes et le staking ne passent plus par elle.
- **Aucune transaction sautée** : si deux serveurs n'ont pas la même avance, Orbit repart du bloc lu par les deux recherches.
- **File de synchro** : une longue première lecture ne bloque plus la mise à jour des autres wallets.

### À savoir

- Si tu avais saisi **tous** tes virements dans la V1.35, ouvre Mes versements et choisis « Liste complète ».
- Pour corriger un relevé Binance PDF, Coinbase, SwissBorg ou Kraken déjà importé : annule cet import, puis refais-le.
- **Solana avec beaucoup de staking** : la première lecture peut demander plusieurs synchros (parfois plus d'une heure en tout), car les serveurs publics gratuits sont très limités. Tant qu'elle n'est pas finie, Orbit l'indique et ton solde en SOL peut présenter un écart.
- La fiscalité est une aide, pas un conseil : vérifie tes montants, surtout pour les dons, les paiements en crypto et les comptes étrangers.
- Les nouveaux formats ont été testés avec des fichiers inventés : compare tes soldes après l'import.

## V1.35.0 — Versements, suivi Solana et sauvegardes (22/12/2026)

### Nouveautés

- **Mes versements** est accessible dans **Transactions** et sous **Tu as versé**. Tu peux modifier la date, le montant ou la note d'un versement. Orbit demande une confirmation avant de le supprimer.
- **Tableau de bord**. Dès la première saisie, le montant versé, le résultat et la ligne pointillée utilisent tes versements. La courbe monte par paliers à chaque date. Si tu n'as saisi qu'une partie de tes virements, choisis **Achats nets calculés par Orbit** pour éviter de surestimer ton résultat.
- Les deux méthodes restent séparées. Ajouter un versement ne crée aucun achat et ne change ni tes quantités de tokens ni ta fiscalité.

- **Bitvavo** : l'historique CSV est reconnu (achats, ventes, échanges, dépôts, retraits, récompenses). Une ligne ambiguë est signalée, jamais ignorée en silence.
- **Annexe 2086 de travail** : si une valeur manque, tu peux télécharger un fichier marqué « à compléter ». Orbit nomme les tokens sans prix et la date concernée.

### Corrections

- **Relevé Binance**. Les prêts sont suivis : l'emprunt n'est pas compté comme de l'argent versé, la dette restante est déduite de ta valeur et le remboursement sort vraiment du compte. Les frais écrits sur une ligne à part ou payés dans un second token ne sont plus perdus. Pour en profiter sur un relevé déjà importé, importe-le à nouveau : seules les lignes manquantes sont ajoutées.
- **Prix des monnaies d'exchange** (USDT, BNB, XRP…) : reconnus d'avance, même si le service de prix ne répond pas.
- **Ledger et Cosmos**. Une même opération décrite avec ou sans les frais n'est plus comptée deux fois.
- **Solana et Phantom**. Orbit interroge un second serveur si le premier ne fournit pas les comptes de staking, les tokens ou les échanges. Une ancienne transaction illisible ne bloque plus les suivantes. Si la lecture reste incomplète, Orbit le signale et garde les soldes déjà connus.
- **Imports et Cosmos**. Deux achats distincts le même jour sont mieux différenciés. Lorsqu'une transaction Cosmos comprend plusieurs mouvements, Orbit rapproche chacun d'eux avec les données importées.
- **Rendement du staking**. Un dépôt effectué après la dernière récompense ne réduit plus artificiellement le rendement de la période passée.
- **Fiscalité**. Si la valeur du portefeuille manque pour une cession, Orbit signale l'année à compléter et bloque les résultats et exports qui en dépendent.
- **Sauvegardes**. Orbit vérifie la restauration et reprend la copie la plus récente après une panne d'écriture. Une modification de versement est enregistrée avant sa confirmation à l'écran.

### Confidentialité et limites

- **La version HTML n'est plus publiée.** Pour passer à l'application : sauvegarde depuis l'ancienne version, puis « Restaurer ma sauvegarde » dans l'application.
- L'import Bitvavo a été testé avec des relevés inventés : vérifie tes soldes après l'import.
- Dans les réglages, tu peux choisir séparément la recherche automatique de mises à jour et l'accès aux logos et registres hébergés sur GitHub. Les diagnostics réels restent sur ton appareil.
- Le suivi Solana a été testé avec des réponses simulées. Si un achat par carte n'apparaît sur la blockchain que comme une réception, importe le relevé ou saisis l'achat pour renseigner le prix payé.

## V1.34.2 — Historique ancien jamais cru complet quand l'archive est en panne (20/12/2026)
- Cosmos (première lecture d'une adresse) : quand les serveurs d'archive ne répondaient pas, Orbit insistait ensuite sur un serveur ordinaire, qui ne garde que les derniers mois ; sa réponse « rien » faisait croire l'historique complet, sans reprise prévue. Désormais, l'historique ancien reste noté « à lire » et chaque synchro le reprend dès que l'archive répond.
- Les adresses lues pour la première fois depuis fin novembre 2026 (panne de l'archive du Cosmos Hub) sont relues une fois en entier à la prochaine synchro.
- Message plus juste sur la fiche du wallet : « serveur d'archive lent ou momentanément hors service ».

## V1.34.1 — Défilement et menu plus fluides sur téléphone (20/12/2026)
- Défilement : sur téléphone, chaque nom, sous-titre et montant long des listes devenait une petite zone défilante à part, que la carte graphique devait gérer séparément (jusqu'à plus de 100 sur la page Transactions). Ils redeviennent du texte simple : 8 à 9 éléments à composer par page au lieu de 30 à 110, d'où un défilement sans saccade.
- Menu ☰ : ses animations (lueur de la page ouverte, cœur) ne tournent plus quand il est fermé, et l'arrêt des animations de la page attend la fin du glissement au lieu de retarder sa première image.
- Aucun changement d'affichage ni de calcul.

## V1.34.0 — Récapitulatif fiscal en PDF, page Wallets allégée (19/12/2026)
- **Imprimer le récapitulatif** (Fiscalité) : ce n'est plus une impression de l'écran, mais le rapport fiscal de l'année en PDF, organisé en sections — ce qu'il faut reporter sur la déclaration, ventes imposables, annexe 2086 case par case, échanges entre cryptos, rewards, euros versés, wallets et comptes (3916-bis), futures et perpétuels, soldes au 31/12, méthode de calcul et lexique. Navigateur : il s'ouvre dans un onglet, prêt à imprimer ; application : enregistré puis ouvert dans le lecteur PDF.
- Le rapport ne coupe plus un titre de section en bas de page.
- **Wallets** :
  - un clic sur une adresse la copie (la courte dans la liste, la complète dans le détail d'un wallet) ;
  - « Tous les tokens » se règle section par section, dans l'en-tête de chaque section ;
  - l'en-tête de section montre « 3 wallets » dans une pastille bien séparée du total ;
  - retirés de l'en-tête de page : « Tout synchroniser » (déjà dans la barre latérale), « Copier mes adresses », « Exporter (.txt) » et la case globale « Afficher tous les tokens ».
- **Réglages** : l'option « Mode discret » est retirée (le bouton de la barre latérale reste).

## V1.33.2 — Sauvegarde Android débloquée, barre de progression chiffrée (19/12/2026)
- **Sauvegarde sur Android** : elle restait bloquée sur « Choix de l'emplacement » et ne se faisait pas. Pendant la fenêtre de choix du système, Orbit ne se garde plus éveillé en dessous (c'est ce qui empêchait le choix de revenir à Orbit) ; il reprend dès que l'emplacement est choisi.
- **Barre de progression** de la notification : un vrai pourcentage du début à la fin (préparation, chiffrement, puis enregistrement), au lieu d'une barre animée qui n'indiquait rien.
- Une notification « Orbit sauvegarde » restée affichée d'une session précédente est effacée à l'ouverture d'Orbit.
- **Gagnés ce mois-ci** : la liste des rewards défile dès que le doigt bouge (avant, en haut de page, la page partait d'abord pour une synchro par glissement, et la liste ne suivait qu'après).

## V1.33.1 — Sauvegarde Android en arrière-plan, fiscalité vérifiée par un expert, futures au cours du jour (19/12/2026)
- **Vérification complète** sur une simulation inventée (Binance spot et futures, Bybit, Hyperliquid, lease Nolus, relevé bancaire) refaite à la main par un expert indépendant ; ses corrections :
  - **Annexe 2086** : la valeur du portefeuille (case 212) compte le token d'un lease Nolus (il est à toi, en dépôt) pendant toute la durée du lease, qu'il soit encore ouvert ou fermé depuis, sans en déduire la dette — la plus-value n'est plus sous-estimée. Même chose pour la courbe et les soldes au 31/12 (fichier 08 et PDF : lease compris, dette et valeur nette données à part).
  - **Mes versements** : les euros restés en espèces sur un compte d'exchange (d'après son relevé) comptent dans la valeur — le résultat n'oublie plus cet argent ; « dont … en euros sur Binance ». Fin d'année : dette des leases déduite.
  - **Relevé Binance** : les comptes « USDT-Futures », « Coin-Futures »… sont reconnus (avant, un relevé avec des futures passait tout en « Spot »).
  - **Compte Binance importé** : Orbit demande s'il est toujours ouvert (« Oui » : ses avoirs comptent dans ta valeur).
  - Gains de futures importés valorisés tout de suite (plus de double compte dans « Ton résultat ») ; frais prélevés sur le token acheté inclus au prix de revient ; micro-BNC : minimum d'abattement de 305 € ; dossier fiscal : prix total d'acquisition, part déjà imputée et reste clairement indiqués, annexe 2086 lisible dans Excel, types en français dans le journal, futures « en principe imposables ».
- **Valeur aujourd'hui** : la variation sur 24 h reste affichée (elle disparaissait quelques secondes après l'ouverture quand le service de prix de secours ne la donnait pas : elle est alors calculée d'après le cours d'il y a 24 h).
- **Sauvegarde sur Android** : elle continue quand Orbit passe en arrière-plan (elle s'arrêtait et ne reprenait qu'au retour dans Orbit). La notification Android montre l'avancement (barre de progression en %), puis une notification « Sauvegarde terminée ✓ » (nom du fichier, taille) qui reste affichée ; en cas d'échec, « Sauvegarde non terminée » et la raison. Même chose pour la restauration. Dans Orbit : la barre de progression, puis « Sauvegarde réalisée le … » dans la cloche.
- **Futures et perpétuels** : chaque résultat est converti en euros au cours de sa monnaie (USDT, BTC…) le jour où il a été réalisé, et les deux sont visibles : page Transactions (valeur en € et « 1 USDT = 0,90 € »), dossier fiscal (fichier 09 : résultat, cours utilisé, valeur en € ; PDF : cours moyen du mois). Une perte de trading n'affiche plus « 0,00 € », et un gain ne propose plus « depuis mon compte d'exchange ? ».
- **Dossier fiscal** : chaque résultat de futures / perpétuels a maintenant sa valeur en euros au cours du jour (fichier 09, avec le total de l'année), et le résumé, la page « Ton trading » du PDF et la page Fiscalité donnent le total en euros.
- Les pertes de trading ne figurent plus dans le fichier 03 des cessions (elles y apparaissaient comme une « vente » à 0 €) : ce ne sont ni des ventes ni des échanges de cryptos, tout est dans le fichier 09.
- Les petits résultats réglés en BTC (contrats inverses) s'affichent avec leurs chiffres utiles (+0,00053 BTC) au lieu de « +0,00 ».

## V1.33.0 — Futures et perpétuels, Mes versements, imports de plateformes (19/12/2026)
- **Futures et perpétuels** : le trading à levier est rangé à part et expliqué. Relevé Binance (comptes Futures / Options) et exports de résultats Bybit (« P&L clôturé »), Binance Futures, OKX, Bitget… : un « Gain de trading » ou une « Perte de trading » par jour (positions fermées, frais, financement, liquidation), dans la monnaie du contrat. Visible dans « Ton résultat » → « Futures et perpétuels », dans Fiscalité (hors annexe 2086) et sous un encart court après l'import (« Qu'est-ce que c'est ? »).
- Un historique d'**ordres** de futures (sans résultat) n'est plus lu comme des achats de cryptos : Orbit explique quel fichier exporter à la place. Un export dYdX ou Hyperliquid, déjà lus directement, n'est jamais compté deux fois.
- **Décomposition du résultat corrigée** (dYdX, Hyperliquid compris) : un gain de trading était compté à la fois dans « Tokens détenus » et dans « Trading », compensé par une ligne « Ventes et frais » négative. Il entre maintenant à son cours du jour et n'apparaît qu'une fois. Le résultat total ne change pas.
- Un résultat de trading n'est jamais rapproché d'un transfert (un gain de 100 USDT n'est pas un envoi de 100 USDT), ni signalé comme doublon d'un dépôt.
- **Mes versements** (Tableau de bord → tuile « Tu as versé ») : note les euros que tu as mis de ta poche (liquide, virements vers un exchange…) à leur date, ou reprends-les depuis un fichier de virements. Rien n'est ajouté au portefeuille : Orbit montre seulement ton résultat réel (valeur d'aujourd'hui moins ce que tu as versé), au total et année par année.
- **Exports reconnus tels quels** : Coinbase (ancien et nouveau format), Crypto.com App, Bitpanda, et les historiques d'ordres par paire de Bybit, OKX, KuCoin, Bitget, Gate, MEXC et l'ancien Binance (« BTCUSDT », « BTC-USDT »…). Achats, ventes, conversions, récompenses, dépôts et retraits sont lus sans avoir à régler les colonnes ; les lignes en euros sont écartées.
- **Fichiers modifiés dans Excel** : un export réenregistré (séparateur « ; », virgule décimale, dates « 05/03/2024 ») est lu exactement comme l'original, pour tous les formats (Kraken, Binance, SwissBorg, Ledger Live, Koinly…). Avant, « 0,123 » pouvait devenir 123 et « 10/01/2025 » le 1er octobre.
- Dates en horodatage Unix (exports d'API) et séparateur de colonnes deviné sur l'ensemble du fichier (une ligne de titre ne le trompe plus).
- **Contrôle d'import** : un montant anormalement élevé est signalé avant l'import ; l'aperçu affiche le total des achats et des ventes du fichier ; « Copier un rapport anonyme » décrit un fichier mal lu (colonnes, types, erreurs) sans aucun montant ni adresse, pour le signaler.
- Coinbase : une conversion (« Converted 0.1 ETH to 230.5 USDC ») devient un échange avec la quantité réellement reçue.

## V1.32.3 — Barre du haut du téléphone (18/12/2026)
- Téléphone : la cloche des notifications ne sort plus de l'écran (en anglais, « Prices up to date » la poussait dehors). Prix à jour : la pastille verte seule ; le texte reste affiché pour un retard ou une panne.
- Téléphone : « ■ Arrêter » la synchro est un vrai bouton, facile à toucher.

## V1.32.2 — Synchros plus rapides, progression plus claire, boutons tactiles (18/12/2026)
- **Synchro plus rapide sur les chaînes lentes** : une synchro ordinaire lit les nouveautés d'un wallet pendant 75 s au plus ; ce qui reste est noté et lu à la synchro suivante (rien n'est perdu). Sur dYdX (un bloc par seconde, nœuds publics lents), une synchro sans rien de nouveau pouvait prendre 5 minutes.
- **Progression de la synchro** : les wallets vides déjà vérifiés dans la journée apparaissent dans la progression (« déjà vérifié aujourd'hui ») au lieu de sembler oubliés.
- **Écran tactile** : un bouton (↻, menus…) ne reste plus « allumé » après un appui (effets de survol réservés à la souris).

## V1.32.1 — Barre de synchro du téléphone compacte (18/12/2026)
- Téléphone : l'explication d'une première lecture (ou d'une relecture) tient sur une ligne ; le détail s'affiche au toucher. La barre ne masque plus le haut de la page (la page descend de sa hauteur réelle).
- L'explication ne parle que du wallet en cours de lecture, plus de ceux qui attendent leur tour.

## V1.32.0 — Projections enrichies, nouvelle version vue tout de suite, pages plus rapides (18/12/2026)
- **Projection par token** : colonne « Prix de revient » — les tokens gagnés en staking entrent à 0 €, ton prix de revient baisse avec le temps (aujourd'hui, puis à chaque horizon).
- **Durée libre** dans la projection : « Autre durée » accepte 3 ans, 18 mois, 1,5 an… (la ligne s'ajoute au tableau, la durée est retenue).
- **Nouvelle version d'Orbit** : la vérification envoie l'en-tête que GitHub exige (sans lui, l'application Android / PC pouvait être refusée en silence), passe par la page « dernière version » si l'API refuse, et se fait 3 s après l'ouverture, au retour dans Orbit, en fin de synchro et toutes les 30 min (au plus toutes les 5 min). Dans l'application, une version n'est annoncée que lorsque le fichier pour l'appareil est publié. État et dernière erreur visibles dans Réglages.
- **Pages plus rapides** : Fiscalité ne recalcule plus tout à chaque visite ; sur téléphone, l'en-tête fixe n'est plus flouté à chaque image (même rendu).
- Anglais : 26 textes qui restaient en français sont traduits (espaces en bord des clés du dictionnaire), avec un test qui l'empêche à l'avenir.

## V1.31.1 — Menu du téléphone plus réactif (18/12/2026)
- Android : le menu ☰ s'ouvre dès que le doigt touche le bouton (au lieu d'attendre qu'il se lève), glisse plus vite, et les animations de la page derrière se mettent en pause pendant qu'il est ouvert.
- L'ouverture du menu ne redessine plus toute la page en cours, seulement le menu.

## V1.31.0 — Comprendre un écart d'exchange, doublons entre imports, mode discret complet (18/12/2026)
- **« Comprendre l'écart »** (Wallets → compte d'exchange → ligne en écart) : tous les mouvements de ce token sur le compte, dans l'ordre et exactement comme Orbit les compte, avec le total au fil du temps, l'origine de chaque ligne (relevé importé, envoi d'un de tes wallets rapproché, saisie, ajustement d'Orbit) et les **doublons possibles** signalés — pour trouver soi-même la ligne en trop ou manquante.
- La notification d'écart d'un compte d'exchange revient si l'écart change (une notification fermée ne masquait plus un nouvel écart).
- **Après un import** : Orbit signale les opérations qui ressemblent à un **autre import** (ex. le même achat dans CoinMarketCap et dans un relevé d'exchange) et dit comment annuler l'import en trop.
- **Fichier de virements en euros** (banque → exchange) : Orbit explique qu'il ne s'importe pas (l'argent investi se compte d'après les achats) et comment s'en servir comme contrôle de « Tu as versé ». Nouvelle aide « Mon fichier perso (Excel) » ; aide CoinMarketCap : attention aux doublons.
- **Mode discret** : les montants en dollars des **leases Nolus** et des **vaults Hydro** sont désormais masqués aussi (toutes les pages vérifiées).
- Bitcoin : l'aide sur la clé xpub précise qu'elle est sans risque pour les fonds (lecture seule, reste sur l'appareil).

## V1.30.3 — Bitcoin : adresse « Recevoir » de Ledger expliquée (18/12/2026)
- Une adresse Bitcoin neuve (celle que Ledger Live affiche pour recevoir) ne donnait que « Aucun token sur cette adresse ». Orbit explique maintenant pourquoi (une nouvelle adresse à chaque réception) et comment ajouter la clé publique du compte (xpub), qui retrouve toutes les adresses : après la synchro, sur la carte du wallet et dès qu'on tape une adresse Bitcoin dans « Ajouter un wallet ».

## V1.30.2 — Nouvelle version repérée plus vite (18/12/2026)
- La recherche d'une nouvelle version d'Orbit se fait à chaque ouverture, au retour dans Orbit, à la fin de chaque synchro et toutes les 3 h (au plus une fois par quart d'heure) au lieu d'une fois par jour : une version sortie peu après la dernière vérification n'attend plus le lendemain.

## V1.30.1 — Verrouillage : Orbit flouté derrière (18/12/2026)
- Android : derrière l'écran verrouillé et la fenêtre de déverrouillage du téléphone, Orbit est maintenant flouté (illisible) au lieu d'être visible.
- Dès qu'Orbit passe en arrière-plan, il est flouté tout de suite : l'aperçu des applis récentes et le retour dans Orbit ne montrent plus les montants avant le verrouillage.

## V1.30.0 — Verrouillage sur Android, alerte de nouvelle version (18/12/2026)
- **Verrouillage (application Android, Réglages → Verrouillage)** : Orbit se cache à l'ouverture et après un temps sans utilisation au choix (1, 5, 15, 30 min, 1 h ou jamais), ou tout de suite avec « Verrouiller » (menu). Il se déverrouille comme le téléphone : code, schéma ou empreinte, dans la fenêtre du système Android. Orbit ne garde aucun code ; une synchro ou une sauvegarde en cours continue derrière l'écran verrouillé. Après la restauration d'une sauvegarde venant d'un téléphone verrouillé, Orbit propose de l'activer. Pas de verrouillage sur PC (l'ordinateur a déjà le sien).
- **Nouvelle version d'Orbit** : une vérification par jour auprès de GitHub (rien n'est envoyé). Quand une version plus récente sort, une notification dans la cloche indique le fichier à prendre pour l'appareil, avec « Télécharger » ; état et « Vérifier maintenant » dans Réglages → Tes données. Désactivable.

## V1.29.1 — Glisser un relevé, guide plus clair, mot de passe visible (18/12/2026)
- **Glisser-déposer un relevé** : un fichier de plateforme (.csv, .xlsx, .ods, .pdf) glissé sur Orbit part directement dans l'import (depuis n'importe quelle page) au lieu du message « ce n'est pas une sauvegarde ».
- **Guide** : un clic sur « Étape suivante » réagit tout de suite (« Un instant… », « Ouverture de l'étape N… », barre de chargement en haut) pendant que la page suivante charge ses données.
- **Restauration chiffrée** : un mauvais mot de passe s'affiche en rouge dans la fenêtre du mot de passe (il n'était qu'une notification cachée derrière le voile) ; les notifications passent désormais au-dessus de toutes les fenêtres.

## V1.29.0 — Imports guidés et vérifiés, Kraken, Bitcoin sur Ledger complet, NFT sur demande (18/12/2026)
- **Import guidé** : « Quelle plateforme ? » indique exactement quel fichier télécharger et comment (Binance, Kraken, Coinbase, SwissBorg, Bybit / Bitget / OKX, CoinMarketCap, Ledger Live, autre) — période complète, tous les actifs, bon export.
- **Vérification après chaque import** : période couverte (alerte si le fichier s'arrête longtemps avant aujourd'hui), trous dans l'historique (un token qui sort plus qu'il n'est entré = fichier plus ancien ou dépôt manquant), soldes comparés à ceux de la plateforme, opérations à vérifier — en vert ou en orange, avec quoi faire.
- **Kraken** : l'export « Ledgers » est reconnu et importé automatiquement, nouveau format (16 colonnes) comme ancien (XXBT, ZEUR, DOT.S…) : achats, ventes, échanges, dépôts, retraits, récompenses Staking / Earn, passages internes Spot ↔ Staking ignorés, marge et ajustements à vérifier ; les soldes du fichier servent au contrôle automatique.
- **Bitcoin sur Ledger, complet** : comptes par clé (xpub / ypub / zpub) en native SegWit, Taproot, SegWit compatible et Legacy ; synchros suivantes beaucoup plus rapides (seules les nouvelles adresses et transactions sont lues) ; transferts entre deux comptes Ledger reconnus comme internes ; message clair si une clé ne donne aucune adresse.
- **Linux** : fenêtre qui se figeait parfois — rendu graphique stabilisé (contournement WebKitGTK recommandé par Tauri ; ORBIT_GPU=1 garde le rendu accéléré).
- **Export CoinMarketCap** : le vrai fichier exporté par CoinMarketCap s'importe sans erreur — chaque ligne y est une seule cellule entre guillemets (redécoupée automatiquement), les heures sont dans le fuseau du compte (« Date (UTC+1:00) » : ramenées en UTC, sinon tout était décalé d'une heure), et « -- » signifie « pas de frais ».
- **Bitcoin sur Ledger** : les comptes **Taproot** (adresses bc1p…) sont pris en charge avec la clé publique du compte (xpub), vérifié sur le vecteur de test officiel BIP86. Une adresse seule déjà utilisée mais vide affiche maintenant l'explication : ton Ledger répartit tes bitcoins sur plusieurs adresses — ajoute plutôt la clé xpub du compte (Ledger Live → compte → ⋯ → Modifier le compte → Avancé).
- **Imports** : « -- », « N/A » et cases vides acceptés partout comme « pas de valeur ».
- **Collection (NFT) sur demande** : plus de lecture automatique à chaque ouverture de la page ni après chaque synchro (requêtes et données inutiles). La dernière lecture s'affiche ; « Actualiser » relance une lecture, « Arrêter » l'interrompt à tout moment ; au tout premier passage, un bouton « Lire mes NFT ».
- **Icône Windows et Linux plus grande** : le dessin remplit maintenant toute l'icône, sans rien rogner (anneau et halo entiers).

## V1.28.0 — Injective complet, historique Cosmos complet dès la première synchro, accès disque restreint (18/12/2026)
- **Injective : tout l'historique** — lu sur l'indexeur officiel d'Injective Labs, qui garde tout depuis le lancement du réseau (les nœuds publics n'en gardent que quelques semaines, et beaucoup refusent la recherche). Pris en charge : transferts, staking (délégation, redélégation, retrait), rewards, IBC, contrats CosmWasm, ordres sur Helix, et le **pont Peggy** dans les deux sens (envoi vers Ethereum avec ses frais de pont ; dépôt depuis Ethereum, reconstitué à partir des votes des validateurs puisque le crédit n'apparaît dans aucune transaction). Indexeur injoignable : lecture sur les nœuds en secours. Les wallets Injective déjà ajoutés sont relus en entier une fois.
- **Synchro expliquée** : pendant la synchro, une phrase dit ce qui se passe — première lecture d'un wallet (tout l'historique, peut prendre plusieurs minutes, une seule fois), relecture complète (la barre repart de zéro mais tes chiffres restent affichés jusqu'à la fin), serveur d'archive qui répond lentement (Orbit patiente et réessaie, rien n'est perdu).
- **Première synchro d'un wallet : historique complet d'emblée** — les nœuds d'archive passent d'office en tête (même écartés après un test raté), et si l'archive cale dans l'ancien historique, Orbit insiste (4 nouveaux essais, pauses de 15 s à 1 min) avant de reporter la suite à la synchro suivante.
- **Historique complet (toutes les chaînes Cosmos)** : un nœud d'archive lent à répondre une fois était écarté pendant 30 jours ; la synchro passait alors par des nœuds ordinaires qui ne gardent que ~3 mois, et l'historique s'arrêtait là. Désormais, les archives connues ET tout nœud repéré comme gardant l'historique ancien (sur chaque chaîne Cosmos) ne sont écartés que 24 h, sont ressondés avec un délai adapté (20 s), passent en tête pour lire l'ancien historique, et une relecture complète se déclenche dès qu'ils remontent plus loin que ce qui a été lu.
- **Sécurité — accès au disque restreint** : l'application de bureau ne peut plus lire ni écrire n'importe où sur ton ordinateur. Elle n'accède qu'à ses propres dossiers (cache, données, Documents/Orbit-sauvegardes) et aux fichiers ou dossiers que tu choisis toi-même dans une fenêtre du système (sauvegarde, restauration, dossier Drive), choix retenus après un redémarrage. Si tu avais réglé une sauvegarde automatique ailleurs, Orbit te demandera de rechoisir le dossier une fois.
- **Android** : une sauvegarde ou une restauration ne se met plus en pause quand tu passes sur une autre appli — comme la synchro, elle continue, avec une notification « Orbit sauvegarde » / « Orbit restaure ». Si plusieurs tâches tournent en même temps (synchro + sauvegarde), Orbit reste actif jusqu'à la fin de la dernière.

## V1.27.0 — Import CoinMarketCap et relevés PDF, icône à la taille des autres applis (17/12/2026)
- **Import CoinMarketCap** : l'export CSV de ton portfolio CoinMarketCap (onglet Transactions → Export, sur ordinateur) s'importe directement — colonnes en anglais reconnues (« Price Per Coin », « Total Value »…), types « Transfer In / Out », dates américaines (mois/jour) détectées d'après le fichier.
- **Prix en dollars** : un fichier aux prix en $ est repéré tout seul (« Prix du fichier en : dollars ») et chaque montant est converti en euros au cours du jour de l'opération ; sans cours trouvé, le montant reste en dollars avec une note, jamais un taux inventé.
- **Relevés PDF** : dépose le PDF d'un compte d'exchange (même clôturé) ; Orbit en lit le tableau d'après l'alignement du texte, quelle que soit la plateforme, et tu vérifies les colonnes sur l'aperçu. PDF scanné (image) ou protégé : Orbit le dit au lieu de deviner.
- **Format retenu** : chaque format de fichier importé garde ton réglage des colonnes ; si une plateforme change son export, Orbit te prévient (« nouveau format ») au lieu de lire de travers.
- **Frais écrits avec leur token** (« 0,01 ATOM ») lus correctement.
- **3916-bis** : Bitget ajouté — pas de société européenne agréée, compte tenu par la plateforme mondiale : à déclarer, même clôturé dans l'année.
- **Android** : APK beaucoup plus léger (symboles de débogage retirés) et nommé d'après sa version (plus de doublons dans les releases).
- **Icône comme les autres applis** : dans la barre des tâches, le bureau et le menu Démarrer, la planète remplit maintenant toute l'icône, sans le carré noir autour ; son bord est légèrement éclairé pour rester visible sur une barre sombre, et l'anneau est plus épais aux petites tailles.
- **Téléphone** : le logo en haut de l'écran reprend sa taille, l'indicateur « Prix à jour » ne sort plus de l'écran.
- **Mode démo** (`Orbit.html?demo`) : les wallets fictifs affichent de nouveau leurs tokens et leur valeur (ils apparaissaient vides).

## V1.26.0 — Fiscalité guidée, exports calqués sur les formulaires, version Mac (17/12/2026)
- **Nouveau : version Mac** — un seul `.dmg` pour tous les Mac (Intel et Apple Silicon), macOS 11 ou plus récent. Premier lancement : clic droit → Ouvrir (voir le guide d'installation).
- **Déclarer pas à pas sur impots.gouv.fr** (Fiscalité) : les écrans dans l'ordre (rubriques à cocher, comptes à l'étranger, annexe 2086, cases 3AN/3BN et 3CN, 5KU, signature), et à chaque case la valeur à recopier en euros entiers avec un bouton « Copier ». Chaque étape se coche.
- **3916-bis pré-rempli** : pour chaque plateforme, la société qui tient le compte, son adresse et son pays (registre européen, novembre 2026) — OKX, Coinbase, Kraken, Bitpanda, Crypto.com, Bybit, KuCoin… Binance (enregistrement français retiré en juillet 2026) et SwissBorg (passé à une société française) sont marqués « à vérifier » avec l'explication, jamais inventés. Ledger et tes wallets en auto-garde ne se déclarent pas.
- **Corriger en un appui** : dans « Avant de déclarer », chaque transaction à vérifier s'affiche avec des réponses toutes prêtes (retour de mes propres fonds à 0 €, reward, cadeau/airdrop, vers un de mes wallets, don…) ; « Achat » ou « Vente » ouvre la fiche pour le prix.
- **Et si je vendais ?** : simulateur d'une vente contre des euros aujourd'hui — plus-value (méthode du portefeuille global), impôt en plus à la flat tax ou au barème. Rien n'est enregistré.
- **Exports calqués sur les formulaires** : l'annexe 2086 (CSV et PDF) a maintenant la même forme que sur impots.gouv — une ligne par case de 211 à 224, une colonne par cession, en euros entiers, puis le report en 3AN ou 3BN. Le CSV des comptes 3916-bis suit l'ordre de l'écran officiel (nature, titulaire, organisme, adresse, pays, URL, numéro, dates, usage).
- **Rapport PDF** : la page « Comment c'est calculé » détaille maintenant la méthode (art. 150 VH bis, formule, valeur du portefeuille, sources des prix, taux), à joindre en cas de contrôle.
- **Nouveau logo** : une planète sombre qui se fond dans la nuit, cerclée d'un anneau néon (cyan → violet → rose → or) dont la lumière se reflète sur elle. À côté, « Orbit » écrit comme à la plume (trait épais dans les courbes, fin dans les lignes droites), aux couleurs de l'anneau, posé sur une courbe d'orbite qui file vers l'étoile, et tracé par une étoile filante à l'ouverture de l'appli (une fois, et pas si le système demande moins d'animations). Nouvelles icônes Windows, Android, Mac et d'onglet. Logo net à tous les zooms d'écran (rendu haute définition dans l'appli, icône 256 px pour la fenêtre et la barre des tâches de Windows, au lieu d'une 16 px étirée).
- **Ouvrir une page l'affiche depuis le haut** : cliquer sur un token (ou tout autre lien) ne t'amène plus au milieu de la page suivante ; le bouton retour garde ta position.

## V1.25.5 — Bienvenue à jour, signature (17/12/2026)
- **Fenêtre de bienvenue** mise à jour (plus de « poignée » : on tire la page vers le bas tout en haut ; sauvegarde chiffrée ou en clair ; la cloche) et resserrée : elle tient sur un seul écran de téléphone.
- **Toutes les fenêtres s'ouvrent au début** : sur Android, la case « J'ai compris » en bas faisait s'ouvrir la fenêtre de bienvenue directement en bas.
- **Tokens gagnés par mois** : plus de sélecteur de token. Chaque barre = tout ce que tu as gagné ce mois-là (valeur au cours d'aujourd'hui) ; les quantités exactes de chaque token sont dans l'infobulle et le détail (avec les plus gros versements du mois).
- **Transactions : le choix du wallet se voit** — « Tous les wallets » est maintenant un vrai bouton (cadre, « Changer ▾ » en couleur).
- **Wallets : de vrais titres de groupe** — bandeau teinté avec liseré coloré, nom en majuscules, nombre et total dans une pastille, plus d'espace entre les groupes : on ne les confond plus avec un wallet.
- **« Comment ça marche » à jour** : tokens gagnés par mois et « Gagnés ce mois-ci » (avec exemple), tirer la page pour synchroniser (plus de poignée), arrêt de synchro, notifications (« Tout effacer », messages récents, une seule notification par coupure de réseau, point des prix).
- **Signature discrète** en bas de Réglages : conçu et développé par Guinch, licence PolyForm Noncommercial (usage personnel libre, usage commercial sur accord de l'auteur).

## V1.25.4 — Notifications : le strict important (17/12/2026)
- **Coupure de réseau pendant une synchro = UNE notification**, pas une par wallet : « 6 wallets n'ont pas pu être lus (connexion impossible : réseau coupé ou appli en arrière-plan)… Ça se règle à la prochaine synchro. » Fermée, elle ne revient que pour une nouvelle coupure.
- Plus d'adresse web technique dans les messages (« error sending request for url (https://…) » devient « Connexion impossible ») ; seule une vraie erreur propre à un wallet garde sa ligne.
- Panneau des notifications : plus aucun texte ne déborde à droite (« Tout effacer » et la croix étaient cachés).

## V1.25.3 — Notifications plus claires (17/12/2026)
- **« Tout effacer »** en haut du panneau des notifications : ferme toutes les notifications ET vide les messages récents d'un coup (avant, « Effacer » ne vidait que les messages récents, et chaque notification se fermait une par une).
- **Croix de fermeture plus grandes** (40 px, faciles au doigt), à droite de chaque notification, et une croix pour fermer le panneau.
- **Arrêter la synchro n'est plus un échec** : les wallets interrompus par « Arrêter » ne sont plus notés « en échec » ni signalés dans la cloche ; seuls les vrais problèmes (serveur injoignable, erreur de lecture) le sont.
- **Le panneau se détache du fond** : voile sombre derrière, fond plus clair, liseré, ombre ; les notifications sont des cartes. Les messages en bas de l'écran ont un liseré coloré (rouge pour une erreur) : plus de confusion avec une carte de la page.

## V1.25.2 — Graphique par mois facile au doigt (17/12/2026)
- **Choisir une période** : en glissant sur les barres, la zone choisie s'affiche en surbrillance avec son étiquette (« sept. 2024 → févr. 2026 · 18 mois ») ; au lâcher, le graphique zoome dessus.
- **Choisir un mois** : un appui choisit le mois (sa barre s'allume) et l'affiche sous le graphique avec son total ; les flèches ‹ › passent au mois d'avant ou d'après, « Détail › » (ou un 2e appui sur la barre) ouvre le détail. Fini les appuis à côté sur des barres fines.
- Un doigt qui tremble de quelques pixels ne lance plus de zoom par erreur.
- **Tirer pour synchroniser, plus facile** : tirage plus court (environ 1,5 cm), accepté partout en haut de page (cartes, tableaux, donut…) sauf sur ce qui se fait glisser au doigt (barres par mois, zoom de la courbe, curseurs) ; une page restée quelques fractions de pixel sous le haut ne bloque plus le geste.
- **Sauvegarde en clair dans l'application** (téléphone et PC) : à côté de « Sauvegarder » (chiffrée), le bouton « En clair (.json) » enregistre une sauvegarde non chiffrée là où tu veux (Téléchargements, Drive…), via la fenêtre « Enregistrer sous » du système.

## V1.25.1 — Tokens gagnés par mois, simple et fixe ; défilement pendant une synchro (16/12/2026)
- **« Tokens gagnés par mois »** (remplace « Rewards par mois ») : une barre par mois, en tokens (ATOM, INJ… au choix), lus sur la chaîne : les tokens versés par le staking dans le mois (claims et retraits automatiques), corrigés de ce qui reste à réclamer au début et à la fin du mois. Plus de répartition ni de bascule « Gagnés / Reçus » : un mois passé ne bouge plus. Un appui sur une barre : le total du mois, chaque token, et les plus gros versements (date, wallet) pour voir d'où vient un mois élevé.
- **« Gagnés ce mois-ci »** suit exactement la même règle (versés depuis le 1er + à réclamer maintenant − à réclamer le 1er), du 1er du mois à 00:00 jusqu'à maintenant. Plus de « ≈ » ni d'« estimé ».
- **Défilement pendant une synchro** : l'enregistrement des données (qui fige l'écran un court instant) attend la fin de ton geste.
- **Tirer pour synchroniser, façon Keplr** : plus de poignée, tire la page n'importe où quand elle est tout en haut. La page suit un peu le doigt, un petit rond sort de sous la barre du haut et son arc se dessine ; bleu = relâche pour synchroniser. Jamais par accident : un défilement vers le haut qui arrive en butée ne lance rien.
- **Accueil allégé** : le bloc « Détails et réglages » (lent à ouvrir) disparaît. « Ton résultat » → « Détail par token » ouvre le détail ; « Tu as versé » → « Détail par source » reste ; le capital d'avant le suivi se règle dans Réglages.
- **Messages** : ils disparaissent seuls (3,5 s, 6 s pour une erreur) au lieu de rester affichés ; tous restent relisibles dans la cloche 🔔, rubrique « Messages récents ».
- **Synchro plus rapide** : le repère de lecture avance désormais aussi sur les adresses sans opération récente (Osmosis, Noble…), comme pour dYdX : la synchro suivante ne lit que les nouveaux blocs.
- **Transactions (téléphone)** : « Tous les wallets » aligné à gauche (il y avait un grand vide), « 13 868 transactions » avec son espace.

## V1.25.0 — Rewards gagnés exacts, prix à jour visibles, défilement Android fluide (16/12/2026)
- **« Gagnés ce mois-ci »** (remplace « Rewards ce mois-ci ») : les tokens réellement gagnés en staking depuis le 1er du mois, **réclamés ou non**, d'après la chaîne : ce que tu as réclamé depuis le 1er + ce qui reste à réclamer maintenant − ce qui était déjà à réclamer le 1er. Avant, un claim du début de mois comptait des rewards gagnés le mois précédent (ex. un claim de 45 ATOM le 3 alors que 40 étaient déjà en attente le 1er : 5 ATOM gagnés, pas 45). Orbit note ce qui est à réclamer à chaque synchro ; le tout premier mois, faute de relevé au 1er, le chiffre est marqué « estimé » (≈).
- **Indicateur des prix** en haut, à côté de la cloche : vert « Prix à jour », ambre « Prix il y a … » (hors ligne : derniers prix connus), rouge si aucun prix. Un appui les met à jour tout de suite.
- **Tes tokens : quantités bien visibles** sur téléphone (grandes, avec le nom du token), autant que la valeur en euros.
- **Accueil** : le titre « Ton portefeuille » laisse la place aux chiffres.
- **Android : défilement fluide**, y compris sur le bloc « Tes tokens » : la page défile désormais directement par le système (plus par une zone défilante à part), plus aucun effet de survol redessiné à chaque contact, plus de flou recalculé sous la barre du haut, la lueur du menu ne tourne plus quand il est fermé, et l'écran n'est plus recalculé pendant que ton doigt fait défiler (une mise à jour de prix attend la fin du geste).
- **dYdX : synchro en quelques secondes au lieu de 5 à 6 minutes.** Une adresse dYdX n'a presque aucune transaction ordinaire sur la chaîne (tout passe par le compte de trading) : Orbit ne faisait donc jamais avancer son repère et relisait TOUTE la chaîne à chaque synchro. Le repère avance maintenant jusqu'au dernier bloc lu ; les synchros suivantes ne lisent que les nouveautés (valable pour toutes les chaînes Cosmos dans ce cas).
- **Android : « application non installée » corrigé.** Depuis quelques versions, chaque APK était signé avec une clé différente, et Android refusait donc la mise à jour. L'APK est maintenant toujours signé avec la clé d'Orbit, vérifiée à chaque build.
- **Une dernière fois seulement** : sur le téléphone, fais « Sauvegarder » dans Orbit, désinstalle l'ancienne version, installe celle-ci, puis « Restaurer ». Les mises à jour suivantes s'installeront par-dessus, sans rien perdre.

## V1.24.0 — Leases Nolus, fiscalité des rewards, Android plus fluide (15/12/2026)
- **Leases Nolus** : nouveau bloc sur l'accueil, affiché seulement si tu as (eu) un lease Nolus — invisible pour les autres. Pour chaque lease ouvert : ce que tu détiens, ce que tu dois (intérêts compris, lus sur la chaîne), ta valeur nette, ce que tu as mis et ton résultat, avec une jauge emprunt/valeur qui prévient avant la liquidation. Les leases fermés sont listés avec leur résultat réalisé. Dans ton portefeuille, le token acheté apparaît (« SOL lease ») et la dette est déduite de ta valeur ; l'apport, les remboursements et ce qui revient à la fermeture sont reliés au lease (fini les « coût manquant »).
- **Fiscalité : rewards de staking à 0 € ou en revenus**, au choix. Les deux méthodes sont calculées sur tes vrais chiffres et comparées (impôt estimé). En mode « revenus » : montant de la case 5KU, abattement de 34 %, et la valeur des rewards ajoutée à ton prix d'acquisition. Nouveau bloc « Avant de déclarer, à vérifier ». Page réorganisée : la réponse d'abord, les exports à la fin.
- **Rapport fiscal PDF et dossier** : méthode choisie, rewards par mois et par token, case 5KU, et un fichier « rewards ligne par ligne » (date, quantité, cours, valeur).
- **Rewards par mois** : vue « Gagnés » (un claim qui ramasse plusieurs semaines est réparti sur les mois où il a été gagné : plus de faux sauts d'un mois à l'autre) ou « Reçus » (la date des impôts).
- **Sauvegardes** : au plus 5 copies par endroit, plus de doublon sur Drive, place occupée affichée, ménage immédiat, et jamais de perte de la dernière copie si le disque est plein (message clair).
- **Thème personnalisé** : « Ajuster » pour déplacer, zoomer et tourner ton image de fond (souris ou doigts).
- **Android** : le haut de l'appli ne touche plus la barre de notifications (☰ et cloche), mode discret dans le menu, plus de flash bleu en touchant un token, glisser un bloc après 0,75 s et plus fluide, tirer-pour-synchroniser en douceur, défilement allégé.
- **Divers** : fenêtres en plein écran (plus coincées dans la barre latérale), ♥ rouge et texte « don » plus clair, onglet actif entouré d'une lueur qui tourne.

## V1.23.0 — Plus fluide, thème personnalisé (12/12/2026)
- **Beaucoup plus fluide sur PC**, surtout avec un long historique : fini les petits gels en changeant un réglage, en défilant ou en ouvrant Fiscalité. Orbit n'enregistre plus que ce qui a changé (avant, il recopiait toutes tes données à chaque modification), ne re-trie plus la liste des tokens à chaque calcul et garde en mémoire ce qu'il a déjà lu.
- **Thème personnalisé** (Réglages → Thème) : en plus de Sombre et Clair, choisis ta propre image de fond d'écran. Un curseur « Voile » l'assombrit pour garder les chiffres lisibles.
- **Liens utiles** : l'ajout d'un lien est maintenant un simple « + Ajouter un lien », discret, en bas de la page.
- **Répartition** : retour de l'anneau d'origine.
- **Nolus** : l'USDC et le SOL venus de Solana sont reconnus (ils s'affichaient sous un code illisible).

## V1.22.0 — Ajout de wallet simplifié, Nolus, barre de synchro et nouveau look (12/12/2026)
- **Ajouter un wallet, en un seul écran** : colle UNE adresse, Orbit cherche tout seul sur quelles chaînes elle a servi (sans bouton « détecter »). Les chaînes actives sont cochées d'office, les vides ou injoignables sont repliées ; « Tout sélectionner · Aucune » ; un nom facultatif ; puis « Ajouter ». Tient sur un écran de téléphone.
- **Nolus** ajouté (solde, staking, historique). Les positions « lease » arriveront dans une prochaine version.
- **Neutron et Stride** : plus de « injoignable » à tort — plusieurs serveurs de secours, et une chaîne sans staking n'est plus vue comme une panne.
- **Barre de progression pendant la synchro** (barre latérale, téléphone et guide), avec le pourcentage.
- **Guide plus clair** : l'étape « historique ancien » dit d'abord si tu en as besoin, sinon tu la passes ; une seule adresse suffit à l'étape 1.
- **Nouveau look, plus calme** : fond noir d'encre avec un ciel d'étoiles discret, une seule couleur d'accent, menu plus sobre (un petit point sur son orbite marque la page ouverte), chiffres plus lisibles, plus de majuscules espacées. Le logo ne change pas.
- **Répartition en système planétaire** : ton total au centre, une planète par token, taille selon sa part.
- « Dashboard » devient « Tableau de bord ». Même version sur Windows, Android et Linux.

## V1.21.14 — Déplacer les blocs sur Android (11/12/2026)
- **Corrigé — Android** : après l'appui de 1,5 s sur la barre d'un bloc, le bloc s'allumait mais glisser faisait défiler la page au lieu de le déplacer. Le bloc suit maintenant bien le doigt jusqu'à ce que tu le lâches.
- Glisser sur la barre d'un bloc sans attendre fait toujours défiler la page normalement, avec l'élan habituel : aucun bloc n'est embarqué par erreur.
- Même correction pour l'ordre des wallets (poignée ⠿).
- Chaque version publiée sur GitHub affiche désormais ses nouveautés et corrections directement dans sa note de version.

## V1.21.13 — Installeur Windows, version Linux (11/12/2026)
- Nouveau : Orbit pour Linux — AppImage (toutes distributions, sans installation) et paquet .deb (Ubuntu, Debian, Mint…).
- Windows : l'installeur retrouve de nouveau l'ancienne version et la remplace normalement (la V1.21.12 affichait « Impossible de désinstaller le programme »).

## V1.21.12 — Sécurité (11/12/2026)
- Nouvelle clé de signature Android, conservée hors du code (secret GitHub). Une seule fois : sauvegarde dans Orbit, désinstalle, installe cette version, restaure ta sauvegarde. Ensuite, les mises à jour s'installent de nouveau par-dessus.
- Dépôt remis à neuf : un seul point de départ propre, sans ancien historique.

## V1.21.11 — Mode discret complet, wallets lisibles, licence (11/12/2026)
- Mode discret : les adresses (cosmos1…, 0x…, bc1…) sont aussi masquées partout (« cosmos1•••• »), noms de wallets compris ; elles réapparaissent en quittant le mode. Copier ou saisir une adresse fonctionne comme avant.
- Wallets : titres de groupe plus grands et en gras, noms de wallets en graisse normale — la hiérarchie se lit d'un coup d'œil.
- Licence PolyForm Noncommercial 1.0.0 : mentions de copyright et de licence dans l'application et l'installeur.

## V1.21.10 — Défilement fluide sur téléphone (11/12/2026)
- Défilement : plus aucune écoute « bloquante » sur toute la page (tirer pour synchroniser, menu latéral, déplacement des blocs). Avant, Android devait attendre Orbit à chaque mouvement du doigt avant de faire défiler : lag et saccades quand l'appli était occupée.
- Barre d'onglets du bas : plus de flou recalculé à chaque image du défilement.
- Déplacer un bloc au doigt : garder le doigt 1,5 s immobile sur sa barre (une jauge se remplit, petite vibration), puis glisser. Défiler la page en passant sur la barre n'embarque plus le bloc. Même chose pour l'ordre des wallets (poignée ⠿ maintenant visible sur téléphone). À la souris : inchangé.

## V1.21.9 — Tirer pour synchroniser, plus fluide (11/12/2026)
- Le rond suit le doigt dès le premier millimètre, avec un effet élastique (plus d'arrêt sec), une mise à jour par image, et la poignée descend avec le doigt.
- Petite vibration au passage du seuil ; au lâcher, le rond se pose puis la synchro démarre juste après l'animation (avant, son démarrage la rendait saccadée).

## V1.21.8 — Android : plus de plantage au démarrage (11/12/2026)
- Android : correctif du moteur d'affichage (wry) appliqué à la construction. Quand le téléphone était occupé plus de 10 s au premier lancement, une réponse arrivée trop tard faisait fermer Orbit ; elle est maintenant ignorée.

## V1.21.7 — Plus de petits gels (11/12/2026)
- Les réglages d'affichage (ordre des blocs, vue Tous / Staking, guide…) ne relancent plus tout le calcul du portefeuille : avant, déplacer un bloc ou changer de vue recalculait tout (plusieurs secondes cumulées de gel sur téléphone).
- Déplacer un bloc : le contenu des autres blocs (graphiques…) n'est plus redessiné à la saisie et au lâcher ; ombre plus légère pendant le geste.
- Mesuré sur un téléphone lent simulé : gel cumulé par déplacement de bloc ~4 s → ~0,5 s ; changement de vue Tous / Staking ~0,8 s → ~0,1 s.

## V1.21.6 — Revenus de staking dans la vue Staking (11/12/2026)
- « Tes tokens » › Staking : nouvelle colonne « Rendement » (rendement réel par an, et ≈ par mois en tokens et en euros) ; un clic sur un token montre aussi le reçu sur 12 mois, le total depuis le début et l'effet sur ton prix de revient.
- « Détails et réglages » : le tableau « Revenus de staking par token » est retiré (tout est désormais dans la vue Staking).

## V1.21.5 — Staking sans doublon (11/12/2026)
- « Détails et réglages » : retrait du bloc « Rewards en cours » (staké, à réclamer et détail par wallet sont déjà dans « Ton staking »).
- « Revenus de staking par token » : la colonne « Staké aujourd'hui » (en double) devient « Rythme estimé » (≈ par mois, en tokens et en euros), seule info qui n'existait qu'ailleurs.

## V1.21.4 — Détails allégés (11/12/2026)
- « Détails et réglages » : retrait du bloc « Options du relevé Binance » (il répétait la ligne Binance de « Euros versés depuis ta banque »). L'ancienne remise à zéro n'est plus proposée ; si elle avait été faite, « Annuler la remise à zéro » reste disponible.

## V1.21.3 — Mise à jour expliquée (11/12/2026)
- Fenêtre de bienvenue : comment installer une nouvelle version (par-dessus l'ancienne, données conservées ; sur Android, ne pas désinstaller avant, ça efface tout ; sauvegarde juste avant par précaution).

## V1.21.2 — Détails repliables, montants à l'écran (11/12/2026)
- « Détails et réglages » : un repère « Ouvrir ▾ / Réduire ▴ » dans le titre montre qu'on peut le refermer, et un bouton « Réduire » en bas évite de remonter tout en haut.
- Téléphone : dans « Euros versés depuis ta banque » (et les autres listes de montants du résultat), les montants ne sortent plus de l'écran ; c'est le nom du relevé qui passe à la ligne.

## V1.21.1 — Wallets sans nom (11/12/2026)
- Un wallet dont on a effacé le nom s'affiche partout avec son réseau et son adresse abrégée (« Cosmos Hub · cosmos1…abcd ») au lieu d'une ligne vide : « Où sont tes … », détail par wallet, listes. Le nom enregistré reste vide tant que tu n'en mets pas.

## V1.21.0 — Vue Staking complète, masquage groupé, blocs déplaçables en direct (11/12/2026)
- « Tes tokens » › Staking : le tableau « Ton staking » est intégré (staké, disponible, rewards reçus, à réclamer, part stakée, détail par wallet) ; plus de bloc « Ton staking » en double en bas de l'accueil dans cette vue.
- Vue Staking : les règles d'« Affichage » s'appliquent enfin (tokens sans prix, petits montants, positions soldées, tokens masqués, tokens « toujours affichés »).
- Masquer plusieurs tokens d'un coup : « Affichage › Masquer plusieurs tokens… » ou clic droit / appui long sur un token › « Sélectionner plusieurs… » ; cases à cocher, puis « Masquer ». Rien de visible tant qu'on ne le demande pas.
- Déplacer les blocs de l'accueil : le bloc suit la souris ou le doigt en temps réel, les autres s'écartent en douceur, la page défile seule près du bord (sous la barre du haut sur téléphone). Fini les à-coups.
- Nouvelle poignée : une petite barre intégrée en haut de chaque bloc (comme les panneaux Android), qui se déplace avec lui ; sur téléphone, déplacement immédiat sans appui long, sans jamais recouvrir un bouton.
- Correctif : un déplacement pouvait être annulé juste après le lâcher.

## V1.20.4 — Bloc-notes (11/12/2026)
- Bloc-notes : fond enfin opaque (deux couleurs du thème manquaient : on voyait la page au travers, sur téléphone comme sur PC) ; plein écran sur téléphone ; le bouton retour le ferme.
- PC : plus de bouton flottant en bas à droite (il pouvait cacher des informations) ; « Bloc-notes » dans la barre latérale, à côté de « Mode discret » (Alt+N toujours).
- Téléphone : ouvrir le bloc-notes depuis le menu le refermait aussitôt ; corrigé.

## V1.20.3 — Synchro par poignée, montants lisibles (11/12/2026)
- Téléphone : la synchro ne part plus en défilant. Il faut attraper la petite poignée « Tire pour synchroniser » en haut de la page et la tirer vers le bas (page tout en haut). La détection du haut de page regardait le mauvais élément (c'est le corps de la page qui défile sur téléphone).
- Téléphone : dans les listes « libellé : montant » (ex. euros versés par fichier importé), un long nom de fichier écrasait le montant, affiché un caractère par ligne. Le libellé passe à la ligne, le montant reste entier.
- Anglais : « Autres (n) » de la répartition traduit.

## V1.20.2 — Fenêtres au premier plan (10/12/2026)
- Sur téléphone, le pied du guide (« Étape suivante ») et la barre du haut passaient par-dessus les fenêtres : leurs boutons du bas (« C'est parti »…) ne répondaient pas. Les fenêtres sont maintenant au premier plan, les messages au-dessus d'elles.

## V1.20.1 — Corrections avant diffusion (10/12/2026)
- Anglais : 27 phrases restaient en français (dont deux de la fenêtre de bienvenue) ; toute l'interface est maintenant traduite.
- Fenêtre de bienvenue ouverte un instant après le démarrage (jamais pendant : plantage possible sur Android).
- Essai Android automatique : ferme la fenêtre de bienvenue avant de tester la restauration.

## V1.20.0 — Aave, gestes sur téléphone, sauvegarde à la fermeture, synchro plus rapide (10/12/2026)
- **Aave** : dépôts (aEthUSDC, aArbWETH…) comptés au prix du token d'origine ; leur croissance = intérêts (revenu, coût 0), plus jamais « origine à justifier » ; emprunts déduits de la valeur (affichés sous « Valeur aujourd'hui ») ; tokens empruntés hors « argent versé ».
- **Téléphone** : glisser vers la droite (n'importe où) ouvre le menu, qui suit le doigt ; tirer la page vers le bas lance la synchro ; tirer une fenêtre vers le bas la ferme ; le bouton retour ferme le menu.
- **Fenêtres** : croix × de fermeture partout ; bouton « Fermer » sur la fenêtre de soutien.
- **Bienvenue** : fenêtre des consignes essentielles à l'ouverture, jusqu'à « J'ai compris, ne plus afficher ».
- **Sauvegarde** : plus aucune sauvegarde automatique ; à la fermeture d'Orbit (PC) : « Voulez-vous sauvegarder avant de quitter ? » Oui / Non. Nombre de copies gardé dans les données.
- **Synchro** : plus jamais automatique (réglage retiré) ; la relecture de l'historique ancien est proposée par une notification ; une synchro lancée autrement que par toi dit d'où elle vient.
- **dYdX** : service de comptes de trading géobloqué ou en panne → la synchro n'était jamais validée et retéléchargeait TOUT l'historique à chaque fois (lent). Corrigé ; USDC du compte lus sur la chaîne en secours ; rythme des blocs dYdX pris en compte. Diagnostic dYdX chronométré (bouton « Copier le diagnostic » du wallet).
- **Chaînes fermées** (Stargaze, Evmos, Umee) : plus proposées ni synchronisées ; notification claire « Chaîne arrêtée » avec les wallets retirés (historique conservé).
- **Erreurs de synchro** : un seul message résumé, au lieu d'une alerte par wallet.
- **Courbe Évolution** : prix anciens récupérés bien plus vite (fournisseurs sans limite d'abord, plusieurs tokens à la fois, prix introuvables pas redemandés pendant 6 h), courbe complétée au fur et à mesure ; rond d'attente retiré.
- **Tes tokens : filtre « Tous / Staking »** : seulement les cryptos stakées ou qui ont rapporté, avec la quantité stakée, les rewards reçus (quantité, valeur le jour de la réception) et ce qui reste à réclamer.
- **Vitesse** : ouverture sur téléphone ≈ 2,5 × plus rapide (mesure processeur ralenti), pages égales ou plus rapides.
- **Performance** : blocs « Reçus gratuitement » et 4 cases « Revenus de staking » retirés (infos au survol du graphique).
- Tokens EVM au symbole long (> 16 caractères) : plus de doublon entre historique et solde.
- Guide de démarrage et « Comment c'est calculé ? » relus et corrigés.

## V1.19.0 — Orbit en anglais, ♥ plus visible, retour qui ferme les fenêtres (10/12/2026)
- Orbit existe en anglais (US) : la langue suit le réglage du téléphone ou du PC (« Automatique », par défaut), ou se choisit dans Réglages → Langue (Automatique / Français / English). En anglais, nombres et dates au format américain.
- Messages de synchro, d'erreur réseau et de lecture des NFT traduits eux aussi.
- Le ♥ de soutien bat doucement pour se voir (animation coupée si le système demande moins d'animations) ; plus grand dans le menu du téléphone.
- Toute fenêtre ouverte (soutien, modification, détail…) se ferme avec le bouton retour du téléphone ou de la souris.
- La fiscalité reste française (formulaires 2086, 3916-bis) : seuls les textes sont traduits.

## V1.18.2 — Sauvegarde vers Google Drive : plus de fausse alerte « 0 octet » (10/12/2026)
- Téléphone : Google Drive annonce une taille de 0 octet tant qu'il n'a pas fini d'envoyer le fichier, et Orbit concluait à tort « arrivé incomplet ». Le fichier écrit est maintenant relu pour vérifier son contenu réel ; l'alerte ne s'affiche plus que si le fichier est vraiment incomplet.

## V1.18.1 — Soutien facultatif, tips, ATOM + hATOM ensemble (10/12/2026)
- Soutenir Orbit (facultatif) : un petit ♥ discret à côté de la version (bas du menu). Il ouvre les adresses de tips (ATOM ou hATOM sur Cosmos Hub, ETH ou stETH sur Ethereum) avec « Copier » et un QR code généré dans l'app, et le contact pour le support (Telegram). Aucune fenêtre ni rappel : Orbit reste gratuit.
- Page de l'ATOM : bloc « ATOM + hATOM ensemble » — ton exposition totale (hATOM converti au taux du moment), coût, valeur et gain additionnés. Un échange ATOM ↔ hATOM ne fait que déplacer le coût d'une ligne à l'autre.
- Confidentialité du dépôt : exemples inventés partout ; tests sur les vraies données gardés sur la machine.

## V1.18.0 — Une seule page d'accueil, plus rapide (09/12/2026)
- Dashboard, Portfolio et Performance ne font plus qu'UNE page : chiffres clés, évolution, tes tokens, ton staking, rewards par mois, répartition, détails et réglages. Les blocs sont les mêmes qu'avant.
- Ordre des blocs à ta main : appui long puis glisser sur téléphone, poignée ⠿ à la souris sur PC. L'ordre est retenu.
- Rewards par mois : seulement le graphique ; un appui (ou un clic) sur une barre ouvre le détail du mois (valeur, tokens reçus, total de l'année). Glisser sur les barres choisit toujours la période.
- Menu simplifié : Portfolio et Performance retirés ; les anciens liens et les notifications mènent au bon bloc de l'accueil (« Tes tokens », « Rewards par mois », « Détails et réglages »).
- En déplaçant un bloc, la page défile toute seule quand le doigt (ou la souris) arrive en haut ou en bas de l'écran.
- Plus rapide à l'ouverture : les blocs s'affichent sans attendre les chiffres des autres, une seule demande de prix est partagée par tous les blocs (avant, la limite de requêtes de CoinGecko pouvait faire attendre chaque bloc 5 s), et « Détails et réglages » ne se calcule qu'une fois ouvert.
- Menu d'un token (clic droit / appui long) : il ne se referme plus tout seul quand un bloc finit de charger.
- Répartition sur PC : anneau et liste côte à côte, comme avant.
- Enregistrement des données : les écritures se font dans l'ordre (un ancien état ne peut plus recouvrir un plus récent).

## V1.17.7 — Sauvegarde du téléphone vers Google Drive fiable (09/12/2026)
- Corrigé : des sauvegardes faites depuis le téléphone arrivaient VIDES (0 Ko) sur Google Drive. La sauvegarde est maintenant écrite d'abord dans le téléphone (fichier local), puis copiée par Android lui-même vers l'emplacement choisi ; la taille finale est contrôlée, et un fichier incomplet est signalé tout de suite.
- Restauration : un fichier vide (0 octet) est signalé clairement (« envoi Google Drive sans doute pas terminé ») au lieu de « pas une sauvegarde lisible ».

## V1.17.6 — Lisibilité sur téléphone, wallets déplacés au doigt (09/12/2026)
- Wallets : une ligne claire par wallet (nom ; réseau et dernière synchro en dessous ; valeur à droite ; ↻). « Modifier » et « Supprimer » sont dans le détail (appui sur la ligne). Les flèches ↑ ↓ disparaissent : appui long sur un wallet puis glisser pour le déplacer (poignée ⠿ à la souris sur PC).
- Portfolio sur téléphone : chaque token tient en une fiche courte — nom et VALEUR sur la première ligne, quantité et gain / perte en dessous, prix en bas.
- Toutes les fiches du téléphone : intitulés plus discrets (petites capitales), chiffres plus nets, lignes plus serrées.

## V1.17.5 — Synchro à la demande, sauvegarde visible, choix du wallet, NFT gardés (09/12/2026)
- Transactions : la grille de cartes des wallets (tout l'écran du téléphone) est remplacée par un seul sélecteur dans le titre du panneau, « Mon Hub ▾ » : liste groupée par réseau, nombre de transactions, recherche.
- Graphiques en barres (revenus par mois) : la période se choisit aussi au doigt, en glissant sur les barres (un glissement vertical fait toujours défiler la page).
- Collection (NFT) : les NFT déjà connus s'affichent tout de suite et restent affichés pendant la relecture ; un réseau n'est remplacé qu'une fois relu en entier, et un réseau qui ne répond pas garde ses NFT. Avant, la relecture repartait de zéro et enregistrait ce résultat partiel (un seul NFT restait).
- La synchronisation ne se lance plus d'elle-même : seulement quand tu appuies sur « Synchroniser » (ou sur un wallet). Avant, elle partait à chaque ouverture d'Orbit si la dernière datait de plus d'une heure — y compris quand le téléphone avait fermé l'appli en arrière-plan, d'où des synchros « au hasard ». Réglages → Synchronisation : « À l'ouverture d'Orbit » ou périodique, si tu le veux un jour.
- Pendant une sauvegarde, une fenêtre montre l'étape en cours (préparation, chiffrement, enregistrement) et une barre de progression en Mo sur téléphone. Avant, rien ne bougeait pendant de longues secondes (48 Mo à chiffrer puis à écrire sur Google Drive).
- « Dernière sauvegarde » se met à jour dès la fin.

## V1.17.4 — Swaps Skip reliés exactement (09/12/2026)
- Corrigé : deux swaps Skip proches (un petit swap ATOM → hATOM suivi d'un gros) pouvaient être croisés : un envoi était relié à « la première arrivée dans les 2 heures », parfois celle du swap suivant (le petit envoi relié à la grosse arrivée).
- Chaque envoi est maintenant relié à SON arrivée par le numéro de son paquet IBC : la transaction qui accuse réception du paquet livre le token acheté. Lien certain, sans vérification à faire.
- Les swaps déjà enregistrés sont corrigés tout seuls après la synchro : Orbit retrouve sur la chaîne la transaction d'accusé de réception de chaque envoi (une seule fois par envoi).
- L'appariement « à l'heure près » ne sert plus qu'en dernier recours, et ne peut plus prendre l'arrivée d'un autre envoi.

## V1.17.3 — Écran qui glissait sur le côté (09/12/2026)
- Corrigé : sur téléphone, après une restauration depuis Google Drive, la page glissait sur le côté et les messages étaient coupés. Le « nom » renvoyé par Drive est un long identifiant sans espace qui élargissait la page ; il passe maintenant à la ligne, et la page ne peut plus déborder sur le côté.
- Le bandeau affiche « sauvegarde Google Drive » au lieu de cet identifiant illisible.

## V1.17.2 — Restauration depuis Google Drive (09/12/2026)
- Corrigé : sur téléphone, après avoir choisi une sauvegarde sur Google Drive, rien ne s'affichait. Le téléphone télécharge d'abord le fichier (48 Mo : parfois une minute) et Orbit le lisait sans rien montrer. La fenêtre s'ouvre maintenant dès le choix du fichier, avec la progression de la lecture en Mo.
- Lecture par morceaux de 2 Mo (plus rapide). Une sauvegarde vide (0 octet) est signalée clairement.

## V1.17.1 — Restauration fiable sur téléphone, plus claire partout (09/12/2026)
- Corrigé : sur téléphone, « Restaurer » ouvrait le sélecteur, on choisissait le fichier… et rien ne se passait. L'application Android utilise maintenant le sélecteur natif du téléphone (le même que « Sauvegarder », qui fonctionne) et lit la sauvegarde par morceaux.
- Dès le fichier choisi, une fenêtre « Lecture… / Restauration en cours… » s'affiche par-dessus tout, jusqu'au redémarrage d'Orbit.
- Sauvegarde chiffrée : le mot de passe est demandé dans une fenêtre à part, avec un seul bouton « Restaurer ma sauvegarde ». Avant, le champ s'ouvrait à côté d'« Étape suivante » du guide et on validait souvent le mauvais bouton.
- Vérification automatique : chaque build Android restaure une sauvegarde de test sur un vrai Android (émulateur), en passant par le sélecteur du téléphone.

## V1.17.0 — Réseau Arc (Circle) (09/12/2026)
- Nouveau réseau **Arc** (Circle, USDC comme jeton natif) : soldes USDC, EURC, USYC, cirBTC et WETH, et historique des envois et réceptions.
- Arc n'a pas d'explorateur lisible automatiquement (protection anti-robot) : l'historique est reconstruit à partir des journaux du nœud public, par tranches de 10 000 blocs. Les nouveaux blocs d'abord, puis le passé, du plus récent au plus ancien, jusqu'à l'ouverture du réseau (16/09/2026). Le nœud limitant le débit (≈ 1 requête par seconde), la lecture du passé continue en arrière-plan après la synchro (une heure au plus) et reprend où elle s'était arrêtée.
- Chaque mouvement d'USDC est journalisé deux fois sur Arc (jeton natif et interface ERC-20) : il n'est compté qu'une fois. Une transaction payée par un relais (compte intelligent) n'a pas de frais pour toi.

## V1.16.3 — Sauvegarde téléphone, Base, « wallet à moi », synchro Ethereum (08/12/2026)
- Corrigé : « Sauvegarder » sur téléphone échouait (« Unsupported mode: rw ») — le fichier est ouvert en écriture seule, mode accepté par Google Drive.
- Base et Arbitrum : une adresse 0x… suivie sur Ethereum et active sur Base (ou Arbitrum) y est ajoutée d'elle-même (« Ethereum 1 · Base ») lors d'une synchro complète, une fois par jour au plus. Avant, un envoi depuis Base n'apparaissait nulle part.
- Modifier une transaction : « Envoyé vers ★ Un wallet à moi, non suivi dans Orbit » (envoi, retrait, transfert) → transfert entre tes wallets, ni vente ni gain ; les tokens sortent du suivi à leur prix d'achat (wallet « Mes wallets non suivis », créé au premier usage).
- Synchro Ethereum beaucoup plus rapide : les tokens de spam reçus après ta dernière vraie transaction étaient relus à chaque synchro (jusqu'à 40 pages par liste) ; le curseur avance maintenant au dernier bloc vu.

## V1.16.2 — Synchro en arrière-plan (suite) ; relecture complète à part (08/12/2026)
- Android : la synchro s'arrêtait encore dès qu'Orbit était caché (elle reprenait à la réouverture) : Android gelait la page « plus visible ». Pendant une synchro, la page d'Orbit est maintenant gardée active ET considérée comme visible ; elle redevient normale à la fin.
- Relecture complète depuis l'archive (écart non expliqué) : faite APRÈS la synchro normale, à part (avec sa propre progression, arrêtable). Avant, elle se faisait au milieu de la synchro : un wallet pouvait retenir tout le reste pendant de longues minutes.

## V1.16.1 — Synchro en arrière-plan : vraiment continue, avec barre de progression (08/12/2026)
- Corrigé : la notification restait affichée mais la synchro se mettait en pause dès qu'Orbit passait en arrière-plan (Android mettait la page d'Orbit en pause). Pendant une synchro, la page reste maintenant active et prioritaire ; elle redevient normale à la fin.
- Notification : barre de progression (wallets terminés / total ; barre animée pendant le calcul final) et étape en cours (« 3/19 · dYdX — trading… »), mise à jour toutes les 2 s au plus, dernière étape toujours affichée.

## V1.16 — Synchro qui continue en arrière-plan sur Android (08/12/2026)
- Pendant une synchro, une notification discrète « Orbit synchronise · 3/17 wallets · dYdX » garde Orbit actif : tu peux passer sur une autre appli ou éteindre l'écran, la synchro continue. La notification disparaît à la fin (ou à l'arrêt). Touchée, elle rouvre Orbit.
- À la première synchro, Android demande d'autoriser les notifications d'Orbit : sans elles la synchro continue quand même, la notification est juste cachée.
- Technique : plugin local `src-tauri/plugins/keepalive` (service de premier plan « synchronisation de données » + verrou de veille limité à 30 min), sans effet sur PC.

## V1.15.2 — Dernières transactions toujours lues (08/12/2026)
- Garde-fou : un wallet dont la synchro ne finit pas (serveur qui ne répond plus, appli mise en veille sur le téléphone) est arrêté au bout de 6 min et reprend au même point la fois suivante. Avant, il pouvait bloquer toute la synchro : les synchros suivantes ne lisaient plus rien de nouveau.
- hATOM reconnu comme un vrai token : reçu en retour d'un échange Skip (transaction signée par le relayeur), il n'est plus jamais pris pour du spam ni ignoré.

## V1.15.1 — hATOM traité comme un staking liquide, plus comme un vault (08/12/2026)
- Page de hATOM : plus de panneau « Dans le vault » (déposé, parts, nom du vault, « alimenté par mes rewards », déclarer mes dépôts). À la place, « Staking liquide » : taux actuel (1 hATOM = x ATOM) et rendement annuel observé, ce que valent tes hATOM en ATOM (et en €), gain depuis ton échange ATOM → hATOM.
- L'ATOM n'est jamais renommé d'après hATOM ; page Méthode : hATOM expliqué à part des vaults.

## V1.15 — Synchro : arrêt, wallet par wallet, barre sur téléphone, plus rapide (08/12/2026)
- « ■ Arrêter la synchro » (barre latérale, menu du téléphone, page Wallets) : la synchro s'arrête tout de suite. Rien n'est perdu : un wallet interrompu n'enregistre rien et reprend au même point la fois suivante.
- Arrêter UN wallet bloqué (bouton ■ sur sa ligne pendant sa synchro) : les autres continuent.
- ↻ sur un wallet PENDANT la synchro globale : il passe en tête de file (ou y est rajouté s'il est déjà fini).
- Téléphone : barre de synchro sous l'en-tête sur toutes les pages (n/total, wallet en cours et son étape, « Arrêter »).
- Plus rapide : la vérification des chaînes arrêtées (jusqu'à 24 s par chaîne, une par une, AVANT le premier wallet) se fait maintenant en arrière-plan, en parallèle, une fois par jour. La barre de progression apparaît immédiatement.
- dYdX : résultat de trading lu seulement depuis le dernier jour enregistré (1 page au lieu de jusqu'à 20 de 1 000 points), et chaque requête est limitée à 20 s (une réponse qui ne venait pas bloquait dYdX longtemps).

## V1.14 — Plus aucun reward estimé sur le Cosmos Hub, export CSV par wallet (07/12/2026)
- Cosmos Hub (et Osmosis) : plus aucun reward « estimé ». Les rewards comptés sont uniquement ceux lus transaction par transaction. Un surplus d'ATOM on-chain que l'historique n'explique pas devient un « écart non expliqué » (coût manquant, exclu du PRU) et déclenche une relecture complète de l'historique depuis le serveur d'archive à la synchro suivante (une fois par semaine au plus), pour retrouver les vraies transactions.
- Transactions : bouton « CSV » sur chaque wallet → export des transactions de CE wallet seulement (adresse par adresse), avec symboles et noms de wallets lisibles. « Tous les wallets » exporte tout.

## V1.13.4 — Rewards estimés montrés à part (07/12/2026)
- Portfolio : « X reçus en staking · dont Y estimés ». Les rewards estimés (tokens en plus de ton historique sur une adresse qui stake, faute d'historique chez les nœuds publics) sont maintenant distingués des rewards lus transaction par transaction ; le détail est au survol.

## V1.13.3 — Transactions plus lisibles, liste des tokens dans l'écran, sauvegarde téléphone (07/12/2026)
- Transactions sur téléphone : fiches compactes en 3 lignes (type et date / montant et valeur / wallet et hash, frais en petit dessous), au lieu de grosses cases étiquetées.
- Types de transaction plus visibles (PC et téléphone) : pastilles plus grandes, couleurs plus franches ; Délégation et Undelegation ont aussi leur couleur.
- « Modifier la transaction » sur téléphone : la liste des tokens s'ouvre en haut de l'écran, entièrement visible (elle sortait de l'écran à gauche). Sur PC, elle s'ouvre du côté où il y a la place.
- Sauvegarde sur téléphone : plus de notification vide. Une erreur d'écriture est maintenant expliquée (avec le pourcentage écrit), un morceau refusé une fois est réessayé, et un fournisseur qui ne renvoie pas le nombre d'octets écrits (Google Drive) n'est plus pris pour une erreur — la date de dernière sauvegarde se met alors à jour.

## V1.13.2 — Logo de hATOM (04/12/2026)
- hATOM affiche son propre logo officiel (celui du registre des chaînes Cosmos) au lieu du logo de Hydro. Les parts de vaults Hydro gardent le logo de Hydro.

## V1.13.1 — hATOM dans « Rewards ce mois-ci » (04/12/2026)
- hATOM ne verse aucun token : c'est sa valeur en ATOM qui grandit. Le tableau de bord affiche maintenant ce gain du mois, en ATOM (ex. « hATOM +0,01 ATOM »), calculé à partir des hATOM détenus et de la hausse du taux de change du contrat de Hydro, depuis ton échange ATOM → hATOM.
- Le taux est relevé à chaque lecture du contrat (une fois par heure au plus) pour suivre cette hausse dans le temps.

## V1.13 — hATOM dans le portfolio, tokens toujours affichés, logo Hydro (04/12/2026)
- hATOM (staking liquide de Hydro) a maintenant un prix : le taux de change lu sur le contrat de Hydro (1 hATOM ≈ 1,002 ATOM) × le cours de l'ATOM. Il apparaît dans le portfolio avec « Staking liquide · 1 hATOM = … ATOM ».
- Clic droit sur un token du portfolio (appui long sur téléphone) : « Toujours afficher (même sans prix) » — exception aux règles « sans prix » et « petits montants », marquée 📌. Aussi : « Masquer ce token (spam) ».
- Logo officiel de Hydro pour les parts de vaults Hydro et pour hATOM, avec le token sous-jacent (ATOM, USDC) en médaillon.
- Plus de tokens avec un prix : ceux échangés sur Osmosis sans fiche CoinGecko (PHOTON, SPICE, allETH…) prennent le cours d'Osmosis ; STARS migré sur le Cosmos Hub prend le cours de STARS ; WHALE celui de CoinGecko.
- Corrigé : allETH (Osmosis) lu avec 6 décimales au lieu de 18 (27 milliards affichés au lieu de 0,027) ; corrigé automatiquement au démarrage.

## V1.12.3 — Liens utiles : planètes toujours lisibles en tournant (03/12/2026)
- Aucune planète ni aucun nom ne sort de l'écran ni n'en chevauche un autre, à tout moment de la rotation. Vérifié sur un tour complet, sur des écrans de 320 à 1 600 px de large, avec 4 à 12 liens.
- Sur téléphone : planètes un peu plus petites sur les écrans étroits ; la scène s'allonge quand il y a beaucoup de liens (la page défile).
- Sur PC : les planètes rapetissent un peu à partir de 9 liens au lieu de 13.

## V1.12.2 — Plus de blocage sur « Calcul du portefeuille… », planètes en orbite sur téléphone (03/12/2026)
- Corrigé : avec une connexion absente ou mauvaise, le tableau de bord restait bloqué sur « Calcul du portefeuille… » plusieurs minutes (sur téléphone simulé sans réseau : plus de 2 min 30 → 12 s). Les prix déjà connus s'affichent tout de suite, même anciens, et sont actualisés en arrière-plan. Pour un token sans aucun prix, l'attente est limitée à 5 s.
- Un fournisseur de prix injoignable n'est plus réinterrogé pendant 2 min : avant, chaque page attendait 20 s par fournisseur et par token.
- Liens utiles sur téléphone : les planètes tournent en orbite comme sur PC (ellipse verticale adaptée à l'écran). Touche une planète pour ouvrir le site ; « Modifier » pour les déplacer.
- Retrait des planètes animées du fond d'écran.

## V1.12.1 — Messages d'erreur de synchro lisibles sur téléphone (03/12/2026)
- Un échec de synchro ne crée plus un message par wallet (à fermer un par un, avec l'adresse technique complète qui débordait de l'écran) : un seul message résumé, qui disparaît seul après 9 s. Si tous les échecs sont des serveurs injoignables, il le dit (« connexion internet ? »).
- Les messages restent dans la largeur de l'écran et les textes longs passent à la ligne.

## V1.12.0 — Plus fluide, planètes en mouvement (03/12/2026)
- Plus rapide, surtout sur téléphone (mesuré sur un téléphone simulé, processeur ralenti ×5, avec une vraie sauvegarde de 16 000 transactions) : ouverture 12,6 s → 7,6 s ; retour au tableau de bord 16 à 22 s → moins d'une seconde.
  - Dates : formateurs créés une fois et heure de Paris calculée par décalage mémorisé (ils coûtaient plusieurs secondes à chaque calcul).
  - Noms des tokens et des vaults mémorisés ; symboles mémorisés jusqu'à la prochaine modification.
  - Enregistrement des données regroupé pendant les synchros et recalculs (chaque enregistrement recopie toutes les données) : 3 s après la dernière écriture, au moins toutes les 30 s, et dès qu'Orbit passe en arrière-plan.
  - En revenant sur une page, elle s'affiche aussitôt avec ce qu'elle montrait, puis se met à jour (plus de « Chargement… » à chaque navigation).
- Fond : trois planètes en mouvement très lent (orbites), sur PC et téléphone ; désactivées si le système demande de réduire les animations.
- Guide de démarrage sur téléphone : la barre « Précédent / Étape suivante » tient dans l'écran.

## V1.11.8 — Reste d'un échange reconnu dans tous les cas (02/12/2026)
- Le petit reste rendu avec un échange (quelques centièmes d'USDC arrivés avec le stETH) n'était marqué que dans un cas de rapprochement sur plusieurs. Il l'est maintenant quelle que soit la façon dont l'échange a été reconnu (trajet Skip/Squid, quantité livrée, valeur équivalente, échange Keplr) : « reste de l'échange », sans la question « depuis mon compte d'exchange ? ».

## V1.11.7 — Échange dont l'arrivée contient un petit reste (02/12/2026)
- Échange ATOM → stETH (Skip) arrivé avec un petit reste d'USDC dans la même transaction : Orbit pouvait prendre le reste pour l'arrivée. L'arrivée est maintenant le token que Skip dit livré (contrat et quantité exacte) ; le reste est marqué « reste de l'échange » (plus de question « depuis mon compte d'exchange ? »).

## V1.11.6 — Synchro de nouveau disponible tout de suite (02/12/2026)
- « Synchroniser » semblait sans effet : la synchro précédente restait « en cours » tant que le suivi des échanges entre chaînes (LI.FI, Mayan, deBridge, Across) interrogeait ces services, un envoi après l'autre. Ce suivi tourne maintenant en arrière-plan, après la synchro, les services interrogés en même temps (10 s au plus chacun, 15 envois par passage).

## V1.11.5 — Mode discret sans rechargement (02/12/2026)
- Réglages → Mode discret : l'application ne se recharge plus (sur Android, le rechargement pouvait laisser « Calcul du portefeuille… » tourner sans fin) ; les montants se masquent ou réapparaissent aussitôt.

## V1.11.4 — Sauvegarde automatique réglable (02/12/2026)
- Réglages → Sauvegarde automatique (PC) : **Fréquence** au choix — après chaque synchro et modification (comme avant), toutes les heures, une fois par jour, une fois par semaine, ou jamais (seulement au clic sur « Sauvegarder ») — et **copies gardées** (3, 5, 10, 20 ou 50 sur Drive, le double en clair sur le PC). La date de la dernière sauvegarde est affichée.
- Téléphone : il est indiqué que la sauvegarde y est manuelle (Android ne laisse pas une application écrire seule sur Drive).

## V1.11.3 — Un seul mot de passe de sauvegarde (02/12/2026)
- Mot de passe des sauvegardes : il se valide (bouton « Valider » / « Remplacer » ou Entrée) et son état est toujours affiché : « ✓ Mot de passe enregistré — utilisé pour toutes les sauvegardes », « pas encore enregistré », ou le nombre de caractères manquants ; un message confirme l'enregistrement. Il sert aux sauvegardes automatiques comme manuelles.
- Après la restauration d'une sauvegarde chiffrée, son mot de passe devient celui des sauvegardes de l'appareil (PC ou téléphone) : plus de mot de passe redemandé ; tu le changes seulement si tu le souhaites (Réglages → Sauvegarde).
- Téléphone : Google Drive n'apparaissait pas dans la fenêtre d'enregistrement (le type du fichier « .orbit », inconnu du téléphone, laissait au sélecteur une liste de types vide qui masquait Drive et le menu ☰). Le type est maintenant donné directement : ☰ → Drive → dossier Orbit → Enregistrer.

## V1.11.2 — Restauration chiffrée plus tolérante (02/12/2026)
- Restaurer une sauvegarde chiffrée : Orbit essaie aussi le mot de passe sans espace final et avec la première lettre en majuscule ou minuscule (erreurs de saisie fréquentes au clavier du téléphone), puis le mot de passe de sauvegarde enregistré sur l'appareil.
- Champs de mot de passe : plus de majuscule automatique ni de correction du clavier ; sur téléphone, mot de passe affiché en clair pendant la saisie (👁 pour le masquer), y compris pour restaurer.
- Saisie du mot de passe de sauvegarde : le panneau se refermait tout seul en pleine frappe (dès le 8e caractère) ; il reste ouvert.
- Un même message d'erreur ne s'empile plus plusieurs fois.
- Sauvegarde (PC et téléphone) : 👁 affiche le mot de passe enregistré sur l'appareil, pour vérifier que c'est le même des deux côtés.

## V1.11.1 — Sauvegarde Drive en un bouton sur téléphone ; stETH/ETH toujours visible (02/12/2026)
- Téléphone : un seul bouton « Sauvegarder ». Mot de passe choisi une fois (enregistré, le même que sur le PC) ; la sauvegarde est chiffrée et s'enregistre où tu le choisis dans le sélecteur (Google Drive). Écriture compatible avec Google Drive (mode accepté par tous les fournisseurs). « Envoyer vers mon PC » supprimé (fait double emploi).
- Bloc « stETH comparé à l'ETH » : il ne disparaît plus quand l'historique des cours est incomplet sur l'appareil (cours le plus proche jusqu'à un mois d'écart ; chiffres affichés même sans courbe) ; récupération des cours limitée à 8 s.

## V1.11.0 — Rewards stETH datés (02/12/2026)
- stETH : les rewards Lido sont maintenant datés, mois par mois, calculés d'après les rebases quotidiens lus sur la blockchain (depuis mai 2023) et ton solde de stETH à chaque rebase. Le stETH apparaît dans Performance (reçu sur 12 mois, rendement, barres mensuelles) et dans la Fiscalité ; avant, un seul rendement estimé sans date.
- Page stETH : le bloc « stETH comparé à l'ETH » est remonté juste sous le résumé ; sur téléphone, ses chiffres s'affichent en 2 × 2.

## V1.10.0 — Solana (02/12/2026)
- Wallets Solana (Phantom, Solflare…) : SOL disponibles, stakés et en déstaking (avec date de retour), tous les tokens (USDC, JUP, JitoSOL, memecoins…), historique complet lu sur les nœuds publics gratuits, du plus ancien au plus récent, avec reprise d'une synchro à l'autre.
- Échanges sur Solana (Jupiter, Raydium, Pump.fun…) reconnus comme des échanges ; stake et déstake ne sont pas des envois ; tokens de spam et poussière d'empoisonnement d'adresse ignorés.
- Rewards de staking Solana DATÉS, époque par époque (pas estimés) ; projection avec rewards réinvestis.
- Échanges vers ou depuis Solana suivis jusqu'au bout (ATOM → SOL par Skip ; SOL ↔ ETH par LI.FI, Mayan, deBridge, Across).
- Prix des tokens Solana absents de CoinGecko : DefiLlama, par l'adresse du token. Liens Solscan.

## V1.9.0 — stETH comparé à l'ETH (02/12/2026)
- Page stETH : nouveau bloc « stETH comparé à l'ETH ». Tes stETH, ce que tu aurais en restant en ETH (ta quantité moins les rewards reçus par rebase), ce que le staking t'a rapporté en stETH, en euros et en %, et ce que vaut 1 stETH en ETH (décote ou prime). Courbe mois par mois de ce gain.
- Projection du stETH : elle disait « pas de staking ». Tout le solde rapporte désormais, rewards capitalisés chaque jour, au rendement publié par Lido.

## V1.8.10 — Sauvegarde du téléphone enfin complète (02/12/2026)
- « Sauvegarder » sur Android créait un fichier VIDE (0 octet) : une sauvegarde fait plusieurs dizaines de Mo et, envoyée d'un seul bloc, elle ne passait pas le pont entre l'interface et le téléphone. Elle est maintenant écrite par morceaux de 512 Ko, puis Orbit vérifie la taille du fichier enregistré et prévient tout de suite s'il est incomplet. Vaut aussi pour « Envoyer vers mon PC » et tous les fichiers enregistrés depuis le téléphone (CSV, rapports…).
- Restauration plus tolérante : restes d'un ancien fichier, marque invisible en début de fichier, données enregistrées sous une autre forme. Un fichier vide ou coupé est signalé avec sa taille et la raison.

## V1.8.9 — Téléphone : tout dans la largeur de l'écran, bloc-notes (01/12/2026)
- Téléphone : plus aucun défilement horizontal. Les tableaux (Portfolio, Ton staking, Transactions, Performance, pages de tokens…) s'affichent en fiches : une ligne = une fiche, chaque valeur sous le titre de sa colonne ; les textes longs passent à la ligne. Défilement vertical seulement. Rien ne change sur ordinateur.
- Portfolio sur téléphone : quantité et prix de nouveau affichés (ils étaient masqués faute de place).
- Bloc-notes sur téléphone : menu ☰ → « Bloc-notes », ouvert en plein écran, bouton × pour le fermer.

## V1.8.8 — Restaurer depuis le téléphone (01/12/2026)
- Android : les sauvegardes « .orbit » du Drive apparaissaient grisées dans le sélecteur de fichiers (extension inconnue du téléphone) : plus aucun filtre sur Android, tous les fichiers se choisissent.
- Écran d'accueil (« Restaurer ma sauvegarde ») : accepte maintenant la sauvegarde chiffrée « Orbit-sauvegarde.orbit » et demande son mot de passe (avant : message d'erreur).
- Messages d'erreur : restent affichés jusqu'à ce que tu les fermes (×), sur toute la largeur au-dessus de la barre du téléphone.

## V1.8.7 — Échanges Squid suivis jusqu'au bout (01/12/2026)
- Échange Cosmos → Ethereum via Squid (ex. ATOM → ETH) : Orbit suit maintenant le trajet Squid en priorité ; Skip, qui s'arrêtait au contrat Squid (WETH), ne sert plus qu'en secours. L'opération s'affiche « Échange ATOM → ETH » vers ton adresse Ethereum, et non plus « Envoi ». Les trajets déjà lus sont relus une fois.
- Essai Android sur émulateur : diagnostic plus précis si l'application se ferme au démarrage.

## V1.8.6 — Wallets retrouvés, téléphone, sauvegarde continue (01/12/2026)
- Correction importante : une chaîne arrêtée quelques heures pour une mise à jour (cas réel : Cosmos Hub, 01/12/2026) était prise pour une chaîne morte après deux synchros en échec, et ses wallets retirés (Mon Hub, Cosmos 1 disparus). Désormais : jamais une chaîne où tu détiens quelque chose ; sinon seulement après 7 jours d'échecs continus.
- Une chaîne retirée par Orbit qui produit de nouveau des blocs revient toute seule à la synchro suivante, avec ses wallets. Une chaîne que tu as retirée toi-même (« Retirer ») ne revient que si tu rajoutes l'adresse.
- Restauration d'une grosse sauvegarde : l'affichage n'attend plus un vault dont la chaîne ne répond pas (3 s au plus) ; délais maximum sur Skip et Squid — plus de « Calcul du portefeuille… » sans fin.
- Téléphone : barre du haut sous la barre d'état, plus de barre d'onglets en bas : menu latéral ☰ avec toutes les pages (ou glisser depuis le bord gauche), et « Synchroniser ».
- Android : logo Orbit (au lieu du logo par défaut de Tauri) ; signature fixe : les prochaines versions s'installent par-dessus, sans désinstaller ni perdre tes données (une dernière désinstallation est nécessaire pour passer à cette version).
- Réglages → Tes données simplifié : « Sauvegarder » et « Restaurer », un état sur une ligne ; sauvegarde automatique réglée une fois (dossier Drive, dossier du PC, mot de passe — enregistrés dès qu'ils sont choisis).
- Sauvegarde automatique (Windows) après CHAQUE synchro et CHAQUE modification (au repos depuis 10 s), à la fermeture, et au moins une fois par jour.
- Confirmation avant chaque « Supprimer », « Restaurer » et « Sauvegarder ».

## V1.8.5 — Sauvegarde PC ↔ téléphone (01/12/2026)
- Application Windows : sauvegarde automatique à chaque fermeture et une fois par jour (Réglages → Sauvegarde entre ton PC et ton téléphone) : une copie CHIFFRÉE (AES-256, mot de passe à toi, chiffrée sur l'appareil) dans un dossier synchronisé — ex. « Mon Drive\Orbit » avec Google Drive pour ordinateur — sous le nom « Orbit-sauvegarde.orbit » (+ 5 précédentes), et une copie EN CLAIR sur le PC (Documents\Orbit-sauvegardes, 10 dernières) au cas où le mot de passe serait perdu.
- Restaurer accepte les sauvegardes chiffrées « .orbit » (mot de passe demandé ; un faux est refusé sans rien toucher).
- Android : « Enregistrer une sauvegarde chiffrée » (dans Drive), à reprendre sur le PC.

## V1.8.4 — Groupes de wallets, comptes clôturés, arrivées des échanges (01/12/2026)
- Wallets : compte clôturé (ex. Binance fermé), depuis « Modifier » avec sa date — pastille « clôturé le … », rangé à part dans « Comptes clôturés », plus synchronisé ; un compte d'exchange clôturé ne compte plus dans ta valeur. Son historique reste.
- Wallets : groupes (créés depuis « Modifier », renommés ✎, déplacés ↑ ↓, défaits ×), total par groupe ; tri par mon ordre, valeur ou nom.
- Échange entre chaînes vers un wallet suivi (ex. ATOM → ETH sur ton adresse Ethereum Keplr) : l'échange va jusqu'à ce wallet, sa réception en fait partie ; plus de « +WETH » intermédiaire quand l'échange repart vers Ethereum par Axelar. Trajets jugés introuvables avant le suivi de Squid : relus une fois.
- Page d'un token · graphique du prix : affiché tout de suite avec les cours déjà connus (avant : « Pas encore de données » tant que les cours anciens n'étaient pas tous récupérés) ; les cours manquants s'ajoutent ensuite.
- Notifications : la croix les fait disparaître immédiatement (avant, la disparition attendait la fin du recalcul, longue pendant une synchro).
- Échanges entre chaînes : l'adresse nulle 0x0000…0000 (tokens brûlés par un pont) n'est plus prise pour une adresse d'arrivée — plus de proposition d'« ajouter » cette adresse ; trajets déjà lus ainsi relus une fois.

## V1.8.3 — Rewards d'abord partout, Squid suivi, pages épurées (29/11/2026)
- Page de chaque token : cadres « Staking » (valeur à la réception, contribution à la performance…) et « D'où viennent tes … » retirés. Reste le nombre de tokens reçus en staking, dans le titre « Où sont tes … ».
- Page de chaque token : liste des transactions retirée (elles sont dans l'onglet Transactions).
- « Rewards d'abord » activé par défaut sur TOUS tes tokens (stETH compris) : quand tu échanges un token ou payes des frais avec, Orbit prend d'abord dans tes rewards et airdrops (gratuits). Ce que tu obtiens avec tes rewards arrive à 0 €. Se retire token par token (en bas de la page du token, « ⚙ Option de calcul ») ; liste des exceptions dans Réglages.
- Frais payés en tokens : suivent la même règle (pris d'abord dans les rewards).
- Correction manuelle d'une transaction : clic ou clic droit sur une ligne de Transactions ; un échange peut indiquer le wallet de réception. Ta correction est retenue et réappliquée après chaque synchro et chaque recalcul.
- Échanges Squid (ex. ATOM → ETH depuis Keplr) suivis comme ceux de Skip, sans clé d'API : trajet reconstitué avec les données publiques (paquet IBC, Osmosis, Axelarscan, Blockscout) — ce que tu as reçu, sur quelle adresse. Cas réel du 29/11 : 9 ATOM → 0,006061 ETH sur ton adresse Ethereum Keplr.
- Échange entre chaînes passé par un pont (Squid, Skip via Axelar) : arrivée sur un autre de tes wallets reconnue jusqu'à 3 h après l'envoi (25 % d'écart toléré pour les frais de pont).
- Performance : cadre « Ce qui t'a fait gagner… et perdre » retiré.
- Performance · revenus par mois : périodes 1A · 5A · Tout (5 dernières années par défaut au-delà de 6 ans), zoom en glissant sur les barres (« zoom × » pour sortir), et au survol le total de l'année du mois (tokens et euros) — ex. « Année 2022 : +32,56 ATOM · … · 377 € ».
- Page de chaque token, dans l'ordre : chiffres clés, où sont tes tokens, règle « rewards d'abord », graphique du prix de revient, graphique du prix, projection en dernier.

## V1.8.2 — Échanges entre chaînes suivis jusqu'au bout (29/11/2026)
- Échange lancé depuis Keplr vers une autre chaîne (ex. ATOM → stETH sur Ethereum via Axelar) : Orbit lit le trajet complet chez Skip:Go, y compris ce que tu as réellement reçu et sur quelle adresse. Exemple : un échange vers stETH qui échoue à l'arrivée et rend des USDC sur ton adresse Ethereum Keplr est enregistré comme échange ATOM → USDC (coût des ATOM reporté), avec proposition d'ajouter l'adresse.
- Trajet encore en cours au moment de la synchro (Axelar : jusqu'à plusieurs heures) : redemandé toutes les 20 min pendant 3 jours, au lieu d'être abandonné.

## V1.8.1 — Prix anciens retrouvés, restake fidèle (26/11/2026)
- Prix historiques : nouvelle source DefiLlama (gratuite, sans clé, tout l'historique depuis la cotation) en relais de CoinGecko gratuit (365 jours) et de Binance. Tokens Stride cotés (stINJ, stOSMO, stJUNO, stSTARS, stUMEE, stLUNA, stDYDX, stTIA, stDYM, stSAGA). Sur ta sauvegarde : 5 976 transactions sans prix → 2 424 (le reste : spam, et stEVMOS / stCMDX / stSOMM / ELYS sans cours connu). Les prix introuvables jusqu'ici sont réessayés tout de suite.
- Restake : une autorisation envers un validateur où tu n'es plus délégué ne compte plus (ex. une vieille autorisation restée active après désactivation chez tes validateurs).
- Restake : lu sur la blockchain à chaque synchro, et attendu (le statut est à jour dès la fin de la synchro). Au survol : chaque autorisation avec son validateur et sa date de fin, et l'heure de la lecture.
- Graphiques : l'infobulle n'est plus rognée au bord droit ou gauche.
- Liens utiles : l'anneau des planètes passe vraiment derrière elles ; bandes nuageuses fluides, sans joint visible.

## V1.8 — Transactions tout-en-un, projection (26/11/2026)
- Transactions « à vérifier » : cases à cocher, « Tout cocher », puis Valider, Rejeter ou Changer le type en une fois. Ce qu'Orbit ne peut pas mieux classer est validé d'office.
- Wallet modifiable depuis son onglet dans Transactions (✎ ou clic droit) : renommer ; « Sans wallet » (ex. import MoonPay) se rattache à un compte existant ou nouveau.
- Importer rejoint Transactions : bouton « Importer un relevé », formulaire unique « J'ai donné / J'ai reçu » (formulaire détaillé pour le reste), filtre « Saisies ». L'entrée Importer quitte le menu.
- Page d'un token : projection à 1, 2, 5 et 10 ans avec le staking (rendement lu sur la chaîne, réinvesti si REStake), valeur au prix d'aujourd'hui ou à un prix supposé.
- Mode discret : montants et quantités masqués d'un clic (barre latérale, Réglages).
- Prix actuels plus rapides : file réservée, seuls les tokens détenus.
- Dashboard · Rewards ce mois-ci : une ligne identique par token, la liste défile dans la case.

## V1.7.2 — Lisible à long terme (26/11/2026)
- Graphiques (Dashboard, page d'un token, prix de revient) : raccourcis 1M · 6M · 1A · 5A · Tout ; au-delà de 6 ans d'historique, vue par défaut sur les 5 dernières années. Le zoom à la souris reste possible (« zoom × » pour en sortir).
- Dashboard · Répartition : 6 tokens au plus, « Autres » déplié défile à l'intérieur du cadre — la page ne s'allonge jamais.
- Liens utiles : 24 planètes au plus (4 orbites, plus petites quand nombreuses), les suivants en « ceinture » de pastilles ; ↑ pour mettre un lien en orbite.
- Bouton « Actualiser » retiré : les prix se mettent à jour seuls et à chaque synchro.
- Correction : page d'un token et Performance pouvaient planter à l'ouverture (wallets archivés lus au mauvais moment).

## V1.7.1 — Courbe sans chute fantôme, dashboard uniforme (26/11/2026)
- Courbe : une sortie introuvable dans l'historique (tokens absents on-chain) est datée juste après la dernière arrivée de ce token sur le wallet — plus de chute brutale (une baisse brutale due à des USDC fantômes sur Osmosis).
- Dashboard : les 4 chiffres clés et leurs lignes de détail à la même police et à la même place ; « Rewards ce mois-ci » : 3 tokens au plus, puis « et N autres » (la case ne grandit jamais).
- Notifications : un clic mène au sujet précis (ex. tokens non identifiés : la liste des transactions concernées) ; une action affiche toujours son résultat.
- NFT : chaînes lues par ordre de valeur détenue (recalculé à chaque lecture).
- Build Windows : empreintes SHA-256 de chaque fichier (SHA256.txt) et versions des dépendances figées dans le dépôt.

## V1.7 — Bitcoin Ledger complet (25/11/2026)
- Bitcoin : un compte Ledger (ou Electrum…) s'ajoute avec sa clé publique étendue (xpub / ypub / zpub, Ledger Live → compte → ⚙ → Avancé). Orbit retrouve toutes les adresses du compte (réception et rendu de monnaie) et lit tout l'historique comme un seul wallet. Lecture seule : la clé ne permet aucune dépense. Lien d'explorateur : Blockchair (mempool.space n'affiche pas les comptes).
- Dépôts sur un exchange notés « depuis un wallet inconnu » (ex. « Sans wallet → Binance ») : rapprochés de l'envoi de ton wallet qui les explique (ex. des envois BTC d'un Ledger vers Binance).

## V1.6 — Historique ATOM enfin juste (25/11/2026)
Analyse d'une vraie sauvegarde : des ATOM « reçus de l'extérieur » qui n'étaient que tes propres ATOM vus plusieurs fois.
- Retraits Binance ↔ réceptions on-chain : le relevé Binance note le retrait ~2 h APRÈS son arrivée sur la blockchain ; le rapprochement tolère désormais 3 h d'avance (avant : 1 h). Ces retraits ne sont plus comptés deux fois.
- Staking LSM / Stride : les mouvements avec les comptes « module » du staking (mint, pools de délégation) ne sont plus des achats/ventes (ex. des ATOM « reçus » du module mint puis rendus au pool 2 min après).
- Adresses de ta clé sur d'autres chaînes (stride1…, même suite que ton cosmos1…) reconnues comme à toi même si le wallet n'est pas ajouté ou est archivé.
- Échange inter-chaînes déjà enregistré (stETH → ATOM livrés sur Cosmos 1) : sa réception n'est plus comptée une seconde fois.
- Transfert IBC Hub → Osmosis : rapproché malgré les frais de relais (quelques millièmes d'écart entre l'envoi et la réception).
- Réception IBC : l'expéditeur affiché est le vrai (lu dans le paquet IBC), plus le compte d'escrow du canal (prise en compte à la prochaine relecture complète).
- Courbe : une sortie non vue (tokens absents on-chain) est datée après la dernière opération du wallet, plus avant le début de l'historique — le wallet Stride archivé n'est plus négatif sur toute la période, et le sommet de la courbe retrouve sa vraie hauteur.
- « D'où viennent tes … » : seulement achats, staking, airdrops, ventes (cumuls de réceptions et d'échanges retirés).

## V1.5.3 — Comptes jamais en négatif, staking lisible (25/11/2026)
- Wallet archivé : affiché sous son nom « (archivé) » (et non plus son identifiant interne) ; son historique figé est aligné sur son dernier solde lu, comme un wallet synchronisé — il ne retranche plus des tokens qui n'existent pas (ex. −221,91 ATOM).
- « Où sont tes … » : un compte calculé (exchange) n'est jamais affiché en négatif : 0, avec « manque X d'achats » (achats non saisis).
- Portfolio : tableau des swaps (« prix implicite ») retiré de « D'où viennent tes … ».
- Portfolio · Ton staking : tableau épuré — Staké / Disponible / À réclamer (quantité, valeur dessous) et « part stakée » ; plus de barres difficiles à lire.
- Transactions · Sans wallet : « Tout » affichait vide (seules les 5 000 transactions les plus récentes étaient examinées) — corrigé.
- Dashboard plus large sur grand écran, anneau de répartition plus grand.
- Synchro : « soldes à jour, historique non lu (…) » au lieu d'un trompeur « 0 nouvelle transaction » ; un serveur qui refuse d'emblée (403) ne réduit plus le suivant aux seuls blocs récents.

## V1.5.1 — Synchro Cosmos fiable, retraits d'exchange (25/11/2026)
- Synchro : un serveur de la liste qui refuse la recherche par hauteur (ou un serveur en panne) ne fait plus basculer toute la chaîne sur l'ancienne lecture « par pages », que la plupart des serveurs publics refusent (« HTTP 403 … events=… ») : l'historique récent n'était plus lu du tout (réceptions OKX du 24/11 absentes). Le serveur suivant prend le relais.
- Transactions : « depuis mon compte d'exchange ? » sur une réception venue d'une adresse inconnue (retrait OKX → wallet) : elle devient un transfert interne depuis ton compte, avec le prix de revient de l'achat fait sur l'exchange ; l'adresse d'envoi de l'exchange est mémorisée, les retraits suivants sont reconnus tout seuls.

## V1.5 — Historique Cosmos enfin complet, Wallets et Dashboard épurés (25/11/2026)
- Synchro Cosmos Hub : cause réelle trouvée — certaines anciennes transactions (retraits de rewards « LSM », type retiré du Cosmos SDK) ne sont plus décodables par le serveur d'archive, qui répond « erreur 500 » à toute requête qui les couvre. Orbit resserre la recherche jusqu'au bloc fautif, saute ce seul bloc et continue : tout le reste de l'historique est lu. Plus de repli « par pages » qui échouait toujours (la relecture complète bouclait sans rien enregistrer : réceptions OKX et délégation absentes).
- Wallets : bouton « Relire tout l'historique (serveur d'archive) » — relecture complète sur l'archive seule, sans limite de temps ; ensuite les synchros ne lisent que les nouveautés.
- Wallets : le suivi de synchro s'affiche sur la ligne de chaque wallet (étape, puis résultat) ; en haut, une simple barre d'avancement.
- NFT relus à chaque synchro (en arrière-plan), plus seulement à l'ouverture de Collection.
- Staking : au survol d'un mois, les tokens reçus (quantités exactes) ; dashboard : « Rewards ce mois-ci » en tokens.
- Dashboard : remplit l'écran sans curseur (courbe et répartition à la même hauteur), sans le détail « dont … sur OKX ».

## V1.4 — Historique complet, Dashboard d'un coup d'œil (25/11/2026)
- Historique ancien : quand le serveur d'archive cesse de répondre en route (cas réel : vers juin 2025 sur le Cosmos Hub), Orbit **retient où il s'est arrêté et reprend de là à la synchro suivante**. Avant, un serveur ordinaire prenait le relais, répondait « rien » (il n'a plus ces blocs) et l'historique passait pour complet en s'arrêtant en 2025 au lieu de 2022. Wallets : « Historique ancien en cours de récupération : remonte pour l'instant au … ».
- Une tranche de blocs que l'archive refuse toujours est sautée, retenue et réessayée plus tard, au lieu de tout arrêter.
- L'historique ancien est lu par étapes (3 minutes par synchro) : la relecture complète se termine toujours, et les **transactions récentes sont enregistrées tout de suite** (avant : relecture de plus de 10 minutes, interrompue → ni les réceptions OKX, ni la délégation récente n'apparaissaient alors que le solde, lui, était à jour).
- Frais des compounds REStake : affichés « payés par le validateur » dans la colonne Frais, jamais comptés pour toi ; les anciens frais comptés à tort sont corrigés à la relecture.
- Dashboard : tout tient dans l'écran — 4 chiffres clés (valeur, versé, résultat, staking du mois), puis la courbe et la répartition côte à côte. Carte staking épurée (montant du mois, tokens reçus, 6 mois en barres, à réclamer).
- Synchro : échec immédiat « undefined » sur le Cosmos Hub et dYdX corrigé — quand tous les serveurs d'une chaîne avaient été mis de côté, aucune requête n'était envoyée. Ils sont désormais réessayés ; les lectures lourdes de l'historique ne mettent plus un serveur de côté ; message clair en cas de vraie panne.
- Collection : prix payé retiré de la liste ; colonnes alignées (« En vente », « Voir sur … »).
- Application Android : retrait du module SQLite inutilisé (l'app se fermait au démarrage).

## V1.3 — Application Windows : restaurer sa sauvegarde (24/11/2026)
- Réception toute fraîche (ex. retrait OKX) : si le nœud d'archive est en erreur (500), les transactions récentes sont lues sur le serveur suivant — avant, « historique indisponible » et la réception manquait alors que le solde la montrait.
- Revenus par mois (Performance, Staking) : tout l'historique depuis le premier reward (jusqu'en 2022 si tu en as), et le détail d'un mois au survol n'importe où sur le graphique (au doigt qui glisse sur téléphone).
- Synchro : les wallets où tu as le plus d'argent passent en premier, les plus petits à la fin.
- Réglages → Historique ancien : plus de croix rouges. Un serveur qui ne répond pas est écarté 30 jours (ni réessayé, ni affiché) ; seuls les serveurs qui répondent sont listés, les nœuds d'archive marqués « archive » et essayés en premier.
- Android : vérification sur émulateur réparée (l'outillage Java n'est plus supprimé avant l'émulateur).
- Historique ancien : quand le nœud d'archive répond « trop de requêtes » (429), Orbit **attend et continue sur lui** en ralentissant, au lieu d'abandonner et de repasser sur un serveur récent (historique limité à quelques mois).
- L'application installée utilise maintenant le même stockage que la version HTML (la base du navigateur intégré, dans le dossier de l'application) : bouton « Restaurer ma sauvegarde » dès la 1re étape du guide, Réglages → Sauvegarder / Restaurer, glisser-déposer d'un fichier `Orbit-donnees-….json` dans la fenêtre. Le réseau passe toujours par le client natif : aucun blocage CORS (nœuds d'archive comme citizenweb3 utilisables).
- Dans l'application, « Sauvegarder » télécharge le seul fichier de données (le logiciel, c'est l'installeur).
- Installeur Windows : fichiers à plat dans le zip téléchargé depuis GitHub.
- Application (Windows, Android) : tout fichier produit (sauvegarde, CSV, rapport fiscal, adresses, relevé importé) s'enregistre via la fenêtre « Enregistrer sous » du système (`ui/save-file.ts`, plugins dialog + fs) — une WebView Android ne sait pas télécharger.
- Android : APK fabriqué à chaque envoi, puis **vérifié sur un émulateur Android** (installation, démarrage, texte affiché, erreurs JavaScript, capture) avant d'être proposé (`scripts/android-smoke.sh`).

## V1.2.1 — « Tester » explique pourquoi un serveur ne sert pas (24/11/2026)
- Réglages → Historique ancien → Tester : le message dit à quelle étape le serveur échoue (question simple refusée → CORS ou injoignable ; question simple OK mais recherche de transactions en échec → erreur 500 / délai dépassé côté serveur ; HTTP xxx…), affiché sous la ligne de la chaîne.

## V1.2 — Historique ancien : nœuds d'archive enfin utilisables (24/11/2026)
- Cause trouvée (console du navigateur) : sur un nœud d'archive, chercher les transactions d'une adresse dans TOUT l'historique dépasse son délai (10 s par défaut) → erreur 500, que le navigateur affichait comme « bloquée ». Orbit passait alors en silence sur un serveur élagué (historique de quelques mois seulement).
- Orbit lit maintenant l'historique **par tranches de blocs** (2 M blocs, agrandies quand elles sont vides, réduites quand elles sont trop lourdes) : chaque requête reste légère, sur le même serveur, jusqu'au début de l'historique. Le sondage des serveurs (Réglages → Historique ancien) fait de même : un nœud d'archive lent est reconnu et retenu en premier. Classements refaits à la prochaine synchro.
- Tokens IBC : la route « denom_traces », supprimée par ibc-go v8 (Cosmos Hub…), répondait 501 et était réessayée sur chaque serveur — des dizaines d'erreurs dans la console. La nouvelle route « denoms » est essayée d'abord, et une erreur 501 n'est plus réessayée.
- Message d'erreur d'un serveur plus juste : « pas de réponse exploitable (serveur trop lent ou en erreur, ou bloqué par le navigateur) ».

## V1.1 — Collection en une liste, adresses d'envoi, archive Osmosis (24/11/2026)
- Collection : une seule liste. Un NFT seul dans sa collection = une ligne (plus de carte « A Call to Atom! » répétée au-dessus de « A Call to Atom! #841 ») ; les collections de plusieurs NFT gardent un petit intitulé (épingler, masquer). La chaîne n'est indiquée que si tes NFT sont sur plusieurs chaînes. Sur téléphone, le lien devient « Stargaze ↗ ».
- Performance → détail d'un token : « Reçus d'adresses que tu ne suis pas » liste chaque adresse d'envoi (copier, explorateur), avec le nombre de réceptions, la quantité, la valeur et les dates — pour repérer un ancien wallet à toi ou un exchange.
- Historique ancien : l'archive officielle d'Osmosis (lcd.archive.osmosis.zone, depuis la genèse) est essayée en premier ; le classement des serveurs est refait dès qu'une archive connue n'y figure pas encore.
- Réglages → Historique ancien : plus rien de rogné à droite (une ligne par chaîne, champ « Ton nœud d'archive » en dessous quand la place manque).

## V1.0 — numéro de version visible (24/11/2026)
- Orbit a maintenant un numéro de version classique (**V1.0**, puis V1.1, V1.2… à chaque nouvelle version, V1.0.1 pour une simple correction), toujours accompagné de sa date de fabrication : « V1.0 du 24/11/2026 à 15:27 ».
- Visible en permanence : en bas de la barre latérale sur PC (« Orbit V1.0 du … »), à côté du logo sur téléphone (« V1.0 »). Aussi dans Réglages → Tes données, les sauvegardes et le nom du fichier logiciel (`Orbit-logiciel-v1.0_2026-11-24_15h27.html` ; les anciens noms restent reconnus).

## Collection sans images, graphiques des tokens (24/11/2026)
- Collection : plus d'images (souvent illisibles selon les passerelles) ; une liste simple par collection, et pour chaque NFT un bouton « Voir sur Stargaze ↗ » (Cosmos), « Voir sur OpenSea ↗ » (Ethereum, Base, Arbitrum…) ou l'explorateur. Favori, masquer, épingler, trier et rechercher restent.
- Page d'un token : « Ce que te coûte chaque token » et « Prix » utilisent le même graphique que l'Évolution du Dashboard — tout l'historique, graduations rondes, mois et années sous la courbe, cliquer-glisser pour choisir une période, « Toute la période » pour revenir (boutons 1M…ALL retirés).
- Performance → détail d'un token : plus de barres de défilement sous les montants ; le libellé passe à la ligne si besoin, le montant reste entier ; trait du résultat continu.

## Évolution : tout l'historique par défaut (24/11/2026)
- Le graphique d'évolution montrait par défaut les 12 derniers mois (réglage resté depuis la suppression des boutons de période), et « Toute la période » y revenait : il montre maintenant tout l'historique, depuis la première transaction. Une période se choisit en glissant sur la courbe.

## Graphiques épurés, images NFT : variantes de contrat (24/11/2026)
- Revenus mois par mois : chaque mois sous sa barre (initiale), l'année sous janvier avec un fin séparateur, le mois en cours en avant ; au survol, le mois et le montant.
- Évolution (Dashboard) : plus de curseur sous la courbe ; cliquer-glisser sur le graphique pour choisir une période (zone surlignée, dates affichées pendant le glissé), « Toute la période » pour revenir.
- NFT : contrats qui refusent « nft_info » → « all_nft_info » ; qui refusent « limit: 100 » → 30, puis sans limite ; un nœud saturé est réessayé. Le rapport garde le message exact du contrat (au lieu de « HTTP 500 ») et, pour chaque NFT, l'adresse de son image ou la raison pour laquelle sa fiche est illisible.

## Collection épurée, images Arweave (24/11/2026)
- Images des NFT stockées sur **Arweave** (`ar://…`, collections Stargaze récentes) : lues via trois passerelles (arweave.net, ar-io.net, permagate.io), la suivante si l'une échoue ; fiche qui pointe directement vers l'image, image rangée sous `image_url` / `media` : reconnues. Relecture des NFT à l'ouverture (version de lecture 6).
- Page Collection épurée : titre + nombre de NFT, recherche, tri, chaînes (si plusieurs) ; une seule présentation, par collection ; cartes : image et nom (prix seulement s'il est connu) ; épingler / masquer une collection en icônes au survol ; masquer un NFT depuis sa fiche ; en bas, trois liens discrets (masqués, NFT manquant, rapport). Textes d'explication retirés de la page.

## Faux USDC, images des NFT, planètes sans chevauchement (24/11/2026)
- **De faux « USDC » sur Osmosis comptés comme de vrais USDC** : un token qui se présente comme un token connu mais dont l'origine ne peut pas être vérifiée (nœud muet, chemin inconnu) n'est plus cru sur parole — rangé à part (« USDC? »), sans valeur, et revérifié à la synchro suivante (jamais mémorisé). Un token inconnu qui porte le nom d'un vrai (« ausdc »…) n'est plus fusionné avec lui. Adresses officielles de l'USDC, de l'ATOM et de l'OSMO reconnues directement sur le Hub, Osmosis et Neutron. Règles d'identification 13 : tokens ré-identifiés.
- « Ce que tu détiens » : quantité calculée comparée à la blockchain, compte par compte (écart en rouge) ; diagnostic : chaque token détenu avec ses comptes et l'origine de ses mouvements.
- NFT : images IPFS lues via cinq passerelles (la suivante si l'une échoue) ; fiche d'un NFT relue à l'affichage si elle n'avait pas répondu ; NFT publicitaires (« 50 000 USD FOR FREE · DAOEVENTS.COM ») masqués d'office.
- Liens utiles : aucune planète n'en cache une autre (chaque planète et son nom occupent une zone ; deux zones proches s'écartent en douceur), rien n'est rogné en bas ni sur les côtés (test navigateur : 4 tailles d'écran × 8 instants, 0 % de chevauchement).

## Prix historiques réparés, calculs vérifiables, rendement comme REStake (24/11/2026)
- Prix historiques qui tournaient sans fin : la valorisation relançait le rapprochement des échanges entre wallets, qui relançait la valorisation… (sans rien enregistrer de nouveau). Le rapprochement n'est plus refait que si un prix a vraiment été enregistré, et jamais pour ses propres échanges ; la synchro respecte le délai de nouvel essai des transactions sans prix. Cette boucle faisait aussi bouger les résultats d'une minute à l'autre.
- Performance vérifiable : clic sur un token → le calcul (détenu × cours − coût + encaissé − frais), d'où vient le coût, où il est, tous ses mouvements regroupés ; clic sur « Ça vaut aujourd'hui » → chaque token, quantité × cours, et sur quel compte.
- Rendement du staking calculé comme REStake et les wallets : inflation, part des tokens stakés, taxe communautaire, vitesse réelle des blocs, commission de TES validateurs (pondérée), APY réinvesti chaque jour si REStake est actif. Le rendement mesuré sur l'historique reste affiché dessous, désormais calculé sur la quantité stakée jour par jour (des tokens ajoutés en cours d'année ne le font plus paraître plus bas).

## Performance lisible, prix historiques apaisés, planètes, thème clair (24/11/2026)
- Performance : l'essentiel en grand (Tu as mis · Ça vaut aujourd'hui · Ton résultat), gagnants et perdants en barres, « Ce que tes tokens rapportent tout seuls » (ce mois, 12 mois, à réclamer, mois par mois, par token). Tout le reste (sources des euros, calcul complet, chaque reward, réglages) replié dans « Détails et réglages ».
- BTC, stablecoins… ne se stakent pas : leurs gains « Earn » d'exchange sont affichés comme **intérêts**, plus comme du staking (même traitement : revenu à coût 0).
- Prix historiques : chaque requête a un délai maximal (20 s ; un serveur muet laissait « Prix historiques 0 % » indéfiniment) ; une transaction sans prix trouvable est réessayée après 1 h, 6 h, 1 jour puis chaque semaine (réglage `price_retry`) ; rattrapage toutes les 30 min au lieu de 10.
- Liens utiles : rotation fluide (déplacement par transform, sans redessiner la page à chaque image) ; planètes stylisées : anneaux qui passent derrière puis devant, bandes qui tournent, cratères, atmosphère, trois familles (géante à anneaux, rocheuse, géante de glace).
- Thème clair : le décor spatial complet (nébuleuses, supernova, trou noir, planètes, constellations) dans une version claire dédiée au lieu d'un fond presque effacé ; textes posés sur le décor lisibles (noms des planètes, sous-titres, onglet actif).

## Collection façon Stargaze, NFT mieux retrouvés (24/11/2026)
- Cartes façon Stargaze : image pleine largeur (zoom au survol), collection, nom, prix ; en-tête de collection avec sa vignette. Clic sur un NFT : fiche en grand (image, numéro, acquisition, caractéristiques/traits, description, « Voir sur Stargaze », favori, masquer), ← → pour passer au suivant, Échap pour fermer ; version téléphone empilée.
- Collections qui ne répondent pas (serveur saturé) : réessayées plus doucement, puis signalées (« 3 sans réponse ») au lieu d'être comptées vérifiées en silence.
- NFT que tu as eus et qui sont maintenant déposés dans un contrat (mis en vente, staké dans un DAO) : retrouvés via ton historique (envois, ventes, tes transactions) et affichés avec un badge « En vente » / « Staké » / « Dans un contrat ».
- NFT interrogés seulement sur les chaînes qui ont des contrats (Cosmos Hub, Osmosis, Juno, Neutron, Archway, Injective, Terra, Migaloo, Kujira, Sei…) : plus d'erreurs « Failed to fetch » pour dYdX, Noble, Celestia, Saga ; une chaîne à contrats n'est jamais mise de côté.

## Collection : lecture fiable et options d'affichage (23/11/2026)
- Lecture qui ne reste plus bloquée sur « lecture en cours » : chaque requête a un délai maximal (la vérification d'adresse n'en avait pas : un nœud muet bloquait tout) ; Cosmos Hub lu en premier, chaînes lues en parallèle (une chaîne lourde comme Juno ne retarde plus le Hub) ; recherche des collections limitée dans le temps et poursuivie à la lecture suivante ; le Cosmos Hub n'est jamais classé « sans NFT ».
- État de la lecture chaîne par chaîne, en direct (« Cosmos Hub · 120 / 300 collections vérifiées… ») ; NFT trouvés enregistrés au fil de l'eau (rien de perdu si la page est quittée) ; revenir sur la page pendant une lecture la suit.
- « Copier le rapport » (Détail de la lecture) : version, état par chaîne, détail et erreurs, à coller dans la conversation.
- Affichage : recherche, tri (collection, arrivée récente, prix payé, nom, chaîne), regroupement (par collection, par chaîne, aucun), taille des images (petite, moyenne, grande), filtre par chaîne, favoris (★, affichés en premier), collections épinglées en tête et classées (↑ ↓), NFT ou collection masqués (« Voir les masqués » pour les retrouver). Choix gardés (`nft_prefs`). Masquer ne change que l'affichage.

## Sauvegarde : logiciel et données séparés (23/11/2026)
- « Sauvegarder » crée un vrai dossier `Orbit-sauvegarde-<date>` (sans zip) qui range séparément le **logiciel** (`Orbit-logiciel-<version>.html`, sans données) et les **données** (`Orbit-donnees-<date>.json`), plus un `LISEZMOI.txt`. Sur PC (Chrome, Edge), Orbit demande où le ranger (clé USB, cloud…) et se souvient de l'endroit ; ailleurs (téléphone, Firefox, Safari, ou accès refusé), les deux fichiers arrivent séparément dans Téléchargements. Le dossier compressé .zip reste disponible (Autres exports).
- Restaurer en glissant le dossier de sauvegarde entier, ou ses deux fichiers ensemble : Orbit prend le fichier de données. On sait toujours quelle version on garde et quelle version tourne.
- Version d'Orbit = date et heure de fabrication (heure de Paris), affichée dans Réglages → Tes données (« Version d'Orbit ouverte : 23/11/2026 à 23:40 »), dans le titre du logiciel sauvegardé, dans le fichier de données (`orbitVersion`) et dans le bandeau après une restauration.
- Restaurer accepte le dossier .zip (même recompressé par Windows ou un téléphone), le fichier de données .json, ou une ancienne sauvegarde .html ; si le dossier contient un Orbit plus récent que celui ouvert, Orbit le signale.
- L'ancienne sauvegarde « tout en un fichier » reste disponible (Autres exports).
- Correction : un Orbit.html sans données n'est plus pris pour une sauvegarde (le code d'Orbit cite la balise des données).

## NFT sur toutes les chaînes (23/11/2026)
- La recherche automatique des NFT n'est plus réservée au Cosmos Hub : **chaque chaîne Cosmos où tu as une adresse** est recensée (Osmosis, Juno, Neutron, Archway, Injective…), y compris les adresses déduites de la même clé (cosmos1… → osmo1…, juno1… ; 0x… → inj1…). Ethereum, Base, Arbitrum : inchangé (Blockscout).
- Sans gaspillage : une chaîne sans contrats (pas de CosmWasm) est repérée en une requête et mise de côté 7 jours ; une adresse seulement déduite et jamais utilisée sur une chaîne n'y est pas vérifiée ; l'ancienne chaîne Stargaze n'est pas recensée (collections migrées sur le Hub). Aucune alerte pour ces cas.
- Lien d'un NFT hors Stargaze : sa collection sur Mintscan. Prix payé dans le jeton de la chaîne (décimales de la chaîne). Ajout manuel : adresse de collection de n'importe quelle chaîne (osmo1…, juno1…).

## NFT Stargaze sur le Cosmos Hub (23/11/2026)
- **Tout automatique** : Orbit recense lui-même toutes les collections NFT du Cosmos Hub (liste des programmes déployés → ceux qui sont des collections NFT → toutes leurs collections), puis demande à chacune les NFT de ton adresse. Plus besoin de coller un lien ni d'indexeur : les NFT distribués d'office par la migration (sans trace dans ton historique) sont trouvés. Recensement mémorisé (`nft_census:cosmoshub`, refait au plus une fois par jour ; programmes déjà classés jamais réinterrogés), requêtes réparties sur tous les nœuds publics du Hub, collections déjà vues vérifiées en premier, progression affichée (« 125 / 300 collections vérifiées… »). Test navigateur : 300 collections, serveurs à 300 ms → premier NFT en 4,5 s, lecture complète en 11 s.
- Un NFT présent à la fois sur l'ancienne chaîne Stargaze et sur le Hub n'est affiché qu'une fois (Hub). Ancienne chaîne injoignable : simple ligne dans « Détail de la lecture », plus d'alerte.
- L'ajout manuel est replié sous « Un NFT n'apparaît pas ? » (dernier recours).
- Stargaze a migré ses collections vers le Cosmos Hub (instantané du 17/03/2026) : Orbit lit maintenant aussi les NFT sur le Hub, à l'adresse cosmos1… (wallet Cosmos Hub, ou déduite de l'adresse stars1… : même clé). Prix payé lu en ATOM pour les achats faits sur le Hub. Les NFT encore sur l'ancienne chaîne Stargaze restent lus.
- « Un NFT manque ? » : accepte l'adresse d'une collection cosmos1… (en plus de stars1…) et les liens avec le nom court de la collection (…/m/dragonsgdao/811), traduits en adresse par l'indexeur Stargaze ; s'il ne répond pas, message clair demandant l'adresse du contrat.
- Collections hors des 200 migrées d'office : à réclamer d'abord sur stargaze.zone (« claim »).

## Frais REStake (23/11/2026)
- Les frais d'un compound REStake sont payés par le robot du validateur (il signe la transaction MsgExec) : ils ne sont plus jamais attribués à ton adresse, même quand le nœud ne fournit pas l'information « fee_payer » (transactions anciennes, avant 2023 environ). Avant : dans ce cas, les frais étaient comptés pour toi. Les transactions déjà enregistrées sont relues une fois (règles d'identification version 12).

## Collection (NFT) (22/11/2026)
- Rapidité : la page affiche tout de suite la dernière lecture, puis relit en arrière-plan (NFT affichés au fil de l'eau) ; adresses, collections et jetons lus en parallèle ; plus de sondage des nœuds (classement déjà calculé réutilisé) ; délais courts (8-10 s par serveur, 6 s par métadonnée) ; une seule lecture à la fois. Test : 3 NFT avec des serveurs à 400 ms → premier affiché en 1 s, lecture complète en 3 s.
- NFT Stargaze anciens (historique effacé par les nœuds publics) : collections aussi retrouvées par l'indexeur de Stargaze (celui de stargaze.zone), et ajout manuel en collant le lien d'un NFT (…/m/stars1…/123) ; la détention reste vérifiée sur la blockchain. Adresse Stargaze déduite de toute adresse Cosmos de même clé. « Détail de la lecture » : collections trouvées par source et NFT détenus, par adresse.
- Nouvelle page « Collection » : NFT détenus, lus sur la blockchain. Stargaze (adresse stars1…, ou déduite d'une adresse Cosmos/Osmosis : même clé) : collections retrouvées dans l'historique (transfer_nft, send_nft, mint), détention actuelle lue sur chaque collection (requête CW721 « tokens »), nom et image (métadonnées IPFS), prix payé lu dans la transaction d'arrivée (frais retirés). Ethereum, Base, Arbitrum : indexeur Blockscout.
- Jamais comptés dans la valeur ni le résultat (aucun prix fiable). Mémorisé 6 h (`nft_cache`), bouton « Relire ».
- Application installée : images distantes autorisées (CSP img-src https:) pour afficher les NFT.

## Liens utiles en planètes (20/11/2026)
- Planètes plus grandes et plus lisibles (taille minimale relevée, planètes du fond moins assombries, titres plus grands). La scène occupe toute la page (largeur et hauteur de la fenêtre) et les planètes grandissent avec les grands écrans ; marges calculées pour que le nom et le sous-titre de la planète du premier plan ne soient jamais rognés.
- Téléphone : barre d'onglets en bas (Dashboard, Portfolio, Transactions, Fiscalité, « Plus » pour les autres pages), barre du haut fine (logo, cloche, Synchroniser), cibles tactiles agrandies ; Liens utiles en grille de planètes (sans orbites) sur petit écran. Affichage PC inchangé.
- Mode « Modifier » : un clic sur une planète ouvre le choix de sa taille (Petite, Moyenne, Grande, Géante, avec aperçu) et « Supprimer ce lien ». Le soleil central est remplacé par un cœur de galaxie laiteux, discret.
- Système solaire en 3D : planètes sur des orbites inclinées autour d'un soleil, plus petites et plus sombres au fond, rotation lente (arrêtée quand la souris est sur la scène, en mode « Modifier » et si le système demande moins d'animations). Glisser une planète sur une autre les échange.
- Les liens sont des planètes rondes (4 tailles : petite, moyenne, grande, géante), chacune garde sa couleur quand on la déplace.
- Déplacement à la souris : cliquer, glisser, lâcher sur la place voulue (la planète visée s'illumine) ; plus de flèches. Un clic simple ouvre le site ; un glissé ne l'ouvre jamais. Au doigt, déplacement en mode « Modifier » (sinon le doigt fait défiler).
- Plus de texte sélectionné (surligné gris) pendant un déplacement.

## Audit autonome (17/11/2026)
- Importer : après un fichier refusé (ex. export d'adresse dont le wallet manque), bouton « Choisir un autre fichier » (avant : la zone de dépôt disparaissait, page bloquée).
- Importer : exports de l'interface dYdX (trades, transferts, funding, vault) reconnus et refusés avec explication (Orbit lit dYdX par l'adresse ; les importer compterait tout deux fois). Avant : écran de colonnes générique.
- Saisies : libellé lisible pour tous les types (« Reward de staking : 3,5 ATOM » au lieu de « STAKING_REWARD »). Wallets : « compte » au lieu de « manual ».
- Téléphone (≤ 760 px seulement) : barre de menu compacte en haut, cloche, tableaux allégés. Affichage PC inchangé (comparaison pixel par pixel : tests/e2e/visualdiff.mjs).
- Dette technique : composants vides, méthodes et exports sans utilisateur, calculs jamais affichés (historiques chargés pour rien dans Performance, dashboard dans Wallets) retirés.
- « Comment ça marche » : textes alignés sur l'application actuelle (lignes du résultat, « revient », staking en tokens, pastille restake, Reçus gratuitement, courbe, nom des sauvegardes ; plus de mention de la proposition « vers ton compte ? » retirée).
- Revenus de staking : poussières (moins d'un centime) masquées ; ligne « ce mois-ci · 0,00 € » retirée quand il n'y a aucun reward.
- Parts de pool Osmosis (« gamm ») : affichées « LP-80 · Part du pool Osmosis n°80 » au lieu d’un identifiant brut (GAMM/POOL/80, GAMM:OSMOSIS:1).
- Notifications : plus de rappel « jamais sauvegardé » juste après une restauration (la date de la sauvegarde compte) ; « Mise à jour importante des rapprochements » seulement pour des relevés importés avant le 06/11/2026.
- Transactions : l'actif (et la devise des frais) se choisit dans la liste, comme pour « Ajouter une opération ».
- Sauvegarde → restauration vérifiée sur de vraies données (3 110 transactions, 3,7 Mo) : chiffres identiques.
- Parcours navigateur remis à jour (29 parcours) ; contrôles de cohérence sur les relevés réels (tests/e2e/invariants.mjs).

## Épuration, choix des tokens, restake (17/11/2026)
- Saisie d'une opération : le token se choisit dans une liste (tes tokens, les ~250 plus grosses cryptos avec logo, recherche CoinGecko) ; plus de nom tapé à la main.
- Tokens reconnus du premier coup : un token saisi ou importé sans identifiant de cours (ex. HYPE) prend son vrai nom, son logo et son cours (symbole parmi les plus grosses cryptos, la mieux classée).
- Barre latérale : plus d'effet 3D qui faisait disparaître les icônes sur certains navigateurs.
- Répartition : anneau en relief (coins arrondis, tranche, reflet, ombre), logos officiels sur l'anneau et dans la légende.
- Revenus de staking (Dashboard) : en tokens accumulés (ce mois-ci, 12 mois) ; l'euro à la réception en second.
- Restake automatique : pastille « ↻ restake auto » (autorisation authz de délégation lue sur la blockchain), orange quand elle expire dans moins de 30 jours.
- Dashboard épuré : courbe + barre de navigation seulement (plus de boutons de période, de pastilles, de détail d'un point) ; « Ton résultat » sans détail à dérouler.
- Portfolio épuré : la liste des tokens et le staking ; une seule ligne de prix de revient ; plus de colonne « Part » ni de doublons du Dashboard.
- « Reçus gratuitement » : colonnes « Encore détenu » et « Vaut aujourd'hui » retirées.

## Restauration visible, fin du guide (17/11/2026)
- Après une restauration (guide, Réglages, glisser-déposer, sauvegarde ouverte directement) : arrivée sur le Dashboard avec un bandeau vert « Sauvegarde restaurée (faite le …) : X wallets, Y transactions et Z imports chargés » ; date et fichier de la dernière restauration dans Réglages ; le guide est marqué terminé dans la même écriture que les données (il ne revient plus).
- « Terminer le guide » (étape 9) et « Quitter le guide » mènent au Dashboard (avant : renvoi vers la page de l'étape, le verrou du guide étant encore lu).

## Historique ancien jamais perdu, THETA (17/11/2026)
- Relecture complète d'un wallet (bouton « Resynchroniser depuis zéro » ou correction automatique des tokens) : plus rien n'est supprimé avant que le nouveau téléchargement ait réussi ; les transactions antérieures à ce que les serveurs renvoient encore sont conservées (note « Conservée par Orbit »). Historique illisible : rien n'est remplacé, nouvel essai plus tard.
- THETA en plus sur une adresse Theta qui stake : expliqués comme « THETA obtenus en échangeant tes rewards TFUEL du staking ».

## Sauvegardes et nouvelle version (16/11/2026)
- Le fichier de sauvegarde s'appelle « Orbit-SAUVEGARDE-AAAA-MM-JJ.html » (titre d'onglet « Orbit — SAUVEGARDE du … »).
- Ouvrir une sauvegarde d'un double-clic affiche un bandeau : c'est la version d'Orbit du jour de la sauvegarde ; ouvrir l'Orbit le plus récent et y restaurer la sauvegarde. Une ancienne version ouverte après une plus récente dans le même navigateur est signalée aussi (date de fabrication retenue dans le navigateur).
- Glisser une sauvegarde n'importe où dans la fenêtre la restaure (après confirmation) ; textes de Réglages, du Dashboard vide, du guide et de « Comment ça marche » alignés.
- Notifications : le panneau est sorti de la barre latérale (plus aucun défilement horizontal de la barre) ; il se ferme d'un clic ailleurs ou avec Échap.

## Guide strict (14/11/2026)
- Guide de démarrage pas à pas : pendant le guide, seule la page utile à l'étape est accessible (menu verrouillé) ; « Étape suivante » s'active quand la tâche est faite (ou « plus tard » pour une étape facultative) ; retour possible uniquement vers les étapes faites ; barre de navigation fixe (bouton toujours au même endroit) ; « Quitter le guide » demande confirmation.

## Guide pas à pas (14/11/2026)
- Pied du guide fixe sur toutes les pages : « Étape suivante » toujours au même endroit, active quand la tâche est faite ; chaque étape ouvre elle-même sa page ; menu verrouillé jusqu'à la fin ; explications dépliables en haut de la page de l'étape.

## Dashboard, notifications, THETA (13/11/2026)
- Portfolio : « X reçus en staking · Y encore détenus » (avant : seul le reste détenu, présenté comme le total reçu) ; détail au survol.
- Dashboard plus visuel : pourcentage en pastille, barre de répartition du résultat, mini-graphique des 6 derniers mois de staking, deux pastilles sur la courbe ; explications au survol.
- Notifications : panneau ouvert à côté de la barre latérale (plus de défilement) ; fermeture durable selon le contenu (ne revient que si un élément nouveau apparaît) ; échec de synchro d'un wallet : une seule notification.
- THETA n'est plus jamais classé « airdrop » : l'airdrop de genèse n'est déduit que sur une chaîne Cosmos dont l'historique a été lu sans erreur.
- « Comment ça marche » mis à jour : comptes d'exchange et wallets sans lecture automatique, vaults, notifications, coût manquant, staking.

## Vaults et liens (13/11/2026)
- « Alimenté par mes rewards » limité à une date (par défaut le dernier dépôt connu) : un dépôt ultérieur payé en euros ou avec un autre token reprend son vrai coût ; date modifiable.
- Liens utiles modifiables : ajout immédiat, suppression, déplacement (glisser-déposer ou flèches), taille de tuile, retour aux liens d'origine ; enregistrés avec les réglages (et donc dans les sauvegardes).

## Noms des vaults (13/11/2026)
- Le libellé brut du contrat n'est plus affiché : nom par défaut « Hydro · <token déposé> » ; l'utilisateur choisit le profil parmi les appellations Hydro (Steady, Balanced, Frontier pour l'USDC ; ATOM ; BTC) ou saisit un nom libre, repris partout.

## Apparence (12/11/2026)
- Barre latérale élargie : tuiles en relief, planète de couleur par onglet, survol qui soulève, clic qui enfonce, onglet actif éclairé ; défilable sur écran peu haut.
- Lettrage « Orbit » en calligraphie avec étoile filante, plus grand.

## Vaults (12/11/2026)
- « Déclarer mes dépôts » (page du vault) : liste collée depuis l'interface du vault ; dépôts déjà connus conservés, manquants ajoutés sans doublon, parts inexpliquées réparties au prorata.
- « Ce vault est alimenté par mes rewards » : ses parts (et son token dédié) coûtent 0 €, le coût reste sur le token d'origine.
- Menu : pastille « à vérifier » retirée de l'onglet Transactions ; lien discret « à vérifier (n) » dans le sous-titre de la page, affiché seulement s'il en reste.
- Page d'un vault : panneau « Dans le vault » — déposé, valeur actuelle et gagné dans le token du vault (comme « Earned to date » sur l'interface du vault), calculés sur les parts dont le dépôt est connu.
- Token déposé non reconnu (« ERC20:0x… ») : nom repris de la part (ivUSDC → USDC) partout dans Orbit.

## Staking, saisies (12/11/2026)
- Gain latent d'une position partiellement « à coût manquant » : calculé sur les lots connus (avant : les lots sans coût comptaient à 0 € et gonflaient le gain) ; mention « sur les lots connus » (Portfolio et page du token).
- Sous-titre des vaults : nom lisible pour un token non reconnu, texte tronqué proprement (complet au survol).
- « Ton staking » : la valeur de chaque ligne est celle de la part STAKÉE (avant : valeur totale du token) ; la valeur totale reste visible au survol.
- Opérations saisies d'un compte : boutons « Modifier » et « Supprimer » visibles sur chaque ligne.
- Compte calculé (exchange, TAO) : le tableau générique qui répétait celui du compte n'est plus affiché.

## Saisies, liens (11/11/2026)
- « Tes saisies manuelles » (page Importer) : toutes les saisies, décrites en clair, ajout (euros ou crypto contre crypto, transfert ; tout wallet), modification, suppression une par une ou en sélection ; lien depuis « Tu as versé → Saisies manuelles ».
- Page « Liens utiles » : tuiles « planètes » en puzzle (Keplr, Mintscan, OKX, TradingView, Forum Cosmos, DefiLlama, Cosmos, Bedrock).
- Panneau « D'où vient ton prix de revient » retiré de la page token (détail approximatif avec un historique incomplet).

## Notifications (11/11/2026)
- Plus aucune notification dans les pages : cloche « Notifications » dans la barre latérale (compteur, panneau dépliable).
- Chaque notification mène à l'endroit où la régler ; × la ferme définitivement (elle ne revient que si son contenu change).
- Moins de bruit : plus de question « envoi vers OKX ? » (bouton conservé dans Transactions), poussières (< seuil des petits montants) ignorées, un token une seule fois, doublons de texte supprimés.

## Comptes d'exchange (10/11/2026)
- Imports : sélection un par un (ou tous) et suppression définitive (l'import actif est d'abord annulé ; fichier d'origine effacé ; réimport ultérieur sans doublon).
- « Ajouter une opération » : onglet « Transfert » (envoyé vers ce compte depuis un wallet, ou l'inverse) ; liste des opérations saisies sur le compte, modifiables et supprimables.
- Wallet Bittensor (TAO) : adresse validée ; contenu calculé d'après les opérations et contrôlé avec le solde relevé (pas de lecture automatique) ; cours TAO via CoinGecko.
- « Ajouter une opération » sur un compte : « j'ai donné… j'ai reçu… » (achat, vente ou échange déduits).
- Saisie manuelle doublée par un import ou une synchro : comptée une seule fois.
- Adresses de dépôt facultatives ; Orbit propose « vers ton compte ? » pour chaque envoi récent vers une adresse inconnue (réponse retenue).
- Lettrage « Orbit » calligraphique, plus grand.
- Envoi vers mon compte d'exchange : bouton « vers mon compte d'exchange ? » sur chaque envoi (Transactions) ; adresse de dépôt mémorisée → envois suivants reconnus automatiquement ; adresses de dépôt saisissables à l'avance sur le compte (Wallets) ; annulable.
- Compte d'exchange **actif** (OKX…) : créé depuis « Ajouter un wallet » ; ses avoirs, calculés d'après ses mouvements, comptent dans la valeur. Un compte clôturé (Binance) reste inactif.
- Contrôle de solde : le solde relevé sur l'exchange est comparé au calcul d'Orbit ; tout écart est signalé.
- Une saisie est enregistrée 150 ms après (au lieu de 1 s) : fermer Orbit juste après ne fait rien perdre ; seules les rafales d'une synchro restent regroupées.
- Apparence : fond d'écran et code couleur d'origine rétablis ; lettrage ORBIT façon graffiti.

## Refonte professionnelle (branche `refonte/pro`, novembre 2026)
### Calculs (avant → après documentés dans docs/refonte/VERIFICATION_CALCULS.md)
- Frais payés dans un autre token (BNB) inclus dans le coût d'acquisition (C1).
- Années et mois découpés à l'heure de Paris (C2).
- Taux d'imposition de l'année depuis une source unique datée : le « 31,4 % » affiché était faux pour les gains 2023-2024 (C3).
- Un reste calculé sur un exchange n'explique plus un solde on-chain (C4).
- Coût d'acquisition manquant signalé et exclu du PRU ; écarts non expliqués affichés (C5).
- Méthode de PRU unique (C6).
- Barrière de lecture : plus d'état intermédiaire affiché pendant un rebuild.
### Fiabilité et dette
- Jeu de données de référence calculé à la main, tests de caractérisation, 7 modules de domaine extraits d'`app.ts`.
- 65 erreurs avalées remplacées par un enregistrement visible dans le diagnostic.
- Restes de la page Analytics retirés ; CSP `img-src` restreinte.
- Parcours navigateur versionnés (`tests/e2e/`) ; gels pendant une synchro : 3,3 s → 0,6 s.
### Interface
- Fond uni, une seule couleur d'accent, ni dégradés, ni flous, ni ombres, ni émojis ; chiffres tabulaires ; anneau de répartition plat ; nouveau logo.
