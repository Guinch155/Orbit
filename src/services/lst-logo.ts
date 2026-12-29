/**
 * Pastille d'un token de staking liquide sans logo publié : ses propres lettres (« gg » pour ggATOM), couleur stable
 * tirée du nom. L'ATOM est ajouté en médaillon par l'affichage. Dessin d'Orbit, jamais un logo imité.
 */
const made = new Map<string, string>();
export function lstLogo(symbol: string): string {
  const hit = made.get(symbol);
  if (hit) return hit;
  const letters = (symbol.replace(/atom/i, "") || symbol).replace(/[^A-Za-z0-9]/g, "").slice(0, 3) || "?";
  let h = 7;
  for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) % 360;
  const size = letters.length === 1 ? 52 : letters.length === 2 ? 44 : 34;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},62%,46%)"/><stop offset="1" stop-color="hsl(${(h + 45) % 360},58%,28%)"/></linearGradient></defs><circle cx="50" cy="50" r="50" fill="url(#g)"/><text x="50" y="50" dy=".35em" text-anchor="middle" font-family="system-ui,Segoe UI,Roboto,sans-serif" font-weight="700" font-size="${size}" fill="#fff">${letters}</text></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  made.set(symbol, url);
  return url;
}

/** Site officiel de Moonkitt, puis son adresse d'avant lancement tant que la première n'a pas encore les fiches. */
const MOONKITT_SITES = ["https://app.moonkitt.com", "https://prelaunch.moonkitt.com"];
const ofMoonkitt = (url: string) => { try { const u = new URL(url); return u.protocol === "https:" && (u.hostname === "moonkitt.com" || u.hostname.endsWith(".moonkitt.com")); } catch { return false; } };
/** Logo déjà enregistré qui vient de Moonkitt : remplacé si le créateur en change. Un autre logo n'est jamais touché. */
export const isMoonkittLogo = (url: string | undefined) => !!url && ofMoonkitt(url);

/**
 * Logos choisis par les créateurs, publiés par Moonkitt (contrat du token → image). Rien d'autre n'est repris du site : nom, taux et
 * soldes viennent de la blockchain. Adresse d'image hors de Moonkitt : ignorée. null = aucun site n'a répondu.
 */
export async function moonkittLogos(fetchFn: (url: string) => Promise<Response>, contracts: readonly string[]): Promise<Map<string, string> | null> {
  const out = new Map<string, string>();
  let read = false;
  for (const site of MOONKITT_SITES) {
    const left = contracts.filter((c) => !out.has(c));
    if (!left.length) break;
    try {
      const res = await fetchFn(`${site}/api/profiles/cosmoshub-4`);
      if (!res.ok) continue;
      const list = ((await res.json()) as { profiles?: Record<string, { logo_url?: unknown } | undefined> } | null)?.profiles;
      if (!list || typeof list !== "object") continue;
      read = true;
      for (const c of left) {
        const raw = list[c]?.logo_url;
        if (typeof raw !== "string" || !raw) continue;
        const url = new URL(raw, site).href;
        if (ofMoonkitt(url)) out.set(c, url);
      }
    } catch { /* site injoignable : le suivant, puis nouvel essai plus tard */ }
  }
  return read ? out : null;
}
