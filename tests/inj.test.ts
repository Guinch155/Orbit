import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { SEED_ASSETS } from "../src/database/seed-assets";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { eqDec } from "./helpers";

const INJ = "inj1tf83w2gltmzhandkqvatt9wxqc29yrjpedtjzu";
const node = async (url: string) => {
  const u = new URL(url);
  if (u.pathname.endsWith("/txs")) return new Response("tx indexing disabled", { status: 500 });
  if (u.pathname.includes("/bank/v1beta1/balances")) return new Response(JSON.stringify({ balances: [{ denom: "inj", amount: "125500000000000000000" }] }));
  if (u.pathname.includes("/delegations/")) return new Response(JSON.stringify({ delegation_responses: [{ balance: { denom: "inj", amount: "40000000000000000000" } }] }));
  return new Response("{}");
};
const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); if (ids.includes("injective-protocol")) m.set("injective-protocol", { price: Dec.from("9.5"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };

describe("INJ invisibles (cas réel)", () => {
  test("sauvegarde ancienne (version HTML) : l'INJ connu est ajouté au chargement", () => {
    const old = createMemoryRepositories({ assets: SEED_ASSETS.filter((a) => a.id !== "inj") }).dump();
    const r = createMemoryRepositories({ assets: SEED_ASSETS });
    r.load(old);
    return r.assets.all().then((a) => assert.equal(a.find((x) => x.id === "inj")?.coingeckoId, "injective-protocol"));
  });

  test("historique refusé par le nœud : les soldes INJ sont quand même lus et valorisés", async () => {
    for (const repos of [createRepositories(memoryDb()), createMemoryRepositories({ assets: SEED_ASSETS })]) {
      const app = new PortfolioApp({ repos, fetchFn: node, priceProviders: () => [prov] });
      const w = await app.addWallet({ name: "Keplr · Injective", network: "injective", address: INJ });
      const r = await app.syncWallet(w.id);
      assert.match(r.historyError ?? "", /500/);
      assert.match((await app.syncStatus(w.id))!.message, /soldes à jour ; historique des transactions indisponible/);
      const p = (await app.dashboard()).report.positions.find((x) => x.asset === "inj")!;
      eqDec(p.quantity, "165.5", "125,5 disponibles + 40 stakés");
      eqDec(p.currentValue, Dec.from("165.5").mul("9.5").toString());
    }
  });

  test(".exe : un INJ créé autrefois sans identifiant de prix le récupère (migration)", async () => {
    const db = memoryDb();
    await db.execute("UPDATE assets SET coingecko_id = NULL WHERE id = 'inj'");
    const { readFileSync } = await import("node:fs");
    db.raw.exec(readFileSync(new URL("../src/database/migrations/0008_fill_price_ids.sql", import.meta.url), "utf8"));
    const a = await createRepositories(db).assets.all();
    assert.equal(a.find((x) => x.id === "inj")?.coingeckoId, "injective-protocol");
  });
});
