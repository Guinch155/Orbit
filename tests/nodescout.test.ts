import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { rankEndpoints, crossVerify, secondSource, diagnoseNode } from "../src/blockchain/cosmos/node-scout";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const j = (o: unknown) => new Response(JSON.stringify(o));
// trois nœuds : A ne garde que 2026, B remonte à 2022 (archive), C ne répond pas
const nodes: Record<string, { oldest: string | null; ok: boolean; bal?: string }> = {
  "https://a.example": { oldest: "2026-05-30T00:00:00Z", ok: true, bal: "1000" },
  "https://b.example": { oldest: "2022-05-14T00:00:00Z", ok: true, bal: "1000" },
  "https://c.example": { oldest: null, ok: false },
};
let calls = 0;
const fetchFn = async (url: string) => {
  calls++;
  const u = new URL(url); const n = nodes[u.origin];
  if (u.host === "raw.githubusercontent.com") return j({ apis: { rest: [{ address: "https://b.example" }, { address: "https://c.example/" }] } });
  if (!n || !n.ok) return new Response("", { status: 503 });
  if (u.pathname.startsWith("/cosmos/tx/v1beta1/txs/")) return j({ tx_response: { height: u.origin.includes("b") ? "101" : "100", code: 0 } });
  if (u.pathname === "/cosmos/tx/v1beta1/txs") return j({ tx_responses: n.oldest ? [{ timestamp: n.oldest }] : [] });
  if (u.pathname.startsWith("/cosmos/bank/v1beta1/balances/")) return j({ balances: [{ denom: "uatom", amount: n.bal }] });
  return new Response("", { status: 404 });
};

describe("Nœuds Cosmos : profondeur d'historique et seconde source", () => {
  test("serveur sans réponse : écarté 30 jours (ni réessayé ni affiché) ; ton nœud toujours essayé", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const r1 = await app.nodeRanking("osmosis", ADDR, true);
    const failed = r1.probes.filter((p) => !p.ok).map((p) => p.base);
    assert.ok(failed.length > 0);
    const r2 = await app.nodeRanking("osmosis", ADDR, true);
    assert.equal(r2.probes.filter((p) => failed.includes(p.base)).length, 0, "plus réessayés");
    assert.ok(r2.probes.some((p) => p.ok), "les serveurs qui marchent restent");
  });

  test("bouton Tester : dit à quelle étape le serveur échoue", async () => {
    const cors = async () => { throw new TypeError("Failed to fetch"); };
    assert.match(await diagnoseNode(cors as never, "https://x.example", ADDR), /CORS/);
    const search500 = async (url: string) => url.includes("/blocks/latest") ? j({ block: { header: { height: "100" } } }) : new Response("", { status: 500 });
    assert.match(await diagnoseNode(search500 as never, "https://x.example", ADDR), /recherche de transactions échoue \(HTTP 500/);
    const noCorsOnError = async (url: string) => { if (url.includes("/blocks/latest")) return j({ block: { header: { height: "100" } } }); throw new TypeError("Failed to fetch"); };
    assert.match(await diagnoseNode(noCorsOnError as never, "https://x.example", ADDR), /erreur 500 du serveur/);
  });

  test("nœud d'archive qui dépasse son délai sur tout l'historique (500) : sondé par tranches, retenu en premier", async () => {
    const f = async (url: string) => {
      const u = new URL(url);
      if (u.origin === "https://a.example") return fetchFn(url);
      if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: "28000000" } } });
      const q = u.searchParams.get("query") ?? "";
      const lo = q.match(/tx\.height>=(\d+)/), hi = q.match(/tx\.height<=(\d+)/);
      if (!lo || !hi || Number(hi[1]) - Number(lo[1]) > 3_000_000) return new Response("timeout", { status: 500 });
      // première transaction de l'adresse au bloc 9 500 000 (2022)
      return j({ tx_responses: Number(lo[1]) <= 9_500_000 && Number(hi[1]) >= 9_500_000 ? [{ timestamp: "2022-03-02T10:00:00Z" }] : [] });
    };
    const r = await rankEndpoints(f as never, ["https://a.example", "https://archive.example"], ADDR);
    const arch = r.probes.find((p) => p.base === "https://archive.example")!;
    assert.equal(arch.ok, true);
    assert.equal(arch.oldest, "2022-03-02T10:00:00Z");
    assert.equal(r.endpoints[0], "https://archive.example");
  });

  test("le nœud qui remonte le plus loin passe en premier ; un nœud muet passe en dernier", async () => {
    const r = await rankEndpoints(fetchFn as never, Object.keys(nodes), ADDR);
    assert.deepEqual(r.endpoints, ["https://b.example", "https://a.example", "https://c.example"]);
    assert.equal(secondSource(r.endpoints), "https://a.example");
  });

  test("seconde source : soldes d'accord ; une transaction au bloc différent est signalée", async () => {
    const v = await crossVerify(fetchFn as never, "https://b.example", "https://a.example", ADDR, ["ABCDEF1234567890"]);
    assert.equal(v.checked, 2);
    assert.equal(v.mismatches.length, 1);
    assert.match(v.mismatches[0]!, /bloc ou résultat différent/);
  });

  test("classement mémorisé : la synchro suivante ne refait aucune sonde", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    await app.nodeRanking("cosmoshub", ADDR);
    calls = 0;
    const again = await app.nodeRanking("cosmoshub", ADDR);
    assert.equal(calls, 0, "aucune requête : classement relu en mémoire");
    assert.equal(again.endpoints[0], "https://b.example", "le nœud d'archive du registre est retenu");
  });

  test("deux wallets sur la même chaîne en même temps : une seule série de sondes", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    calls = 0;
    await Promise.all([app.nodeRanking("osmosis", ADDR), app.nodeRanking("osmosis", ADDR)]);
    const one = calls;
    calls = 0;
    await app.repos.settings.set("node_dead:osmosis", ""); // mêmes serveurs qu'au 1er passage
    await app.nodeRanking("osmosis", ADDR, true); // une seule série, mêmes serveurs
    assert.equal(one, calls, "le second appel attend le premier au lieu de tout refaire");
  });
});
