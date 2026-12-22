# Triage E2E — Codex, base 7b9bfc1 (22/12/2026)

Aucun profil existant ni relevé réel utilisé. Les deux HTML ont été construits localement.
Codex n'a pas de navigateur dans son environnement : Claude rejoue et met la colonne Résultat à jour.
Ne pas supprimer un parcours uniquement parce qu'il échoue.

| Parcours | Cause avérée ou piste | Action | Résultat |
|---|---|---|---|
| lock | Annulation volontairement sans erreur; contrôles auparavant imprimés | Assertions activation, verrouillage, annulation, empreinte, inactivité, retrait | Réussi (rejoué par Claude, 22/12/2026) |
| offline | Profil /tmp/pxvs2 absent; hypothèse de synchro automatique périmée | Portefeuille fictif, montant exact, trois modes réseau, limite 60 s | Réussi (rejoué par Claude, 22/12/2026) |
| restorefeedback | Dépend d'un autre test et du libellé/élément ancien de Réglages | Sauvegarde fictive générée; confirmation, date, wallet et sortie du guide | Réussi (rejoué par Claude, 22/12/2026) |
| reorder | Copie de profil absent | Fixture isolée; garder toutes les assertions de déplacement | Réussi (rejoué par Claude, 22/12/2026) |
| txform | Ajouter une transaction ouvre le formulaire simple; TAO identifié par le mauvais id; modification non testée | Ouvrir formulaire détaillé, vérifier actif, valeur, quantité et édition persistante | Réglé par Claude (22/12/2026) |
| swipe | Copie de profil absent; gestes toujours présents | Fixture isolée; aucun geste supprimé ni seuil affaibli | Réussi (rejoué par Claude, 22/12/2026) |
| update | Vérification désormais sur consentement; vrai défaut fichier natif absent | Assertions opt-in, cloche, délai 5 min; correction applicative séparée | Réussi (rejoué par Claude, 22/12/2026) |
| backupzip | Scénario autonome; stockage/exports évolués, ancien emplacement de version | Vérifier les attentes dossier/zip/restore sur version courante, non modifié | Réglé par Claude (22/12/2026) |
| charts | Ancien scénario démo, sélecteurs graphiques à contrôler | Chemins de captures indépendants de Claude; conserver test zoom | Réglé par Claude (22/12/2026) |
| exchange | Formulaire compte exchange n'est plus un select manual | Bouton de création du compte actuel | Réussi (rejoué par Claude, 22/12/2026) |
| guide | Idem, étapes toujours présentes | Bouton de création du compte actuel | Réussi (rejoué par Claude, 22/12/2026) |
| guidedtour | Idem | Bouton actuel; contrôle navigation verrouillée à durcir après reproduction | Réussi (rejoué par Claude, 22/12/2026) |
| liens | Formulaire d'ajout désormais replié | Ouvrir bouton + Ajouter un lien | Réglé par Claude (22/12/2026) |
| liensphone | Profil persistant /tmp/pxliens, animations et géométrie sensibles | Isoler profil avant comparaison; pas de suppression | Réglé par Claude (22/12/2026) |
| mobile | Ancienne barre Plus remplacée par tiroir; ancien onglet Portfolio intégré au Dashboard | Navigation tiroir et assertions de débordement | Réussi (rejoué par Claude, 22/12/2026) |
| mobiledrawer | Relevé externe absent | Fixture isolée et navigation sans débordement de menu (fermeture) | Réussi (rejoué par Claude, 22/12/2026) |
| nft | Le scénario simule Stargaze, chaîne désormais déclarée fermée; migration Cosmos à vérifier | Ne pas supprimer: collection NFT toujours présente; revoir fixture de chaîne après reproduction | Réglé par Claude (22/12/2026) |
| operation | Ajout TAO utilise ancien sélecteur réseau; interface de saisie modifiée | Conserver test d'échange et achat; revoir parcours après reproduction | Réglé par Claude (22/12/2026) |
| pinned | Profil /tmp/pxpin non initialisé; manque fixture ELYS/Hydro | À créer un jeu dédié ELYS sans prix + part vault; conserver assertion épinglage | Réglé par Claude (22/12/2026) |
| saisies | Panneau historique « Tes saisies manuelles » dans Import à revoir depuis regroupement dans Transactions | Rejouer puis déplacer test ajout/suppression vers Transactions si confirmé | Réglé par Claude (22/12/2026) |
| senders | Sélecteurs anciens .win-row/.ts-senders; vue Performance intégrée | Captures indépendantes; identifier parcours actuel de provenance avant modification | Réglé par Claude (22/12/2026) |
| stakingtokens | Ancien intitulé Revenus de staking | Cibler Tokens gagnés par mois | Réussi (rejoué par Claude, 22/12/2026) |
| walletnoname | Profil absent | Fixture avec adresse volontairement invalide, préserver test de nom abrégé | Réussi (rejoué par Claude, 22/12/2026) |
| vsbase | Profil /tmp/pxhs, aucune donnée stETH initialisée | À générer une fixture LST stETH/ETH avec taux et prix; pas de suppression | Réglé par Claude (22/12/2026) |
| charttip | Sauvegarde externe absente; pouvait passer sans aucune infobulle | Fixture locale et exiger au moins une infobulle contrôlée | Réussi (rejoué par Claude, 22/12/2026) |
| mbars | Sauvegarde externe absente | Fixture contenant récompenses | Réussi (rejoué par Claude, 22/12/2026) |
| restoretime | Sauvegarde externe absente; aucun échec si Dashboard absent | Sauvegarde inventée 16 000 tx; vérifier bannière, quantité et Dashboard | Réussi (rejoué par Claude, 22/12/2026) |
| txedit | Sauvegarde externe absente; anciens onglets wallet | Fixture avec orpheline; picker, nouveau compte, vérifier rattachement | Réussi (rejoué par Claude, 22/12/2026) |
| txmerge | Sauvegarde externe absente; import désormais dans Transactions | Fixture; vérifier navigation et entrée Import | Réussi (rejoué par Claude, 22/12/2026) |
| visualdiff | Attend deux fichiers HTML passés en argument, outil de comparaison, pas test autonome | Comparer explicitement 1.35 et version locale avec fixture existante | Réglé par Claude (22/12/2026) |
| txphone | Profil non déterministe /tmp/pxtx | Nouveau profil temporaire et fixture SWAP; conserver contrôle de taille | Réussi (rejoué par Claude, 22/12/2026) |

Tous réglés le 22/12/2026. Supprimés, car leur écran n'existe plus : `saisies`, `senders`. `visualdiff` est un outil : déplacé dans `scripts/`.
