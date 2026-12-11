import { useApp, useData } from "./context";
import { displayRate } from "./format";

/**
 * Taux d'affichage pour chaque date d'un graphique : une valeur d'il y a deux
 * ans se convertit au cours de bitcoin (ou du dollar) d'il y a deux ans, pas
 * à celui d'aujourd'hui. En euros, le taux vaut toujours 1.
 */
export function useUnitRates(isos: string[], unit: string) {
  const { app } = useApp();
  const r = useData(
    async () => (unit === "USD" || unit === "BTC" ? app.historicalRates(isos, unit) : isos.map(() => 1)),
    [isos.length ? `${isos[0]}|${isos[isos.length - 1]}|${isos.length}` : "", unit],
  );
  const fallback = displayRate(unit) ?? 1;
  return (i: number) => r.data?.[i] ?? fallback;
}

export { cumulativeInUnit } from "./format";
