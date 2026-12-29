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
