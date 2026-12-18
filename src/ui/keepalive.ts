import { tr } from "./i18n";
import type { PortfolioApp } from "../services/app";

/**
 * Android : pendant une synchro, une sauvegarde ou une restauration, un service de premier plan
 * (notification « Orbit synchronise / sauvegarde / restaure » avec barre de progression) empêche
 * le téléphone de geler Orbit quand tu passes sur une autre appli. Chaque tâche « tient » le service ;
 * il s'arrête quand plus aucune ne tourne. Ailleurs (PC, navigateur) : rien.
 */
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
type Note = { text: string; done: number; total: number };
type Held = Note & { title: string };
const tauriInvoke: Invoke = (cmd, args) => import("@tauri-apps/api/core").then((m) => m.invoke(cmd, args));

/** Tâches en cours qui gardent Orbit éveillé (la plus récente donne le texte de la notification). */
const holders = new Map<string, Held>();
let svcInvoke: Invoke = tauriInvoke;
const svc = (cmd: "start" | "stop", args?: Held) => svcInvoke(`plugin:keepalive|${cmd}`, args).catch(() => undefined); // sans service : tâche normale

/** Tient le service (ou met à jour sa notification) pour la tâche `id`. */
export function hold(id: string, note: Held): void {
  holders.delete(id);
  holders.set(id, note);
  void svc("start", note);
}

/** Libère la tâche `id` : arrêt du service s'il n'en reste aucune, sinon la notification montre la suivante. */
export function release(id: string): Promise<unknown> {
  if (!holders.delete(id)) return Promise.resolve();
  const last = [...holders.values()].pop();
  return last ? svc("start", last) : svc("stop");
}

/** Exécute `task` en gardant Orbit actif en arrière-plan (sauvegarde, restauration…). */
export async function keepAwakeDuring<T>(title: string, text: string, task: () => Promise<T>): Promise<T> {
  const id = `${title}:${Math.random().toString(36).slice(2)}`;
  hold(id, { title, text, done: 0, total: 0 });
  try { return await task(); } finally { await release(id); }
}

/** Tests : service simulé. */
export function setKeepAliveInvoke(f: Invoke): void { svcInvoke = f; holders.clear(); }

export function watchSyncInBackground(app: Pick<PortfolioApp, "onProgress">, invoke?: Invoke, now = () => Date.now(), delay = (f: () => void, ms: number) => setTimeout(f, ms)): void {
  if (invoke) setKeepAliveInvoke(invoke);
  let on = false;
  let sent = "";
  let lastAt = 0;
  let pending: Note | null = null;
  let timer = false;
  const send = () => {
    timer = false;
    if (!on || !pending) return;
    const key = JSON.stringify(pending);
    if (key !== sent) { sent = key; lastAt = now(); hold("sync", { title: tr("Orbit synchronise"), ...pending }); }
    pending = null;
  };
  app.onProgress((p) => {
    if (!p.running) {
      if (on) { on = false; sent = ""; pending = null; void release("sync"); }
      return;
    }
    const ws = p.wallets.filter((w) => w.id !== "__final" && w.id !== "__prep");
    const done = ws.filter((w) => w.status === "done" || w.status === "error").length;
    const cur = ws.find((w) => w.status === "running");
    const fin = p.wallets.find((w) => w.id === "__final" && w.status === "running");
    const text = fin ? tr(fin.step) : cur ? `${done}/${ws.length} · ${cur.name} — ${tr(cur.step)}`.slice(0, 90) : ws.length ? `${done}/${ws.length} wallets` : tr("Préparation…");
    pending = { text, done: fin ? ws.length : done, total: fin ? 0 : ws.length };
    const first = !on;
    on = true;
    if (first || now() - lastAt >= 2000) send();
    else if (!timer) { timer = true; delay(send, 2000 - (now() - lastAt)); }
  });
}
