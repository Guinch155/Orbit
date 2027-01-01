/** Atelier : liste publiée = liste d'Orbit ; lue en ligne une fois par jour, refusée en entier si elle est douteuse (données inventées). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BUILT_IN_WORKSHOP, currentWorkshop, parseWorkshop, workshopToJson } from "../src/core/workshop";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";
import { WORKSHOP_URL, refreshWorkshop } from "../src/services/platform-update";

type J = { format: number; updated: string; items: Record<string, unknown>[] };
const next = (f: (j: J) => void = () => {}, updated = "2027-02-10") => { const j = JSON.parse(JSON.stringify(workshopToJson())) as J; j.updated = updated; f(j); return JSON.stringify(j); };

test("fichier publié = liste d'Orbit, valide, avec une traduction pour chaque idée", () => {
  const raw = readFileSync("data/atelier.json", "utf8"); assert.deepEqual(JSON.parse(raw), JSON.parse(JSON.stringify(workshopToJson()))); assert.deepEqual(parseWorkshop(raw), BUILT_IN_WORKSHOP);
  for (const x of BUILT_IN_WORKSHOP.items) assert.ok(x.status !== "done" || x.version, x.id + " : version de livraison");
});
test("liste douteuse : refusée en entier, celle d'Orbit reste affichée", () => {
  const first = (j: J) => j.items[0]!;
  const bad: [string, string | null][] = [["vide", null], ["page web", "<html>"], ["plus ancienne", next(() => {}, "2026-01-01")], ["format inconnu", next((j) => { j.format = 2; })], ["aucune idée", next((j) => { j.items = []; })], ["statut inconnu", next((j) => { first(j).status = "promis"; })],
    ["balise", next((j) => { first(j).text = "<img src=x>"; })], ["titre trop long", next((j) => { first(j).title = "a".repeat(81); })], ["sans anglais", next((j) => { delete first(j).textEn; })], ["en double", next((j) => { j.items.push({ ...first(j) }); })], ["version fausse", next((j) => { first(j).version = "bientôt"; })]];
  for (const [why, raw] of bad) { assert.equal(parseWorkshop(raw), null, why); assert.equal(currentWorkshop(raw), BUILT_IN_WORKSHOP, why); }
});
test("lecture en ligne : une fois par jour, sans recalcul du portefeuille, coupée avec la vérification des versions", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) }), T = Date.parse("2027-02-11T10:00:00Z"), D = 86_400_000;
  let calls = 0, body = next((j) => { j.items[0]!.status = "doing"; }); const f = async (u: string) => { assert.equal(u, WORKSHOP_URL); calls++; return new Response(body); };
  const version = () => (app as unknown as { version: number }).version, before = version();
  assert.equal(await refreshWorkshop(app, f, T), "new"); assert.equal(await refreshWorkshop(app, f, T + 3600_000), "skipped"); assert.equal(calls, 1);
  assert.equal(currentWorkshop((await app.settings()).workshop).items[0]!.status, "doing"); assert.equal(version(), before, "les calculs gardés en mémoire restent valables");
  body = next(() => {}, "2027-02-01"); assert.equal(await refreshWorkshop(app, f, T + 2 * D), "same", "une liste plus ancienne ne remplace rien");
  await app.setSetting("update_check", "0"); assert.equal(await refreshWorkshop(app, f, T + 9 * D), "skipped");
});
