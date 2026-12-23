/** Garde-fou de fluidité : enregistrer une grosse relecture ne doit jamais figer l'application (12 s mesurées en V1.38.4). Données INVENTÉES. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryRepositories } from "../src/database/memory";
import type { Transaction } from "../src/domain/types";

const N = 20_000;
const tx = (i: number, w = "w"): Transaction => ({ id: `cosmoshub:h${i}:0`, walletId: w, timestamp: "2026-01-01T00:00:00Z", type: "STAKING_REWARD", asset: "atom", quantity: "1", currency: "EUR", txHash: `h${i}`, source: "sync:cosmoshub", externalId: `h${i}:${w}:0`, status: "OK" }) as Transaction;
const ms = async (f: () => Promise<unknown>) => { const t = performance.now(); await f(); return performance.now() - t; };

test("20 000 opérations : écrites, relues, modifiées et supprimées sans parcourir toute la liste à chaque fois", async () => {
  const { transactions: r } = createMemoryRepositories();
  const list = Array.from({ length: N }, (_, i) => tx(i));
  const times = {
    ecrire: await ms(() => r.insertMany(list)),
    relire: await ms(() => r.insertMany(list)),
    modifier: await ms(async () => { for (let i = 0; i < 5000; i++) await r.update({ ...list[i]!, notes: "x" }); }),
    supprimer: await ms(async () => { for (let i = 0; i < 5000; i++) await r.softDelete(list[i]!.id); }),
    remplacer: await ms(async () => { await r.deleteSynced("w"); await r.insertMany(list); }),
  };
  // très large (une machine lente reste loin dessous) ; l'ancienne méthode prenait plus de 10 s
  for (const [k, t] of Object.entries(times)) assert.ok(t < 1500, `${k} : ${Math.round(t)} ms`);
  assert.equal((await r.all()).length, N);
});

test("même résultat qu'avant : identifiants, doublons, suppressions, transaction partagée", async () => {
  const { transactions: r, wallets } = createMemoryRepositories(); void wallets;
  assert.equal(await r.insertMany([tx(1), tx(1), tx(2)]), 2, "doublon dans la même liste écarté");
  assert.equal(await r.insertMany([tx(1, "autre")]), 1, "même transaction, autre wallet : gardée");
  assert.equal(await r.insertMany([tx(1, "autre")]), 0);
  await r.softDelete(tx(2).id); assert.equal((await r.all()).length, 2);
  assert.equal(await r.insertMany([tx(2)]), 0, "supprimée : reste connue"); await r.restore(tx(2).id); assert.equal((await r.all()).length, 3);
  await r.deleteSynced("w"); assert.equal(await r.insertMany([tx(1), tx(2)]), 2);
  await r.update({ ...tx(2), notes: "modifiée" }); assert.equal((await r.all()).find((t) => t.id === tx(2).id)!.notes, "modifiée");
  await r.update({ ...tx(9) }); assert.equal((await r.all()).length, 3, "modifier une inconnue n'ajoute rien");
});
