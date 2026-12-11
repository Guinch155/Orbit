import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const j = (o: unknown) => new Response(JSON.stringify(o));
// nœud d'archive CryptoCrew : remonte à 2022 ; nœuds habituels : mai 2026 ; ton nœud perso : 2021
const depth: Record<string, string> = { "rest.cosmoshub-main.ccvalidators.com": "2022-05-14T00:00:00Z", "my-archive.example": "2021-09-01T00:00:00Z" };
const fetchFn = async (url: string) => {
  const u = new URL(url);
  if (u.host === "raw.githubusercontent.com") return j({ apis: { rest: [] } });
  if (u.pathname === "/cosmos/tx/v1beta1/txs") return j({ tx_responses: [{ timestamp: depth[u.host] ?? "2026-05-30T00:00:00Z" }] });
  return new Response("", { status: 503 });
};

describe("Nœuds d'archive", () => {
  test("le nœud d'archive public connu passe devant les nœuds élagués", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const r = await app.nodeRanking("cosmoshub", ADDR);
    assert.equal(new URL(r.endpoints[0]!).host, "rest.cosmoshub-main.ccvalidators.com");
  });

  test("ton nœud personnel : testé, prioritaire, avec la date jusqu'où il remonte", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    await app.addWallet({ name: "Hub", network: "cosmoshub", address: ADDR });
    const res = await app.setCustomNode("cosmoshub", "https://my-archive.example/");
    assert.ok(res.ok && res.oldest?.startsWith("2021-09-01"), res.message);
    const r = await app.nodeRanking("cosmoshub", ADDR);
    assert.equal(new URL(r.endpoints[0]!).host, "my-archive.example");
    assert.equal((await app.setCustomNode("cosmoshub", "http://pas-securise.example")).ok, false, "https obligatoire");
  });
});
