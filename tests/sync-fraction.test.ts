import { test } from "node:test";
import assert from "node:assert/strict";
import { syncFraction } from "../src/ui/sync-progress";

const w = (id: string, status: "pending" | "running" | "done" | "error", startedAt?: number, expectedMs?: number) => ({ id, name: id, status, step: "", startedAt, expectedMs });

test("barre de synchro : avance PENDANT la lecture d'un wallet, jamais 100 % avant la fin", () => {
  const p = (ws: ReturnType<typeof w>[]) => ({ running: true, wallets: ws, valuation: null });
  const t0 = 1_000_000;
  // un seul wallet, durée attendue 60 s
  const a = syncFraction(p([w("a", "running", t0, 60_000)]), t0 + 5_000)!;
  const b = syncFraction(p([w("a", "running", t0, 60_000)]), t0 + 30_000)!;
  const c = syncFraction(p([w("a", "running", t0, 60_000)]), t0 + 600_000)!;
  assert.ok(a > 0 && b > a && c > b, `progression continue (${a}, ${b}, ${c})`);
  assert.ok(c < 0.5, "un wallet en cours ne dépasse jamais sa part (1 wallet + étape finale)");
  // 2 wallets terminés sur 3 + étape finale en attente
  const d = syncFraction(p([w("a", "done"), w("b", "error"), w("c", "pending")]))!;
  assert.equal(d, 2 / 4);
  // tout fini (étape finale comprise)
  assert.equal(syncFraction(p([w("a", "done"), { ...w("__final", "done") }])), 1);
});

test("Synchro : la phase est expliquée (première lecture, relecture complète, archive qui peine)", async () => {
  const { PhaseNote } = await import("../src/ui/sync-progress");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { createElement } = await import("react");
  const html = (ws: unknown[]) => renderToStaticMarkup(createElement(PhaseNote, { wallets: ws as never }));
  assert.match(html([{ id: "a", name: "Mon Hub", status: "running", step: "…", phase: "first" }]), /Première lecture de « Mon Hub »[\s\S]*une seule fois/i);
  assert.match(html([{ id: "a", name: "Mon Hub", status: "running", step: "…", phase: "full" }]), /La barre repart de zéro[\s\S]*restent affichés/);
  assert.match(html([{ id: "a", name: "Mon Hub", status: "running", step: "…", phase: "first", retrying: true }]), /réessaie/);
  assert.equal(html([{ id: "a", name: "Mon Hub", status: "running", step: "…", phase: "update" }]), "");
});
