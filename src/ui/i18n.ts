import { EN as PUBLIC_EN } from "./i18n-en";
import { FISCAL_EN } from "#fiscal/en";
import { translateGenerated } from "./i18n-dynamic";

const EN: Record<string, string> = { ...PUBLIC_EN, ...FISCAL_EN };

/**
 * Langue de l'interface : français (texte source) ou anglais (US).
 * Réglage `lang` : "auto" (langue de l'appareil, par défaut), "fr" ou "en".
 * `tr("texte français", …valeurs)` renvoie la traduction anglaise si elle existe, sinon le
 * français : un texte pas encore traduit reste lisible, jamais vide. `{0}`, `{1}`… reçoivent
 * les valeurs (nombres, montants déjà formatés…). Les espaces autour du texte sont gardés.
 */
export type Lang = "fr" | "en";
export type LangSetting = "auto" | Lang;

export function deviceLang(): Lang {
  // hors navigateur (tests, Node expose aussi `navigator`) : texte source, en français
  if (typeof document === "undefined" || typeof navigator === "undefined") return "fr";
  const l = navigator.languages?.[0] ?? navigator.language ?? "fr";
  return /^fr\b/i.test(l) ? "fr" : "en";
}
export const resolveLang = (s: string | undefined | null): Lang => (s === "fr" || s === "en" ? s : deviceLang());

let current: Lang = resolveLang(readStored());
function readStored(): string | null {
  try { return typeof localStorage !== "undefined" ? localStorage.getItem("orbit_lang") : null; } catch { return null; }
}
/** Langue active (lue au démarrage, avant les réglages, pour que le premier écran soit déjà juste). */
export const lang = (): Lang => current;
/** Locale des nombres et des dates. */
export const locale = (): string => (current === "en" ? "en-US" : "fr-FR");
/** Decimal field: display without grouping or loss of stored precision. */
export const decimalInput = (value: string): string => current === "en" ? value : value.replace(".", ",");
/** Display-only formatting (never used when persisting a quantity). */
export const displayNumber = (value: number, digits = 1, min = 0): string =>
  value.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: min });

const listeners = new Set<() => void>();
export function onLangChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
export function applyLang(setting: string | undefined | null) {
  const next = resolveLang(setting);
  try { if (typeof localStorage !== "undefined") localStorage.setItem("orbit_lang", setting ?? "auto"); } catch { /* sans importance */ }
  if (typeof document !== "undefined") document.documentElement.lang = next;
  if (next === current) return;
  current = next;
  for (const f of listeners) f();
}

/**
 * Messages composés par les services (erreurs réseau, synchro) : ils arrivent en français dans
 * les valeurs `{0}`… ; on en traduit les morceaux connus une fois le texte assemblé.
 */
const FRAGMENTS: [RegExp, string][] = [
  [/CSV Orbit invalide : ligne (\d+)/g, "Invalid Orbit CSV: row $1"],
  [/Ligne (\d+) : date, montant, token ou opération illisible/g, "Row $1: unreadable date, amount, token or operation"],
  [/Ligne (\d+) : type de compte non reconnu/g, "Row $1: unrecognized account type"],
  [/Montant très élevé \(([^)]*)\) : vérifie le séparateur décimal et l'unité de cette ligne/g, "Very high amount ($1): check the decimal separator and unit of this line"],
  [/cette adresse n'a jamais reçu de bitcoins\. Si c'est l'adresse « Recevoir » de Ledger Live \(ou d'un autre wallet\), c'est normal : il en donne une nouvelle à chaque réception et tes bitcoins sont sur les autres\. Ajoute plutôt la clé publique du compte \(xpub\) : Ledger Live → ton compte Bitcoin → ⋯ → Modifier le compte → Avancé → copie la clé « xpub » ; Orbit retrouvera toutes les adresses du compte\./g, "this address has never received any bitcoin. If it's the \"Receive\" address from Ledger Live (or another wallet), that's normal: it gives a new one for every payment and your bitcoin is on the others. Add the account's public key (xpub) instead: Ledger Live → your Bitcoin account → ⋯ → Edit account → Advanced → copy the \"xpub\" key; Orbit will find every address of the account."],
  [/Connexion impossible : pas d'internet, ou le navigateur bloque l'accès à ce service depuis un fichier ouvert sur le PC\./g, "Can't connect: no internet, or the browser is blocking this service from a file opened on the PC."],
  [/Trop de requêtes : le service limite l'accès gratuit, réessaie dans une minute\./g, "Too many requests: the service limits free access, try again in a minute."],
  [/Le service a refusé la requête \(/g, "The service refused the request ("],
  [/Le service ne répond pas pour le moment \(/g, "The service isn't responding right now ("],
  [/Explorateur Theta injoignable/g, "Theta explorer unreachable"],
  [/ injoignable \(réessai dans 2 min\)/g, " unreachable (retrying in 2 min)"],
  [/\binjoignable \(/g, "unreachable ("],
  [/ — normal depuis la migration vers le Cosmos Hub/g, " — expected since the migration to the Cosmos Hub"],
  [/Blockscout ne sert plus Scroll depuis le 6 janvier 2027 : historique arrêté à la dernière synchro réussie/g, "Blockscout no longer serves Scroll since January 6, 2027: history stopped at the last successful sync"],
  [/(\S+) demande une clé (\S+) gratuite \(Réglages → Clés gratuites\)/g, "$1 needs a free $2 key (Settings → Free keys)"],
  [/historique indisponible \(/g, "history unavailable ("],
  [/Achat ou dépôt absent de tes relevés : ce compte a envoyé ou vendu ces tokens sans les avoir reçus\. Importe son relevé complet pour retrouver leur prix d'achat/g, "Purchase or deposit missing from your statements: this account sent or sold these tokens without ever receiving them. Import its full statement to recover their purchase price"],
  [/Soldes précédents conservés\./g, "Previous balances kept."],
  [/liste des tokens illisible pour le moment/g, "token list unreadable for now"],
  [/Rewards de staking Solana : (\d+) \/ (\d+) époques…/g, "Solana staking rewards: $1 / $2 epochs…"],
  [/Prime versée avec le staking \(montant calculé d'après le solde du compte de staking\)/g, "Tip paid with staking (amount worked out from the staking account's balance)"],
  // synchro : résultats
  [/(\d+) nouvelle\(s\) transaction\(s\)/g, "$1 new transaction(s)"],
  [/(\d+) antérieure\(s\) à ton solde d'ouverture \(visibles, hors calcul\)/g, "$1 before your opening balance (shown, not counted)"],
  [/(\d+) token\(s\) reçu\(s\) sans ton action ignoré\(s\) \(spam\)/g, "$1 unsolicited token(s) ignored (spam)"],
  [/(\d+) sans prix\b/g, "$1 without a price"],
  [/soldes précédents conservés(?= ;|, )/g, "previous balances kept"],
  [/soldes à jour(?= ; lecture|, lecture)/g, "balances up to date"],
  [/lecture incomplète \(/g, "incomplete read ("],
  [/(?<=Solana · .*)transactions à relire/g, "transactions to read again"],
  [/(?<=Solana · .*)récompenses à compléter/g, "rewards still to be read"],
  [/(?<=Solana · .*)récompenses indisponibles/g, "rewards unavailable"],
  [/(?<=Solana · .*)Relance la synchronisation/g, "Sync again"],
  [/ ; lecture incomplète \(/g, "; incomplete read ("],
  [/staking et tokens à compléter/g, "staking and tokens still to be read"],
  [/staking à compléter/g, "staking still to be read"],
  [/tokens à compléter/g, "tokens still to be read"],
  [/\(trop de requêtes\)/g, "(too many requests)"],
  [/\(accès refusé\)/g, "(access denied)"],
  [/clé Alchemy sans accès à /g, "Alchemy key without access to "],
  [/quota Alchemy du mois atteint/g, "monthly Alchemy quota reached"],
  [/\(Alchemy : trop de requêtes\)/g, "(Alchemy: too many requests)"],
  [/\(Alchemy : pas de réponse\)/g, "(Alchemy: no response)"],
  [/\(Alchemy : réponse vide\)/g, "(Alchemy: empty response)"],
  [/\(Alchemy : erreur inconnue\)/g, "(Alchemy: unknown error)"],
  [/\(Alchemy : erreur /g, "(Alchemy: error "],
  [/\(pas de réponse\)/g, "(no response)"],
  [/suite à la prochaine synchro/g, "the rest at the next sync"],
  [/(?<=^|\()historique des transactions indisponible sur ce serveur \(|(?<=kept ; )historique des transactions indisponible sur ce serveur \(/g, "transaction history unavailable on this server ("],
  [/(?<=kept, )historique non lu \(/g, "history not read ("],
  [/soldes à jour ; historique des transactions indisponible sur ce serveur \(/g, "balances up to date; transaction history unavailable on this server ("],
  [/(\d+) opération\(s\) retrouvée\(s\) sur les serveurs ordinaires/g, "$1 operation(s) recovered from regular servers"],
  [/soldes à jour, historique non lu \(/g, "balances up to date, history not read ("],
  [/(\d+) transaction\(s\) ancienne\(s\) conservée\(s\) : les serveurs publics ne les fournissent plus/g, "$1 old transaction(s) kept: public servers no longer provide them"],
  // synchro : étapes
  [/Identification des tokens/g, "Identifying tokens"],
  [/Lecture des soldes (\S+) et des tokens…/g, "Reading $1 balances and tokens…"],
  [/ : historique indisponible, lecture des soldes…/g, ": history unavailable, reading balances…"],
  [/ : lecture des soldes…/g, ": reading balances…"],
  [/ : recherche de la création du compte…/g, ": finding when the account was created…"],
  [/ : le serveur demande de ralentir, pause…/g, ": the server asks to slow down, pausing…"],
  [/ : transactions envoyées/g, ": sent transactions"],
  [/ : transactions reçues/g, ": received transactions"],
  [/, blocs (\S+) → /g, ", blocks $1 → "],
  [/ : blocs (\S+) → (\S+) illisibles pour l'instant, réessayés plus tard/g, ": blocks $1 → $2 unreadable for now, retried later"],
  [/ : bloc (\S+) illisible sur ce serveur \(ancien type de transaction\), sauté/g, ": block $1 unreadable on this server (old transaction type), skipped"],
  [/ : reprise de l'historique ancien \(avant le bloc /g, ": resuming old history (before block "],
  [/ : le serveur d'archive ne répond plus vers le bloc (\S+) — la suite de l'historique sera lue à la prochaine synchro/g, ": the archive server stopped responding around block $1 — the rest of the history will be read at the next sync"],
  [/Historique Solana : (\d+) transactions trouvées…/g, "Solana history: $1 transactions found…"],
  [/\((\d+) transactions pas encore lues\)/g, "($1 transactions not read yet)"],
  [/Lecture des TAO et du staking…/g, "Reading TAO and staking…"],
  [/Serveurs Bittensor injoignables/g, "Bittensor servers unreachable"],
  // Bittensor : historique
  [/Historique TAO : le serveur public demande de ralentir, la lecture reprend dans une minute au plus…/g, "TAO history: the public server asks to slow down, reading resumes within a minute…"],
  [/Historique TAO : (.+)…/g, "TAO history: $1…"],
  [/(?<=Bittensor · )historique à compléter/g, "history still to be read"],
  [/lu jusqu'au ([\d/]+), /g, "read up to $1, "],
  [/la suite à la prochaine synchro/g, "the rest at the next sync"],
  [/serveurs d'archives injoignables/g, "archive servers unreachable"],
  [/opération de ces dernières minutes, lue à la prochaine synchro/g, "operation from the last few minutes, read at the next sync"],
  [/les serveurs ne donnent pas le même solde/g, "the servers disagree on the balance"],
  [/Récompenses de staking Bittensor \(hausse du staking entre deux dates, sans opération de ta part\)/g, "Bittensor staking rewards (stake growth between two dates, with no operation from you)"],
  [/Récompenses de staking Bittensor gagnées depuis le dernier relevé mensuel \(hausse du staking, sans opération de ta part\)/g, "Bittensor staking rewards earned since the last monthly reading (stake growth, with no operation from you)"],
  [/TAO placés dans le sous-réseau (\d+) \(échangés contre son alpha\)/g, "TAO moved into subnet $1 (swapped for its alpha)"],
  [/Sortie du sous-réseau (\d+) : alpha rendus contre des TAO/g, "Exit from subnet $1: alpha swapped back to TAO"],
  [/Alpha du sous-réseau (\d+) passés dans le sous-réseau (\d+)/g, "Alpha from subnet $1 moved to subnet $2"],
  [/TAO mis en staking/g, "TAO staked"],
  [/TAO retirés du staking/g, "TAO unstaked"],
  [/TAO dépensés sur Bittensor \(enregistrement, sous-réseau ou envoi groupé\), frais compris/g, "TAO spent on Bittensor (registration, subnet or batch transfer), fees included"],
  [/\(tout le solde, frais compris\)/g, "(whole balance, fees included)"],
  [/Alpha sortis de ton adresse/g, "Alpha moved out of your address"],
  [/Réception Bittensor \(expéditeur non indiqué dans le bloc\)/g, "Bittensor receipt (sender not shown in the block)"],
  [/Échange groupé Bittensor, répartition illisible/g, "Bittensor batch swap, split unreadable"],
  [/Frais Bittensor/g, "Bittensor fees"],
  [/Solde déjà présent au départ de la blockchain Bittensor actuelle \(mars 2023\), dont l'histoire commence là/g, "Balance already there when the current Bittensor blockchain started (March 2023), where its history begins"],
  [/Présent sur ton wallet Bittensor, absent des opérations retrouvées : indique son origine pour donner son coût/g, "On your Bittensor wallet but not in the operations found: enter where it came from to set its cost"],
  [/Historique Bittensor pas encore lu en entier/g, "Bittensor history not fully read yet"],
  [/tokens à jour, ancien solde SOL conservé/g, "tokens up to date, previous SOL balance kept"],
  [/Solana : recherche du staking dans l'historique \((\d+) \/ (\d+)\)…/g, "Solana: looking for staking in the history ($1 / $2)…"],
  [/Historique Solana : (\d+) \/ (\d+) transactions lues \(encore (\d+) min environ\)…/g, "Solana history: $1 / $2 transactions read (about $3 min left)…"],
  [/Historique Solana : ancien compte \((\d+) transactions, encore (\d+)\)…/g, "Solana history: old account ($1 transactions, $2 left)…"],
  [/Solana : nouvel essai pour le staking et les tokens…/g, "Solana: trying staking and tokens again…"],
  [/Historique Solana : (\d+) \/ (\d+) transactions lues…/g, "Solana history: $1 / $2 transactions read…"],
  [/Historique Solana : (\d+) transactions plus récentes restent à lire \(suite à la prochaine synchro\)/g, "Solana history: $1 newer transactions left to read (continued at the next sync)"],
  [/Rewards de staking Solana : époque (\d+) \(jusqu'à (\d+)\)…/g, "Solana staking rewards: epoch $1 (up to $2)…"],
  [/Theta : historique, page (\d+)…/g, "Theta: history, page $1…"],
  [/Historique Arc : remonte au /g, "Arc history: back to "],
  [/Historique (\S+) : nouveaux blocs \(/g, "$1 history: new blocks ("],
  [/Bitcoin : (\d+) adresse\(s\) utilisée\(s\) trouvée\(s\)…/g, "Bitcoin: $1 used address(es) found…"],
  [/dYdX bloque l'accès à son service de comptes de trading depuis ce pays \(géoblocage\) : USDC du compte de trading lus sur la chaîne/g, "dYdX blocks access to its trading-account service from this country (geoblocking): trading-account USDC read from the chain"],
  [/ \(illisibles\), résultat de trading non suivi/g, " (unreadable), trading result not tracked"],
  [/, résultat de trading non suivi/g, ", trading result not tracked"],
  [/comptes de trading dYdX indisponibles pour le moment \(/g, "dYdX trading accounts unavailable right now ("],
  [/ : USDC du compte lus sur la chaîne/g, ": account USDC read from the chain"],
  [/Intérêts Aave : ton dépôt \((\S+)\) grossit chaque seconde avec les intérêts, sans transaction/g, "Aave interest: your deposit ($1) grows every second with interest, without a transaction"],
  [/\[emprunt Aave\] Emprunté sur Aave \(à rembourser : la dette est déduite de ta valeur\)/g, "[emprunt Aave] Borrowed on Aave (to repay: the debt is deducted from your value)"],
  // NFT
  [/recherche des collections NFT : (\d+) \/ (\d+) programmes examinés…/g, "searching for NFT collections: $1 / $2 programs checked…"],
  [/(\d+) \/ (\d+) collections vérifiées…/g, "$1 / $2 collections checked…"],
  [/(\d+) collection\(s\) vérifiée\(s\)/g, "$1 collection(s) checked"],
  [/ \(dont (\d+) dans un contrat : vente, staking…\)/g, " (including $1 in a contract: sale, staking…)"],
  [/ — (\d+) sans réponse/g, " — $1 not responding"],
  [/ (\d+) collection\(s\) sans réponse, NFT peut-être manquants \(« Relire » pour réessayer\)/g, " $1 collection(s) not responding, NFTs may be missing (“Reload” to retry)"],
  [/ : recensement des collections impossible \(/g, ": collection census failed ("],
  [/ : HTTP (\d+) sur /g, ": HTTP $1 on "],
];
const translateFragments = (s: string) => FRAGMENTS.reduce((a, [re, en]) => a.replace(re, en), s);

/** Textes affichés sans traduction anglaise (contrôle : `window.__orbitMissing`). */
const missing = new Set<string>();
let enValues: Set<string> | null = null;
if (typeof window !== "undefined") (window as unknown as { __orbitMissing?: Set<string> }).__orbitMissing = missing;

export function tr(fr: string | null | undefined, ...vals: unknown[]): string {
  if (fr == null) return "";
  if (current !== "en") return vals.length ? fill(fr, vals) : fr;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(fr)!;
  const en = EN[m[2]!];
  if (en !== undefined && !vals.length) return m[1] + en + m[3];
  if (en === undefined && !vals.length) {
    const generated = translateGenerated(m[2]!);
    if (generated !== undefined) return m[1] + generated + m[3];
    // Résultat de synchro composé dans app.ts : erreur ou compteurs, puis durée.
    // Ne pas découper arbitrairement les noms et notes libres.
    const timed = /^(.*) · (< 1 s|\d+ s|\d+ min \d+ s)$/.exec(m[2]!);
    if (timed) return m[1] + tr(timed[1]) + " · " + timed[2] + m[3];
  }
  if (en === undefined && /[A-Za-zÀ-ÿ]{2}/.test(m[2]!) && !(enValues ??= new Set(Object.values(EN))).has(m[2]!)) missing.add(m[2]!);
  const out = en !== undefined ? m[1] + en + m[3] : fr;
  return translateFragments(vals.length ? fill(out, vals) : out);
}
const fill = (s: string, vals: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i: string) => String(vals[Number(i)] ?? ""));
