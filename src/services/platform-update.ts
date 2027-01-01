import type { PortfolioApp } from "./app";
import { parsePlatformList } from "../core/tax/platforms";
import { parseTaxRates } from "../core/tax/rates";
import { parseWorkshop } from "../core/workshop";

/**
 * Listes publiées dans le dépôt d'Orbit et relues ici au plus une fois par jour, à l'ouverture de leur page : sociétés des
 * plateformes (3916-bis) et taux d'impôt (page Fiscalité), Atelier. Rien n'est envoyé. Liste invalide, plus ancienne ou injoignable :
 * Orbit garde celle qu'il a.
 */
export const LIST_URL = "https://raw.githubusercontent.com/Guinch155/Orbit/main/data/plateformes-3916.json";
export const RATES_URL = "https://raw.githubusercontent.com/Guinch155/Orbit/main/data/fiscalite.json";
export const WORKSHOP_URL = "https://raw.githubusercontent.com/Guinch155/Orbit/main/data/atelier.json";
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type Outcome = "new" | "same" | "skipped" | "failed";

async function refresh(app: PortfolioApp, fetchFn: Fetch, now: number, url: string, key: string, dateOf: (raw: string | undefined) => string | undefined): Promise<Outcome> {
  const s = await app.settings();
  if (s.update_check === "0" || now - Number(s[key + "_at"] || "0") < 86_400_000) return "skipped";
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetchFn(url, { signal: ctrl.signal, headers: { "User-Agent": "Orbit-update-check" } });
    if (!r.ok) return "failed"; // réessayé à la prochaine ouverture
    const raw = await r.text(), at = dateOf(raw);
    await app.setSetting(key + "_at", String(now), { silent: true });
    if (!at || raw === s[key] || at < (dateOf(s[key]) ?? "")) return "same";
    await app.setSetting(key, raw);
    return "new";
  } catch { return "failed"; } finally { clearTimeout(t); }
}
export const refreshPlatforms = (app: PortfolioApp, fetchFn: Fetch, now = Date.now()) => refresh(app, fetchFn, now, LIST_URL, "platforms_3916", (raw) => parsePlatformList(raw)?.checked);
export const refreshTaxRates = (app: PortfolioApp, fetchFn: Fetch, now = Date.now()) => refresh(app, fetchFn, now, RATES_URL, "tax_rates", (raw) => parseTaxRates(raw)?.checked);
export const refreshWorkshop = (app: PortfolioApp, fetchFn: Fetch, now = Date.now()) => refresh(app, fetchFn, now, WORKSHOP_URL, "workshop", (raw) => parseWorkshop(raw)?.updated);
