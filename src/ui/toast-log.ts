/**
 * Messages déjà affichés (en bas de l'écran) : ils disparaissent seuls au bout de quelques
 * secondes, et restent consultables dans la cloche (« Messages récents »). En mémoire seulement :
 * la liste repart à zéro au prochain lancement.
 */
export type LoggedToast = { id: number; text: string; error: boolean; at: number };
const MAX = 30;
let log: LoggedToast[] = [];
const subs = new Set<() => void>();

export function logToast(t: LoggedToast): void {
  log = [t, ...log.filter((x) => x.text !== t.text)].slice(0, MAX);
  for (const f of subs) f();
}
export function toastLog(): readonly LoggedToast[] { return log; }
export function clearToastLog(): void { log = []; for (const f of subs) f(); }
export function onToastLog(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; }
