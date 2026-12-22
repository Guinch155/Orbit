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
  test("barre toujours chiffrée : étapes en %, pause pendant le choix de l'emplacement, écriture de 20 à 100 %, fin qui reste", async () => {
    const { backgroundTask, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    let t = 0;
    const job = backgroundTask("Orbit sauvegarde", () => t);
    job.step("Préparation des données…", 2);
    t = 300; job.step("Chiffrement…", 15);
    await job.pause(); // fenêtre du système : service arrêté
    t = 400; job.progress("Enregistrement : 0 %", 0, 100, 20, 100); // reprise immédiate après la pause
    t = 900; job.progress("Enregistrement : 10 %", 10, 100, 20, 100); // moins d'une seconde : pas d'appel
    t = 1500; job.progress("Enregistrement : 50 %", 50, 100, 20, 100);
    t = 1600; job.progress("Enregistrement : 100 %", 100, 100, 20, 100); // la fin passe toujours
    await job.done("Sauvegarde terminée ✓", "Orbit-donnees-x.json (2,4 Mo) enregistrée.");
    job.progress("tardif", 1, 2);
    assert.deepEqual(calls.map(([c, a]) => `${c}:${a?.done ?? ""}/${a?.total ?? ""}`), ["start:2/100", "start:15/100", "stop:/", "start:20/100", "start:60/100", "start:100/100", "finish:/"]);
    assert.deepEqual(calls.at(-1)![1], { title: "Sauvegarde terminée ✓", text: "Orbit-donnees-x.json (2,4 Mo) enregistrée.", ok: true, keep: false, lang: "fr" });
  });

  test("fenêtre fermée sans choix : la pause suffit, rien ne reste affiché ; ouverture d'Orbit : service resté d'avant effacé", async () => {
    const { backgroundTask, setKeepAliveInvoke, clearStaleService } = await import("../src/ui/keepalive");
    const calls: string[] = [];
    setKeepAliveInvoke(async (cmd) => { calls.push(cmd.replace("plugin:keepalive|", "")); });
    const job = backgroundTask("Orbit sauvegarde");
    job.step("…", 2);
    await job.pause();
    await job.cancel();
    assert.deepEqual(calls, ["start", "stop"]);
    await clearStaleService();
    assert.equal(calls.at(-1), "stop");
  });

  test("échec : notification « non terminée » avec la raison ; annulation : simple arrêt", async () => {
    const { backgroundTask, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    const a = backgroundTask("Orbit sauvegarde");
    a.step("…", 2);
    await a.fail("Sauvegarde non terminée", "espace insuffisant");
    assert.deepEqual(calls.at(-1), ["finish", { title: "Sauvegarde non terminée", text: "espace insuffisant", ok: false, keep: false, lang: "fr" }]);
    const b = backgroundTask("Orbit sauvegarde");
    b.step("…", 2);
    await b.cancel();
    assert.equal(calls.at(-1)![0], "stop");
  });

  test("une synchro tourne encore : la fin de la sauvegarde est annoncée sans arrêter le service", async () => {
    const { backgroundTask, hold, setKeepAliveInvoke } = await import("../src/ui/keepalive");
    const calls: [string, Record<string, unknown> | undefined][] = [];
    setKeepAliveInvoke(async (cmd, args) => { calls.push([cmd.replace("plugin:keepalive|", ""), args]); });
    hold("sync", { title: "Orbit synchronise", text: "2/5 wallets", done: 2, total: 5 });
    const job = backgroundTask("Orbit sauvegarde");
    job.step("…", 2);
    await job.done("Sauvegarde terminée ✓", "ok");
    assert.equal(calls.at(-2)![1]!.keep, true);
    assert.deepEqual(calls.at(-1), ["start", { title: "Orbit synchronise", text: "2/5 wallets", done: 2, total: 5, lang: "fr" }]);
  });
});

test("fenêtre du système pendant une tâche : service en pause, puis repris", async () => {
  const { hold, release, aroundSystemDialog, setKeepAliveInvoke } = await import("../src/ui/keepalive");
  const calls: string[] = [];
  setKeepAliveInvoke(async (cmd) => { calls.push(cmd.replace("plugin:keepalive|", "")); });
  hold("s", { title: "Orbit sauvegarde", text: "…", done: 10, total: 100 });
  const r = await aroundSystemDialog(async () => { calls.push("fenêtre"); return "chemin"; });
  assert.equal(r, "chemin");
  assert.deepEqual(calls, ["start", "stop", "fenêtre", "start"]);
  await release("s");
});
