import type { PortfolioApp } from "./app";
import { parsePlatformList } from "../core/tax/platforms";

/**
 * Sociétés des plateformes (3916-bis) : la liste vérifiée est publiée dans le dépôt d'Orbit et relue ici au plus une fois
 * par jour, à l'ouverture de la page Fiscalité. Rien n'est envoyé. Liste invalide, plus ancienne ou injoignable : Orbit
 * garde celle qu'il a.
 */
export const LIST_URL = "https://raw.githubusercontent.com/Guinch155/Orbit/main/data/plateformes-3916.json";
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export async function refreshPlatforms(app: PortfolioApp, fetchFn: Fetch, now = Date.now()): Promise<"new" | "same" | "skipped" | "failed"> {
  const s = await app.settings();
  if (s.update_check === "0" || now - Number(s.platforms_3916_at || "0") < 86_400_000) return "skipped";
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetchFn(LIST_URL, { signal: ctrl.signal, headers: { "User-Agent": "Orbit-update-check" } });
    if (!r.ok) return "failed"; // réessayé à la prochaine ouverture
    const raw = await r.text(), list = parsePlatformList(raw);
    await app.setSetting("platforms_3916_at", String(now), { silent: true });
    if (!list || raw === s.platforms_3916 || list.checked < (parsePlatformList(s.platforms_3916)?.checked ?? "")) return "same";
    await app.setSetting("platforms_3916", raw);
    return "new";
  } catch { return "failed"; } finally { clearTimeout(t); }
}
