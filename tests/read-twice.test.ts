/** Une opération importée d'un fichier puis relue par la synchro compte une fois ; l'encadré « doublon » ne montre jamais un état provisoire. Données INVENTÉES. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
import { readTwice } from "../src/services/reconcile";
import type { Transaction } from "../src/domain/types";

const H = "AB".repeat(32), T0 = "2030-05-04T10:00:00.000Z", T1 = "2030-05-04T10:12:00.000Z";
const row = (id: string, source: string, x: Partial<Transaction> = {}) => ({ id, externalId: id, source, walletId: "w", timestamp: T1, type: "TRANSFER_IN", asset: "atom", quantity: "50", currency: "EUR", status: "OK", txHash: H, notes: null, ...x }) as Transaction;

test("lue deux fois : seule la relecture identique est écartée, une ligne importée n'en couvre qu'une", () => {
  const ids = (l: Transaction[]) => readTwice(l).map((t) => t.id);
  assert.deepEqual(ids([row("i", "import:chain"), row("s", "sync:cosmoshub", { txHash: H.toLowerCase(), quantity: "50.0" })]), ["s"]);
  assert.deepEqual(ids([row("i", "import:chain"), row("s1", "sync:cosmoshub"), row("s2", "sync:cosmoshub")]), ["s1"]);
  for (const x of [{ quantity: "49" }, { type: "STAKING_REWARD" }, { asset: "osmo" }, { walletId: "autre" }, { txHash: "CD".repeat(32) }] as Partial<Transaction>[]) assert.deepEqual(ids([row("i", "import:chain"), row("s", "sync:cosmoshub", x)]), []);
  assert.deepEqual(ids([row("s1", "sync:cosmoshub"), row("s2", "sync:cosmoshub")]), []);
  // signatures Solana : la casse compte
  assert.deepEqual(ids([row("i", "import:chain", { txHash: "AbCdEf" }), row("s", "sync:solana", { txHash: "aBcDeF" })]), []);
});

const setup = async () => {
  const repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, priceProviders: () => [], now: () => Date.parse("2030-06-01T00:00:00Z"), fetchFn: async () => new Response("", { status: 503 }) } as never) as any;
  for (const [id, network] of [["cex", "manual"], ["w", "cosmoshub"]] as const) await repos.wallets.insert({ id, name: id, network, address: null, isOwned: true, createdAt: "2030-01-01T00:00:00.000Z", lastSync: null, syncCursor: null } as never);
  await repos.assets.ensure("atom");
  await repos.transactions.insertMany([
    row("buy", "import:binance", { walletId: "cex", type: "BUY", quantity: "50", fiatValue: "200", timestamp: "2030-05-01T10:00:00.000Z", txHash: null }),
    row("out", "import:binance", { walletId: "cex", type: "WITHDRAWAL", timestamp: T0, txHash: null }),
    row("in", "import:chain"),
  ]);
  await app.rebuildReconciliation();
  return { repos, app };
};
const atom = async (app: any) => (await app.dashboard()).report.positions.find((p: any) => p.asset === "atom");

test("retrait d'exchange relié à l'import, puis relu par la synchro : quantité et coût inchangés, même après plusieurs recalculs", async () => {
  const { repos, app } = await setup();
  const p0 = await atom(app);
  assert.equal(p0.quantity.toString(), "50"); assert.equal(p0.costBasis.toString(), "200");
  await repos.transactions.insertMany([row("again", "sync:cosmoshub")]);
  for (let i = 0; i < 3; i++) {
    await app.rebuildReconciliation();
    const p = await atom(app);
    assert.deepEqual([p.quantity.toString(), p.costBasis.toString()], ["50", "200"]);
    assert.deepEqual(await app.possibleDuplicates(), []);
  }
});

test("encadré « doublon » : rien pendant une synchro ni pendant le rapprochement ; supprimer un doublon déjà réglé ne retire rien", async () => {
  const { repos, app } = await setup();
  await repos.transactions.insertMany([row("again", "sync:cosmoshub")]);
  app.progress = { ...app.progress, running: true };
  assert.deepEqual(await app.possibleDuplicates(), []);
  app.progress = { ...app.progress, running: false };
  const rebuild = app.rebuildReconciliation(), seen = app.possibleDuplicates(), removed = app.deleteDuplicate("again");
  await rebuild;
  assert.deepEqual(await seen, []); assert.equal(await removed, false);
  assert.equal((await atom(app)).quantity.toString(), "50");
  // un vrai doublon restant (deux fichiers différents) est montré, et supprimé une seule fois
  await repos.transactions.insertMany([row("x1", "import:a", { txHash: null, quantity: "7", timestamp: "2030-05-20T08:00:00.000Z" }), row("x2", "import:b", { txHash: null, quantity: "7", timestamp: "2030-05-20T09:00:00.000Z" })]);
  await app.rebuildReconciliation();
  const d = await app.possibleDuplicates(); assert.equal(d.length, 1);
  assert.equal(await app.deleteDuplicate(d[0].duplicate.id), true);
  assert.deepEqual(await app.possibleDuplicates(), []); assert.equal((await atom(app)).quantity.toString(), "57");
});
