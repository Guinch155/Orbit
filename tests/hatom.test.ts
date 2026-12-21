import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CosmwasmVaultClient, pickRate } from "../src/blockchain/cosmos/vaults";
import { knownFactoryExponent } from "../src/blockchain/cosmos/connector";
import { DefiLlamaProvider } from "../src/prices/defillama";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

// Contrat hATOM simulé : réponses relevées sur le Cosmos Hub le 04/12/2026
const LST = bech32Encode("cosmos", Uint8Array.from({ length: 32 }, (_, i) => i * 3 + 2));
const HATOM = `factory/${LST}/hatom`;
const VARIANTS = ["config", "basket", "state", "rate", "simulate_mint_native", "simulate_deposit", "simulate_burn"];
const node = async (url: string) => {
  const u = new URL(url);
  const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
  const smart = /\/smart\/(.+)$/.exec(u.pathname);
  if (smart) {
    const k = Object.keys(JSON.parse(Buffer.from(decodeURIComponent(smart[1]!), "base64").toString()))[0]!;
    if (!VARIANTS.includes(k)) return j({ code: 2, message: `Error parsing into type hatom::msg::QueryMsg: unknown variant \`${k}\`, expected one of ${VARIANTS.map((v) => "`" + v + "`").join(", ")}` }, 500);
    if (k === "config") return j({ data: { denom: HATOM, fee_bps: 0, params: { max_validator_commission: "0.05" } } });
    if (k === "state") return j({ data: { bond_denom: "uatom", supply: "274910204622", holders_value: "275479866935", exchange_rate: "1.002072175944808169", delegated: "275527985652" } });
    return j({ code: 2, message: "missing field" }, 500);
  }
  if (u.pathname.endsWith(`/contract/${LST}`)) return j({ contract_info: { label: "hatom" } });
  return j({ message: "not found" }, 404);
};

describe("hATOM (staking liquide de Hydro)", () => {
  test("taux de change lu sur le contrat : 1 hATOM = 1,002072 ATOM, déposé : uatom", async () => {
    const q = await new CosmwasmVaultClient(node as never, ["https://lcd"]).quote(LST, HATOM, 1_000_000n);
    assert.ok(q);
    assert.equal(q!.assetsBase, 1_002_072n);
    assert.equal(q!.depositDenom, "uatom");
    assert.match(q!.method, /taux de change/);
  });
  test("un nombre qui n'est pas un taux (offre, montant) n'est jamais pris pour un taux", () => {
    assert.equal(pickRate({ supply: "274910204622", exchange_rate: "1.0020" }), 1_002_000_000_000_000_000n);
    assert.equal(pickRate({ rate: "274910.5" }), null);
    assert.equal(pickRate({ total: "1.0" }), null);
  });
});

describe("Décimales des tokens « alloyed » d'Osmosis", () => {
  test("allETH 18, allBTC 8, autres factory : inconnues", () => {
    assert.equal(knownFactoryExponent("factory/osmo1k6c8jln7ejuqwtqmay3yvzrg3kueaczl96pk067ldg8u835w0yhsw27twm/alloyed/allETH"), 18);
    assert.equal(knownFactoryExponent("factory/osmo1z6r6qdknhgsc0zeracktgpcxf43j6sekq07nw8sxduc9lg0qjjlqfu25e3/alloyed/allBTC"), 8);
    assert.equal(knownFactoryExponent("factory/cosmos1s8qx0zvz8yd6e4x0mqmqf7fr9vvfn6226hkvrq/ustars"), null);
  });
});

describe("Cours d'Osmosis pour les tokens sans fiche CoinGecko", () => {
  test("« sqs:<denom> » : prix en dollars d'Osmosis converti en euros", async () => {
    const PHOTON = "ibc/D6E02C5AE8A37FC2E3AB1FC8AC168878ADB870549383DFFEA9FD020C234520A7";
    const fetchFn = async (url: string) => {
      if (url.includes("coins.llama.fi")) return new Response(JSON.stringify({ coins: { "coingecko:tether-eurt": { price: 1.16 } } }));
      if (url.includes("sqs.osmosis.zone")) return new Response(JSON.stringify({ [PHOTON]: { "factory/osmo1…/alloyed/allUSDC": "0.0074" } }));
      return new Response("{}", { status: 404 });
    };
    const m = await new DefiLlamaProvider(fetchFn as never).current([`sqs:${PHOTON}`, "cosmos"], "EUR");
    assert.equal(m.get(`sqs:${PHOTON}`)?.price.toNumber().toFixed(6), (0.0074 / 1.16).toFixed(6));
    assert.equal(m.has("cosmos"), false);
  });
});

describe("Rewards de hATOM (dans le taux de change)", () => {
  test("gain du mois = hATOM détenus × hausse du taux depuis l'échange ATOM → hATOM", async () => {
    const { memoryDb } = await import("./sqlite-driver");
    const { createRepositories } = await import("../src/database/repositories");
    const { PortfolioApp } = await import("../src/services/app");
    const { Dec } = await import("../src/core/index");
    const now = Date.parse("2026-12-20T12:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("{}", { status: 404 })) as never, priceProviders: () => [], now: () => now });
    const H = "tf:hatom:960spc";
    await app.repos.assets.ensure(H, "hATOM");
    await app.addTransaction({ walletId: null, timestamp: "2026-11-20T10:00:00.000Z", type: "BUY", asset: "atom", quantity: "10", priceAtTransaction: "4", currency: "EUR" });
    // 4 ATOM → 4 hATOM au taux 1,000 le 01/12 (avant : rien), relevé 1,001 le 10/12, aujourd'hui 1,002
    await app.addTransaction({ walletId: null, timestamp: "2026-12-01T10:00:00.000Z", type: "SWAP", asset: "atom", quantity: "4", counterAsset: H, counterQuantity: "4", currency: "EUR" });
    await app.setSetting(`vault_meta:${H}`, JSON.stringify({ label: null, contract: "c", depositAsset: "atom", underlyingPerShare: "1.002", method: "state (taux de change)", at: new Date(now).toISOString(), kind: "lst" }));
    await app.setSetting(`lst_rates:${H}`, JSON.stringify([["2026-12-10T00:00:00.000Z", "1.001"]]));
    const inc = await app.stakingIncome();
    const l = inc.lstThisMonth.find((x) => x.asset === H);
    assert.ok(l, "hATOM présent dans les rewards du mois");
    assert.equal(l!.quantity.toString(), Dec.from("0.008").toString()); // 4 × (1,002 − 1,000)
    assert.equal(l!.underlyingSymbol, "ATOM");
  });
});

describe("hATOM n'est pas un vault", () => {
  test("pas de panneau vault ; staking liquide : taux, valeur en ATOM, gain depuis l'achat ; l'ATOM garde son nom", async () => {
    const { memoryDb } = await import("./sqlite-driver");
    const { createRepositories } = await import("../src/database/repositories");
    const { PortfolioApp } = await import("../src/services/app");
    const now = Date.parse("2026-12-20T12:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("{}", { status: 404 })) as never, priceProviders: () => [], now: () => now });
    const H = "tf:hatom:960spc";
    await app.repos.assets.ensure(H, "hATOM");
    await app.addTransaction({ walletId: null, timestamp: "2026-11-20T10:00:00.000Z", type: "BUY", asset: "atom", quantity: "10", priceAtTransaction: "4", currency: "EUR" });
    await app.addTransaction({ walletId: null, timestamp: "2026-12-01T10:00:00.000Z", type: "SWAP", asset: "atom", quantity: "4", counterAsset: H, counterQuantity: "4", currency: "EUR" });
    await app.setSetting(`vault_meta:${H}`, JSON.stringify({ label: null, contract: "cosmos1abc", depositAsset: "atom", underlyingPerShare: "1.002", method: "state (taux de change)", at: new Date(now).toISOString(), kind: "lst" }));
    await app.setSetting(`lst_rates:${H}`, JSON.stringify([["2026-12-01T10:00:00.000Z", "1.000"], ["2026-12-20T10:00:00.000Z", "1.002"]]));
    assert.equal(await app.vaultPerformance(H), null, "pas un vault");
    const l = await app.lstPerformance(H);
    assert.ok(l);
    assert.equal(l!.gained.toString(), "0.008");
    assert.equal(l!.worth.toString(), "4.008");
    assert.ok(l!.apr && l!.apr.gt("0.03") && l!.apr.lt("0.05"), `rendement ${l!.apr}`);
    assert.equal((await app.dashboard()).symbols.get("atom"), "ATOM");
  });
});

describe("hATOM reçu dans une transaction du relayeur (retour d'un échange Skip)", () => {
  test("jamais pris pour du spam : l'arrivée est enregistrée", async () => {
    const { LEGIT_FACTORY } = await import("../src/blockchain/cosmos/connector");
    assert.ok(LEGIT_FACTORY.test("factory/cosmos1uwn9dv2tqzw5kzqyvksjygukkguwdpqwyu5u0fn239jaeckczltq960spc/hatom"));
    assert.ok(!LEGIT_FACTORY.test("factory/cosmos1spam000/hatom"));
  });
});
