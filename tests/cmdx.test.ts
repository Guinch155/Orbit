import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { CosmosConnector, lsmInfo } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { coveredReceptions } from "../src/services/reconcile";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { eqDec, tx } from "./helpers";

const CMDX_IBC = "ibc/CMDX0000000000000000000000000000000000000000000000000000000001";
const ME = bech32Encode("stride", Uint8Array.from({ length: 20 }, (_, i) => i + 121));
const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); if (ids.includes("comdex")) m.set("comdex", { price: Dec.from("0.000083"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
const node = async (url: string) => {
  const u = new URL(url);
  const j = (o: unknown) => new Response(JSON.stringify(o));
  if (u.pathname.includes("denom_traces/CMDX")) return j({ denom_trace: { base_denom: "ucmdx", path: "transfer/channel-49" } });
  if (u.pathname.includes("channel-49/ports/transfer/client_state")) return j({ identified_client_state: { client_state: { chain_id: "comdex-1" } } });
  // description incomplète publiée par la chaîne : une seule unité, 0 décimale
  if (u.pathname.includes("denoms_metadata")) return j({ metadata: { display: CMDX_IBC, denom_units: [{ denom: CMDX_IBC, exponent: 0 }] } });
  if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: CMDX_IBC, amount: "395070139" }] });
  // le nœud couvre la période (une transaction sans rapport, plus ancienne) : l'ancienne
  // transaction erronée, absente de sa réponse, n'est donc pas « conservée » à la relecture
  if (u.pathname.endsWith("/txs")) return j({ tx_responses: [{ height: "1", txhash: "UNRELATED", code: 0, timestamp: "2025-12-01T00:00:00Z", events: [] }] });
  return j({});
};

describe("CMDX compté un million de fois (cas réel)", () => {
  test("ancienne identification en cache (0 décimale) : corrigée à la synchro, soldes et historique", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: node, priceProviders: () => [prov] });
    const w = await app.addWallet({ name: "Keplr · Stride", network: "stride", address: ME });
    // état laissé par une version précédente
    await app.repos.settings.set("denom_rules", "5");
    await app.repos.assets.saveDenom("stride", CMDX_IBC, "cmdx", 0);
    await app.repos.transactions.insertMany([{ ...tx("TRANSFER_IN", "cmdx", "395070139", { walletId: w.id, timestamp: "2026-01-01T00:00:00.000Z" }), source: "sync:stride", externalId: "OLD" }]);
    await app.repos.wallets.markSynced(w.id, "100");
    await app.repos.balances.replaceForWallet(w.id, [{ asset_id: "cmdx", liquid: "395070139", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    const before = (await app.dashboard()).report.positions.find((p) => p.asset === "cmdx")!;
    assert.equal(app.suspiciousPositions((await app.dashboard()).report).length, 1, "garde-fou déclenché");
    eqDec(before.quantity, "395070139");

    await app.syncWallet(w.id);
    const d = await app.dashboard();
    const after = d.report.positions.find((p) => p.asset === "cmdx")!;
    eqDec(after.quantity, "395.070139", "la bonne quantité");
    assert.ok(after.currentValue!.lt("0.05"), "quelques centimes");
    assert.equal(app.suspiciousPositions(d.report).length, 0);
    assert.ok(!(await app.transactions()).some((t) => t.quantity === "395070139"), "ancienne transaction erronée remplacée");
  });

  test("description à 0 décimale ignorée pour un token inconnu (6 par défaut)", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.stride!, async (url) => {
      const u = new URL(url);
      if (u.pathname.includes("denom_traces/X")) return new Response(JSON.stringify({ denom_trace: { base_denom: "uxyz", path: "transfer/channel-1" } }));
      if (u.pathname.includes("denoms_metadata")) return new Response(JSON.stringify({ metadata: { display: "ibc/X", denom_units: [{ denom: "ibc/X", exponent: 0 }] } }));
      return new Response("{}", { status: 404 });
    }, undefined, ["https://node.test"]);
    assert.equal((await c.resolveDenom("ibc/X"))!.exponent, 6);
  });

  test("staking tokenisé du Hub (LSM) reconnu comme des ATOM", () => {
    assert.deepEqual(lsmInfo("cosmosvaloper18sqvyf4ss84qree7gndph5chmm82fglsqfylwn/120613"), { assetId: "atom", exponent: 6, symbol: "ATOM", uncertain: false });
    assert.equal(lsmInfo("cosmosvaloper1abc"), null);
  });

  test("après resynchronisation, une réception déjà rapprochée n'est pas comptée deux fois", () => {
    const out = tx("INTERNAL_TRANSFER", "atom", "600", { walletId: "binance", counterWalletId: "hub", timestamp: "2023-06-01T10:00:00.000Z" });
    const inn = tx("TRANSFER_IN", "atom", "600", { walletId: "hub", timestamp: "2023-06-01T10:40:00.000Z" });
    const other = tx("TRANSFER_IN", "atom", "600", { walletId: "hub", timestamp: "2024-01-01T10:00:00.000Z" });
    assert.deepEqual(coveredReceptions([out, inn, other]).map((t) => t.id), [inn.id]);
  });
});
