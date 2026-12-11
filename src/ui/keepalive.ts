import { tr } from "./i18n";
import type { PortfolioApp } from "../services/app";

/**
 * Android : pendant une synchro, un service de premier plan (notification « Orbit synchronise »
 * avec barre de progression) empêche le téléphone de geler Orbit quand tu passes sur une autre
 * appli. Démarré au début de la synchro, mis à jour au plus toutes les 2 s (la dernière étape
 * est toujours envoyée), arrêté à la fin. Ailleurs (PC, navigateur) : rien.
 */
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
type Note = { text: string; done: number; total: number };
const tauriInvoke: Invoke = (cmd, args) => import("@tauri-apps/api/core").then((m) => m.invoke(cmd, args));

export function watchSyncInBackground(app: Pick<PortfolioApp, "onProgress">, invoke: Invoke = tauriInvoke, now = () => Date.now(), delay = (f: () => void, ms: number) => setTimeout(f, ms)): void {
  let on = false;
  let sent = "";
  let lastAt = 0;
  let pending: Note | null = null;
  let timer = false;
  const call = (cmd: "start" | "stop", args?: Note) => invoke(`plugin:keepalive|${cmd}`, args).catch(() => undefined); // sans service : synchro normale
  const send = () => {
    timer = false;
    if (!on || !pending) return;
    const key = JSON.stringify(pending);
    if (key !== sent) { sent = key; lastAt = now(); void call("start", pending); }
    pending = null;
  };
  app.onProgress((p) => {
    if (!p.running) {
      if (on) { on = false; sent = ""; pending = null; void call("stop"); }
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
