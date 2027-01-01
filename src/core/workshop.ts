/**
 * ATELIER — ce qui arrive dans Orbit : idées proposées, en cours, livrées. La liste est publiée dans le dépôt
 * (data/atelier.json) et relue par toutes les versions : elle change sans nouveau build. Après une modification ici :
 * `npx tsx scripts/workshop-json.mts`. Ordre de la liste = ordre affiché. Une idée « proposée » n'est pas une promesse.
 */
import { bech32Decode } from "../blockchain/cosmos/bech32";

export type WorkshopStatus = "idea" | "doing" | "done";
export interface WorkshopItem { id: string; status: WorkshopStatus; title: string; titleEn: string; text: string; textEn: string; /** dessin de la pastille (inconnu : ampoule) */ icon?: string; /** livrée : version où elle est arrivée */ version?: string; /** numéro à mettre en mémo pour voter */ n?: number }
/** Vote des détenteurs d'un token : ouvert seulement quand la liste publiée le contient. `result` : décompte final (voix par idée). */
export interface WorkshopVote { address: string; denom: string; symbol: string; fromHeight: number; opens: string; closes: string; result?: Record<string, string> }
export interface WorkshopList { updated: string; items: WorkshopItem[]; vote?: WorkshopVote }

export const BUILT_IN_WORKSHOP: WorkshopList = {
  updated: "2027-01-01",
  items: [
    { id: "widget-android", n: 1, status: "idea", icon: "phone", title: "Widget Android", titleEn: "Android widget", text: "Ton portefeuille sur l'écran d'accueil du téléphone, sans ouvrir Orbit.", textEn: "Your portfolio on your phone's home screen, without opening Orbit." },
    { id: "alertes-prix", n: 2, status: "idea", icon: "bell", title: "Alertes de prix", titleEn: "Price alerts", text: "Une notification quand un token atteint le prix que tu as choisi.", textEn: "A notification when a token reaches the price you chose." },
    { id: "fiscalite-pays", n: 3, status: "idea", icon: "globe", title: "Fiscalité par pays", titleEn: "Taxes by country", text: "Choisis ton pays : d'abord un export pour ton comptable, puis le calcul, pays par pays. Aujourd'hui, seule la France est calculée.", textEn: "Choose your country: first an export for your accountant, then the calculation, country by country. Today, only France is calculated." },
    { id: "objectifs", n: 4, status: "idea", icon: "target", title: "Objectifs", titleEn: "Goals", text: "Un nombre de tokens ou un revenu de staking à atteindre, avec ton avancement.", textEn: "A number of tokens or a staking income to reach, with your progress." },
    { id: "annee-crypto", n: 5, status: "idea", icon: "star", title: "Ton année crypto", titleEn: "Your crypto year", text: "Ton bilan en une image à partager, sans aucun montant ni adresse.", textEn: "Your year in one image to share, with no amounts or addresses." },
    { id: "feuillets", status: "done", icon: "sheets", version: "1.45", title: "Feuillets de wallets", titleEn: "Wallet sheets", text: "Tes wallets triés à ta façon, avec un tableau de bord par feuillet.", textEn: "Your wallets sorted your way, with a dashboard for each sheet." },
    { id: "moonkitt", status: "done", icon: "layers", version: "1.44", title: "Tokens de staking liquide Moonkitt", titleEn: "Moonkitt liquid staking tokens", text: "Reconnus automatiquement, avec leur logo, leur taux et tes gains.", textEn: "Recognized automatically, with their logo, their rate and your gains." },
    { id: "effet-prix-revient", status: "done", icon: "performance", version: "1.43", title: "Effet de chaque opération sur ton prix de revient", titleEn: "Effect of each transaction on your cost", text: "Vois ce que change chaque achat, échange ou récompense.", textEn: "See what each purchase, swap or reward changes." },
  ],
};

export const workshopToJson = () => ({ format: 1, ...BUILT_IN_WORKSHOP });

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= max && !/[<>\u0000-\u001f]/.test(v) ? v : null);

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
function parseVote(x: unknown, items: readonly WorkshopItem[]): WorkshopVote | null {
  const v = x as Record<string, unknown> | null, address = v && typeof v.address === "string" ? v.address : "", b = bech32Decode(address);
  if (!v || b?.prefix !== "cosmos" || b.bytes.length !== 20 || typeof v.denom !== "string" || !/^factory\/cosmos1[a-z0-9]{38,58}\/[A-Za-z0-9._-]{1,44}$/.test(v.denom) || typeof v.symbol !== "string" || !/^[A-Za-z0-9]{2,12}$/.test(v.symbol)) return null;
  if (!Number.isInteger(v.fromHeight) || (v.fromHeight as number) < 1 || ![v.opens, v.closes].every((t) => typeof t === "string" && TIME.test(t) && Number.isFinite(Date.parse(t))) || (v.opens as string) >= (v.closes as string)) return null;
  if (items.filter((i) => i.n && i.status === "idea").length < 2) return null;
  const result = v.result as Record<string, unknown> | undefined;
  if (result && !(typeof result === "object" && Object.entries(result).every(([id, q]) => items.some((i) => i.id === id) && typeof q === "string" && /^\d{1,15}(\.\d{1,6})?$/.test(q)))) return null;
  return { address, denom: v.denom, symbol: v.symbol, fromHeight: v.fromHeight as number, opens: v.opens as string, closes: v.closes as string, ...(result ? { result: result as Record<string, string> } : {}) };
}

/** Liste lue en ligne : acceptée en entier, ou refusée en entier (null). Jamais plus ancienne que celle d'Orbit. */
export function parseWorkshop(raw: string | null | undefined): WorkshopList | null {
  if (!raw || raw.length > 100_000) return null;
  try {
    const j = JSON.parse(raw) as { format?: unknown; updated?: unknown; items?: unknown };
    if (j.format !== 1 || typeof j.updated !== "string" || !DAY.test(j.updated) || j.updated < BUILT_IN_WORKSHOP.updated || !Array.isArray(j.items) || !j.items.length || j.items.length > 100) return null;
    const items: WorkshopItem[] = [], ids = new Set<string>();
    for (const x of j.items as Record<string, unknown>[]) {
      const title = text(x.title, 80), titleEn = text(x.titleEn, 80), body = text(x.text, 400), textEn = text(x.textEn, 400);
      if (typeof x.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(x.id) || ids.has(x.id) || !title || !titleEn || !body || !textEn || !["idea", "doing", "done"].includes(x.status as string)) return null;
      if (x.version != null && (typeof x.version !== "string" || !/^\d{1,3}(\.\d{1,3}){1,2}$/.test(x.version))) return null;
      if (x.icon != null && (typeof x.icon !== "string" || !/^[a-z]{1,20}$/.test(x.icon))) return null;
      if (x.n != null && (!Number.isInteger(x.n) || (x.n as number) < 1 || (x.n as number) > 999 || items.some((i) => i.n === x.n))) return null;
      ids.add(x.id); items.push({ id: x.id, status: x.status as WorkshopStatus, title, titleEn, text: body, textEn, ...(x.icon ? { icon: x.icon as string } : {}), ...(x.version ? { version: x.version as string } : {}), ...(x.n ? { n: x.n as number } : {}) });
    }
    const given = (j as { vote?: unknown }).vote, vote = given == null ? undefined : parseVote(given, items);
    if (vote === null) return null; // une adresse ou une date fausse ferait perdre des votes : tout est refusé
    return { updated: j.updated, items, ...(vote ? { vote } : {}) };
  } catch { return null; }
}
export const currentWorkshop = (raw: string | null | undefined): WorkshopList => parseWorkshop(raw) ?? BUILT_IN_WORKSHOP;
