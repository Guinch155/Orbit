/** Liste des sociétés (3916-bis) lue en ligne : appliquée si elle est saine et plus récente, sinon ignorée (données inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUILT_IN_LIST, PLATFORMS_3916_CHECKED, classifyAccount, listToJson, parsePlatformList } from "../src/core/tax/platforms";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { LIST_URL, refreshPlatforms } from "../src/services/platform-update";

type J = { format: number; checked: string; platforms: Record<string, any>[] };
const next = (f: (j: J) => void = () => {}, checked = "2027-03-10") => { const j = JSON.parse(JSON.stringify(listToJson())) as J; j.checked = checked; f(j); return JSON.stringify(j); };
const of = (j: J, b: string) => j.platforms.find((p) => p.brand === b)!;
const app = () => new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });

test("fichier publié = liste d'Orbit", () => assert.deepEqual(JSON.parse(readFileSync("data/plateformes-3916.json", "utf8")), JSON.parse(JSON.stringify(listToJson()))));
test("liste plus récente : nouvelle société, ancienne gardée pour les années d'avant, nouvelle plateforme reconnue", () => {
  const l = parsePlatformList(next((j) => {
    const o = of(j, "OKX"); o.before = [{ until: "2027-02-01", entity: o.entity, country: o.country, address: o.address }]; o.entity = "OKX Exemple SAS"; o.country = "France"; o.declare = "no";
    j.platforms.push({ brand: "Plateforme Neuve", url: "neuve.example", entity: "Neuve GmbH", address: "1 rue Inventée, Berlin", country: "Allemagne", declare: "yes", match: "(a+)+$" });
  }))!;
  assert.equal(classifyAccount("OKX", 2027, l).platform!.country, "Malte"); assert.equal(classifyAccount("OKX", 2028, l).status, "other");
  assert.equal(classifyAccount("Mon compte plateforme-neuve", 2027, l).platform!.entity, "Neuve GmbH"); assert.equal(classifyAccount("SwissBorg", 2026, l).platform!.country, "Estonie");
});
test("liste douteuse : refusée en entier", () => {
  const bad: [string, string | null][] = [["pas du JSON", "<html>"], ["même date", next(() => {}, PLATFORMS_3916_CHECKED)], ["plus ancienne", next(() => {}, "2026-01-01")], ["date impossible", next(() => {}, "demain")], ["format inconnu", next((j) => { j.format = 2; })],
    ["plateforme disparue", next((j) => { j.platforms.pop(); })], ["adresse avec du code", next((j) => { of(j, "OKX").address = "<script>"; })], ["site bizarre", next((j) => { of(j, "OKX").url = "javascript:alert(1)"; })], ["statut inconnu", next((j) => { of(j, "OKX").declare = "peut-être"; })], ["code faux", next((j) => { of(j, "OKX").listed.code = "25"; })], ["vide", null]];
  for (const [why, raw] of bad) assert.equal(parsePlatformList(raw), null, why);
});
test("lecture en ligne : une fois par jour, appliquée à la fiscalité, coupée avec la vérification des versions", async () => {
  const a = app(); await a.addWallet({ name: "OKX", network: "manual", address: "" }); let calls = 0, body = next((j) => { of(j, "OKX").address = "2 rue Inventée"; }), status = 200;
  const f = async (u: string) => { assert.equal(u, LIST_URL); calls++; return new Response(body, { status }); }, T = Date.parse("2027-04-01T10:00:00Z"), D = 86_400_000;
  assert.equal((await a.taxReport(2026)).platformsChecked, BUILT_IN_LIST.checked);
  assert.equal(await refreshPlatforms(a, f, T), "new"); assert.equal(await refreshPlatforms(a, f, T + 3600_000), "skipped"); assert.equal(calls, 1);
  const r = await a.taxReport(2026); assert.equal(r.platformsChecked, "2027-03-10"); assert.equal(r.exchanges[0]!.platform!.address, "2 rue Inventée");
  body = "<html>"; assert.equal(await refreshPlatforms(a, f, T + 2 * D), "same"); assert.equal((await a.taxReport(2026)).platformsChecked, "2027-03-10", "la bonne liste est gardée");
  status = 404; assert.equal(await refreshPlatforms(a, f, T + 4 * D), "failed"); assert.equal(await refreshPlatforms(a, f, T + 4 * D), "failed", "réessayée sans attendre");
  await a.setSetting("update_check", "0"); assert.equal(await refreshPlatforms(a, f, T + 9 * D), "skipped");
});
