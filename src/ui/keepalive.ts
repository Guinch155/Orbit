import { tr, lang } from "./i18n";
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
const svc = (cmd: "start" | "stop", args?: Held | Record<string, unknown>) => svcInvoke(`plugin:keepalive|${cmd}`, cmd === "start" && args ? { ...args, lang: lang() } : args).catch(() => undefined); // sans service : tâche normale

/** Tient le service (ou met à jour sa notification) pour la tâche `id`. */
export function hold(id: string, note: Held): void {
  holders.delete(id);
  const displayed = { ...note, title: tr(note.title), text: tr(note.text) };
  holders.set(id, displayed);
  void svc("start", displayed);
}

/** Libère la tâche `id` : arrêt du service s'il n'en reste aucune, sinon la notification montre la suivante. */
export function release(id: string): Promise<unknown> {
  if (!holders.delete(id)) return Promise.resolve();
  const last = [...holders.values()].pop();
  return last ? svc("start", last) : svc("stop");
}

/** Exécute `task` en gardant Orbit actif en arrière-plan (sauvegarde, restauration…). */
export async function keepAwakeDuring<T>(title: string, text: string, task: () => Promise<T>, end?: { ok: (r: T) => { title: string; text: string }; fail: string }): Promise<T> {
  const id = `${title}:${Math.random().toString(36).slice(2)}`;
  hold(id, { title, text, done: 0, total: 0 });
  let r: T;
  try { r = await task(); }
  catch (e) {
    if (end) await finishTask(id, { title: end.fail, text: (e as Error)?.message || String(e), ok: false }); else await release(id);
    throw e;
  }
  // fin annoncée par une notification qui reste affichée (sauvegarde, restauration), sinon arrêt simple
  if (end) await finishTask(id, { ...end.ok(r), ok: true }); else await release(id);
  return r;
}

/**
 * Fin de la tâche `id` : notification Android qui RESTE affichée (« Sauvegarde terminée ✓ — fichier,
 * taille », ou l'échec et sa raison) ; le service s'arrête s'il n'est plus tenu par une autre tâche.
 */
export async function finishTask(id: string, end: { title: string; text: string; ok: boolean }): Promise<void> {
  holders.delete(id); // même en pause (déjà retirée) : la fin est annoncée
  const next = [...holders.values()].pop();
  await svcInvoke("plugin:keepalive|finish", { ...end, title: tr(end.title), text: tr(end.text), keep: !!next, lang: lang() }).catch(() => (next ? undefined : svc("stop")));
  if (next) await svc("start", next);
}

/**
 * Tâche longue suivie dans la notification Android (barre de progression en %, mise à jour au plus
 * une fois par seconde) et gardée active en arrière-plan : `step` (étape sans durée connue),
 * `progress` (avancement), puis `done` / `fail` (notification de fin) ou `cancel` (rien à annoncer).
 */
export function backgroundTask(title: string, now = () => Date.now()) {
  const id = `${title}:${Math.random().toString(36).slice(2)}`;
  let last = 0;
  let over = false;
  let paused = false;
  const put = (text: string, pct: number) => { if (!over) { paused = false; hold(id, { title, text, done: Math.max(0, Math.min(100, Math.round(pct))), total: 100 }); } };
  return {
    /** étape, avec l'avancement global de la tâche en % (barre toujours chiffrée, jamais une barre animée sans fin) */
    step(text: string, pct = 0) { last = now(); put(text, pct); },
    /** avancement d'une partie de la tâche (done/total), placé entre `from` et `to` % de la barre */
    progress(text: string, done: number, total: number, from = 0, to = 100) {
      // une mise à jour par seconde suffit ; la première après une pause et la dernière passent toujours
      if (!paused && now() - last < 1000 && done < total) return;
      last = now();
      put(text, from + ((to - from) * done) / Math.max(1, total));
    },
    /**
     * Pause (fenêtre du système ouverte : choix de l'emplacement) : le service est arrêté. Tenu pendant
     * cette fenêtre, il relançait la page d'Orbit en dessous, et le choix ne revenait jamais à Orbit
     * (notification bloquée sur « Choix de l'emplacement »). Reprise au prochain `progress` / `step`.
     */
    async pause() { if (over) return; paused = true; await release(id); },
    async done(endTitle: string, text: string) { over = true; await finishTask(id, { title: endTitle, text, ok: true }); },
    async fail(endTitle: string, text: string) { over = true; if (paused) await svcInvoke("plugin:keepalive|finish", { title: tr(endTitle), text: tr(text), ok: false, keep: holders.size > 0, lang: lang() }).catch(() => undefined); else await finishTask(id, { title: endTitle, text, ok: false }); },
    async cancel() { over = true; await release(id); },
  };
}

/**
 * Fenêtre du système (choix d'un emplacement, d'un fichier) : le service est mis en pause pendant
 * qu'elle est ouverte, puis repris. Tenu, il relançait la page d'Orbit sous la fenêtre et le choix
 * ne revenait pas (sauvegarde bloquée sur « Choix de l'emplacement »).
 */
export async function aroundSystemDialog<T>(f: () => Promise<T>): Promise<T> {
  if (!holders.size) return f();
  await svc("stop");
  try { return await f(); }
  finally { const last = [...holders.values()].pop(); if (last) await svc("start", last); }
}

/** Ouverture d'Orbit : une notification « Orbit sauvegarde / synchronise » restée d'une session précédente est effacée. */
export function clearStaleService(): Promise<unknown> {
  return holders.size ? Promise.resolve() : svc("stop");
}

/** Tests : service simulé. */
export function setKeepAliveInvoke(f: Invoke): void { svcInvoke = f; holders.clear(); }

export function watchSyncInBackground(app: Pick<PortfolioApp, "onProgress">, invoke?: Invoke, now = () => Date.now(), delay: (f: () => void, ms: number) => void = (f, ms) => setTimeout(f, ms)): void {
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
