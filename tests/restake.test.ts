import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseCosmosTx } from "../src/blockchain/cosmos/tx-parser";

const ME = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const BOT = "cosmos1" + "r".repeat(38); // robot REStake (autorisé via authz)
const DIST = "cosmos1jv65s3grqf6v6jl3dp4t6c9t9rk99cd88lyufl"; // module de distribution
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });

describe("Compound via REStake (authz)", () => {
  test("rewards réclamés puis redélégués par le robot : comptés comme rewards de staking (0 €), une seule fois", () => {
    const t = {
      height: "1", txhash: "RESTAKE1", code: 0, timestamp: "2026-10-01T03:00:00Z",
      tx: { body: { messages: [{ "@type": "/cosmos.authz.v1beta1.MsgExec", grantee: BOT, msgs: [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }, { "@type": "/cosmos.staking.v1beta1.MsgDelegate", delegator_address: ME, amount: { denom: "uatom", amount: "3800000" } }] }] } },
      events: [
        ev("withdraw_rewards", { delegator: ME, amount: "3812345uatom" }),
        ev("coin_spent", { spender: DIST, amount: "3812345uatom" }), ev("coin_received", { receiver: ME, amount: "3812345uatom" }),
        ev("transfer", { recipient: ME, sender: DIST, amount: "3812345uatom" }),
        ev("coin_spent", { spender: ME, amount: "3800000uatom" }), ev("delegate", { delegator: ME, amount: "3800000uatom" }),
      ],
    };
    const r = parseCosmosTx(t as never, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", resolveDenom: (d) => (d === "uatom" ? { assetId: "atom", exponent: 6, symbol: "ATOM" } : null) as never, ownedAccounts: new Map([[ME, "w"]]) });
    const rw = r.transactions.filter((x) => x.type === "STAKING_REWARD");
    assert.equal(rw.length, 1, `un reward (${r.transactions.map((x) => x.type).join(",")})`);
    assert.equal(rw[0]!.quantity, "3.812345");
    assert.ok(!r.transactions.some((x) => x.type === "TRANSFER_IN" || x.type === "TRANSFER_OUT"), "ni réception ni envoi : la redélégation ne change rien de mains");
  });

  test("frais d'un compound REStake : payés par le robot, jamais comptés pour toi (avec ou sans « fee_payer »)", () => {
    const tx = (withPayer: boolean) => ({
      height: "2", txhash: withPayer ? "R2" : "R3", code: 0, timestamp: "2026-10-02T03:00:00Z",
      tx: { body: { messages: [{ "@type": "/cosmos.authz.v1beta1.MsgExec", grantee: BOT, msgs: [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }, { "@type": "/cosmos.staking.v1beta1.MsgDelegate", delegator_address: ME, amount: { denom: "uatom", amount: "1000000" } }] }] }, auth_info: { fee: { amount: [{ denom: "uatom", amount: "6000" }], payer: "" } } },
      events: [
        ...(withPayer ? [ev("tx", { fee: "6000uatom", fee_payer: BOT })] : [ev("tx", { fee: "6000uatom" })]),
        ev("withdraw_rewards", { delegator: ME, amount: "1000500uatom" }),
        ev("transfer", { recipient: ME, sender: DIST, amount: "1000500uatom" }),
        ev("delegate", { delegator: ME, amount: "1000000uatom" }),
      ],
    });
    for (const withPayer of [true, false]) {
      const r = parseCosmosTx(tx(withPayer) as never, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", resolveDenom: (d) => (d === "uatom" ? { assetId: "atom", exponent: 6, symbol: "ATOM" } : null) as never, ownedAccounts: new Map([[ME, "w"]]) });
      const fees = r.transactions.filter((x) => x.type === "FEE" || x.feeAmount);
      assert.equal(fees.length, 0, `aucun frais pour toi (${withPayer ? "avec" : "sans"} fee_payer) : ${JSON.stringify(r.transactions.map((x) => [x.type, x.feeAmount]))}`);
      // affichés pour information : « payés par le validateur »
      const del = r.transactions.find((x) => x.type === "DELEGATE");
      assert.match(del?.notes ?? "", /\[frais-tiers:0\.006 atom\]/, `frais du robot notés sur la délégation : ${del?.notes}`);
    }
  });

  test("ta propre transaction (tu signes) : les frais restent les tiens", () => {
    const t = {
      height: "3", txhash: "MINE", code: 0, timestamp: "2026-10-03T03:00:00Z",
      tx: { body: { messages: [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }] }, auth_info: { fee: { amount: [{ denom: "uatom", amount: "5000" }], payer: "" } } },
      events: [ev("tx", { fee: "5000uatom" }), ev("coin_spent", { spender: DIST, amount: "2000000uatom" }), ev("coin_received", { receiver: ME, amount: "2000000uatom" }), ev("transfer", { recipient: ME, sender: DIST, amount: "2000000uatom" }), ev("withdraw_rewards", { delegator: ME, amount: "2000000uatom" })],
    };
    const r = parseCosmosTx(t as never, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", resolveDenom: (d) => (d === "uatom" ? { assetId: "atom", exponent: 6, symbol: "ATOM" } : null) as never, ownedAccounts: new Map([[ME, "w"]]) });
    assert.ok(r.transactions.some((x) => x.type === "FEE" && x.quantity === "0.005"), JSON.stringify(r.transactions.map((x) => [x.type, x.quantity])));
  });
});

describe("Statut REStake lu sur la blockchain", () => {
  test("autorisations détaillées (validateur, date) ; révoquée → inactif à la lecture suivante", async () => {
    const { createMemoryRepositories } = await import("../src/database/memory");
    const { PortfolioApp } = await import("../src/services/app");
    let grants: unknown[] = [{ grantee: BOT, expiration: "2027-09-08T22:00:00Z", authorization: { "@type": "/cosmos.staking.v1beta1.StakeAuthorization", allow_list: { address: ["cosmosvaloper1abc"] }, authorization_type: "AUTHORIZATION_TYPE_DELEGATE" } }];
    const fetchFn = (async (url: string) => {
      if (url.includes("/authz/")) return new Response(JSON.stringify({ grants }), { status: 200 });
      if (url.includes("/validators/cosmosvaloper1abc")) return new Response(JSON.stringify({ validator: { description: { moniker: "Mon Validateur" } } }), { status: 200 });
      return new Response("", { status: 404 });
    }) as never;
    const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn, now: () => Date.parse("2026-11-26T12:00:00Z") });
    const a = await app.readRestake("w", ME, ["https://n"]);
    assert.equal(a?.on, true);
    assert.deepEqual(a?.grants, [{ grantee: BOT, until: "2027-09-08T22:00:00Z", validators: ["Mon Validateur"] }]);
    grants = []; // désactivé sur restake.app
    const b = await app.readRestake("w", ME, ["https://n"]);
    assert.equal(b?.on, false);
    assert.equal((await app.restakeByWallet()).get("w")?.on, false);
  });
});

describe("Restake : autorisation envers un validateur quitté", () => {
  test("seule autorisation restante vers un validateur où tu n'es plus délégué → restake inactif", async () => {
    const { createMemoryRepositories } = await import("../src/database/memory");
    const { PortfolioApp } = await import("../src/services/app");
    const grant = (bot: string, val: string) => ({ grantee: bot, expiration: "2027-09-08T22:00:00Z", authorization: { "@type": "/cosmos.staking.v1beta1.StakeAuthorization", allow_list: { address: [val] }, authorization_type: "AUTHORIZATION_TYPE_DELEGATE" } });
    let grants = [grant(BOT, "cosmosvaloper1actif"), grant("cosmos1autre", "cosmosvaloper1quitte")];
    const fetchFn = (async (url: string) => {
      if (url.includes("/authz/")) return new Response(JSON.stringify({ grants }), { status: 200 });
      if (url.includes("/delegations/")) return new Response(JSON.stringify({ delegation_responses: [{ delegation: { validator_address: "cosmosvaloper1actif" }, balance: { amount: "8000000000" } }, { delegation: { validator_address: "cosmosvaloper1quitte" }, balance: { amount: "0" } }] }), { status: 200 });
      return new Response("", { status: 404 });
    }) as never;
    const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn, now: () => Date.parse("2026-11-26T12:00:00Z") });
    const a = await app.readRestake("w", ME, ["https://n"]);
    assert.equal(a?.on, true);
    assert.equal(a?.grants?.length, 1, "l'autorisation dormante n'est pas listée comme active");
    assert.equal(a?.dormant, 1);
    grants = [grant("cosmos1autre", "cosmosvaloper1quitte")]; // restake désactivé chez le validateur actif
    const b = await app.readRestake("w", ME, ["https://n"]);
    assert.equal(b?.on, false, "plus de restake effectif");
  });
});

describe("Correction manuelle d'une transaction", () => {
  test("envoi corrigé en échange : conservé après recalcul", async () => {
    const { createMemoryRepositories } = await import("../src/database/memory");
    const { PortfolioApp } = await import("../src/services/app");
    const app = new PortfolioApp({ repos: createMemoryRepositories(), fetchFn: (async () => new Response("", { status: 503 })) as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.repos.transactions.insertMany([{ id: "o1", walletId: w.id, timestamp: "2026-11-29T21:16:23.000Z", type: "TRANSFER_OUT", asset: "atom", quantity: "9", currency: "EUR", source: "sync:cosmoshub", status: "OK", externalId: "o1", txHash: "ECD6" } as never]);
    const t = (await app.activeTransactions()).find((x) => x.id === "o1")!;
    await app.updateTransaction({ ...t, type: "SWAP", counterAsset: "eth", counterQuantity: "0.0034" });
    await app.rebuildReconciliation();
    await app.rebuildReconciliation();
    const after = (await app.activeTransactions()).find((x) => x.id === "o1")!;
    assert.equal(after.type, "SWAP");
    assert.equal(after.counterAsset, "eth");
  });
});
