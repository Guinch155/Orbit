import { test } from "node:test";
import assert from "node:assert/strict";
import { fitToScreen } from "../src/ui/window-fit";

const win = (max: boolean, width: number, height: number, after?: [number, number]) => {
  const calls: string[] = []; let size = { width, height };
  return { calls, isMaximized: async () => max, innerSize: async () => size, unmaximize: async () => { calls.push("-"); }, maximize: async () => { calls.push("+"); if (after) size = { width: after[0], height: after[1] }; } };
};
test("fenêtre agrandie plus large que l'écran : réagrandie une fois", async () => {
  const w = win(true, 2560, 1370, [2304, 1370]);
  assert.equal(await fitToScreen(w, { width: 2304, height: 1440 }, 0), true);
  assert.equal(await fitToScreen(w, { width: 2304, height: 1440 }, 0), false);
  assert.deepEqual(w.calls, ["-", "+"]);
});
test("si rien ne change, pas de boucle", async () => {
  const w = win(true, 2600, 1370);
  await fitToScreen(w, { width: 1920, height: 1080 }, 0); await fitToScreen(w, { width: 1920, height: 1080 }, 0);
  assert.deepEqual(w.calls, ["-", "+"]);
});
test("taille normale, fenêtre non agrandie ou écran inconnu : jamais touchée", async () => {
  for (const [w, s] of [[win(true, 1936, 1050), { width: 1920, height: 1080 }], [win(false, 3000, 900), { width: 1920, height: 1080 }], [win(true, 3000, 900), null]] as const) {
    assert.equal(await fitToScreen(w, s, 0), false); assert.deepEqual(w.calls, []);
  }
});
