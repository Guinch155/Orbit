import { test, describe } from "node:test";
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

describe("Sauvegarde suivie dans la notification Android", () => {
  test("progression en % (au plus une fois par seconde), puis notification de fin qui reste, service arrêté", async () => {
    const { backgroundTask, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    let t = 0;
    const job = backgroundTask("Orbit sauvegarde", () => t);
    job.step("Préparation des données…");
    t = 1500; job.progress("Enregistrement : 10 %", 10, 100);
    t = 1700; job.progress("Enregistrement : 12 %", 12, 100); // moins d'une seconde après : pas d'appel
    t = 2800; job.progress("Enregistrement : 60 %", 60, 100);
    t = 2900; job.progress("Enregistrement : 100 %", 100, 100); // la fin passe toujours
    await job.done("Sauvegarde terminée ✓", "Orbit-donnees-x.json (2,4 Mo) enregistrée.");
    job.progress("tardif", 1, 2); // après la fin : ignoré
    assert.deepEqual(calls.map(([c, a]) => `${c}:${a?.done ?? ""}/${a?.total ?? ""}`), ["start:0/0", "start:10/100", "start:60/100", "start:100/100", "finish:/"]);
    assert.deepEqual(calls.at(-1)![1], { title: "Sauvegarde terminée ✓", text: "Orbit-donnees-x.json (2,4 Mo) enregistrée.", ok: true, keep: false });
  });

  test("échec : notification « non terminée » avec la raison ; annulation : simple arrêt", async () => {
    const { backgroundTask, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    const a = backgroundTask("Orbit sauvegarde");
    a.step("…");
    await a.fail("Sauvegarde non terminée", "espace insuffisant");
    assert.deepEqual(calls.at(-1), ["finish", { title: "Sauvegarde non terminée", text: "espace insuffisant", ok: false, keep: false }]);
    const b = backgroundTask("Orbit sauvegarde");
    b.step("…");
    await b.cancel();
    assert.equal(calls.at(-1)![0], "stop");
  });

  test("une synchro tourne encore : la fin de la sauvegarde est annoncée sans arrêter le service", async () => {
    const { backgroundTask, hold, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    hold("sync", { title: "Orbit synchronise", text: "2/5 wallets", done: 2, total: 5 });
    const job = backgroundTask("Orbit sauvegarde");
    job.step("…");
    await job.done("Sauvegarde terminée ✓", "ok");
    assert.equal(calls.at(-2)![1]!.keep, true);
    assert.deepEqual(calls.at(-1), ["start", { title: "Orbit synchronise", text: "2/5 wallets", done: 2, total: 5 }]);
  });
});
