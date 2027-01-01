import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "../context";
import { tr } from "../i18n";

/**
 * « Comment Orbit calcule » : chaque chiffre de l'application expliqué simplement —
 * la règle, un exemple, et ses limites. Chaque section a une ancre (#/methode/<id>)
 * pour que les liens « Comment c'est calculé ? » y mènent directement.
 */
const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "attention",
    title: tr("À lire : les points à surveiller"),
    body: (
      <>
        <p>{tr("Ce qu'Orbit ne peut pas deviner à ta place. Deux minutes de lecture évitent la plupart des erreurs.")}</p>
        <h4>{tr("Pour un suivi juste")}</h4>
        <ul className="methode-list">
          <li><strong>{tr("Ajoute tous tes wallets et tous tes comptes.")}</strong>{tr(" Un wallet oublié fausse tes soldes, ton prix d'achat et la valeur utilisée pour l'impôt.")}</li>
          <li><strong>{tr("Importe l'historique complet de chaque plateforme,")}</strong>{tr(" depuis l'ouverture du compte et pas seulement l'année en cours. Sinon, des achats manquent.")}</li>
          <li><strong>{tr("Complète les coûts manquants.")}</strong>{tr(" Une crypto reçue sans prix d'achat connu est signalée et exclue de ton prix moyen. Indique son prix si tu le connais.")}</li>
          <li><strong>{tr("Compare le solde de tes comptes d'exchange.")}</strong>{tr(" Orbit les calcule d'après tes relevés. Recopie le solde affiché par la plateforme (page Wallets) : l'écart apparaît tout de suite.")}</li>
          <li><strong>{tr("N'ajoute pas deux fois le même argent.")}</strong>{tr(" Un virement qui a payé un achat déjà suivi n'est pas à saisir dans Mes versements.")}</li>
          <li><strong>{tr("Laisse finir la première lecture.")}</strong>{tr(" Un wallet avec beaucoup d'historique ou de staking, surtout sur Solana, peut demander plusieurs synchros. Ses chiffres ne sont sûrs qu'à la fin.")}</li>
          <li><strong>{tr("Sauvegarde toi-même.")}</strong>{tr(" Orbit n'envoie rien sur un serveur : sans sauvegarde, un téléphone perdu ou une désinstallation efface tout.")}</li>
        </ul>
        <h4>{tr("Pour tes impôts en France")}</h4>
        <ul className="methode-list">
          <li><strong>{tr("Payer en crypto compte comme une vente.")}</strong>{tr(" Orbit ne peut pas deviner qu'un envoi est un paiement : sans indication, il le traite comme un simple transfert, sans impôt. Ouvre la transaction, puis « Paiement, NFT ou don ? ».")}</li>
          <li><strong>{tr("Signale aussi les dons, faits ou reçus.")}</strong>{tr(" Un don fait réduit ton prix d'achat total, un don reçu l'augmente. Oublier un don fait te ferait déclarer trop peu.")}</li>
          <li><strong>{tr("Échanger une crypto contre une autre n'est pas imposable,")}</strong>{tr(" même contre un stablecoin. Revenir en euros l'est.")}</li>
          <li><strong>{tr("Acheter un NFT en crypto compte comme une vente depuis 2026.")}</strong>{tr(" Le revendre se déclare à part, selon ce qu'il représente. Orbit te propose les achats qu'il reconnaît ; les autres s'indiquent dans la transaction.")}</li>
          <li><strong>{tr("Actions en jetons, prêts et garanties : vérifie.")}</strong>{tr(" Échanger une crypto contre une action en jeton est imposable. Prêter ou mettre en garantie des cryptos peut l'être aussi, si elles changent de propriétaire. Orbit les traite comme des échanges entre cryptos.")}</li>
          <li><strong>{tr("Le seuil de 305 € vaut pour tout le foyer.")}</strong>{tr(" Orbit ne connaît que tes comptes : si ton conjoint vend aussi, additionnez vos ventes.")}</li>
          <li><strong>{tr("Déclare tes comptes ouverts à l'étranger,")}</strong>{tr(" même sans vente et même clos dans l'année (formulaire 3916-bis). Vérifie la société dans tes conditions générales.")}</li>
          <li><strong>{tr("Choisis comment compter ton staking.")}</strong>{tr(" L'administration le classe en revenus à la réception. L'autre choix d'Orbit, un prix d'achat de 0 €, s'en écarte.")}</li>
          <li><strong>{tr("Les futures se déclarent à part,")}</strong>{tr(" selon des règles qui dépendent de ta situation.")}</li>
          <li><strong>{tr("Un oubli les années passées ?")}</strong>{tr(" Un guichet des impôts est ouvert du 1er janvier au 31 décembre 2027 pour régulariser, avec des pénalités réduites. L'impôt reste dû.")}</li>
          <li><strong>{tr("Relis avant de déclarer.")}</strong>{tr(" Orbit t'aide et te donne des justificatifs, mais ne remplace pas un conseil fiscal.")}</li>
        </ul>
      </>
    ),
  },
  {
    id: "verse",
    title: tr("Tu as versé"),
    body: (
      <>
        <p>{tr("La somme de tes achats, plus les versements que tu saisis dans Mes versements. Un versement ne crée aucun achat.")}</p>
        <p>{tr("Tes achats")} · {tr("La somme des ")}<strong>{tr("euros sortis de ta banque")}</strong>{tr(" pour acheter des cryptos, frais compris : achats sur Binance, SwissBorg, par carte (MoonPay…). Les euros récupérés par une vente sont déduits.")}</p>
        <p className="ex">{tr("Exemple : 1 000 € versés sur Binance, dont 10 € de frais → 1 000 € versés.")}</p>
        <p className="lim">{tr("Les versements que tu saisis s'ajoutent à tes achats. Un virement qui a payé un achat déjà suivi serait compté deux fois : dans ce cas, choisis « Liste complète » dans Mes versements.")}</p>
      </>
    ),
  },
  {
    id: "valeur",
    title: tr("Valeur de tes adresses"),
    body: (
      <>
        <p>{tr("Pour chaque wallet : les soldes ")}<strong>{tr("lus directement sur la blockchain")}</strong>{tr(" (disponible + staké + en cours de déstaking) × le cours actuel. Les rewards pas encore réclamés ne sont pas comptés (ils ne t'appartiennent qu'une fois versés).")}</p>
        <p><strong>{tr("Comptes d'exchange actifs")}</strong>{tr(" (OKX…) : un exchange ne se lit pas sur une blockchain. Ce que le compte contient est ")}<strong>{tr("calculé d'après ses mouvements")}</strong>{tr(" (achats, dépôts depuis tes wallets, retraits, ventes), puis valorisé au cours actuel. Un envoi de ton wallet vers ton compte est un transfert : il garde son prix de revient, ce n'est pas une vente. Pour qu'Orbit le sache, clique « vers mon compte d'exchange ? » sur l'envoi (Transactions). Une adresse de dépôt stable peut aussi être enregistrée (facultatif). Achats, ventes et échanges sur le compte se saisissent avec « Ajouter une opération » (« j'ai donné… j'ai reçu… ») ; si tu importes plus tard un relevé, une opération déjà saisie n'est pas comptée deux fois.")}</p>
        <p className="lim">{tr("La valeur lue sur tes adresses ne dépend d'aucun calcul d'historique : c'est la plus fiable. Celle d'un compte d'exchange dépend de la saisie complète de ses mouvements : recopie le solde affiché par l'exchange (page Wallets) pour le contrôler, Orbit signale tout écart. Un compte clôturé se décoche (« compte actif »). Les tokens sans prix connu valent 0.")}</p>
      </>
    ),
  },
  {
    id: "resultat",
    title: tr("Ton résultat et d'où il vient"),
    body: (
      <>
        <p><strong>{tr("Résultat = valeur de tes adresses − ce que tu as versé.")}</strong>{tr(" Les montants saisis dans Mes versements s'ajoutent à ce que tu as versé, ou le remplacent si tu as choisi « Liste complète ». La valeur inclut alors aussi les euros connus sur tes comptes actifs, au plus à hauteur des versements ajoutés.")}</p>
        <p>{tr("Le détail par token explique le résultat calculé à partir des achats nets.")}</p>
        <ul>
          <li><strong>{tr("Tokens détenus")}</strong>{tr(" : pour chaque token détenu, valeur − prix de revient.")}</li>
          <li><strong>{tr("Trading de contrats perpétuels")}</strong>{tr(" : USDC gagnés ou perdus (dYdX, Hyperliquid) × cours de l'USDC ce jour-là.")}</li>
          <li><strong>{tr("Ventes et frais")}</strong>{tr(" : tout le reste — pertes ou gains réalisés en vendant, frais, et coût des tokens partis vers une adresse non suivie (ou dont l'arrivée n'est pas visible).")}</li>
        </ul>
        <p className="lim">{tr("La répartition entre ces lignes dépend de la règle « payé avec mes rewards » ; le total, jamais.")}</p>
      </>
    ),
  },
  {
    id: "prix-de-revient",
    title: tr("Prix de revient (payé / avec le staking)"),
    body: (
      <>
        <p>{tr("Méthode unique : ")}<strong>{tr("coût moyen pondéré, frais inclus")}</strong>{tr(" (y compris les frais payés dans un autre token, comme le BNB). Les tokens à ")}<strong>{tr("coût d'acquisition manquant")}</strong>{tr(" (arrivés sans achat retrouvé) sont exclus du calcul et signalés : jamais comptés comme gratuits.")}</p>
        <p><strong>{tr("Payé")}</strong>{tr(" : ce que tu as payé en moyenne pour chaque token acheté. ")}<strong>{tr("Avec le staking")}</strong>{tr(" (« revient » dans « Tes tokens ») : ce coût total réparti sur tous tes tokens, y compris ceux reçus gratuitement (rewards, airdrops). Tu es gagnant quand le cours dépasse ce chiffre.")}</p>
        <p className="ex">{tr("Exemple : 1 000 ATOM achetés 3 000 € (3 €) + 200 ATOM de rewards → payé 3 €, avec le staking 3 000 € ÷ 1 200 = 2,50 €.")}</p>
        <h4>{tr("Échanges entre cryptos")}</h4>
        <p>{tr("Le token reçu reprend ce que t'avait coûté le token donné, en euros réellement versés (report du coût) : c'est aussi la logique de l'impôt français. C'est la seule méthode d'Orbit : ton prix de revient ne dépend d'aucun réglage.")}</p>
        <h4>{tr("Coût moyen")}</h4>
        <p>{tr("Tous les tokens identiques sont dans un même « sac » au même coût moyen ; un échange emporte ce coût moyen, quelle que soit l'origine des tokens.")}</p>
        <h4>{tr("Règle « payé avec mes rewards »")}</h4>
        <p>{tr("Activable token par token : un échange prend d'abord dans tes tokens gratuits (coût 0), puis dans tes tokens achetés. Le token reçu apparaît alors gratuit, et le prix de revient du reste remonte un peu. Le coût total ne change pas.")}</p>
        <p className="lim">{tr("Gain ou perte d'un token : calculé sur les lots dont le coût est connu. Les tokens à coût d'acquisition manquant n'y entrent pas (« sur les lots connus »).")}</p>
      </>
    ),
  },
  {
    id: "staking",
    title: tr("Revenus de staking"),
    body: (
      <>
        <p>{tr("Seuls les ")}<strong>{tr("rewards réels")}</strong>{tr(" (datés, trouvés dans ton historique) sont comptés, à leur valeur le jour de la réception — qu'ils aient été gardés, échangés ou recompoundés.")}</p>
        <p><strong>{tr("Tokens gagnés par mois")}</strong>{tr(" (accueil) : pour chaque mois, les tokens versés par le staking (claims et retraits automatiques), corrigés de ce qui restait à réclamer au début et à la fin du mois, lus sur la chaîne. Rien n'est réparti : un mois passé ne bouge plus. Hauteur des barres = leur valeur au cours d'aujourd'hui ; survole ou touche une barre pour les quantités de chaque token et les plus gros versements du mois.")}</p>
        <p><strong>{tr("Gagnés ce mois-ci")}</strong>{tr(" : même règle, du 1er du mois à maintenant — versés depuis le 1er + à réclamer maintenant − ce qui était à réclamer le 1er (Orbit le relève à chaque synchro).")}</p>
        <p className="ex">{tr("Exemple : 40 ATOM à réclamer le 1er, un claim de 45 le 3, 12 à réclamer le 16 → 45 + 12 − 40 = 17 ATOM gagnés ce mois-ci.")}</p>
        <p>{tr("Sur le tableau de bord, ils sont montrés ")}<strong>{tr("en tokens accumulés")}</strong>{tr(" (ce mois-ci, puis sur 12 mois) : c'est ce que tu gardes vraiment. L'euro, à la réception, vient en second.")}</p>
        <ul>
          <li><strong>{tr("Rendement réel")}</strong>{tr(" : rewards reçus sur 12 mois ÷ quantité stakée moyenne, ramené à l'année, mesuré uniquement sur les adresses où le token est staké et seulement s'il y a assez de données (au moins 3 rewards sur un mois).")}</li>
          <li><strong>{tr("Rythme estimé")}</strong>{tr(" : quantité stakée × rendement mesuré.")}</li>
          <li><strong>{tr("À réclamer")}</strong>{tr(" : rewards gagnés mais pas encore versés, lus à chaque synchro.")}</li>
        </ul>
        <p className="lim">{tr("Quand l'historique ancien manque, les rewards anciens sont ")}<strong>{tr("estimés")}</strong>{tr(" d'après tes soldes (voir « Corrections d'après tes soldes ») : ils n'ont pas de date, et ne figurent dans aucun mois ni aucune année — les totaux sont alors un minimum, signalé sous le graphique.")}</p>
      </>
    ),
  },
  {
    id: "staking-portfolio",
    title: tr("Ton staking (Portfolio) et rewards en cours"),
    body: (
      <>
        <p>{tr("Pour chaque token : la part ")}<strong>{tr("disponible")}</strong>, <strong>{tr("stakée")}</strong>, <strong>{tr("en cours de déstaking")}</strong>{tr(" (avec sa date de retour, lue sur la blockchain) et les ")}<strong>{tr("rewards à réclamer")}</strong>{tr(", adresse par adresse. Les tokens de staking liquide (stETH, stATOM…) sont comptés comme stakés : ils rapportent en permanence. Le montant en euros de chaque ligne est celui de la ")}<strong>{tr("part stakée")}</strong>{tr(" (la valeur totale du token apparaît au survol).")}</p>
        <p><strong>{tr("↻ restake auto")}</strong>{tr(" : pastille affichée quand ton adresse a autorisé un robot (REStake…) à restaker tes rewards (autorisation lue sur la blockchain). Orange quand l'autorisation expire dans moins de 30 jours.")}</p>
        <p className="lim">{tr("Relu à chaque synchro. Theta ne donne pas de date de retour (seulement un numéro de bloc).")}</p>
      </>
    ),
  },
  {
    id: "aave",
    title: tr("Aave (prêts et emprunts)"),
    body: (
      <>
        <p><strong>{tr("Dépôt")}</strong>{tr(" : ce que tu déposes sur Aave devient un « aToken » (aEthUSDC, aArbWETH…), compté au prix du token d'origine. Le dépôt et le retrait sont des échanges qui gardent ton coût d'origine.")}</p>
        <p><strong>{tr("Intérêts")}</strong>{tr(" : le solde de l'aToken grossit chaque seconde, sans transaction. La différence avec ce que tu as déposé est comptée comme des intérêts (revenu, coût 0), visibles avec tes revenus.")}</p>
        <p><strong>{tr("Emprunt")}</strong>{tr(" : la dette (intérêts compris, lue sur la blockchain) n'est pas un avoir : elle est ")}<strong>{tr("déduite de ta valeur")}</strong>{tr(" et affichée sous « Valeur aujourd'hui ». Les tokens empruntés ont pour coût leur valeur du jour et ne comptent pas dans « Tu as versé ».")}</p>
        <p className="lim">{tr("Les dates exactes des intérêts ne sont pas connues (ils s'accumulent en continu) : ils sont répartis sur la période. La courbe passée ne connaît pas tes anciennes dettes : seule la valeur d'aujourd'hui les déduit.")}</p>
      </>
    ),
  },
  {
    id: "corrections",
    title: tr("Corrections d'après tes soldes"),
    body: (
      <>
        <p>{tr("Après chaque synchro, Orbit compare ce que ton historique explique avec ce que tes adresses contiennent réellement :")}</p>
        <ul>
          <li><strong>{tr("Plus de tokens que prévu, sur une adresse qui stake")}</strong>{tr(" : rewards anciens non retrouvés, plafonnés à ce que ton staking a pu rapporter (20 %/an au plus). Ils sont étalés mois par mois, de la première arrivée visible du token jusqu'à aujourd'hui.")}</li>
          <li><strong>{tr("Plus de tokens que prévu, sinon")}</strong>{tr(" : « origine à justifier » (achat ou transfert non retrouvé). Leur coût d'acquisition est ")}<strong>{tr("manquant")}</strong>{tr(" : ils ne sont ni gratuits ni comptés dans le prix de revient, et ils sont signalés (cloche des notifications).")}</li>
          <li><strong>{tr("Airdrop « de genèse »")}</strong>{tr(" (ex. ATONE reçu au lancement d'AtomOne) : seulement sur une chaîne Cosmos dont l'historique a été lu sans erreur. Jamais sur Theta, ni si l'historique est indisponible.")}</li>
          <li><strong>{tr("Un solde n'est expliqué que par un départ prouvé")}</strong>{tr(" (retrait réel, transfert saisi) — jamais par un reste calculé sur un exchange, qui est signalé « écart non expliqué ».")}</li>
          <li><strong>{tr("Moins de tokens que prévu")}</strong>{tr(" : partis vers une adresse non suivie.")}</li>
        </ul>
        <p className="lim">{tr("Ces corrections disparaissent d'elles-mêmes quand l'historique complet est retrouvé (relecture, export d'adresse, export Ledger Live).")}</p>
      </>
    ),
  },
  {
    id: "rapprochements",
    title: tr("Rapprochements (transferts et échanges)"),
    body: (
      <>
        <ul>
          <li><strong>{tr("Transfert entre tes adresses")}</strong>{tr(" : même token sorti d'un wallet et arrivé sur un autre → simple déplacement, ni vente ni achat.")}</li>
          <li><strong>{tr("Retrait d'une plateforme")}</strong>{tr(" (Binance…) relié à l'arrivée sur ton adresse.")}</li>
          <li><strong>{tr("Échange entre chaînes connu de Skip:Go")}</strong>{tr(" : Skip donne la transaction d'arrivée exacte → appariement certain.")}</li>
          <li><strong>{tr("Sinon")}</strong>{tr(" : envoi d'un token puis arrivée d'un autre de même valeur (à 15 % près), dans l'heure (10 minutes sous 50 €) → échange.")}</li>
        </ul>
        <p className="lim">{tr("Les rapprochements sont refaits entièrement à chaque import, synchro ou arrivée de nouveaux prix, dans un ordre fixe : le résultat ne dépend jamais de l'ordre dans lequel tu as importé tes fichiers. Une même transaction (même hash) n'est jamais comptée deux fois.")}</p>
      </>
    ),
  },
  {
    id: "comptes",
    title: tr("Comptes d'exchange et wallets sans lecture automatique"),
    body: (
      <>
        <p>{tr("OKX et les autres exchanges ne se lisent pas automatiquement : leur contenu est ")}<strong>{tr("calculé d'après tes saisies")}</strong>{tr(". Sur le compte (Wallets), « Ajouter une opération » :")}</p>
        <ul>
          <li><strong>{tr("Achat, vente, échange")}</strong>{tr(" : « j'ai donné… j'ai reçu… ». Euros donnés → achat ; euros reçus → vente ; un token contre un autre → échange (le token reçu reprend le coût du token donné).")}</li>
          <li><strong>{tr("Transfert")}</strong>{tr(" : envoyé vers ce compte depuis un de tes wallets, ou l'inverse. Les tokens restent à toi, avec leur prix de revient.")}</li>
        </ul>
        <p>{tr("Toutes tes saisies se retrouvent dans Transactions → filtre « Saisies » : un clic sur une ligne pour la modifier ou la supprimer. Si tu importes plus tard un relevé contenant la même opération (même compte, même token, même quantité à 0,5 % près, à 36 h près), elle n'est comptée qu'une fois. Un envoi de ton wallet vers ton compte peut aussi être rattaché d'un clic (« vers mon compte d'exchange ? », dans Transactions).")}</p>
        <p className="lim">{tr("Un compte clôturé se décoche (« compte actif ») : ses avoirs ne comptent plus. « Contrôler avec le solde affiché » (facultatif) compare le calcul au solde de l'exchange et signale un écart.")}</p>
      </>
    ),
  },
  {
    id: "vaults",
    title: tr("Vaults (Hydro…)"),
    body: (
      <>
        <p>{tr("Tu détiens des ")}<strong>{tr("parts")}</strong>{tr(" du vault ; chaque part vaut un peu plus avec le temps. Orbit lit la valeur d'une part sur le contrat et affiche, sur la page du vault :")}</p>
        <ul>
          <li><strong>{tr("Déposé")}</strong>{tr(" : somme de tes dépôts moins tes retraits, dans le token du vault (USDC…).")}</li>
          <li><strong>{tr("Valeur actuelle")}</strong>{tr(" : parts × valeur d'une part.")}</li>
          <li><strong>{tr("Gagné dans le vault")}</strong>{tr(" : valeur − déposé (comme « Earned to date » sur l'interface du vault).")}</li>
        </ul>
        <p>{tr("Dépôts anciens introuvables : « Déclarer mes dépôts » (copie de l'historique du vault). Payés avec tes rewards : « Ce vault est alimenté par mes rewards », ")}<strong>{tr("jusqu'à une date")}</strong>{tr(" — les parts de ces dépôts coûtent 0 € et le coût reste sur le token d'origine ; un dépôt postérieur (euros, autre token) reprend son vrai coût.")}</p>
        <p><strong>{tr("hATOM n'est pas un vault")}</strong>{tr(" : c'est le token de staking liquide d'ATOM de Hydro. Ton nombre de hATOM ne bouge pas ; c'est le taux de change (lu sur le contrat de Hydro : 1 hATOM = x ATOM) qui monte avec les rewards. Sa page montre ce taux, ce que valent tes hATOM en ATOM et le gain depuis ton échange ATOM → hATOM ; le gain du mois apparaît dans « Gagnés ce mois-ci », sans être un revenu imposable (aucun token versé).")}</p>
        <p className="lim">{tr("Le nom du vault suit les appellations de Hydro (Steady, Balanced, Frontier…) : tu choisis le tien une fois sur sa page. Sans dépôt connu, les parts sont « à coût manquant ».")}</p>
      </>
    ),
  },
  {
    id: "perps",
    title: tr("Trading de contrats perpétuels"),
    body: (
      <>
        <p>{tr("Les plateformes (dYdX, Hyperliquid) donnent ton résultat ")}<strong>{tr("en USDC, jour par jour")}</strong>{tr(" : positions, frais et financement. Orbit le convertit en euros au cours de l'USDC de chaque jour.")}</p>
        <p className="lim">{tr("Ce chiffre ne dépend pas du prix d'achat de tes USDC : il reste stable d'une version à l'autre. L'historique de trading est relu au plus une fois par jour (sauf compte avec des fonds).")}</p>
      </>
    ),
  },
  {
    id: "courbe",
    title: tr("Courbe « Évolution »"),
    body: (
      <>
        <p>{tr("Pour chaque date : les quantités que tu détenais × le cours de ce jour-là. Le dernier point est exactement la valeur du tableau de bord.")}</p>
        <ul>
          <li>{tr("Un token ")}<strong>{tr("sans cours connu")}</strong>{tr(" ce jour-là est compté à son prix de revient (la courbe ne s'effondre pas quand un prix manque).")}</li>
          <li>{tr("Un retrait de plateforme dont l'arrivée n'est pas visible reste compté « en transit » à partir du jour du retrait.")}</li>
        </ul>
      </>
    ),
  },
  {
    id: "historique",
    title: tr("Synchronisation et historique"),
    body: (
      <>
        <p>{tr("Orbit lit tes adresses directement sur les blockchains, sur des serveurs publics. Il les teste tous et garde celui qui remonte le plus loin (envois et réceptions), puis lit l'historique bloc par bloc en restant sur ce serveur.")}</p>
        <p>{tr("La synchro se lance ")}<strong>{tr("quand tu appuies sur « Synchroniser »")}</strong>{tr(" (ou, sur téléphone, quand tu tires la page vers le bas alors qu'elle est tout en haut), et jamais toute seule. « Arrêter » interrompt la synchro sans rien compter comme un échec : elle reprend au même point la fois suivante. La relecture de l'historique ancien, quand elle est utile, t'est proposée par une notification : tu la lances quand tu veux.")}</p>
        <p>{tr("Une chaîne fermée (Stargaze, migrée sur le Cosmos Hub ; Evmos ; Umee) n'est plus lue : ses wallets sont retirés de ta liste, historique conservé, et une notification le dit. dYdX : la valeur de ton compte de trading vient du service de dYdX ; s'il refuse l'accès depuis ton pays ou ne répond pas, Orbit lit tes USDC directement sur la chaîne et le signale.")}</p>
        <p className="lim">{tr("Les serveurs publics effacent leur historique ancien au bout de quelques mois. Ce qu'Orbit a déjà lu est gardé chez toi (d'où l'importance des sauvegardes) ; pour l'historique plus ancien : exports d'adresse (stake.tax…), export Ledger Live, ou nœud d'archive. Réglages → Avancé → Historique ancien montre chaque serveur essayé et jusqu'où il remonte.")}</p>
      </>
    ),
  },
  {
    id: "affichage",
    title: tr("Petits montants et tokens masqués"),
    body: (
      <>
        <p>{tr("Le seuil « masquer les montants inférieurs à… » cache des listes les tokens qui valent moins que ce seuil ")}<strong>{tr("aujourd'hui")}</strong>{tr(". Les tokens sans prix (souvent du spam reçu sans le demander) sont masqués aussi.")}</p>
        <p className="lim">{tr("C'est uniquement de l'affichage : rien n'est retiré des calculs ni des totaux.")}</p>
      </>
    ),
  },
  {
    id: "notifications",
    title: "Notifications",
    body: (
      <>
        <p>{tr("Regroupées dans la ")}<strong>{tr("cloche")}</strong>{tr(" (en haut à droite sur téléphone, en bas de la barre latérale sur PC), jamais dans les pages, et seulement l'important. Un appui sur une notification mène à l'endroit où la régler ; × la ferme ")}<strong>{tr("pour de bon")}</strong>{tr(" : elle ne revient que si quelque chose de nouveau apparaît. « Tout effacer » les ferme toutes d'un coup. Seul le rappel de sauvegarde revient une fois par mois.")}</p>
        <p>{tr("Une coupure de réseau pendant une synchro donne une seule notification (pas une par wallet), et un arrêt voulu n'en donne aucune. Les messages en bas de l'écran disparaissent seuls au bout de quelques secondes ; ils restent relisibles dans la cloche, rubrique « Messages récents ». Le point « Prix » en haut indique si les cours sont à jour (un appui les met à jour).")}</p>
        <p className="lim">{tr("Les montants sous le seuil des petits montants (1 € par défaut) ne sont jamais signalés.")}</p>
      </>
    ),
  },
  {
    id: "collection",
    title: tr("Collection (NFT)"),
    body: (
      <>
        <p>{tr("Les NFT détenus par tes adresses, lus sur la blockchain : ")}<strong>{tr("Stargaze")}</strong>{tr(" — dont les collections ont migré en 2026 vers le ")}<strong>{tr("Cosmos Hub")}</strong>{tr(" : Orbit lit ton adresse cosmos1… sur le Hub et ton ancienne adresse stars1… (même clé, l'une déduite de l'autre). Sur le Hub et sur chaque autre chaîne Cosmos où tu as une adresse (Osmosis, Juno, Neutron…, y compris les adresses de même clé), Orbit recense lui-même toutes les collections NFT existantes et demande à chacune lesquels tu détiens : rien à saisir et ")}<strong>{tr("Ethereum, Base, Arbitrum")}</strong>{tr(" (indexeur public Blockscout).")}</p>
        <p>{tr("Stargaze : Orbit retrouve dans ton historique les collections reçues (achat, transfert, mint), puis chaque collection dit elle-même lesquels tu détiens encore. Le ")}<strong>{tr("prix payé")}</strong>{tr(" est lu dans la transaction d'arrivée (STARS ou ATOM dépensés, frais de réseau retirés).")}</p>
        <p className="lim">{tr("Aucune valeur n'est donnée aux NFT (pas de prix fiable : un NFT ne se revend pas forcément) ; ils ne comptent ni dans le portefeuille ni dans le résultat. Lecture mémorisée 6 heures (« Relire » pour forcer). Fiscalité des NFT : à voir avec un professionnel si tu en as revendu.")}</p>
      </>
    ),
  },
  {
    id: "fiscalite",
    title: tr("Fiscalité (France)"),
    body: (
      <>
        <p>{tr("Seules les ")}<strong>{tr("cessions")}</strong>{tr(" sont imposables : vente contre des euros, ou paiement d'un bien ou d'un service. Les échanges entre cryptos, y compris contre un stablecoin, ne le sont pas (sursis d'imposition, article 150 VH bis).")}</p>
        <p><strong>{tr("Plus-value d'une cession = prix de cession − (prix total d'acquisition × prix de cession ÷ valeur globale de ton portefeuille au moment de la cession)")}</strong>{tr(". Le prix total d'acquisition, ce sont tes euros versés, diminués de la part déjà « consommée » par tes cessions précédentes.")}</p>
        <p className="lim">{tr("Le trading de produits dérivés (contrats perpétuels) relève d'un régime distinct : à valider avec un professionnel. Orbit t'aide à déclarer et à justifier ; il ne remplace pas un conseil fiscal.")}</p>
      </>
    ),
  },
  {
    id: "dossier",
    title: tr("Rapport et dossier fiscal"),
    body: (
      <>
        <p>{tr("Le ")}<strong>{tr("rapport PDF")}</strong>{tr(" reprend ce qu'il faut déclarer, puis les justificatifs : cessions imposables, échanges non imposables (avec la mention des stablecoins), euros versés, soldes au 31 décembre, wallets et comptes, trading de dérivés. Le ")}<strong>{tr("dossier complet")}</strong>{tr(" y ajoute les tableaux détaillés et tes relevés d'origine.")}</p>
        <p className="lim">{tr("« Adresses masquées » (par défaut) : adresses remplacées par « Adresse n°… », hashes et liens d'explorateur retirés, relevés non joints — pour partager. La version complète reste ta meilleure preuve : garde-la pour toi.")}</p>
      </>
    ),
  },
  {
    id: "donnees",
    title: tr("Tes données et les sauvegardes"),
    body: (
      <>
        <p>{tr("Tout reste sur ton appareil (PC ou téléphone), dans le dossier de l'application : rien n'est envoyé à un serveur Orbit. Orbit n'interroge que des services publics (blockchains, prix, Skip:Go) avec tes ")}<strong>{tr("adresses publiques")}</strong>{tr(" ou des hashes de transactions.")}</p>
        <p>{tr("Une sauvegarde est ")}<strong>{tr("un fichier")}</strong>{tr(" « Orbit-donnees-")}<em>{tr("date")}</em>{tr(".json » : toutes tes données, y compris l'historique déjà récupéré et tes fichiers d'origine. Réglages → Tes données → ")}<strong>{tr("Sauvegarder")}</strong>{tr(" : Orbit te demande où l'enregistrer (clé USB, cloud, dossier du téléphone…). ")}<strong>{tr("Restaurer")}</strong>{tr(" (Réglages, ou dès la 1re étape du guide ; sur PC tu peux aussi glisser le fichier dans la fenêtre) remplace tout par son contenu. Les sauvegardes faites avec l'ancienne version HTML sont acceptées, sur PC comme sur téléphone : c'est ainsi qu'on passe ses données d'un appareil à l'autre.")}</p>
        <p>{tr("Sur téléphone, la sauvegarde est le fichier ")}<strong>{tr("« Orbit-sauvegarde-<date>.orbit »")}</strong>{tr(" (chiffré par ton mot de passe), à ranger par exemple sur Google Drive. Sur PC, « Sauvegarder » enregistre une copie chiffrée sur Drive et une en clair sur le PC (dossiers choisis dans Réglages). ")}<strong>{tr("Jamais de sauvegarde automatique")}</strong>{tr(" : seulement quand tu cliques, ou si tu réponds « Oui » quand Orbit te le propose à la fermeture. Le nombre de copies gardées est enregistré dans tes données ; les dossiers et le mot de passe restent propres à chaque appareil.")}</p>
        <p><strong>{tr("Nouvelle version d'Orbit ?")}</strong>{tr(" Installe-la par-dessus l'ancienne (PC : le nouvel installateur ; téléphone : le nouvel APK) : tes données sont conservées. La version ouverte est affichée en bas à gauche (sous le logo sur téléphone).")}</p>
        <p><strong>{tr("L'historique déjà lu est gardé pour toujours.")}</strong>{tr(" Les transactions sont immuables : une fois lues, Orbit les enregistre et ne les efface plus, même quand les serveurs publics les oublient. Une relecture complète d'un wallet ne supprime rien avant d'avoir re-téléchargé, et garde les transactions anciennes que les serveurs ne fournissent plus (note « Conservée par Orbit »).")}</p>
        <p className="lim">{tr("Désinstaller Orbit (ou effacer les données de l'application sur le téléphone) efface tes données : seule une sauvegarde permet de tout retrouver, y compris l'historique ancien que les serveurs n'ont peut-être plus.")}</p>
      </>
    ),
  },
];

export function Methode() {
  const { route } = useApp() as ReturnType<typeof useApp> & { route?: string[] };
  const target = route?.[1];
  useEffect(() => {
    if (target) setTimeout(() => document.getElementById(`m-${target}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [target]);
  // grand écran : la coupure entre les deux colonnes tombe à la moitié de la hauteur totale (mesurée une fois, avant l'affichage)
  const cols = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(Math.ceil(SECTIONS.length / 2));
  useLayoutEffect(() => {
    // hauteur du texte, sans l'étirement de la dernière fiche
    const h = [...(cols.current?.querySelectorAll<HTMLElement>(".methode-section") ?? [])].map((e) => { const a = e.firstElementChild!.getBoundingClientRect().top, b = e.lastElementChild!.getBoundingClientRect().bottom; return b - a + 60; });
    const total = h.reduce((a, b) => a + b, 0); let best = 1, gap = Infinity, sum = 0;
    for (let i = 0; i < h.length - 1; i++) { sum += h[i]!; const d = Math.abs(total - 2 * sum); if (d < gap) { gap = d; best = i + 1; } }
    if (h.length > 1) setCut(best);
  }, []);
  return (
    <div className="page methode">
      <div className="page-head">
        <div>
          <h1 className="page-title">{tr("Comment Orbit calcule")}</h1>
          <p className="page-sub">{tr("Chaque chiffre de l'application : la règle, un exemple, et ses limites.")}</p>
        </div>
      </div>
      <nav className="panel methode-toc" aria-label={tr("Sommaire")}>
        {SECTIONS.map((s) => <a key={s.id} href={`#/methode/${s.id}`}>{tr(s.title)}</a>)}
      </nav>
      <div className="methode-cols" ref={cols}>
        {[SECTIONS.slice(0, cut), SECTIONS.slice(cut)].map((list, i) => <div key={i}>
          {list.map((s) => (
            <section key={s.id} id={`m-${s.id}`} className={"panel methode-section" + (s.id === target ? " on" : "")}>
              <h2>{tr(s.title)}</h2>
              {s.body}
            </section>
          ))}
        </div>)}
      </div>
    </div>
  );
}

/** Petit lien « Comment c'est calculé ? » vers une section. */
export function HowLink({ to, label = tr("Comment c'est calculé ?") }: { to: string; label?: string }) {
  const { navigate } = useApp();
  return <button className="link-btn how-link" onClick={() => navigate(`methode/${to}`)}>{tr(label)}</button>;
}
