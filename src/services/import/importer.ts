import { Dec } from "../../core/decimal/decimal";
import { TX_TYPES, type FiatCurrency, type Transaction, type TxType } from "../../domain/types";

/**
 * IMPORT EXCEL / CSV
 *
 * Indépendant du format : l'UI lit le fichier (SheetJS pour .xlsx, texte pour
 * .csv) et fournit une grille de cellules. Ce module :
 *  1. trouve la ligne d'en-tête (les fichiers perso ont souvent un titre avant) ;
 *  2. propose un mapping colonnes → champs (synonymes FR/EN) ;
 *  3. parse nombres (« 1 234,56 € ») et dates (JJ/MM/AAAA, ISO, série Excel) ;
 *  4. produit un APERÇU ligne par ligne : erreurs, avertissements, doublons ;
 *  5. ne crée les transactions qu'à la validation, rattachées à un lot
 *     d'import annulable. Rien n'est jamais écrasé.
 */

export type Cell = string | number | boolean | Date | null | undefined;

export const IMPORT_FIELDS = [
  "date",
  "type",
  "asset",
  "quantity",
  "price",
  "total",
  "fee",
  "feeAsset",
  "wallet",
  "counterAsset",
  "counterQuantity",
  "txHash",
  "notes",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ColumnMapping = Partial<Record<ImportField, number>>;

export const FIELD_LABELS: Record<ImportField, string> = {
  date: "Date",
  type: "Type d'opération",
  asset: "Actif (token)",
  quantity: "Quantité",
  price: "Prix unitaire",
  total: "Montant total (investi / reçu)",
  fee: "Frais",
  feeAsset: "Devise des frais",
  wallet: "Wallet / plateforme",
  counterAsset: "Actif reçu (swap)",
  counterQuantity: "Quantité reçue (swap)",
  txHash: "Hash de transaction",
  notes: "Notes",
};

const SYNONYMS: Record<ImportField, string[]> = {
  date: ["date", "date (utc)", "date utc", "transaction date", "transaction time", "created at", "date d'achat", "date achat", "jour", "timestamp", "time", "datetime", "date operation", "date de l'operation", "heure", "temps", "utc time", "date utc", "horodatage"],
  type: ["type", "operation", "opération", "nature", "sens", "transaction type", "kind", "type d'operation"],
  asset: ["token", "coin symbol", "coin name", "cryptocurrency", "asset symbol", "actif", "asset", "crypto", "coin", "symbole", "symbol", "cryptomonnaie", "devise crypto", "ticker", "jeton"],
  quantity: ["quantite", "quantité", "nombre de tokens", "nb tokens", "nombre", "qty", "quantity", "amount", "montant tokens", "tokens", "nb"],
  price: ["prix", "price per coin", "price/coin", "buy price", "sell price", "execution price", "prix d'achat", "prix achat", "prix unitaire", "cours", "price", "unit price", "prix au moment"],
  total: ["montant investi", "total value", "total spent", "total received", "total cost", "total amount", "investi", "montant", "total", "cout", "coût", "cost", "valeur", "montant eur", "montant €", "invested", "total eur", "somme"],
  fee: ["frais", "fee", "fees", "commission"],
  feeAsset: ["devise frais", "fee coin", "fee symbol", "frais devise", "fee currency", "fee asset"],
  wallet: ["wallet", "portefeuille", "plateforme", "exchange", "compte", "broker", "source"],
  counterAsset: ["actif recu", "actif reçu", "received asset", "token recu", "vers"],
  counterQuantity: ["quantite recue", "quantité reçue", "received quantity", "qte recue"],
  txHash: ["hash", "tx hash", "txhash", "transaction id", "txid", "id de transaction", "hash de transaction", "id transaction"],
  notes: ["notes", "note", "commentaire", "commentaires", "remarque", "description"],
};

/** Colonnes calculées d'un tableur perso : jamais importées comme données. */
const COMPUTED_HINTS = [
  "prix moyen",
  "pru",
  "pmp",
  "valeur actuelle",
  "prix actuel",
  "cours actuel",
  "plus-value",
  "plus value",
  "benefice",
  "bénéfice",
  "perte",
  "p&l",
  "pnl",
  "performance",
  "%",
  "rendement",
  "roi",
];

const TYPE_WORDS: Array<[RegExp, TxType]> = [
  [/^(achat|buy|purchase|acquisition|achat cb|dca)/i, "BUY"],
  [/^(vente|sell|sale|cession)/i, "SELL"],
  [/(staking|stake reward|reward|récompense|recompense|rewards|intérêts|interets|interest)/i, "STAKING_REWARD"],
  [/airdrop/i, "AIRDROP"],
  [/(swap|échange|echange|conversion|convert)/i, "SWAP"],
  [/(transfert interne|internal)/i, "INTERNAL_TRANSFER"],
  [/^transfer[\s_-]*in$|^transfert entrant$/i, "TRANSFER_IN"],
  [/^transfer[\s_-]*out$|^transfert sortant$/i, "TRANSFER_OUT"],
  [/(dépôt|depot|deposit|réception|reception|receive)/i, "DEPOSIT"],
  [/(retrait|withdraw|envoi|send)/i, "WITHDRAWAL"],
  [/(frais|fee)/i, "FEE"],
  [/(délégation|delegation|delegate)/i, "DELEGATE"],
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2019\u2018`´]/g, "'")
    .replace(/\((?:€|eur|euros?|\$|usd|%)\)|€/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_\-.:()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// ─────────────────────────── CSV ─────────────────────────────────────────

/**
 * Séparateur de colonnes : celui qui découpe le plus de lignes en un MÊME nombre de colonnes (≥ 2), hors
 * guillemets — et pas seulement d'après la première ligne (un titre « Mon export » en tête de fichier
 * faisait tout lire comme une seule colonne).
 */
function detectDelimiter(t: string): string {
  // En-tête Orbit versionné : le séparateur est non ambigu, même avec des notes multilignes.
  const first = t.split(/\r?\n/, 1)[0]!;
  if (/;(?:"Orbit JSON v1"|Orbit JSON v1)$/.test(first)) return ";";
  if (/,(?:"Orbit JSON v1"|Orbit JSON v1)$/.test(first)) return ",";
  const lines = t.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  const count = (l: string, d: string) => { let n = 0, q = false; for (const c of l) { if (c === '"') q = !q; else if (!q && c === d) n++; } return n; };
  let best = ",", bestScore = -1;
  for (const d of [";", ",", "\t", "|"]) {
    const freq = new Map<number, number>();
    for (const l of lines) { const n = count(l, d); if (n > 0) freq.set(n, (freq.get(n) ?? 0) + 1); }
    // nombre de lignes qui partagent le découpage le plus courant, départagé par le nombre de colonnes
    const [cols, rows] = [...freq].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [0, 0];
    const score = rows * 1000 + cols;
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "");
  const delim = detectDelimiter(t);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') (cell += '"'), i++;
        else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) row.push(cell), rows.push(row);
  // Les lignes vides sont conservées : les numéros de ligne de l'aperçu
  // correspondent ainsi exactement à ceux du fichier ouvert dans Excel.
  while (rows.length && rows[rows.length - 1]!.every((c) => c.trim() === "")) rows.pop();
  // Export CoinMarketCap : chaque ligne de données est UNE cellule entre guillemets qui contient toute la
  // ligne (« "2026-01-02 10:00:00,""ETH"",""buy"",…" »). Si l'en-tête a plusieurs colonnes et qu'une ligne
  // n'en a qu'une seule contenant le séparateur, on relit cette cellule comme une ligne à part entière.
  const width = rows[0]?.length ?? 0;
  if (width >= 3) {
    for (let k = 1; k < rows.length; k++) {
      const r = rows[k]!;
      const filled = r.filter((c) => c.trim() !== "");
      if (filled.length === 1 && filled[0]!.includes(delim)) {
        const inner = parseCsv(filled[0]!)[0];
        if (inner && inner.length >= Math.min(width, 3)) rows[k] = inner;
      }
    }
  }
  return rows;
}

// ─────────────────────────── Nombres & dates ────────────────────────────

export type DecimalSep = "," | ".";

export function detectDecimalSeparator(values: Cell[]): DecimalSep {
  let comma = 0,
    dot = 0;
  for (const v of values) {
    if (typeof v !== "string") continue;
    const s = v.replace(/\s|\u00a0|\u202f/g, "");
    if (/\d,\d{1,2}$|\d,\d{4,}$/.test(s) || /\.\d{3},\d/.test(s)) comma++;
    if (/\d\.\d{1,2}$|\d\.\d{4,}$/.test(s) || /,\d{3}\.\d/.test(s)) dot++;
  }
  return comma > dot ? "," : ".";
}

/**
 * Lecteurs d'un fichier entier pour les imports dédiés : nombre (séparateur décimal du fichier, « 1e-7 »,
 * milliers) et date (ISO, JJ/MM ou MM/JJ selon la colonne, horodatage Unix, RFC 1123…). Une seule façon de lire
 * pour tous les formats, celle qu'éprouve la matrice des imports.
 */
export function fileReaders(grid: Cell[][], dateCol?: number) {
  const sample = grid.slice(0, 600);
  const sep = detectDecimalSeparator(sample.flat());
  const us = dateCol !== undefined && dateCol >= 0 ? detectUsDates(sample.map((r) => r[dateCol])) : false;
  return {
    num: (v: Cell): Dec => parseNumber(v, sep) ?? Dec.ZERO,
    date: (v: Cell): string | null => {
      const d = parseDate(v, us);
      if (d || typeof v !== "string" || !/[a-z]/i.test(v)) return d;
      const t = Date.parse(v.trim()); // « Tue, 04 Mar 2025 10:20:30 +0000 »
      return Number.isFinite(t) ? new Date(t).toISOString() : null;
    },
  };
}

/** Séparateur décimal d'UNE écriture de nombre, quand elle n'admet qu'une lecture ; sinon null. */
function decimalOf(s: string): DecimalSep | null {
  const t = s.replace(/^[-+]/, "").replace(/[eE][-+]?\d+$/, "");
  const lastComma = t.lastIndexOf(","), lastDot = t.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) return lastComma > lastDot ? "," : "."; // 1.234,56 / 1,234.56
  const one = lastComma >= 0 ? "," : lastDot >= 0 ? "." : null;
  if (!one) return null;
  const parts = t.split(one);
  // plusieurs fois le même signe : séparateur de milliers (1,234,567)
  if (parts.length > 2) return one === "," ? "." : ",";
  // « 1,234 » ou « 1.234 » : 3 chiffres après, 1 à 3 avant (et pas « 0,123 ») → ambigu
  if (/^[1-9]\d{0,2}$/.test(parts[0]!) && /^\d{3}$/.test(parts[1]!)) return null;
  return one;
}

export function parseNumber(v: Cell, sep: DecimalSep): Dec | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Dec.from(v) : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[\s\u00a0\u202f€$£]|eur|usd|EUR|USD/g, "");
  if (s === "" || s === "-") return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) (neg = true), (s = s.slice(1, -1));
  // le séparateur décimal se décide d'abord CELLULE PAR CELLULE quand l'écriture est sans ambiguïté
  // (« 0,0125 », « 1,5 », « 1.234,56 ») ; celui du fichier ne tranche que « 1,234 » / « 1.234 ».
  // Un fichier qui mélange les deux écritures (réenregistré à moitié par Excel) lisait « 0,0125 » = 125.
  const cellSep = decimalOf(s) ?? sep;
  if (cellSep === ",") s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const d = Dec.tryFrom(s);
  return d && neg ? d.neg() : d;
}

/** Série Excel (jours depuis 1899-12-30) ou texte → ISO UTC. */
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Ordre des dates JJ/MM ou MM/JJ d'une colonne : américain seulement si une valeur l'impose (2e nombre > 12). */
export function detectUsDates(values: Cell[]): boolean {
  let us = false, eu = false;
  for (const v of values) {
    const m = typeof v === "string" ? /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(v.trim()) : null;
    if (!m) continue;
    if (Number(m[2]) > 12) us = true;
    if (Number(m[1]) > 12) eu = true;
  }
  return us && !eu;
}

/** Devise des prix d'un fichier : dollars si les en-têtes ou les montants le disent (CoinMarketCap, exports US). */
export function detectFileCurrency(headers: Cell[], rows: Cell[][] = []): FiatCurrency {
  const h = headers.map((x) => String(x ?? "").toLowerCase()).join(" | ");
  if (/€|\beur\b|euro/.test(h)) return "EUR";
  if (/\$|\busd\b|dollar/.test(h)) return "USD";
  const cells = rows.slice(0, 50).flat().filter((c): c is string => typeof c === "string");
  const usd = cells.filter((c) => /^\s*-?\$\s*\d|\d\s*(usd|\$)\s*$/i.test(c)).length;
  const eur = cells.filter((c) => /€|\d\s*eur\s*$/i.test(c)).length;
  return usd > eur ? "USD" : "EUR";
}

/** Fuseau horaire annoncé par l'en-tête de la colonne des dates (« Date (UTC+1:00) », « Time (GMT-5) ») : décalage en minutes. */
export function headerUtcOffset(h: Cell): number | null {
  const m = /(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i.exec(String(h ?? ""));
  if (!m) return null;
  const min = Number(m[2]) * 60 + Number(m[3] ?? 0);
  return min ? (m[1] === "-" ? -min : min) : null;
}

/** Dates déjà absolues : ne jamais les décaler une seconde fois. */
export function absoluteImportDate(v: Cell): boolean {
  if(v instanceof Date) return true;
  if(typeof v === "number") return v > 1.2e9;
  const raw=String(v??"").trim();
  return /^\d{10}(?:\.\d+)?$|^\d{13}$/.test(raw) || /\d:\d{2}/.test(raw) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
}
export function shiftImportDate(iso: string|null, raw: Cell, offset: number|null): string|null {
  return iso && offset && !absoluteImportDate(raw) ? new Date(Date.parse(iso)-offset*60000).toISOString() : iso;
}

/** « 4 janv. 2024, 15:37 », « 12 août 2025 » → mois anglais abrégé, lu ensuite comme les autres dates. */
const FR_MONTHS: [RegExp, string][] = [["janv(?:ier)?", "Jan"], ["f[ée]vr(?:ier)?", "Feb"], ["mars", "Mar"], ["avr(?:il)?", "Apr"], ["mai", "May"], ["juin", "Jun"], ["juil(?:let)?", "Jul"], ["ao[ûu]t", "Aug"], ["sept(?:embre)?", "Sep"], ["oct(?:obre)?", "Oct"], ["nov(?:embre)?", "Nov"], ["d[ée]c(?:embre)?", "Dec"]].map(([r, e]) => [new RegExp(`^(\\d{1,2})(?:er)? ${r}\\.? (?=\\d{4})`, "i"), `$1 ${e} `]);
function englishMonth(s: string): string {
  if (!/^\d{1,2}(?:er)? [A-Za-zéûÉÛ]/.test(s)) return s;
  for (const [re, to] of FR_MONTHS) if (re.test(s)) return s.replace(re, to).replace(/ à /, " ");
  return s;
}

export function parseDate(v: Cell, us = false): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "number") {
    if (v > 1.2e9 && v < 4.2e9) return new Date(Math.round(v * 1000)).toISOString(); // secondes Unix
    if (v > 1.2e12 && v < 4.2e12) return new Date(Math.round(v)).toISOString(); // millisecondes Unix
    if (v < 20000 || v > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400000)).toISOString();
  }
  if (typeof v !== "string") return null;
  const s = englishMonth(v.trim());
  // horodatage Unix (exports d'API : 1709633700 en secondes, 1709633700000 en millisecondes), années 2009 à 2100
  if (/^\d{10}(\.\d+)?$|^\d{13}$/.test(s)) {
    const ms = s.length === 13 ? Number(s) : Math.round(Number(s) * 1000);
    if (ms > Date.UTC(2009, 0, 1) && ms < Date.UTC(2100, 0, 1)) return new Date(ms).toISOString();
  }
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const [dd, mm] = us ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    const d = new Date(Date.UTC(y, mm - 1, dd, Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0)));
    return d.getUTCMonth() === mm - 1 ? d.toISOString() : null;
  }
  // « Mar 5, 2024 10:20 AM », « 5 Mar 2024 10:20 »
  m = /^(?:([A-Za-z]{3})[a-z]*\.? (\d{1,2})|(\d{1,2}) ([A-Za-z]{3})[a-z]*\.?),? (\d{4})(?:,? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp][Mm])?)?$/.exec(s);
  if (m) {
    const mon = MONTHS[(m[1] ?? m[4])!.toLowerCase()];
    if (!mon) return null;
    let hh = Number(m[6] ?? 12);
    if (m[9]) hh = (hh % 12) + (/p/i.test(m[9]) ? 12 : 0);
    return new Date(Date.UTC(Number(m[5]), mon - 1, Number(m[2] ?? m[3]), hh, Number(m[7] ?? 0), Number(m[8] ?? 0))).toISOString();
  }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) {
    if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0))).toISOString();
  }
  return null;
}

export function parseType(v: Cell, fallback: TxType): TxType | null {
  if (v === null || v === undefined || v === "") return fallback;
  const s = String(v).trim();
  if ((TX_TYPES as readonly string[]).includes(s.toUpperCase())) return s.toUpperCase() as TxType;
  for (const [re, t] of TYPE_WORDS) if (re.test(s)) return t;
  return null;
}

// ─────────────────────────── En-tête & mapping ──────────────────────────

export function findHeaderRow(grid: Cell[][]): number {
  let best = 0,
    bestScore = -1;
  for (let i = 0; i < Math.min(grid.length, 25); i++) {
    const score = grid[i]!.reduce<number>((acc, c) => acc + (typeof c === "string" && guessField(c) ? 1 : 0), 0);
    if (score > bestScore) (best = i), (bestScore = score);
  }
  return best;
}

const UPDATE_DATE = /mise a jour|maj|updated|derniere actualisation/;

function guessField(header: string): ImportField | null {
  const h = norm(header);
  if (!h || UPDATE_DATE.test(h)) return null;
  if (COMPUTED_HINTS.some((k) => h.includes(norm(k)))) return null;
  for (const f of IMPORT_FIELDS) if (SYNONYMS[f].some((s) => h === norm(s))) return f;
  // Ensuite, des MOTS entiers (« id de transaction » ne contient pas le mot « action »)
  const words = ` ${h.replace(/[^a-z0-9]+/g, " ").trim()} `;
  for (const f of IMPORT_FIELDS) if (SYNONYMS[f].some((s) => norm(s).length > 3 && words.includes(` ${norm(s).replace(/[^a-z0-9]+/g, " ").trim()} `))) return f;
  return null;
}

/** Nombre de cellules reconnues comme noms de colonnes (repérage de l'en-tête d'un relevé PDF). */
export function headerScore(cells: Cell[]): number {
  return cells.filter((c) => typeof c === "string" && guessField(c)).length;
}

export function suggestMapping(headers: Cell[]): { mapping: ColumnMapping; ignored: number[] } {
  const mapping: ColumnMapping = {};
  const ignored: number[] = [];
  headers.forEach((h, i) => {
    const f = typeof h === "string" ? guessField(h) : null;
    if (f && mapping[f] === undefined) mapping[f] = i;
    else ignored.push(i);
  });
  return { mapping, ignored };
}

// ─────────────────────────── Aperçu ─────────────────────────────────────

export interface ImportOptions {
  currency: FiatCurrency;
  defaultType: TxType;
  defaultWalletId: string | null;
  /** nom de wallet/plateforme dans le fichier → walletId */
  walletAliases?: Record<string, string>;
  /** symbole du fichier → id d'actif (sinon symbole en minuscules) */
  assetAliases?: Record<string, string>;
  decimalSeparator?: DecimalSep;
  /** Historique d'exécutions d'une plateforme : deux lignes identiques sans identifiant sont deux exécutions, pas un doublon. */
  executions?: boolean;
}

export interface PreviewRow {
  line: number; // numéro de ligne dans le fichier (1-based)
  tx: Transaction | null;
  errors: string[];
  warnings: string[];
  duplicate: boolean;
  skipped: boolean;
}

export interface ImportPreview {
  headerRow: number;
  rows: PreviewRow[];
  stats: { detected: number; valid: number; warnings: number; errors: number; duplicates: number; skipped: number };
  decimalSeparator: DecimalSep;
}

// Conserver la clé de la ligne d'origine même si son prix est ensuite converti ou complété.
// Le préfixe de ligne permet de forcer volontairement l'import de deux lignes identiques.
export function fingerprint(t: Transaction): string {
  const saved = t.source?.startsWith("import:") && /^line:\d+:v2:(.+)$/.exec(t.externalId ?? "");
  if (saved) return saved[1]!;
  const decimal = (n?: string | null) => n ? Dec.from(n).toString() : null;
  return JSON.stringify([
    t.timestamp, t.walletId, t.type, t.asset, decimal(t.quantity), t.currency,
    decimal(t.fiatValue), t.feeAsset, decimal(t.feeAmount), t.counterAsset,
    decimal(t.counterQuantity), t.txHash?.trim() || null,
  ]);
}

export function buildPreview(
  grid: Cell[][],
  mapping: ColumnMapping,
  opts: ImportOptions,
  headerRow = findHeaderRow(grid),
  existing: ReadonlySet<string> = new Set(),
  batchId = "preview",
  /** opérations déjà importées : reconnaît la même opération décrite par un AUTRE fichier de la plateforme */
  known: readonly Transaction[] = [],
): ImportPreview {
  const dataRows = grid.slice(headerRow + 1);
  const numericCols = (["quantity", "price", "total", "fee", "counterQuantity"] as const)
    .map((f) => mapping[f])
    .filter((x): x is number => x !== undefined);
  const sep = opts.decimalSeparator ?? detectDecimalSeparator(dataRows.flatMap((r) => numericCols.map((c) => r[c])));
  const get = (r: Cell[], f: ImportField) => (mapping[f] === undefined ? undefined : r[mapping[f]!]);
  const usDates = mapping.date !== undefined && detectUsDates(dataRows.map((r) => r[mapping.date!]));
  const tzOffset = mapping.date !== undefined ? headerUtcOffset(grid[headerRow]?.[mapping.date]) : null;
  const seen = new Set<string>();
  const rows: PreviewRow[] = [];

  dataRows.forEach((r, k) => {
    const line = headerRow + 2 + k;
    const errors: string[] = [];
    const warnings: string[] = [];
    const rawDate = get(r, "date");
    const rawAsset = get(r, "asset");
    // vide, ou marqueur « pas de valeur » des exports (CoinMarketCap : « -- », ailleurs « - », « N/A »)
    const empty = (c: Cell) => c === undefined || c === null || /^(|-{1,3}|—|n\/?a|none|null)$/i.test(String(c).trim());
    let timestamp = parseDate(rawDate, usDates);
    // heure locale annoncée par l'en-tête (export CoinMarketCap : « Date (UTC+1:00) ») → ramenée en UTC
    timestamp = shiftImportDate(timestamp, rawDate, tzOffset);
    if (empty(rawAsset) && (empty(rawDate) || !timestamp)) {
      rows.push({ line, tx: null, errors, warnings: ["Ligne sans actif ignorée (total, sous-titre, ligne vide…)"], duplicate: false, skipped: true });
      return;
    }
    const num = (f: ImportField, label: string) => {
      const raw = get(r, f);
      if (empty(raw)) return null;
      const v = parseNumber(raw, sep);
      if (!v && !empty(raw)) errors.push(`${label} illisible : « ${String(raw)} »`);
      return v;
    };
    if (!timestamp) errors.push(`Date illisible : « ${String(rawDate ?? "")} »`);
    const symbol = String(rawAsset ?? "").trim();
    if (!symbol) errors.push("Actif manquant");
    const asset = opts.assetAliases?.[symbol] ?? symbol.toLowerCase();

    let qty = parseNumber(get(r, "quantity"), sep);
    if (!qty) errors.push(`Quantité illisible : « ${String(get(r, "quantity") ?? "")} »`);
    let type = parseType(get(r, "type"), opts.defaultType);
    if (!type) {
      errors.push(`Type inconnu : « ${String(get(r, "type"))} »`);
      type = "OTHER";
    }
    if (qty?.isNeg()) {
      if (type === "BUY" && mapping.type === undefined) {
        type = "SELL";
        warnings.push("Quantité négative interprétée comme une vente");
      }
      qty = qty.abs();
    }
    const price = num("price", "Prix")?.abs() ?? null;
    let total = num("total", "Montant")?.abs() ?? null;
    if (qty && price && total && qty.isPos()) {
      const implied = qty.mul(price);
      const gap = implied.sub(total).abs().div(Dec.max(total, Dec.from("0.01")));
      if (gap.gt("0.02")) warnings.push(`Incohérence : ${qty} × ${price} = ${implied.toFixed(2)} ≠ montant ${total.toFixed(2)} (montant retenu)`);
    }
    if (!total && qty && price) total = qty.mul(price);
    // valeur absurde (séparateur décimal mal lu, prix d'un autre token, quantité en plus petite unité…) :
    // signalée AVANT l'import — sinon on se retrouve « millionnaire »
    if (total && total.gt("250000")) warnings.push(`Montant très élevé (${magnitude(total)} ${opts.currency}) : vérifie le séparateur décimal et l'unité de cette ligne`);
    if (type === "BUY" && !total) warnings.push("Achat sans prix ni montant : cost basis inconnu");
    if (type === "STAKING_REWARD" && !total) warnings.push("Reward sans prix : il sera recherché automatiquement");

    // frais écrits avec leur token (« 0,01 ATOM ») : nombre lu, token = devise des frais
    const feeCell = get(r, "fee");
    const feeUnit = typeof feeCell === "string" ? /^\s*(-?[\d\s.,\u00a0\u202f]+)\s*([A-Za-z][A-Za-z0-9.]{1,11})\s*$/.exec(feeCell) : null;
    const fee = (feeUnit && !/^(eur|usd)$/i.test(feeUnit[2]!) ? parseNumber(feeUnit[1]!, sep) : num("fee", "Frais"))?.abs() ?? null;
    const feeAssetRaw = String(get(r, "feeAsset") ?? "").trim() || (feeUnit && !/^(eur|usd)$/i.test(feeUnit[2]!) ? feeUnit[2]! : "");
    const walletName = String(get(r, "wallet") ?? "").trim();
    const walletId = (walletName && opts.walletAliases?.[walletName]) || opts.defaultWalletId;
    const counterSym = String(get(r, "counterAsset") ?? "").trim();
    const counterQty = num("counterQuantity", "Quantité reçue");
    if (type === "SWAP" && (!counterSym || !counterQty)) errors.push("Swap sans actif/quantité reçus");

    if (errors.length || !timestamp || !qty) {
      rows.push({ line, tx: null, errors, warnings, duplicate: false, skipped: false });
      return;
    }
    const t: Transaction = {
      id: `imp:${batchId}:${line}`,
      walletId,
      timestamp,
      type,
      asset,
      quantity: qty.toString(),
      priceAtTransaction: price?.toString() ?? null,
      fiatValue: total?.toString() ?? null,
      currency: opts.currency,
      counterAsset: counterSym ? (opts.assetAliases?.[counterSym] ?? counterSym.toLowerCase()) : null,
      counterQuantity: counterQty?.toString() ?? null,
      feeAsset: fee ? (feeAssetRaw ? (feeAssetRaw.length === 3 && feeAssetRaw === feeAssetRaw.toUpperCase() ? feeAssetRaw : feeAssetRaw.toLowerCase()) : opts.currency) : null,
      feeAmount: fee?.toString() ?? null,
      feeKind: fee ? "TRADING" : null,
      txHash: String(get(r, "txHash") ?? "").trim() || null,
      source: `import:${batchId}`,
      externalId: `line:${line}`,
      status: "OK",
      notes: [String(get(r, "notes") ?? "").trim(), walletName && !opts.walletAliases?.[walletName] ? `Plateforme : ${walletName}` : ""]
        .filter(Boolean)
        .join(" — ") || null,
      importBatchId: batchId,
    };
    const fp = fingerprint(t);
    t.externalId = `line:${line}:v2:${fp}`;
    const duplicate = existing.has(fp) || (seen.has(fp) && !(opts.executions && !t.txHash));
    if (duplicate) warnings.push(existing.has(fp) ? "Doublon probable d'une transaction déjà présente" : "Doublon dans le fichier");
    seen.add(fp);
    rows.push({ line, tx: t, errors, warnings, duplicate, skipped: false });
  });

  if (known.length) markCrossFileDuplicates(rows, known);

  const stats = {
    detected: rows.filter((r) => !r.skipped).length,
    valid: rows.filter((r) => r.tx && !r.duplicate).length,
    warnings: rows.filter((r) => r.warnings.length && !r.skipped).length,
    errors: rows.filter((r) => r.errors.length).length,
    duplicates: rows.filter((r) => r.duplicate).length,
    skipped: rows.filter((r) => r.skipped).length,
  };
  return { headerRow, rows, stats, decimalSeparator: sep };
}

const NEAR_MS = 10_000;
/**
 * Une plateforme donne souvent la même opération dans deux fichiers (historique du compte + historique
 * des trades, journal + « Earn »…) : l'heure est la même à la seconde près, mais les prix, frais ou
 * identifiants sont écrits autrement, et un ordre peut être en un bloc d'un côté, en morceaux de l'autre.
 * Même compte, même sens, mêmes tokens, quantités à 0,5 % près, à 10 s près → doublon (non importé, visible
 * dans l'aperçu, « Importer aussi les doublons » reste possible). Chaque opération connue ne sert qu'une fois :
 * deux achats réellement identiques ne sont jamais réduits à un seul.
 */
export function markCrossFileDuplicates(rows: PreviewRow[], known: readonly Transaction[]): number {
  type Item = { at: number; q: Dec; c: Dec; row?: PreviewRow; used: boolean };
  const IN = new Set(["DEPOSIT", "TRANSFER_IN"]), OUT = new Set(["WITHDRAWAL", "TRANSFER_OUT"]), GAIN = new Set(["STAKING_REWARD", "AIRDROP", "INTEREST", "INCOME"]);
  const keyOf = (t: Transaction) => {
    const kind = IN.has(t.type) ? "in" : OUT.has(t.type) ? "out" : GAIN.has(t.type) ? "gain" : t.type;
    return [t.walletId ?? "", kind, t.asset, t.type === "SWAP" ? t.counterAsset ?? "" : ""].join("|");
  };
  const item = (t: Transaction, row?: PreviewRow): Item => ({ at: Date.parse(t.timestamp), q: Dec.from(t.quantity).abs(), c: Dec.from(t.type === "SWAP" ? t.counterQuantity ?? "0" : "0").abs(), row, used: false });
  const near = (a: Dec, b: Dec) => a.sub(b).abs().lte(Dec.max(a, b).mul("0.005"));
  const pool = new Map<string, Item[]>();
  const exact = new Map<string, number>();
  for (const r of rows) if (r.tx && r.duplicate) { const fp = fingerprint(r.tx); exact.set(fp, (exact.get(fp) ?? 0) + 1); }
  for (const t of known) {
    // déjà reconnue à l'identique par une ligne du fichier : ne peut pas servir une 2e fois
    const fp = fingerprint(t), n = exact.get(fp) ?? 0;
    if (n > 0) { exact.set(fp, n - 1); continue; }
    // retrait ou dépôt déjà relié à un autre de tes wallets : toujours la même sortie / entrée de ce compte
    const keys = t.type === "INTERNAL_TRANSFER" ? [t.walletId && `${t.walletId}|out|${t.asset}|`, t.counterWalletId && `${t.counterWalletId}|in|${t.asset}|`].filter((x): x is string => !!x) : [keyOf(t)];
    for (const k of keys) (pool.get(k) ?? pool.set(k, []).get(k)!).push(item(t));
  }
  const fresh = new Map<string, Item[]>();
  for (const r of rows) if (r.tx && !r.duplicate) { const k = keyOf(r.tx); if (pool.has(k)) (fresh.get(k) ?? fresh.set(k, []).get(k)!).push(item(r.tx, r)); }
  let n = 0;
  const mark = (i: Item) => { i.used = true; i.row!.duplicate = true; i.row!.warnings.push("Déjà présente dans un autre fichier de ce compte (même heure, même quantité)"); n++; };
  for (const [k, news] of fresh) {
    const olds = pool.get(k)!.sort((a, b) => a.at - b.at);
    news.sort((a, b) => a.at - b.at);
    // 1. une ligne ↔ une opération
    for (const i of news) {
      const hit = olds.filter((o) => !o.used && Math.abs(o.at - i.at) <= NEAR_MS && near(o.q, i.q) && near(o.c, i.c)).sort((a, b) => Math.abs(a.at - i.at) - Math.abs(b.at - i.at))[0];
      if (hit) { hit.used = true; mark(i); }
    }
    // 2. un ordre en un bloc ↔ le même ordre en plusieurs morceaux (dans un sens ou dans l'autre)
    const sum = (l: Item[], f: "q" | "c") => Dec.sum(l.map((x) => x[f]));
    for (const i of news) {
      if (i.used) continue;
      const a = news.filter((x) => !x.used && Math.abs(x.at - i.at) <= NEAR_MS), b = olds.filter((o) => !o.used && Math.abs(o.at - i.at) <= NEAR_MS);
      if (!b.length || a.length + b.length < 3 || (a.length > 1 && b.length > 1)) continue;
      if (near(sum(a, "q"), sum(b, "q")) && near(sum(a, "c"), sum(b, "c"))) { b.forEach((o) => (o.used = true)); a.forEach(mark); }
    }
  }
  return n;
}

/** Ordre de grandeur, sans le montant exact : « ~50 », « ~3 000 », « ~2 millions ». */
export function magnitude(v: Dec | number): string {
  const n = Math.abs(typeof v === "number" ? v : v.toNumber());
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n >= 1e9) return `~${Math.round(n / 1e9)} milliard(s)`;
  if (n >= 1e6) return `~${Math.round(n / 1e6)} million(s)`;
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 0);
  const r = Math.round(n / p) * p;
  return n < 1 ? `~${Number(n.toPrecision(1))}` : `~${r.toLocaleString("fr-FR")}`;
}

/**
 * Rapport d'import ANONYME (à copier pour obtenir de l'aide) : structure du fichier et lignes à problème,
 * avec seulement le type, le token, l'ordre de grandeur et la raison — aucun montant exact, aucune date,
 * aucune adresse ni identifiant de transaction.
 */
export function anonymousImportReport(p: ImportPreview, headers: Cell[], meta: { format?: string; currency?: string } = {}): string {
  const scrub = (s: string) => s.replace(/0x[0-9a-fA-F]{8,}|[a-z]{2,10}1[0-9a-z]{20,}|[13][1-9A-HJ-NP-Za-km-z]{25,}/g, "[adresse]").replace(/\d[\d\s.,\u00a0\u202f]*/g, "#");
  const out: string[] = [];
  out.push(`Rapport d'import Orbit (anonyme)${meta.format ? ` — format : ${meta.format}` : ""}`);
  out.push(`Colonnes : ${headers.map((h) => String(h ?? "").trim()).filter(Boolean).join(" | ")}`);
  out.push(`Lignes : ${p.stats.detected} · valides ${p.stats.valid} · avertissements ${p.stats.warnings} · erreurs ${p.stats.errors} · doublons ${p.stats.duplicates} · ignorées ${p.stats.skipped}`);
  out.push(`Séparateur décimal : « ${p.decimalSeparator} »${meta.currency ? ` · devise : ${meta.currency}` : ""}`);
  const byType = new Map<string, { n: number; v: number }>();
  for (const r of p.rows) if (r.tx) { const k = `${r.tx.type} ${r.tx.asset.toUpperCase()}`; const e = byType.get(k) ?? { n: 0, v: 0 }; e.n++; e.v += Dec.tryFrom(r.tx.fiatValue ?? "")?.toNumber() ?? 0; byType.set(k, e); }
  out.push("Par type et token (nombre · valeur totale, ordre de grandeur) :");
  for (const [k, e] of [...byType].sort((a, b) => b[1].v - a[1].v).slice(0, 40)) out.push(`  ${k} : ${e.n} · ${magnitude(e.v)}`);
  const bad = p.rows.filter((r) => r.errors.length || r.warnings.length);
  if (bad.length) {
    out.push(`Lignes à problème (${bad.length}${bad.length > 60 ? ", 60 premières" : ""}) :`);
    for (const r of bad.slice(0, 60)) {
      const what = r.tx ? `${r.tx.type} ${r.tx.asset.toUpperCase()} · ${r.tx.fiatValue ? magnitude(Dec.from(r.tx.fiatValue)) : "sans montant"}` : "non lue";
      out.push(`  ligne ${r.line} · ${what} · ${[...r.errors, ...r.warnings].map(scrub).join(" ; ")}`);
    }
  }
  return out.join("\n");
}

/** Transactions à insérer : valides, non dupliquées (sauf choix contraire). */
export function transactionsToImport(p: ImportPreview, includeDuplicates = false): Transaction[] {
  return p.rows.filter((r) => r.tx && (includeDuplicates || !r.duplicate)).map((r) => r.tx!);
}

// ═══════════════════════════ IMPORT D'UN TABLEAU DE POSITIONS ═══════════════
//
// Beaucoup de tableurs perso ne contiennent pas de journal daté mais un
// instantané : une ligne par actif avec quantité et prix de revient (PRU).
// On le convertit en « soldes d'ouverture » (type DEPOSIT, cost basis =
// quantité × PRU) à une date choisie. Les synchronisations de wallets
// ignorent ensuite tout ce qui précède cette date (setting history_start),
// sinon l'historique on-chain serait compté une seconde fois.

/** Noms complets fréquents → identifiant d'actif. */
export const ASSET_NAME_ALIASES: Record<string, string> = {
  bitcoin: "btc",
  ethereum: "eth",
  ether: "eth",
  steth: "steth",
  "lido staked ether": "steth",
  cosmos: "atom",
  "cosmos hub": "atom",
  osmosis: "osmo",
  celestia: "tia",
  stride: "strd",
  neutron: "ntrn",
  akash: "akt",
  chainlink: "link",
  "theta network": "theta",
  atomone: "atone",
  "atom one": "atone",
  elys: "elys",
  dydx: "dydx",
  usdc: "usdc",
};
export const assetIdFor = (name: string, aliases: Record<string, string> = {}) => {
  const raw = name.trim();
  if (aliases[raw]) return aliases[raw]!;
  const k = norm(raw);
  return ASSET_NAME_ALIASES[k] ?? k.replace(/\s+/g, "");
};

const SNAPSHOT_SYNONYMS = {
  asset: [...SYNONYMS.asset, "nom de la crypto", "nom", "actif"],
  quantity: [...SYNONYMS.quantity, "nombre d'actifs", "nombre d actifs", "nombre d'actions", "detention", "solde"],
  avgCost: ["prix unitaire moyen", "prix de revient", "pru", "pmp", "pum", "prix moyen", "prix moyen d'achat", "cout moyen", "average cost"],
  cost: ["valeur cumulee par actif", "investissement initial", "cout total", "montant investi", "investi", "cost basis"],
} as const;

export interface SnapshotMapping {
  asset?: number;
  quantity?: number;
  avgCost?: number;
  cost?: number;
}

/** Vrai si l'en-tête ressemble à un tableau de positions (pas de date, un PRU). */
export function detectSnapshot(headers: Cell[]): SnapshotMapping | null {
  const m: SnapshotMapping = {};
  let hasDate = false;
  headers.forEach((h, i) => {
    if (typeof h !== "string") return;
    const n = norm(h);
    if (!UPDATE_DATE.test(n) && SYNONYMS.date.some((s) => n === norm(s) || (norm(s).length > 3 && n.startsWith(norm(s))))) hasDate = true;
    for (const f of ["avgCost", "cost", "asset", "quantity"] as const) {
      if (m[f] === undefined && SNAPSHOT_SYNONYMS[f].some((s) => n === norm(s))) {
        m[f] = i;
        return;
      }
    }
  });
  return !hasDate && m.asset !== undefined && m.quantity !== undefined && (m.avgCost !== undefined || m.cost !== undefined) ? m : null;
}

export interface SnapshotOptions {
  date: string; // ISO — date à laquelle le tableau était à jour
  currency: FiatCurrency;
  walletId: string | null;
  assetAliases?: Record<string, string>;
  /** Coût total à utiliser pour un actif à la place de quantité × PRU (ex. calcul exact). */
  costOverrides?: Record<string, string>;
  decimalSeparator?: DecimalSep;
}

export interface SnapshotRow {
  line: number;
  name: string;
  assetId: string | null;
  quantity: Dec | null;
  avgCost: Dec | null;
  cost: Dec | null;
  tx: Transaction | null;
  notes: string[];
  status: "import" | "closed" | "skipped" | "error";
}

export function buildSnapshotPreview(grid: Cell[][], headerRow: number, m: SnapshotMapping, o: SnapshotOptions, batchId = "preview") {
  const rows: SnapshotRow[] = [];
  const numCols = [m.quantity, m.avgCost, m.cost].filter((x): x is number => x !== undefined);
  const sep = o.decimalSeparator ?? detectDecimalSeparator(grid.slice(headerRow + 1).flatMap((r) => numCols.map((c) => r[c])));
  grid.slice(headerRow + 1).forEach((r, k) => {
    const line = headerRow + 2 + k;
    const name = String(r[m.asset!] ?? "").trim();
    const quantity = parseNumber(r[m.quantity!], sep);
    const avgCost = m.avgCost !== undefined ? parseNumber(r[m.avgCost], sep) : null;
    const costCol = m.cost !== undefined ? parseNumber(r[m.cost], sep) : null;
    // Ligne de total, note libre, ligne vide : pas une position
    if (!name || quantity === null || name.length > 40 || /^total/i.test(name)) {
      if (name) rows.push({ line, name, assetId: null, quantity, avgCost, cost: null, tx: null, notes: ["Ligne ignorée (total ou note)"], status: "skipped" });
      return;
    }
    const assetId = assetIdFor(name, o.assetAliases);
    const notes: string[] = [];
    if (quantity.isZero()) {
      rows.push({ line, name, assetId, quantity, avgCost, cost: null, tx: null, notes: ["Position soldée : non importée (son P&L réalisé n'est pas dans le fichier)"], status: "closed" });
      return;
    }
    if (quantity.isNeg()) {
      rows.push({ line, name, assetId, quantity, avgCost, cost: null, tx: null, notes: ["Quantité négative"], status: "error" });
      return;
    }
    let cost: Dec | null = null;
    const override = o.costOverrides?.[assetId];
    if (override) {
      cost = Dec.from(override);
      notes.push(`Coût exact utilisé (${cost.toFixed(2)})`);
    } else if (avgCost) cost = quantity.mul(avgCost);
    else if (costCol) cost = costCol;
    if (cost && costCol && !override && cost.sub(costCol).abs().gt("0.01")) notes.push(`Quantité × PRU = ${cost.toFixed(2)} ≠ coût indiqué ${costCol.toFixed(2)}`);
    if (!cost) notes.push("Coût inconnu : cost basis 0 provisoire");
    const tx: Transaction = {
      id: `snap:${batchId}:${line}`,
      walletId: o.walletId,
      timestamp: o.date,
      type: "DEPOSIT",
      asset: assetId,
      quantity: quantity.toString(),
      costBasisOverride: (cost ?? Dec.ZERO).toString(),
      fiatValue: null,
      currency: o.currency,
      source: `import:${batchId}`,
      externalId: `snapshot:${assetId}`,
      status: cost ? "OK" : "NEEDS_REVIEW",
      reviewReason: cost ? null : "Solde d'ouverture sans coût d'acquisition",
      notes: `Solde d'ouverture importé (${name}, PRU ${avgCost?.toString() ?? "?"})`,
      importBatchId: batchId,
    };
    rows.push({ line, name, assetId, quantity, avgCost, cost, tx, notes, status: "import" });
  });
  return {
    rows,
    transactions: rows.filter((r) => r.tx).map((r) => r.tx!),
    totalCost: Dec.sum(rows.filter((r) => r.cost).map((r) => r.cost!)),
    decimalSeparator: sep,
  };
}


/**
 * Exports PARTIELS de Binance (dépôts, retraits, trades, conversions, achats
 * par carte) : ils ne contiennent qu'une partie de l'historique, déjà présente
 * dans le relevé complet « Historique des transactions ». Les importer en plus
 * compterait ces opérations deux fois.
 */
export function detectBinancePartialExport(headers: Cell[], fileName = ""): { kind: string } | null {
  const h = headers.map((x) => norm(String(x ?? "")));
  const has = (...alts: string[]) => h.some((x) => alts.some((a) => x === a || x.startsWith(a)));
  const f = norm(fileName);
  const binance = /binance/.test(f);
  // historique des dépôts / retraits : jeton + réseau + adresse + txid
  if (has("coin", "jeton", "crypto") && has("network", "reseau") && has("txid", "id de transaction", "transaction id") && (has("address", "adresse") || binance)) {
    return { kind: /retrait|withdraw/.test(f) ? "retraits" : /depot|deposit/.test(f) ? "dépôts" : "dépôts ou retraits" };
  }
  if (has("pair", "paire") && has("side", "sens", "type") && has("executed", "execute", "filled", "rempli")) return { kind: "trades (Spot)" };
  if (binance && has("from", "de") && has("to", "vers") && (has("wallet", "portefeuille") || /convert|conversion/.test(f))) return { kind: "conversions (Convert)" };
  if (binance && /buy|achat|card|carte|fiat/.test(f) && has("method", "methode", "moyen de paiement", "payment method")) return { kind: "achats par carte" };
  return null;
}
