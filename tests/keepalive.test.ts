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
