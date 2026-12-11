import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

describe("État du staking", () => {
  test("staké, en cours de déstaking (date de retour), staking liquide, à réclamer", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const c = await app.addWallet({ name: "Cosmos 1", network: "cosmoshub", address: "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz" });
    const e = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41" });
    await app.repos.balances.replaceForWallet(c.id, [{ asset_id: "atom", liquid: "3", staked: "4100", unbonding: "1250", pending_rewards: "2.1" }]);
    await app.repos.balances.replaceForWallet(e.id, [{ asset_id: "steth", liquid: "3.2393", staked: "0", unbonding: "0", pending_rewards: "0" }]);
    await app.repos.settings.set(`unbonding:${c.id}`, JSON.stringify([{ asset: "atom", quantity: "1250", until: "2026-11-03T10:00:00Z" }]));
    const st = await app.stakingStatus();
    const atom = st.find((r) => r.asset === "atom")!;
    assert.equal(atom.staked.toString(), "4100");
    assert.equal(atom.unbonding.toString(), "1250");
    assert.equal(atom.returns[0]!.until, "2026-11-03T10:00:00Z");
    const steth = st.find((r) => r.asset === "steth")!;
    assert.ok(steth.liquidStaking && steth.staked.toString() === "3.2393" && steth.liquid.isZero(), "stETH compté comme staké (staking liquide)");
  });
});
