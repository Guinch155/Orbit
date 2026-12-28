import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { everydayNodes, PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const j = (o: unknown) => new Response(JSON.stringify(o));
// nœud d'archive Citizen Web3 : remonte à 2021 ; nœuds habituels : mai 2026 ; ton nœud perso : 2021
const depth: Record<string, string> = { "api.cosmoshub-4-archive.citizenweb3.com": "2021-10-14T00:00:00Z", "my-archive.example": "2021-09-01T00:00:00Z" };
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
    assert.equal(new URL(r.endpoints[0]!).host, "api.cosmoshub-4-archive.citizenweb3.com");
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

describe("Archive lente ou en maintenance", () => {
  test("une archive qui ne répond pas une fois n'est écartée que 24 h, puis ressondée et remise en tête", async () => {
    let now = Date.parse("2026-06-01T10:00:00Z");
    let archiveDown = true;
    const ARCH = "api.cosmoshub-4-archive.citizenweb3.com";
    const f = async (url: string) => {
      const u = new URL(url);
      if (u.host === "raw.githubusercontent.com") return j({ apis: { rest: [] } });
      if (u.host === ARCH && archiveDown) return new Response("", { status: 503 });
      if (u.pathname === "/cosmos/tx/v1beta1/txs") return j({ tx_responses: [{ timestamp: u.host === ARCH ? "2021-03-01T00:00:00Z" : "2026-03-01T00:00:00Z" }] });
      return new Response("", { status: 503 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: f as never, priceProviders: () => [], now: () => now } as never);
    const r1 = await app.nodeRanking("cosmoshub", ADDR);
    assert.notEqual(new URL(r1.endpoints[0]!).host, ARCH, "archive en panne : pas en tête");
    // 2 jours plus tard (avant : écartée 30 jours, classement gardé 7 jours) : l'archive est revenue
    archiveDown = false;
    now += 2 * 86400000;
    const r2 = await app.nodeRanking("cosmoshub", ADDR);
    assert.equal(new URL(r2.endpoints[0]!).host, ARCH, "archive ressondée et remise en tête");
    assert.ok(r2.probes.find((p) => new URL(p.base).host === ARCH)?.oldest?.startsWith("2021-03"));
  });
});

describe("Toutes les chaînes Cosmos", () => {
  test("un nœud du registre qui remonte loin est retenu comme archive de la chaîne et protégé (24 h)", async () => {
    let now = Date.parse("2026-06-01T10:00:00Z");
    let down = false;
    const DEEP = "rest.deep-node.example";
    const f = async (url: string) => {
      const u = new URL(url);
      if (u.host === "raw.githubusercontent.com") return j({ apis: { rest: [{ address: `https://${DEEP}` }, { address: "https://rest.pruned.example" }] } });
      if (u.host === DEEP && down) return new Response("", { status: 503 });
      if (u.pathname === "/cosmos/tx/v1beta1/txs") return j({ tx_responses: [{ timestamp: u.host === DEEP ? "2023-01-10T00:00:00Z" : "2026-03-01T00:00:00Z" }] });
      return new Response("", { status: 503 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: f as never, priceProviders: () => [], now: () => now } as never);
    const r1 = await app.nodeRanking("celestia", "celestia1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn0s2x4g", true);
    assert.equal(new URL(r1.endpoints[0]!).host, DEEP);
    const deep = JSON.parse((await app.settings())["node_deep:celestia"] ?? "{}");
    assert.ok(deep[`https://${DEEP}`], "retenu comme nœud profond");
    // panne passagère : écarté, puis ressondé deux jours plus tard (pas 30 jours)
    down = true;
    await app.nodeRanking("celestia", "celestia1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn0s2x4g", true);
    down = false;
    now += 2 * 86400000;
    const r3 = await app.nodeRanking("celestia", "celestia1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn0s2x4g");
    assert.equal(new URL(r3.endpoints[0]!).host, DEEP);
  });
});

describe("Synchro courante : ménager les archives publiques", () => {
  const now = Date.parse("2026-12-22T12:00:00Z"), arch = new Set(["https://arch.example"]);
  const probes = [
    { base: "https://arch.example", ok: true, oldest: "2021-02-01T00:00:00Z" },
    { base: "https://down.example", ok: false, oldest: "2026-01-01T00:00:00Z" },
    { base: "https://short.example", ok: true, oldest: "2026-12-15T00:00:00Z" },
    { base: "https://unknown.example", ok: true, oldest: null },
    { base: "https://good.example", ok: true, oldest: "2026-09-01T00:00:00Z" },
  ];
  test("seulement un serveur ordinaire dont on a la preuve qu'il remonte assez loin", () => {
    assert.deepEqual(everydayNodes(probes, "2026-12-20T12:00:00Z", arch, now), ["https://good.example"]);
  });
  test("pas de preuve, ou longtemps sans synchro : l'archive reste en tête", () => {
    assert.deepEqual(everydayNodes(probes.slice(0, 4), "2026-12-20T12:00:00Z", arch, now), []);
    assert.deepEqual(everydayNodes(probes, "2026-11-20T12:00:00Z", arch, now), []);
  });
});
