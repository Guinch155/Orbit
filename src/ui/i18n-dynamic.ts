/**
 * Messages français déjà assemblés par les services. Le moteur, les imports et les notes
 * enregistrées gardent leur format d'origine ; seule leur présentation change.
 * Les expressions sont ancrées : pas de traduction libre des noms, hashes ou montants.
 */
type Template = [string, string, ((s: string) => string)?];
const day = (s: string) => {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return iso ? `${iso[2]}/${iso[3]}/${iso[1]}` : fr ? `${fr[2]}/${fr[1]}/${fr[3]}` : s;
};
const block = (s: string) => /^\d[\d \u00a0\u202f]*$/.test(s) ? s.replace(/\s/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",") : s;
const templates: Template[] = [
  ["{0} : le serveur d'archive peine vers le bloc {1}, nouvel essai dans {2} s ({3}/4)…", "{0}: the archive server is struggling around block {1}, retrying in {2} s ({3}/4)…", block],
  ["{0} : le serveur d'archive ne répond plus vers le bloc {1}, nouvel essai dans {2} s ({3}/4)…", "{0}: the archive server stopped responding around block {1}, retrying in {2} s ({3}/4)…", block],
  ["{0} : le serveur d'archive ne répond plus vers le bloc {1} — la suite de l'historique sera lue à la prochaine synchro", "{0}: the archive server stopped responding around block {1} — the rest of the history will be read at the next sync", block],
  ["{0} : historique lu jusqu'au bloc {1}, enregistrement…", "{0}: history read through block {1}, saving…", block],
  ["{0} : recherche de la création du compte…", "{0}: finding when the account was created…"],
  ["{0} : reprise de l'historique ancien (avant le bloc {1})", "{0}: resuming old history (before block {1})", block],
  ["{0} : blocs {1} → {2} illisibles pour l'instant, réessayés plus tard", "{0}: blocks {1} → {2} unreadable for now, retried later", block],
  ["{0} : bloc {1} illisible sur ce serveur (ancien type de transaction), sauté", "{0}: block {1} unreadable on this server (old transaction type), skipped", block],
  ["{0} : transactions envoyées, blocs {1} → {2}", "{0}: sent transactions, blocks {1} → {2}", block],
  ["{0} : transactions reçues, blocs {1} → {2}", "{0}: received transactions, blocks {1} → {2}", block],
  ["{0} : serveurs lents — la suite des nouveautés sera lue à la prochaine synchro", "{0}: slow servers — the remaining new transactions will be read at the next sync"],
  ["Injective : indexeur officiel injoignable ({0}), lecture sur les nœuds…", "Injective: official indexer unreachable ({0}), reading from nodes…"],
  ["Trop long (plus de {0} min) : arrêté, reprise au même point à la prochaine synchro", "Taking too long (over {0} min): stopped, will resume at the same point at the next sync"],
  ["Cette adresse est déjà enregistrée sous le nom « {0} ».", "This address is already registered as “{0}”."],
  ["Réseau non supporté : {0}", "Unsupported network: {0}"],
  ["Cette adresse appartient au réseau {0}, pas {1}. Choisis « {2} » dans la liste.", "This address belongs to the {0} network, not {1}. Choose “{2}” from the list."],
  ["Adresse {0} invalide : vérifie qu'elle est complète (copie-la depuis Keplr avec le bouton « copier »).", "Invalid {0} address: check that it is complete (copy it from Keplr using the copy button)."],
  ["Saisis le montant dans ta devise de référence ({0}).", "Enter the amount in your reference currency ({0})."],
  ["CoinGecko ne répond pas (HTTP {0})", "CoinGecko is not responding (HTTP {0})"],
  ["Format non reconnu pour {0} : enregistre-le en .xlsx, .ods ou .csv", "Unrecognized format for {0}: save it as .xlsx, .ods or .csv"],
  ["Nœuds Solana injoignables ({0})", "Solana nodes unreachable ({0})"],
  ["Prix indisponible pour {0}.", "Price unavailable for {0}."],
  ["pas de réponse en {0} s", "no response within {0} s"],
  ["erreur du serveur (HTTP {0})", "server error (HTTP {0})"],
  ["requête refusée (HTTP {0})", "request refused (HTTP {0})"],
  ["Ce nœud remonte jusqu'au {0}", "This node goes back to {0}", day],
  ["Période : du {0} au {1}", "Period: {0} to {1}", day],
  ["Le fichier s'arrête il y a {0} jours. Si ce compte est toujours ouvert, refais l'export jusqu'à aujourd'hui (sinon, rien à faire : compte clôturé).", "The file ends {0} days ago. If this account is still open, export again through today (otherwise, no action is needed: the account is closed)."],
  ["{0} : plus de sorties que d'entrées", "{0}: more outflows than inflows"],
  ["Avant le {0}, il sort {1} {2} de plus qu'il n'en est entré. Il manque sans doute un fichier plus ancien (export depuis l'ouverture du compte) ou un dépôt venu d'un wallet ou d'une autre plateforme.", "Before {0}, {1} {2} more went out than came in. An older file (export from account opening) or a deposit from a wallet or another platform may be missing."],
  ["Soldes : {0} écart(s) avec la plateforme", "Balances: {0} discrepancy/discrepancies with the platform"],
  ["{0} token(s) vérifié(s) : ce qu'Orbit calcule correspond à ce qu'affiche la plateforme.", "{0} token(s) checked: Orbit's calculations match the platform."],
  ["{0} opération(s) ressemblent à un autre import", "{0} operation(s) look like another import"],
  ["{0} opération(s) à vérifier", "{0} operation(s) to review"],
  ["Quantité illisible : « {0} »", "Unreadable quantity: “{0}”"],
  ["Incohérence : {0} × {1} = {2} ≠ montant {3} (montant retenu)", "Mismatch: {0} × {1} = {2} ≠ amount {3} (amount used)"],
  ["Opération Binance non reconnue : « {0} »", "Unrecognized Binance operation: “{0}”"],
  ["Groupe d'opérations Binance complexe ({0}) : à classer manuellement.", "Complex Binance operation group ({0}): classify manually."],
  ["Dénomination inconnue {0}", "Unknown denomination {0}"],
  ["Envoi vers {0} : vente, paiement ou wallet personnel ?", "Sent to {0}: sale, payment or personal wallet?"],
  ["Envoi vers {0} : vente, paiement, ou wallet personnel non déclaré ?{1}", "Sent to {0}: sale, payment or unregistered personal wallet?{1}"],
  ["Réception depuis {0} : achat sur exchange, dépôt, airdrop ? Indique le coût d'acquisition.{1}", "Received from {0}: exchange purchase, deposit or airdrop? Enter the acquisition cost.{1}"],
  ["Sortie non expliquée ({0})", "Unexplained outflow ({0})"],
  ["Swap via Keplr détecté : {0} {1} → {2} {3} (arrivé {4}). Valide si c'est correct.", "Detected Keplr swap: {0} {1} → {2} {3} (received {4}). Confirm if correct."],
  ["Cession de {0} {1} alors que seulement {2} sont détenus : historique probablement incomplet.", "Disposal of {0} {1} when only {2} are held: history is probably incomplete."],
  ["[swap-arrival] Arrivée d'un swap{0}", "[swap-arrival] Swap arrival{0}"],
  ["[swap-ibc:exact] Swap : {0} {1} livrés à {2}{3}", "[swap-ibc:exact] Swap: {0} {1} delivered to {2}{3}"],
  ["[swap-skip] Échangé via Skip:Go contre {0} {1} (arrivée confirmée par Skip)", "[swap-skip] Swapped via Skip:Go for {0} {1} (arrival confirmed by Skip)"],
  ["[swap-xchain] Échangé contre {0} {1} arrivés sur un autre de tes wallets (valeur équivalente)", "[swap-xchain] Swapped for {0} {1} received in another of your wallets (equivalent value)"],
  ["Hors calcul : antérieure au solde d'ouverture du {0}", "Excluded from calculations: before the opening balance on {0}", day],
  ["Rewards de staking Solana (époque {0}{1})", "Solana staking rewards (epoch {0}{1})"],
  ["Reçu contre du {0}", "Received in exchange for {0}"],
  ["Acheté en euros{0}", "Purchased in euros{0}"],
  ["Échange sur {0} (même transaction)", "Swap on {0} (same transaction)"],
  ["Kraken : échange {0} → {1}", "Kraken: swap {0} → {1}"],
  ["Kraken : achat de {0} {1} pour {2} {3}", "Kraken: purchase of {0} {1} for {2} {3}"],
  ["Kraken : vente de {0} {1}", "Kraken: sale of {0} {1}"],
  ["Kraken : échange incomplet dans le fichier (référence {0}) — à vérifier", "Kraken: incomplete swap in file (reference {0}) — review required"],
  ["SwissBorg : échange {0} → {1}", "SwissBorg: swap {0} → {1}"],
  ["SwissBorg : vente de {0} {1}", "SwissBorg: sale of {0} {1}"],
  ["Ledger : échange {0} → {1}", "Ledger: swap {0} → {1}"],
  ["Ledger ({0}) : réception", "Ledger ({0}): receipt"],
  ["[reste-échange] Reste de l'échange {0} → {1}, rendu dans la même transaction", "[reste-échange] Remainder of swap {0} → {1}, returned in the same transaction"],
];

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiled = templates.map(([fr, en, format]) => {
  const ids = [...fr.matchAll(/\{(\d+)\}/g)].map(m => m[1]!);
  const re = new RegExp("^" + fr.split(/\{\d+\}/).map(escapeRegex).join("([\\s\\S]*?)") + "$");
  return { re, ids, en, format };
});

export function translateGenerated(s: string): string | undefined {
  for (const { re, ids, en, format } of compiled) {
    const m = re.exec(s);
    if (!m) continue;
    return en.replace(/\{(\d+)\}/g, (_, id: string) => {
      const v = m[ids.indexOf(id) + 1] ?? "";
      // Les dates / blocs sont des champs connus ; les autres captures restent inchangées.
      // Le nom de chaîne (premier champ des messages d'archive) n'est jamais un bloc.
      return format === block && id === "0" ? v : format ? format(v) : v;
    });
  }
}
