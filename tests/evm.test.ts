import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { EvmConnector } from "../src/blockchain/evm/connector";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { Dec, type PriceProvider } from "../src/core/index";
import { eqDec } from "./helpers";

const ME = "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41";
const STETH = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
const SCAM = "0x1111111111111111111111111111111111111111";
const GRT = "0xc944E90C64B2c07662A292be6244BDf05Cda44a7";

function node(opts: { blockscoutDown?: boolean } = {}) {
  return async (url: string, init?: RequestInit) => {
    const j = (o: unknown) => new Response(JSON.stringify(o));
    if (url.includes("blockscout")) {
      if (opts.blockscoutDown) return new Response("", { status: 503 });
      return j([
        { value: "3170000000000000000", token: { address_hash: STETH, symbol: "stETH", name: "Liquid staked Ether 2.0", decimals: "18", type: "ERC-20", icon_url: "https://assets.coingecko.com/coins/images/13442/small/steth_logo.png", exchange_rate: "2600", reputation: "ok" } },
        { value: "1000000000000000000000", token: { address_hash: SCAM, symbol: "Visit-claim.xyz", name: "Free Airdrop", decimals: "18", type: "ERC-20", icon_url: null, exchange_rate: null, reputation: "scam" } },
        { value: "250000000000000000000", token: { address_hash: GRT, symbol: "GRT", name: "Graph Token", decimals: "18", type: "ERC-20", icon_url: "https://assets.coingecko.com/coins/images/13397/small/grt.png", exchange_rate: "0.2", reputation: "ok" } },
        { value: "1", token: { address_hash: "0x2222222222222222222222222222222222222222", symbol: "NFT", type: "ERC-721" } },
      ]);
    }
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (!Array.isArray(body) && body.method === "eth_getBalance") return j({ result: "0x2a4b88d00d1000" }); // 0,011905 ETH
    if (Array.isArray(body)) return j(body.map((c: { id: number; params: [{ to: string }] }) => ({ id: c.id, result: c.params[0].to.toLowerCase() === STETH.toLowerCase() ? "0x" + (3170000000000000000n).toString(16) : "0x0" })));
    return j({});
  };
}

describe("Tokens ERC-20 d'un wallet Ethereum", () => {
  test("tous les ERC-20 via Blockscout : stETH reconnu, spam signalé, NFT ignorés", async () => {
    const b = await new EvmConnector("ethereum", node()).getBalances(ME);
    const by = Object.fromEntries(b.map((x) => [x.assetId, x]));
    assert.ok(by.eth!.liquid.startsWith("0.011905"));
    assert.equal(by.steth!.liquid, "3.17");
    assert.equal(by.steth!.meta!.coingeckoId, "staked-ether");
    assert.match(by.steth!.meta!.logo!, /steth_logo/);
    assert.equal(by["erc20:grt:da44a7"]!.liquid, "250");
    assert.equal(by["erc20:visitclaimxyz:111111"]!.meta!.spam, true);
    assert.equal(b.length, 4, "le NFT n'est pas compté");
  });

  test("Blockscout indisponible : stETH lu directement sur la blockchain", async () => {
    const b = await new EvmConnector("ethereum", node({ blockscoutDown: true })).getBalances(ME);
    assert.equal(b.find((x) => x.assetId === "steth")!.liquid, "3.17");
  });

  test("bout en bout : stETH du tableur retrouvé sur le wallet (pas de double), spam masqué, prix en €", async () => {
    const prov: PriceProvider = { id: "p", async current(ids) { const m = new Map(); const p: Record<string, string> = { "staked-ether": "2398.02", ethereum: "2400", "usd-coin": "0.86" }; for (const i of ids) if (p[i]) m.set(i, { price: Dec.from(p[i]!), change24h: null, marketCap: null }); return m; }, async range() { return []; } };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: node(), priceProviders: () => [prov] });
    await app.addTransaction({ walletId: null, timestamp: "2025-11-02T00:00:00.000Z", type: "DEPOSIT", asset: "steth", quantity: "3.1638", costBasisOverride: "7323.25", currency: "EUR" });
    const w = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: ME });
    await app.syncWallet(w.id);
    const d = await app.dashboard();
    const st = d.report.positions.find((p) => p.asset === "steth")!;
    eqDec(st.quantity, "3.17", "le solde réel (stETH rebasant), pas 3,1638 + 3,17");
    eqDec(st.costBasis, "7323.25", "le coût du tableur est conservé");
    assert.deepEqual(st.byWallet.map((x) => x.walletId), [w.id], "rattaché au wallet Ethereum");
    assert.ok((await app.hiddenAssets()).has("erc20:visitclaimxyz:111111"), "spam masqué d'office");
    eqDec(d.report.positions.find((p) => p.asset === "erc20:grt:da44a7")!.price, Dec.from("0.2").mul("0.86").toString(), "prix USD Blockscout × USDC en €");
    assert.match((await app.tokenInfo()).steth!.logo!, /steth_logo/);
  });
});
