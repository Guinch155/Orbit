import { test } from "node:test";
import assert from "node:assert/strict";
import { checkImport } from "../src/services/import-check";

const tx = (o: Record<string, unknown>) => ({ id: String(Math.random()), walletId: "kr", currency: "EUR", source: "import:test", status: "OK", importBatchId: "b1", ...o }) as never;
const NOW = Date.parse("2026-12-18T12:00:00Z");

test("Contrôle après import : période, trou d'historique, soldes, à vérifier", () => {
  const all = [
    tx({ timestamp: "2026-03-01T10:00:00Z", type: "BUY", asset: "btc", quantity: "0.01" }),
    tx({ timestamp: "2026-04-01T10:00:00Z", type: "SELL", asset: "eth", quantity: "0.5" }), // jamais acheté dans le fichier
    tx({ timestamp: "2026-05-01T10:00:00Z", type: "TRANSFER_OUT", asset: "btc", quantity: "0.004", status: "NEEDS_REVIEW" }),
  ];
  const items = checkImport(all, { batchId: "b1", now: NOW, declared: { btc: "0.006" } });
  const byTitle = (re: RegExp) => items.find((i) => re.test(i.title))!;
  assert.equal(byTitle(/Période/).level, "warn", "le fichier s'arrête il y a plus de 45 jours");
  assert.equal(byTitle(/ETH : plus de sorties/).level, "warn");
  assert.equal(byTitle(/Soldes/).level, "ok", "BTC : 0,01 − 0,004 = 0,006 comme la plateforme");
  assert.equal(byTitle(/à vérifier/).level, "warn");
});

test("Contrôle après import : écart de solde signalé, fichier récent sans trou", () => {
  const all = [tx({ timestamp: "2026-12-10T10:00:00Z", type: "BUY", asset: "atom", quantity: "10" }), tx({ timestamp: "2026-12-12T10:00:00Z", type: "STAKING_REWARD", asset: "atom", quantity: "0.1" })];
  const items = checkImport(all, { batchId: "b1", now: NOW, declared: { atom: "12" } });
  assert.equal(items.find((i) => /Période/.test(i.title))!.level, "ok");
  assert.equal(items.find((i) => /cohérentes/.test(i.title))!.level, "ok");
  assert.match(items.find((i) => /Soldes/.test(i.title))!.detail, /Orbit 10\.1 \/ plateforme 12/);
});

test("doublon avec un autre import (ex. le même achat dans CoinMarketCap et dans le relevé d'un exchange)", () => {
  const base = { currency: "EUR" as const, status: "OK" as const };
  const all = [
    { ...base, id: "k1", type: "BUY" as const, asset: "atom", quantity: "100", walletId: "kraken", timestamp: "2025-03-01T10:00:00.000Z", source: "import:kraken", importBatchId: "A" },
    { ...base, id: "c1", type: "BUY" as const, asset: "atom", quantity: "100.2", walletId: "cmc", timestamp: "2025-03-01T20:00:00.000Z", source: "import:generic", importBatchId: "B" },
    { ...base, id: "c2", type: "BUY" as const, asset: "osmo", quantity: "50", walletId: "cmc", timestamp: "2025-04-01T10:00:00.000Z", source: "import:generic", importBatchId: "B" },
  ];
  const items = checkImport(all as never, { batchId: "B", now: Date.parse("2025-04-02T00:00:00.000Z") });
  const dup = items.find((i) => /ressemblent à un autre import/.test(i.title));
  assert.ok(dup, "doublon signalé");
  assert.match(dup!.title, /^1 opération/);
  assert.match(dup!.detail, /ATOM/);
});
