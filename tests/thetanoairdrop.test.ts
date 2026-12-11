import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import "./helpers";

const prov = { id: "p", async current(ids: string[]) { const m = new Map(); for (const i of ids) if (i === "theta-token" || i === "atomone") m.set(i, { price: Dec.from("0.6"), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as unknown as PriceProvider;
const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [prov] });

describe("THETA sur une adresse sans historique lisible : jamais un airdrop", () => {
  test("historique Theta non lu → pas d'« airdrop de genèse »", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a" });
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "theta", liquid: "1602", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.repos.wallets.markSynced(w.id, "1");
    await app.repos.settings.set(`history_unread:${w.id}`, "1");
    (app as unknown as { changed(): void }).changed();
    const d = await app.dashboard();
    assert.ok(!d.adjustments.some((t) => t.asset === "theta" && t.type === "AIRDROP"), d.adjustments.map((t) => `${t.type} ${t.asset}`).join(", "));
    assert.ok(d.report.positions.find((p) => p.asset === "theta")!.airdrop.totalQuantity.isZero(), "aucun THETA « reçu en airdrop »");
  });

  test("même avec un historique lu mais vide : Theta n'est pas une chaîne à allocation de genèse", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "theta", network: "theta", address: "0xc37eded7a8532dad5660a3a376248722dcd6a99a" });
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "theta", liquid: "1602", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.repos.wallets.markSynced(w.id, "1");
    (app as unknown as { changed(): void }).changed();
    assert.ok(!(await app.dashboard()).adjustments.some((t) => t.asset === "theta" && t.type === "AIRDROP"));
  });
});
