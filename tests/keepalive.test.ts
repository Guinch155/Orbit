import { test } from "node:test";
import assert from "node:assert/strict";
import { watchSyncInBackground } from "../src/ui/keepalive";

test("Android : notification de synchro avec progression — démarrée, mise à jour (2 s au plus, dernière étape toujours envoyée), arrêtée", async () => {
  let listener: ((p: never) => void) | null = null;
  const app = { onProgress: (f: (p: never) => void) => { listener = f; return () => true; } };
  const calls: string[] = [];
  let T = 0;
  const timers: (() => void)[] = [];
  watchSyncInBackground(app as never, async (cmd, a) => { const n = a as { text: string; done: number; total: number } | undefined; calls.push(n ? `${cmd.split("|")[1]} ${n.done}/${n.total} ${n.text}` : cmd.split("|")[1]!); }, () => T, (f) => timers.push(f));
  const emit = (running: boolean, wallets: { id: string; name: string; status: string; step: string }[]) => listener!({ running, wallets } as never);
  const w = (id: string, status: string, step = "lecture") => ({ id, name: id, status, step });
  emit(true, [w("hub", "running"), w("dydx", "pending")]);
  T = 500; emit(true, [w("hub", "done"), w("dydx", "running")]); // trop tôt : différé…
  T = 900; emit(true, [w("hub", "done"), w("dydx", "running", "trading")]); // …remplacé par le plus récent
  T = 2000; timers.shift()!(); // …puis envoyé
  T = 2600; emit(false, []);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ["start 0/2 0/2 · hub — lecture", "start 1/2 1/2 · dydx — trading", "stop"]);
});

test("Sauvegarde et synchro en même temps : le service ne s'arrête qu'à la fin de la dernière tâche", async () => {
  const { keepAwakeDuring, hold, release, setKeepAliveInvoke } = await import("../src/ui/keepalive");
  const calls: string[] = [];
  setKeepAliveInvoke(async (cmd, a) => { const n = a as { title: string } | undefined; calls.push(n ? `${cmd.split("|")[1]} ${n.title}` : cmd.split("|")[1]!); });
  let finish!: () => void;
  const backup = keepAwakeDuring("Orbit sauvegarde", "…", () => new Promise<void>((r) => (finish = r)));
  hold("sync", { title: "Orbit synchronise", text: "1/2", done: 1, total: 2 });
  await release("sync");
  assert.deepEqual(calls, ["start Orbit sauvegarde", "start Orbit synchronise", "start Orbit sauvegarde"]);
  finish();
  await backup;
  assert.deepEqual(calls.at(-1), "stop");
  await assert.rejects(keepAwakeDuring("Orbit restaure", "…", async () => { throw new Error("fichier illisible"); }));
  assert.deepEqual(calls.slice(-2), ["start Orbit restaure", "stop"]); // arrêté même en cas d'erreur
});
