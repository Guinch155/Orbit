/**
 * ERREURS NON BLOQUANTES — une tâche secondaire peut échouer sans arrêter Orbit (prix
 * indisponible, nœud injoignable…), mais l'erreur n'est jamais avalée en silence : elle est
 * consignée ici, avec son origine, et listée dans « Copier le diagnostic ».
 */
export interface RecordedError {
  at: string;
  where: string;
  message: string;
}

const MAX = 50;
const recorded: RecordedError[] = [];

export function recordError(where: string, e: unknown): void {
  recorded.push({ at: new Date().toISOString(), where, message: e instanceof Error ? e.message : String(e) });
  if (recorded.length > MAX) recorded.splice(0, recorded.length - MAX);
}

/** Pour `.catch(...)` : consigne l'erreur et renvoie la valeur de repli prévue. */
export function orRecord<T>(where: string, value: T): (e: unknown) => T {
  return (e: unknown) => {
    recordError(where, e);
    return value;
  };
}

export function recentErrors(): readonly RecordedError[] {
  return recorded;
}
