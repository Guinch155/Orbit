import { test } from "node:test";
import assert from "node:assert/strict";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { parseCosmosTx, type TxResponse } from "../src/blockchain/cosmos/tx-parser";
import { BASE_DENOMS } from "../src/blockchain/cosmos/chains";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";
import type { Transaction } from "../src/domain/types";

// Adresses, hash et montants INVENTÉS.
const bytes = (seed: number) => Uint8Array.from({ length: 20 }, (_, i) => (seed * 29 + i * 11) & 0xff);
const A = bech32Encode("cosmos", bytes(1)), B = bech32Encode("cosmos", bytes(2)), ROBOT = bech32Encode("cosmos", bytes(3)), VAL = bech32Encode("cosmosvaloper", bytes(4)), FEE = bech32Encode("cosmos", bytes(5));
const ev = (type: string, attrs: Record<string, string>) => ({ type, attributes: Object.entries(attrs).map(([key, value]) => ({ key, value })) });
const ctx = (walletId: string, address: string, owned: [string, string][] = [[A, "a"], [B, "b"]]) => ({ network: "cosmoshub", walletId, address, currency: "EUR" as const, resolveDenom: (d: string) => BASE_DENOMS[d] ?? null, ownedAccounts: new Map(owned) });
const tx = (hash: string, day: string, messages: Record<string, unknown>[], events: TxResponse["events"]): TxResponse => ({ height: "1", txhash: hash, code: 0, timestamp: `${day}T12:00:00Z`, tx: { body: { messages: messages as never }, auth_info: { fee: { amount: [] } } }, events });
const newApp = async () => {
  const repos = createMemoryRepositories();
  const app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) } as never);
  for (const [id, address] of [["a", A], ["b", B]] as const) await repos.wallets.insert({ id, name: id, network: "cosmoshub", address, type: "external", createdAt: id === "a" ? "2026-01-01" : "2026-02-01", syncCursor: "1", lastSync: null } as never);
  return { repos, app };
};
const cancel = () => tx("C".repeat(64), "2026-03-02", [{ "@type": "/cosmos.staking.v1beta1.MsgCancelUnbondingDelegation", delegator_address: A, validator_address: VAL, amount: { denom: "uatom", amount: "500000000" }, creation_height: "1" }],
  [ev("withdraw_rewards", { amount: "1000000uatom", delegator: A, validator: VAL }), ev("coin_received", { receiver: A, amount: "1000000uatom" }), ev("coin_spent", { spender: FEE, amount: "500000000uatom" }), ev("cancel_unbonding_delegation", { amount: "500000000uatom", validator: VAL, delegator: A })]);

test("annuler un déstaking : ni sortie ni second déstaking", () => {
  const r = parseCosmosTx(cancel(), ctx("a", A)).transactions;
  assert.deepEqual(r.map((t) => [t.type, Number(t.quantity)]), [["STAKING_REWARD", 1], ["DELEGATE", 500]]);
});

test("annulation lue par une ancienne version : la fausse sortie disparaît au recalcul, une vraie sortie reste", async () => {
  const { repos, app } = await newApp();
  const base = { walletId: "a", asset: "atom", currency: "EUR", source: "sync:cosmoshub", status: "OK" } as const;
  await repos.transactions.insertMany([
    { ...base, id: "c:1", externalId: "c:1", txHash: "H1", timestamp: "2026-03-02T12:00:00.000Z", type: "UNDELEGATE", quantity: "500", notes: `MsgCancelUnbondingDelegation → ${VAL}` },
    { ...base, id: "c:2", externalId: "c:2", txHash: "H1", timestamp: "2026-03-02T12:00:00.000Z", type: "TRANSFER_OUT", quantity: "500", notes: null },
    { ...base, id: "d:1", externalId: "d:1", txHash: "H2", timestamp: "2026-03-03T12:00:00.000Z", type: "UNDELEGATE", quantity: "500", notes: `MsgCancelUnbondingDelegation → ${VAL}` },
    { ...base, id: "d:2", externalId: "d:2", txHash: "H2", timestamp: "2026-03-03T12:00:00.000Z", type: "TRANSFER_OUT", quantity: "507", notes: null },
    { ...base, id: "e:1", externalId: "e:1", txHash: "H3", timestamp: "2026-03-04T12:00:00.000Z", type: "UNDELEGATE", quantity: "30", notes: `MsgUndelegate → ${VAL}` },
  ] as Transaction[]);
  for (let i = 0; i < 2; i++) { // un second recalcul ne retire rien de plus
    await app.rebuildReconciliation();
    const l = await app.allTransactions();
    assert.deepEqual(l.filter((t) => t.type === "TRANSFER_OUT").map((t) => Number(t.quantity)), [7]);
    assert.equal(l.filter((t) => t.type === "DELEGATE").length, 2);
    assert.equal(l.filter((t) => t.type === "UNDELEGATE").length, 1);
  }
});

test("robot REStake : une transaction, deux wallets, rien n'est perdu ni doublé", async () => {
  const { repos, app } = await newApp();
  const d = (who: string, amount: string) => ({ "@type": "/cosmos.staking.v1beta1.MsgDelegate", delegator_address: who, validator_address: VAL, amount: { denom: "uatom", amount } });
  const r = tx("D".repeat(64), "2026-03-05", [{ "@type": "/cosmos.authz.v1beta1.MsgExec", grantee: ROBOT, msgs: [d(A, "2000000"), d(B, "3000000")] }], [
    ...([[A, "2000000uatom"], [B, "3000000uatom"]] as const).flatMap(([w, q]) => [ev("coin_received", { receiver: w, amount: q }), ev("withdraw_rewards", { amount: q, delegator: w, validator: VAL }), ev("coin_spent", { spender: w, amount: q })]),
  ]);
  const a = parseCosmosTx(r, ctx("a", A)).transactions, b = parseCosmosTx(r, ctx("b", B)).transactions;
  await repos.transactions.insertMany(a);
  assert.equal(await repos.transactions.insertMany(b), 2);
  assert.equal(await repos.transactions.insertMany(b), 0, "relue : aucun doublon");
  assert.equal(await repos.transactions.insertMany(a), 0);
  const l = (await app.allTransactions()).filter((t) => t.type === "STAKING_REWARD");
  assert.deepEqual(l.map((t) => [t.walletId, Number(t.quantity)]).sort(), [["a", 2], ["b", 3]]);
  assert.equal(new Set((await app.allTransactions()).map((t) => t.id)).size, 4);
});

test("wallet ajouté plus tard : les anciens envois entre tes deux wallets deviennent internes", async () => {
  const { repos, app } = await newApp();
  const send = (hash: string, day: string, from: string, to: string) => tx(hash.repeat(64), day, [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: from, to_address: to, amount: [{ denom: "uatom", amount: "40000000" }] }],
    [ev("coin_spent", { spender: from, amount: "40000000uatom" }), ev("coin_received", { receiver: to, amount: "40000000uatom" }), ev("transfer", { sender: from, recipient: to, amount: "40000000uatom" })]);
  const only: [string, string][] = [[A, "a"]];
  const go = send("1", "2026-03-06", A, B), back = send("2", "2026-03-07", B, A), out = send("3", "2026-03-08", A, ROBOT);
  await repos.transactions.insertMany([go, back, out].flatMap((x) => parseCosmosTx(x, ctx("a", A, only)).transactions)); // lus avant l'ajout de B
  await repos.transactions.insertMany(parseCosmosTx(go, ctx("b", B)).transactions);
  await app.rebuildReconciliation();
  let l = await app.allTransactions();
  assert.deepEqual(l.filter((t) => t.type === "INTERNAL_TRANSFER").map((t) => `${t.walletId}>${t.counterWalletId}`).sort(), ["a>b", "b>a"]);
  assert.equal(l.filter((t) => t.type === "TRANSFER_OUT").length, 1, "un envoi vers quelqu'un d'autre reste une sortie");
  // B relu ensuite avec l'envoi retour : toujours un seul transfert interne
  await repos.transactions.insertMany(parseCosmosTx(back, ctx("b", B)).transactions);
  await app.rebuildReconciliation();
  l = await app.allTransactions();
  assert.equal(l.filter((t) => t.type === "INTERNAL_TRANSFER").length, 2);
  assert.equal(l.filter((t) => t.type === "TRANSFER_IN").length, 0);
});

test("réparation proposée une seule fois, pour le wallet dont une partie manque", async () => {
  const { repos, app } = await newApp();
  assert.equal(await app.sharedTxRepairOnce(), 1);
  assert.deepEqual(await app.pendingRereads(), ["b"]);
  assert.equal(await app.sharedTxRepairOnce(), 0);
  void repos;
});
