// Aide aux parcours : choisir un token dans la liste (« Ajouter une opération »).
export async function pickToken(page, index, symbol) {
  await page.locator(".modal .token-picker-btn").nth(index).click(); await page.waitForTimeout(200);
  await page.locator(".token-picker-panel input").fill(symbol); await page.waitForTimeout(900);
  await page.locator(`.token-picker-panel .tp-item:has(strong:text-is("${symbol}"))`).first().click(); await page.waitForTimeout(300);
}
/** Réponse CoinGecko simulée pour la recherche de tokens. */
export const COINS = [
  { id: "bittensor", name: "Bittensor", symbol: "TAO", market_cap_rank: 30, thumb: null, large: null },
  { id: "cosmos", name: "Cosmos Hub", symbol: "ATOM", market_cap_rank: 40, thumb: null, large: null },
  { id: "theta-token", name: "Theta Network", symbol: "THETA", market_cap_rank: 60, thumb: null, large: null },
];
export function searchRoute(u) {
  if (!u.pathname.endsWith("/search")) return null;
  const q = (u.searchParams.get("query") ?? "").toLowerCase();
  return { coins: COINS.filter((c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) };
}
