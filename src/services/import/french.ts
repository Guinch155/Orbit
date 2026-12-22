/**
 * Relevés en FRANÇAIS de plateformes dont Orbit connaît le format anglais : titres de colonnes et types
 * d'opérations traduits AVANT la lecture, pour que le même lecteur serve aux deux langues.
 *
 * Prudence (aucun relevé réel traduit n'a pu être obtenu pour la plupart des plateformes) :
 *  - les titres anglais sont conservés ; un format reconnu peut encore contenir des opérations françaises ;
 *  - la traduction n'est gardée que si le format devient reconnu par un lecteur dédié ;
 *  - un mot inconnu reste tel quel et il est rendu dans `unknown` (montré à l'écran), jamais deviné ;
 *  - ni les montants, ni les dates, ni les tokens ne sont modifiés.
 */
import type { Cell } from "./importer";
import { adaptAccountHistory, adaptExport } from "./adapters";
import { isBinanceStatement, normalizeBinanceStatement } from "./binance";
import { detectChainExport, detectLedgerLive, detectSwissborg, detectTaxSoftwareCsv } from "./exchanges";
import { detectKraken } from "./kraken";
import { detectDerivatives } from "./derivatives";

export interface FrenchExport { platform: string; grid: Cell[][]; unknown: string[] }

const key = (v: Cell) => v instanceof Date || typeof v === "number" ? "" : String(v ?? "").toLowerCase().replace(/[\u2019\u2018`´]/g, "'")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[_\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();

/** Types d'opérations communs ; un modèle peut les remplacer (`ops`). */
const OPS: Record<string, string> = {
  "achat": "Buy", "acheter": "Buy", "vente": "Sell", "vendre": "Sell", "trade": "Trade", "echange": "Exchange",
  "depot": "Deposit", "depot de cryptos": "Deposit", "depot de crypto": "Deposit", "depot crypto": "Deposit",
  "retrait": "Withdrawal", "retrait de cryptos": "Withdrawal", "retrait de crypto": "Withdrawal", "retrait crypto": "Withdrawal",
  "envoi": "Send", "envoye": "Send", "reception": "Receive", "recu": "Receive",
  "transfert": "Transfer", "transfert entrant": "Transfer in", "transfert sortant": "Transfer out", "transfert interne": "Internal transfer",
  "recompense": "Reward", "recompenses": "Reward", "recompense de staking": "Staking reward", "recompenses de staking": "Staking reward",
  "revenus de staking": "Staking reward", "revenu de staking": "Staking reward", "staking": "Staking", "interet": "Interest", "interets": "Interest",
  "recompense de parrainage": "Referral reward", "prime de parrainage": "Referral reward", "airdrop": "Airdrop", "cashback": "Cashback",
  "frais": "Fee", "frais de retrait": "Withdrawal fee",
};
const STATUS: Record<string, string> = {
  "termine": "Completed", "terminee": "Completed", "effectue": "Completed", "effectuee": "Completed", "complete": "Completed", "completee": "Completed",
  "reussi": "Success", "reussie": "Success", "succes": "Success", "execute": "Filled", "executee": "Filled", "confirme": "Confirmed", "confirmee": "Confirmed",
  "en attente": "Pending", "en cours": "Pending", "annule": "Cancelled", "annulee": "Cancelled", "echoue": "Failed", "echouee": "Failed", "echec": "Failed",
};

interface Template {
  platform: string;
  /** titre anglais → titres français possibles (sans accents, sans la précision entre parenthèses) */
  heads: Record<string, string[]>;
  /** colonnes (titres anglais) dont les valeurs sont des mots à traduire */
  words: string[];
  status?: string[];
  ops?: Record<string, string>;
}

const TIME = ["heure", "date", "date et heure", "horodatage"];
const TEMPLATES: Template[] = [
  { platform: "Binance",
    heads: { "User_ID": ["id utilisateur", "identifiant utilisateur", "id de l'utilisateur"], "UTC_Time": ["heure utc", "temps utc", ...TIME], "Account": ["compte"], "Operation": ["operation", "type d'operation"], "Coin": ["jeton", "token", "crypto", "piece", "monnaie", "actif", "cryptomonnaie"], "Change": ["changement", "variation", "modifier", "modification", "montant", "evolution"], "Remark": ["remarque", "remarques", "note", "commentaire"] },
    words: ["Operation"],
    ops: {
      "retrait": "Withdraw", "depot": "Deposit", "depot de fonds fiat": "Fiat Deposit", "depot fiat": "Fiat Deposit", "retrait fiat": "Fiat Withdraw",
      "achat de transaction": "Transaction Buy", "transaction achat": "Transaction Buy", "depense de transaction": "Transaction Spend", "transaction depense": "Transaction Spend",
      "frais de transaction": "Transaction Fee", "transaction vendue": "Transaction Sold", "revenu de transaction": "Transaction Revenue", "revenus de transaction": "Transaction Revenue",
      "conversion binance": "Binance Convert", "binance convert": "Binance Convert", "recompenses de staking": "Staking Rewards", "recompense de staking": "Staking Rewards", "achat de staking": "Staking Purchase", "remboursement de staking": "Staking Redemption",
      "interets simple earn flexible": "Simple Earn Flexible Interest", "souscription simple earn flexible": "Simple Earn Flexible Subscription", "rachat simple earn flexible": "Simple Earn Flexible Redemption",
      "recompenses simple earn verrouille": "Simple Earn Locked Rewards", "souscription simple earn verrouille": "Simple Earn Locked Subscription", "rachat simple earn verrouille": "Simple Earn Locked Redemption",
      "distribution": "Distribution", "distribution d'airdrop": "Airdrop Assets", "acheter des cryptos avec des devises fiat": "Buy Crypto With Fiat", "acheter des cryptos": "Buy Crypto With Fiat",
      "petits actifs echanges contre des bnb": "Small Assets Exchange BNB", "remise sur commission": "Commission Rebate",
    } },
  { platform: "Kraken",
    heads: { "txid": ["id de transaction", "id transaction"], "refid": ["id de reference", "reference"], "time": TIME, "type": ["type", "type d'operation"], "subtype": ["sous-type", "sous type"], "aclass": ["classe d'actif", "categorie d'actif"], "asset": ["actif"], "wallet": ["portefeuille"], "amount": ["montant"], "fee": ["frais"], "balance": ["solde"] },
    words: ["type", "subtype"],
    ops: { "echange": "trade", "depense": "spend", "reception": "receive", "recu": "receive", "gains": "earn", "staking": "staking", "marge": "margin", "ajustement": "adjustment", "recompense": "reward", "allocation": "allocation", "desallocation": "deallocation" } },
  { platform: "Coinbase",
    heads: { "ID": ["identifiant"], "Timestamp": TIME, "Transaction Type": ["type de transaction", "type d'operation"], "Asset": ["actif", "crypto", "cryptomonnaie"], "Quantity Transacted": ["quantite echangee", "quantite traitee", "quantite de la transaction", "quantite transigee", "quantite"], "Price Currency": ["devise du prix", "devise"], "Price at Transaction": ["prix lors de la transaction", "prix au moment de la transaction", "prix a la transaction"], "Subtotal": ["sous-total", "sous total"], "Total (inclusive of fees and/or spread)": ["total"], "Fees and/or Spread": ["frais et/ou spread", "frais et/ou marge", "frais"], "Notes": ["notes", "remarques"] },
    words: ["Transaction Type"],
    ops: { "conversion": "Convert", "convertir": "Convert", "echange": "Convert", "revenus de recompenses": "Rewards Income", "revenu de recompense": "Reward Income", "revenus de staking": "Staking Income", "transfert de staking": "Staking Transfer", "transfert vers le staking": "Staking Transfer", "transfert de destaking": "Unstaking Transfer", "recompense d'apprentissage": "Learning Reward", "achat trading avance": "Advanced Trade Buy", "vente trading avance": "Advanced Trade Sell" } },
  { platform: "SwissBorg",
    heads: { "Local time": ["heure locale"], "Time in UTC": ["heure utc", "heure en utc", "date utc", "temps en utc"], "Type": ["type"], "Currency": ["devise", "monnaie"], "Gross amount": ["montant brut"], "Fee": ["frais"], "Net amount": ["montant net"], "Note": ["note", "remarque"] },
    words: ["Type"], ops: { "gains": "Earnings", "rendement": "Yield", "rendements": "Payouts", "versement": "Payouts", "versements": "Payouts", "bonus": "Bonus" } },
  { platform: "Bitvavo",
    heads: { "Timezone": ["fuseau horaire"], "Date": ["date"], "Time": ["heure"], "Type": ["type"], "Currency": ["devise", "monnaie"], "Amount": ["montant", "quantite"], "Quote Currency": ["devise de cotation"], "Quote Price": ["prix de cotation", "cours"], "Received / Paid Currency": ["devise recue / payee"], "Received / Paid Amount": ["montant recu / paye"], "Fee currency": ["devise des frais"], "Fee amount": ["montant des frais"], "Status": ["statut", "etat"], "Transaction ID": ["id de transaction", "id de la transaction"] },
    words: ["Type"], status: ["Status"] },
  { platform: "Bitpanda",
    heads: { "Transaction ID": ["id de transaction", "id de la transaction"], "Timestamp": TIME, "Transaction Type": ["type de transaction"], "In/Out": ["entree/sortie", "entrant/sortant"], "Amount Fiat": ["montant fiat", "montant en fiat"], "Fiat": ["fiat", "devise"], "Amount Asset": ["montant de l'actif", "montant actif", "quantite de l'actif"], "Asset": ["actif"], "Asset market price": ["prix du marche de l'actif", "prix de l'actif"], "Asset market price currency": ["devise du prix de l'actif", "devise du prix du marche de l'actif"], "Asset class": ["classe d'actif", "classe d'actifs"], "Product ID": ["id du produit", "id produit"], "Fee": ["frais"], "Fee asset": ["actif des frais", "devise des frais"], "Spread": ["spread"], "Spread Currency": ["devise du spread"] },
    words: ["Transaction Type", "In/Out", "Asset class"], ops: { "entrant": "incoming", "entree": "incoming", "sortant": "outgoing", "sortie": "outgoing", "crypto": "Cryptocurrency", "cryptomonnaie": "Cryptocurrency", "fiat": "Fiat" } },
  { platform: "Crypto.com",
    heads: { "Timestamp": TIME, "Transaction Description": ["description de la transaction", "description"], "Currency": ["devise", "monnaie"], "Amount": ["montant"], "To Currency": ["vers la devise", "devise recue"], "To Amount": ["vers le montant", "montant recu"], "Native Currency": ["devise locale", "devise native"], "Native Amount": ["montant en devise locale", "montant natif"], "Transaction Kind": ["type de transaction", "nature de la transaction"], "Transaction Hash": ["hash de transaction", "hash de la transaction"] },
    words: [] },
  { platform: "Ledger Live",
    heads: { "Operation Date": ["date de l'operation", "date d'operation"], "Status": ["statut", "etat"], "Currency Ticker": ["symbole de la devise", "symbole"], "Operation Type": ["type d'operation", "type de l'operation"], "Operation Amount": ["montant de l'operation", "montant"], "Operation Fees": ["frais de l'operation", "frais d'operation", "frais"], "Operation Hash": ["hash de l'operation", "hash"], "Account Name": ["nom du compte"], "Account xpub": ["xpub du compte"], "Countervalue Ticker": ["symbole de la contre-valeur"], "Countervalue at Operation Date": ["contre-valeur a la date de l'operation"], "Countervalue at CSV Export": ["contre-valeur a l'export csv"] },
    words: ["Operation Type"], status: ["Status"], ops: { "envoi": "OUT", "envoye": "OUT", "sortie": "OUT", "reception": "IN", "recu": "IN", "entree": "IN", "recompense": "REWARD", "frais": "FEES" } },
  { platform: "Bybit",
    heads: { "Uid": ["uid", "id utilisateur"], "Currency": ["devise"], "Coin": ["jeton", "token", "crypto", "monnaie"], "Contract": ["contrat"], "Type": ["type"], "Direction": ["sens", "direction"], "QTY": ["quantite"], "Amount": ["montant"], "Funding": ["financement"], "Fee Paid": ["frais payes"], "Cash Flow": ["flux de tresorerie"], "Change": ["variation", "changement"], "Wallet Balance": ["solde du portefeuille"], "Account Balance": ["solde du compte"], "Action": ["action"], "Time": TIME, "Description": ["description"] },
    words: ["Type", "Direction"] },
  { platform: "OKX",
    heads: { "id": ["identifiant"], "Order id": ["id de l'ordre", "id d'ordre"], "Time": TIME, "Trade Type": ["type de trade", "type de transaction"], "Symbol": ["symbole"], "Action": ["action"], "Type": ["type"], "Amount": ["montant", "quantite"], "Fee": ["frais"], "Fee Unit": ["unite des frais"], "Balance Change": ["variation du solde"], "Balance Unit": ["unite du solde"], "Before Balance": ["solde avant", "solde precedent"], "After Balance": ["solde apres"], "Status": ["statut", "etat"], "PnL": ["pnl", "p&l"] },
    words: ["Trade Type", "Action", "Type"], status: ["Status"], ops: { "conversion": "Convert", "comptant": "Spot", "au comptant": "Spot" } },
  { platform: "KuCoin",
    heads: { "UID": ["uid"], "Account Type": ["type de compte"], "Currency": ["devise", "monnaie"], "Side": ["sens", "cote", "direction"], "Amount": ["montant"], "Fee": ["frais"], "Remark": ["remarque", "remarques"], "Type": ["type"], "Time": TIME, "Staked Coin": ["jeton stake", "token stake"], "Earnings Coin": ["jeton des gains", "token des gains"], "Earnings Type": ["type de gains", "type de gain"], "Payment Account": ["compte de paiement"], "Sell": ["vente", "vendre"], "Buy": ["achat", "acheter"], "Tax": ["taxe"], "Status": ["statut", "etat"] },
    words: ["Side", "Type", "Earnings Type"], status: ["Status"], ops: { "depot": "Deposit", "retrait": "Withdrawal", "entree": "In", "entrant": "In", "sortie": "Out", "sortant": "Out", "debit": "Debit", "credit": "Credit" } },
  { platform: "Bitget",
    heads: { "Date": TIME, "Coin": ["jeton", "token", "crypto", "monnaie", "actif"], "Type": ["type"], "Amount": ["montant", "quantite"], "Fee": ["frais"], "Available": ["disponible", "solde disponible"], "Transaction ID": ["id de transaction"], "Order ID": ["id de l'ordre", "id d'ordre"] },
    words: ["Type"] },
  { platform: "Nexo",
    heads: { "Transaction": ["transaction"], "Type": ["type"], "Input Currency": ["devise d'entree"], "Input Amount": ["montant d'entree"], "Output Currency": ["devise de sortie"], "Output Amount": ["montant de sortie"], "USD Equivalent": ["equivalent usd", "equivalent en usd"], "Fee": ["frais"], "Fee Currency": ["devise des frais"], "Details": ["details"], "Date / Time": ["date / heure", "date et heure", "date/heure"] },
    words: ["Type"], ops: { "depot": "Deposit", "depot de cryptos": "Top up Crypto", "depot crypto": "Top up Crypto", "achat de crypto": "Buy Crypto", "vente de crypto": "Sell Crypto", "interets": "Interest", "echange": "Exchange" } },
  // futures : résultats ou ordres — reconnus comme tels, jamais lus comme des achats de cryptos
  { platform: "Futures",
    heads: { "Symbol": ["symbole", "paire"], "Contracts": ["contrat", "contrats"], "Side": ["sens", "cote", "direction"], "Closing Direction": ["sens de cloture", "direction de cloture"], "Leverage": ["levier", "effet de levier"], "Position": ["position"], "Quantity": ["quantite", "qte"], "Entry Price": ["prix d'entree"], "Exit Price": ["prix de sortie"], "Closed P&L": ["p&l cloture", "pnl cloture", "profit cloture"], "Realized PnL": ["pnl realise", "p&l realise", "profit realise", "profits et pertes realises", "pertes et profits realises"], "Price": ["prix"], "Fee": ["frais"], "Time": [...TIME, "heure de cloture", "heure de la transaction"], "Trade Time": ["heure du trade"] },
    words: ["Side", "Closing Direction"] },
];

/** Déjà reconnu par un lecteur dédié. L'historique d'ordres par paire ne suffit pas : il comprend quelques titres français
 *  et cacherait un export de futures (contrat, levier…), qui serait lu comme des achats de cryptos. */
function knownPlatform(grid: Cell[][], fileName: string): string | null {
  const account = adaptAccountHistory(grid);
  if (account) return account.platform;
  if (isBinanceStatement(grid[0] ?? []) || !!normalizeBinanceStatement(grid)) return "Binance";
  if (detectKraken(grid) !== null) return "Kraken";
  if (detectSwissborg(grid) !== null) return "SwissBorg";
  if (detectLedgerLive(grid)) return "Ledger Live";
  if (detectChainExport(grid) || detectTaxSoftwareCsv(grid)) return "Other";
  if (detectDerivatives(grid, fileName)) return "Futures";
  const a = adaptExport(grid);
  return a && !a.pairs ? a.platform : null;
}
const DEDICATED: Record<string, (g: Cell[][]) => boolean> = {
  Binance: (g) => !!normalizeBinanceStatement(g),
  Kraken: (g) => detectKraken(g) !== null,
  SwissBorg: (g) => detectSwissborg(g) !== null,
  "Ledger Live": detectLedgerLive,
  Futures: (g) => !!detectDerivatives(g),
};
const recognizes = (t: Template, g: Cell[][]) => {
  if (DEDICATED[t.platform]) return DEDICATED[t.platform]!(g);
  const a = adaptExport(g);
  return !!a && !a.pairs && a.platform === t.platform;
};

function translate(grid: Cell[][], hr: number, t: Template, native: boolean): { out: Cell[][]; unknown: string[] } | null {
  const en = new Map(Object.keys(t.heads).map((h) => [key(h), h]));
  const fr = new Map(Object.entries(t.heads).flatMap(([h, names]) => names.map((n) => [n, h] as const)));
  const taken = new Set<string>();
  let changed = 0;
  const head = (grid[hr] ?? []).map((c) => {
    const full = key(c), suffix = /\s*\([^)]*\)$/.exec(full)?.[0] ?? "", bare = full.slice(0, full.length - suffix.length);
    const same = en.get(full) ?? en.get(bare), to = same ?? fr.get(full) ?? fr.get(bare);
    // deux colonnes pour un même titre : la première seulement, l'autre reste telle quelle
    if (!to || taken.has(to + suffix)) return c;
    taken.add(to + suffix);
    // déjà le titre anglais (« Détails » n'en diffère que par l'accent, que les lecteurs n'enlèvent pas)
    if (same && String(c).toLowerCase().replace(/_/g, " ").includes(key(same))) return c;
    changed++;
    // précision gardée (« (UTC+2) », « (EUR) ») : le fuseau et la monnaie se lisent là
    if (!suffix || to.includes("(") || (to === "UTC_Time" && suffix.trim() === "(utc)")) return to;
    return `${to} ${suffix.trim().toUpperCase()}`;
  });
  // au moins deux titres vraiment traduits : sinon ce n'est pas un relevé français de cette plateforme
  if (changed < 2 && !native) return null;
  const at = (names: readonly string[]) => new Set(head.map((c, i) => (names.some((n) => key(n) === key(c).replace(/\s*\([^)]*\)$/, "")) ? i : -1)).filter((i) => i >= 0));
  const words = at(t.words), status = at(t.status ?? []);
  const details = t.platform === "Nexo" ? head.findIndex(c => key(c) === "details") : -1;
  let valueChanges = 0;
  const unknown = new Set<string>();
  const english = new Set([...Object.values(OPS), ...Object.values(STATUS), ...Object.values(t.ops ?? {})].map(key));
  const out = grid.map((r, i) => i < hr ? r : i === hr ? head : r.map((c, k) => {
    if (k === details && typeof c === "string") {
      const match = /^([^/]+)(\s*\/.*)?$/.exec(c);
      const translated = match ? STATUS[key(match[1])] : undefined;
      // Les détails Nexo commencent par le statut ; conserver le reste exactement.
      if (translated && key(translated) !== key(match![1])) { valueChanges++; return translated + (match![2] ?? ""); }
      return c;
    }
    if (!words.has(k) && !status.has(k)) return c;
    const v = key(c);
    if (!v || v === "-") return c;
    const ledgerAllowed = t.platform === "Ledger Live" ? (status.has(k) ? ["confirmed", "pending", "failed", "cancelled"] : ["in", "out", "reward", "fees"]) : null;
    const to = status.has(k) ? STATUS[v] : t.ops?.[v] ?? OPS[v];
    if (ledgerAllowed && !ledgerAllowed.includes(key(to ?? c))) {
      unknown.add(String(c).trim().slice(0, 60));
      return c;
    }
    if (to) {
      // Même mot (ex. Staking) : pas une traduction française en soi.
      if (key(to) !== v) valueChanges++;
      return changed || key(to) !== v ? to : c;
    }
    if (!english.has(v)) unknown.add(String(c).trim().slice(0, 60));
    return c;
  }));
  if (changed < 2 && !valueChanges) return null;
  // Ces deux lecteurs attendent les titres dès la première ligne.
  return { out: t.platform === "Binance" || t.platform === "Ledger Live" ? out.slice(hr) : out, unknown: [...unknown] };
}

/** Relevé français d'une plateforme connue → le même en anglais ; null si déjà reconnu ou pas concerné. */
export function frenchExport(grid: Cell[][], fileName = ""): FrenchExport | null {
  if (grid.length < 2) return null;
  const known = knownPlatform(grid, fileName);
  for (let hr = 0; hr < Math.min(grid.length, 30); hr++) {
    if ((grid[hr] ?? []).filter((c) => key(c)).length < 4) continue;
    const candidates: FrenchExport[] = [];
    for (const t of TEMPLATES) {
      // Une traduction ne doit ni écraser un format connu, ni fabriquer un Binance
      // sur la base de quatre intitulés génériques.
      const native = known === t.platform;
      if (known && !native) continue;
      if (t.platform === "Binance" && !normalizeBinanceStatement(grid.slice(hr))) continue;
      const r = translate(grid, hr, t, native);
      if (r && recognizes(t, r.out)) candidates.push({ platform: t.platform, grid: r.out, unknown: r.unknown });
    }
    if (candidates.length === 1) return candidates[0]!;
    if (candidates.length > 1) throw new Error("Plusieurs formats de relevé correspondent. Télécharge le relevé en anglais pour éviter une attribution erronée.");
  }
  return null;
}

/** Score des intitulés propres aux relevés FR/EN, avant reconstruction des colonnes PDF.
 * Ne compte chaque titre qu'une fois ; une ligne de texte libre ne suffit pas. */
export function frenchHeaderScore(cells: Cell[]): number {
  let best = 0;
  for (const t of TEMPLATES) {
    const matches = new Set<string>();
    for (const c of cells) {
      const full = key(c), bare = full.replace(/\s*\([^)]*\)$/, "");
      if (!bare) continue;
      const h = Object.entries(t.heads).find(([name, aliases]) => [key(name), ...aliases].some(a => a === full || a === bare));
      if (h) matches.add(h[0]);
    }
    if (matches.size >= 4 && matches.size >= cells.length * 0.6) best = Math.max(best, matches.size);
  }
  return best;
}
