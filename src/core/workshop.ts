/**
 * ATELIER — ce qui arrive dans Orbit : idées proposées, en cours, livrées. La liste est publiée dans le dépôt
 * (data/atelier.json) et relue par toutes les versions : elle change sans nouveau build. Après une modification ici :
 * `npx tsx scripts/workshop-json.mts`. Ordre de la liste = ordre affiché. Une idée « proposée » n'est pas une promesse.
 */
export type WorkshopStatus = "idea" | "doing" | "done";
export interface WorkshopItem { id: string; status: WorkshopStatus; title: string; titleEn: string; text: string; textEn: string; /** dessin de la pastille (inconnu : ampoule) */ icon?: string; /** livrée : version où elle est arrivée */ version?: string }
export interface WorkshopList { updated: string; items: WorkshopItem[] }

export const BUILT_IN_WORKSHOP: WorkshopList = {
  updated: "2027-01-01",
  items: [
    { id: "widget-android", status: "idea", icon: "phone", title: "Widget Android", titleEn: "Android widget", text: "Ton portefeuille sur l'écran d'accueil du téléphone, sans ouvrir Orbit.", textEn: "Your portfolio on your phone's home screen, without opening Orbit." },
    { id: "alertes-prix", status: "idea", icon: "bell", title: "Alertes de prix", titleEn: "Price alerts", text: "Une notification quand un token atteint le prix que tu as choisi.", textEn: "A notification when a token reaches the price you chose." },
    { id: "fiscalite-pays", status: "idea", icon: "globe", title: "Fiscalité par pays", titleEn: "Taxes by country", text: "Choisis ton pays : d'abord un export pour ton comptable, puis le calcul, pays par pays. Aujourd'hui, seule la France est calculée.", textEn: "Choose your country: first an export for your accountant, then the calculation, country by country. Today, only France is calculated." },
    { id: "objectifs", status: "idea", icon: "target", title: "Objectifs", titleEn: "Goals", text: "Un nombre de tokens ou un revenu de staking à atteindre, avec ton avancement.", textEn: "A number of tokens or a staking income to reach, with your progress." },
    { id: "annee-crypto", status: "idea", icon: "star", title: "Ton année crypto", titleEn: "Your crypto year", text: "Ton bilan en une image à partager, sans aucun montant ni adresse.", textEn: "Your year in one image to share, with no amounts or addresses." },
    { id: "feuillets", status: "done", icon: "sheets", version: "1.45", title: "Feuillets de wallets", titleEn: "Wallet sheets", text: "Tes wallets triés à ta façon, avec un tableau de bord par feuillet.", textEn: "Your wallets sorted your way, with a dashboard for each sheet." },
    { id: "moonkitt", status: "done", icon: "layers", version: "1.44", title: "Tokens de staking liquide Moonkitt", titleEn: "Moonkitt liquid staking tokens", text: "Reconnus automatiquement, avec leur logo, leur taux et tes gains.", textEn: "Recognized automatically, with their logo, their rate and your gains." },
    { id: "effet-prix-revient", status: "done", icon: "performance", version: "1.43", title: "Effet de chaque opération sur ton prix de revient", titleEn: "Effect of each transaction on your cost", text: "Vois ce que change chaque achat, échange ou récompense.", textEn: "See what each purchase, swap or reward changes." },
  ],
};

export const workshopToJson = () => ({ format: 1, ...BUILT_IN_WORKSHOP });

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= max && !/[<>\u0000-\u001f]/.test(v) ? v : null);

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
      ids.add(x.id); items.push({ id: x.id, status: x.status as WorkshopStatus, title, titleEn, text: body, textEn, ...(x.icon ? { icon: x.icon as string } : {}), ...(x.version ? { version: x.version as string } : {}) });
    }
    return { updated: j.updated, items };
  } catch { return null; }
}
export const currentWorkshop = (raw: string | null | undefined): WorkshopList => parseWorkshop(raw) ?? BUILT_IN_WORKSHOP;
