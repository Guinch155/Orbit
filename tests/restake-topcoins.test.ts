import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const j = (o: unknown) => new Response(JSON.stringify(o));
const NOW = Date.parse("2026-11-17T12:00:00Z");

describe("Restake automatique (authz)", () => {
  test("autorisation de déléguer non expirée → actif, avec échéance ; expirée → inactif", async () => {
    let grants: unknown[] = [];
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async (u: string) => (u.includes("/authz/v1beta1/grants/granter/") ? j({ grants }) : j({})), priceProviders: () => [], now: () => NOW } as never);
    grants = [
      { grantee: "cosmos1restakebot000000000000000000000000abcd", expiration: "2027-03-01T00:00:00Z", authorization: { "@type": "/cosmos.staking.v1beta1.StakeAuthorization", authorization_type: "AUTHORIZATION_TYPE_DELEGATE" } },
      { grantee: "cosmos1other", expiration: "2027-03-01T00:00:00Z", authorization: { "@type": "/cosmos.authz.v1beta1.GenericAuthorization", msg: "/cosmos.gov.v1beta1.MsgVote" } },
    ];
    const r = await app.readRestake("w", "cosmos1me", ["https://node.test"]);
    assert.equal(r?.on, true);
    assert.equal(r?.until, "2027-03-01T00:00:00Z");
    assert.deepEqual(r?.grantees, ["cosmos1restakebot000000000000000000000000abcd"]);
    assert.equal((await app.restakeByWallet()).get("w")?.on, true);
    grants = [{ grantee: "x", expiration: "2026-01-01T00:00:00Z", authorization: { "@type": "/cosmos.authz.v1beta1.GenericAuthorization", msg: "/cosmos.staking.v1beta1.MsgDelegate" } }];
    assert.equal((await app.readRestake("w", "cosmos1me", ["https://node.test"]))?.on, false);
  });
});

describe("Token reconnu du premier coup", () => {
  test("« hype » saisi sans identifiant de cours → Hyperliquid, nom et logo", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async (u: string) => (u.includes("/coins/markets") ? j([
      { id: "hyperliquid", symbol: "hype", name: "Hyperliquid", image: "https://img/hype.png", market_cap_rank: 12 },
      { id: "hype-clone", symbol: "hype", name: "Hype Clone", image: null, market_cap_rank: 240 },
    ]) : j({})) });
    await app.repos.assets.ensure("hype", "HYPE");
    await app.ensurePriceIds();
    const a = (await app.repos.assets.all()).find((x) => x.id === "hype")!;
    assert.equal(a.coingeckoId, "hyperliquid");
    assert.equal(a.name, "Hyperliquid");
    assert.equal((await app.settings())["logo:hype"], "https://img/hype.png");
  });
});
