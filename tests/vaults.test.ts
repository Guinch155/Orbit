import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";
import { CosmwasmVaultClient, factoryCreator } from "../src/blockchain/cosmos/vaults";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { Dec, type PriceProvider } from "../src/core/index";
import { eqDec } from "./helpers";

// Contrat simulé qui se comporte comme un vault CosmWasm (réponses d'erreur comprises)
const VAULT = bech32Encode("cosmos", Uint8Array.from({ length: 32 }, (_, i) => i * 7 + 1));
const SHARE = `factory/${VAULT}/inflow_usdc_l3_ushare`;
const USDC_IBC = "ibc/F663521BF1836B00F5F177680F74BFB9A8B5654A694D0D2BC249E03CF2509013";
function node(opts: { variants: string[]; perShare: string }) {
  return async (url: string) => {
    const u = new URL(url);
    const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
    const smart = /\/smart\/(.+)$/.exec(u.pathname);
    if (smart) {
      const msg = JSON.parse(Buffer.from(decodeURIComponent(smart[1]!), "base64").toString());
      const k = Object.keys(msg)[0]!;
      if (!opts.variants.includes(k)) return j({ code: 2, message: `Error parsing into type inflow_vault::msg::QueryMsg: unknown variant \`${k}\`, expected one of ${opts.variants.map((v) => "`" + v + "`").join(", ")}: query wasm contract failed` }, 400);
      if (k === "config") return j({ data: { config: { deposit_denom: USDC_IBC, vault_shares_denom: SHARE, max_withdrawals_per_user: 10 } } });
      if (k === "shares_equivalent_value") return j({ data: String(BigInt(msg[k].shares) * BigInt(opts.perShare) / 1000000n) });
      if (k === "pool_info") return j({ data: { total_pool_value: "1043210000", total_shares_issued: "1000000000" } });
    }
    if (u.pathname.endsWith(`/contract/${VAULT}`)) return j({ contract_info: { label: "Inflow USDC Vault" } });
    if (u.pathname.includes("denom_traces/F663")) return j({ denom_trace: { base_denom: "uusdc" } });
    return j({ message: "not found" }, 404);
  };
}
const usdcEur: PriceProvider = { id: "p", async current(ids) { const m = new Map(); if (ids.includes("usd-coin")) m.set("usd-coin", { price: Dec.from("0.92"), change24h: null, marketCap: null }); return m; }, async range() { return []; } };

describe("Parts de vault CosmWasm (Inflow / Hydro)", () => {
  test("le créateur d'un denom factory est le contrat", () => {
    assert.equal(factoryCreator(SHARE), VAULT);
  });

  test("découverte des requêtes du contrat, puis conversion parts → USDC", async () => {
    const c = new CosmwasmVaultClient(node({ variants: ["config", "pool_info", "shares_equivalent_value", "user_shares_equivalent_value"], perShare: "1043210" }), ["https://node.test"]);
    const q = (await c.quote(VAULT, SHARE, 1_000_000n))!;
    assert.equal(q.method, "shares_equivalent_value");
    assert.equal(q.assetsBase, 1_043_210n);
    assert.equal(q.depositDenom, USDC_IBC);
    assert.equal(q.label, "Inflow USDC Vault");
  });

  test("repli sur le ratio valeur totale / parts émises", async () => {
    const c = new CosmwasmVaultClient(node({ variants: ["config", "pool_info"], perShare: "0" }), ["https://node.test"]);
    const q = (await c.quote(VAULT, SHARE, 1_000_000n))!;
    assert.equal(q.method, "pool_info (ratio)");
    assert.equal(q.assetsBase, 1_043_210n);
  });

  test("la position apparaît valorisée en euros dans le portefeuille", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 9));
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: node({ variants: ["config", "shares_equivalent_value"], perShare: "1043210" }), priceProviders: () => [usdcEur] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    const id = "tf:inflow_usdc_l3_ushare:" + VAULT.slice(-6);
    await app.repos.assets.ensure(id, "INFLOW_USDC_L3_USHARE");
    await app.repos.assets.saveDenom("cosmoshub", SHARE, id, 6);
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-02T00:00:00.000Z", type: "TRANSFER_IN", asset: id, quantity: "174.917025", costBasisOverride: "160", currency: "EUR" });
    const d = await app.dashboard();
    const p = d.report.positions.find((x) => x.asset === id)!;
    eqDec(p.price, Dec.from("1.04321").mul("0.92").toString());
    eqDec(p.currentValue!.round(2), "167.88"); // 174,917025 × 1,04321 × 0,92
    assert.deepEqual(await app.suspectedSpam(d.report), [], "un vault valorisé n'est pas du spam");
    const meta = (await app.vaultInfo(id))!;
    // nom affiché : convention Hydro (« Hydro · <token> ») plutôt que le libellé brut du contrat ;
    // l'utilisateur précise ensuite le profil (Steady, Balanced, Frontier)
    assert.deepEqual([meta.label, meta.depositAsset, meta.underlyingPerShare], ["Hydro · USDC", "usdc", "1.04321"]);
  });
});

describe("Vaults — rafraîchissement", () => {
  test("un token réaffiché est valorisé immédiatement (pas de délai de 5 min)", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 9));
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: node({ variants: ["config", "shares_equivalent_value"], perShare: "1043210" }), now: () => Date.parse("2026-10-04T12:00:00Z"), priceProviders: () => [usdcEur] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    const id = "tf:inflow_usdc_l3_ushare:" + VAULT.slice(-6);
    await app.repos.assets.ensure(id, "INFLOW_USDC_L3_USHARE");
    await app.repos.assets.saveDenom("cosmoshub", SHARE, id, 6);
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-02T00:00:00.000Z", type: "TRANSFER_IN", asset: id, quantity: "100", currency: "EUR" });
    await app.setAssetsHidden([id], true);
    await app.dashboard(); // rien à valoriser : ne doit PAS bloquer la suite
    await app.setAssetsHidden([id], false);
    const p = (await app.dashboard()).report.positions.find((x) => x.asset === id)!;
    eqDec(p.currentValue, Dec.from(100).mul("1.04321").mul("0.92").toString());
  });
});

describe("Vaults — diagnostic", () => {
  test("échec de valorisation expliqué (requêtes proposées par le contrat)", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 11));
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: node({ variants: ["config", "user_positions", "admins"], perShare: "1" }), now: () => Date.parse("2026-10-04T12:00:00Z"), priceProviders: () => [usdcEur] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    const id = "tf:inflow_usdc_l3_ushare:" + VAULT.slice(-6);
    await app.repos.assets.ensure(id, "INFLOW");
    await app.repos.assets.saveDenom("cosmoshub", SHARE, id, 6);
    await app.addTransaction({ walletId: w.id, timestamp: "2026-09-02T00:00:00.000Z", type: "TRANSFER_IN", asset: id, quantity: "10", currency: "EUR" });
    await app.dashboard();
    const err = await app.vaultError(id);
    assert.match(err!.message, /config, user_positions, admins/);
  });
});
