import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { PortfolioApp } from "../src/services/app";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import "./helpers";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const T0 = Date.parse("2022-05-01T00:00:00Z");
const all = Array.from({ length: 1500 }, (_, i) => ({ height: String(i + 1), txhash: `H${i + 1}`, timestamp: new Date(T0 + i * 86400000).toISOString(), code: 0, tx: { body: { messages: [] } }, logs: [], events: [] }));
const page = (u: URL, minHeight: number) => {
  const q = u.searchParams.get("query") ?? "";
  if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
  const m = q.match(/tx\.height<=(\d+)/);
  const pool = all.filter((t) => Number(t.height) >= minHeight && (!m || Number(t.height) <= Number(m[1]))).sort((a, b) => Number(b.height) - Number(a.height));
  return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
};

describe("Lecture d'historique : on reste sur le même serveur", () => {
  test("nœud d'archive limité (« trop de requêtes » par moments) : on attend et on continue, sans passer à un serveur élagué", async () => {
    let n = 0;
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.host === "archive.example") { n++; if (n % 3 === 0) return new Response("", { status: 429 }); return page(u, 1); }
      return page(u, 900); // serveur élagué : rien avant le bloc 900 (2024)
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, 1500, `tout l'historique (${txs.length})`);
    assert.equal(txs[0]!.timestamp.slice(0, 4), "2022");
  });

  test("pas de relecture complète à chaque lancement quand un serveur annonce plus loin que ce qu'on peut lire", async () => {
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.host === "raw.githubusercontent.com") return new Response(JSON.stringify({ apis: { rest: [] } }));
      if (u.pathname === "/cosmos/tx/v1beta1/txs") return new Response(JSON.stringify({ tx_responses: [{ timestamp: "2022-05-01T00:00:00Z" }] }));
      return new Response("", { status: 503 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: ADDR });
    await app.repos.wallets.markSynced(w.id, "100");
    await app.repos.transactions.insertMany([{ id: "t", walletId: w.id, timestamp: "2024-03-01T00:00:00.000Z", type: "STAKING_REWARD", asset: "atom", quantity: "1", currency: "EUR", source: "sync:cosmoshub", externalId: "t", status: "OK" } as never]);
    (app as unknown as { changed(): void }).changed();
    await app.nodeRanking("cosmoshub", ADDR, true);
    assert.equal((await app.settings())[`resync_needed:${w.id}`], "1", "1re fois : relecture complète demandée");
    await app.repos.settings.set(`resync_needed:${w.id}`, ""); // la relecture a eu lieu, sans remonter plus loin
    await app.nodeRanking("cosmoshub", ADDR, true);
    assert.notEqual((await app.settings())[`resync_needed:${w.id}`], "1", "2e fois : pas de nouvelle relecture pour la même raison");
  });
});

describe("Première lecture d'un wallet : l'archive coûte que coûte", () => {
  test("l'archive cale dans l'ancien historique : on insiste et tout est lu dès la première synchro", async () => {
    // 1 500 transactions réparties sur 3 M de blocs (l'ancien historique est bien « ancien » : > 4 semaines)
    const deep = Array.from({ length: 1500 }, (_, i) => ({ height: String((i + 1) * 2000), txhash: `D${i + 1}`, timestamp: new Date(T0 + i * 86400000).toISOString(), code: 0, tx: { body: { messages: [] } }, logs: [], events: [] }));
    let down = 0;
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify({ block: { header: { height: "3000000" } } }));
      const q = u.searchParams.get("query") ?? "";
      const lo = Number(q.match(/tx\.height>=(\d+)/)?.[1] ?? 1), hi = Number(q.match(/tx\.height<=(\d+)/)?.[1] ?? 3e6);
      if (u.host === "pruned.example" && lo < 2_500_000) return new Response(JSON.stringify({ tx_responses: [] }));
      // panne de l'archive vers 1 M de blocs, plus longue que ce qu'une lecture absorbe seule (60 refus d'affilée)
      if (u.host === "archive.example" && hi < 1_000_000 && down < 60) { down++; return new Response("", { status: 503 }); }
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = deep.filter((t) => Number(t.height) >= lo && Number(t.height) <= hi).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const read = async (patient: boolean) => {
      down = 0;
      const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
      c.patient = patient;
      const txs = await c.fetchTxs(ADDR, 0);
      return { n: txs.length, stop: c.deepStop };
    };
    const before = await read(false);
    assert.ok(before.n < 1500 && before.stop, `sans insister : historique reporté à la synchro suivante (${before.n})`);
    const now = await read(true);
    assert.equal(now.n, 1500, `en insistant : tout l'historique dès la première synchro (${now.n})`);
    assert.equal(now.stop, null);
  });
});

describe("Panne des archives (fin novembre 2026) : adresses lues pour la première fois pendant la panne", () => {
  test("relues une fois en entier ; pas celles dont l'ancien historique est déjà noté « à lire », ni les autres réseaux", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
    const a = await app.addWallet({ name: "Nouveau Hub", network: "cosmoshub", address: ADDR });
    const b = await app.addWallet({ name: "Hub déjà en reprise", network: "cosmoshub", address: bech32Encode("cosmos", new Uint8Array(20).fill(7)) });
    const c = await app.addWallet({ name: "Jamais synchronisé", network: "cosmoshub", address: bech32Encode("cosmos", new Uint8Array(20).fill(9)) });
    for (const w of [a, b]) await app.repos.wallets.markSynced(w.id, "34400000");
    await app.repos.settings.set(`deep_from:${b.id}`, "33000000|2026-09-01");
    assert.equal(await app.archiveOutageRecheckOnce(), 1);
    const s = await app.settings();
    assert.equal(s[`resync_needed:${a.id}`], "1");
    assert.notEqual(s[`resync_needed:${b.id}`], "1");
    assert.notEqual(s[`resync_needed:${c.id}`], "1");
    assert.equal(await app.archiveOutageRecheckOnce(), 0, "une seule fois");
  });
});
