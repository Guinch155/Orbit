import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { bech32Decode, bech32Encode, convertPrefix, accountKey, moduleAddress, isValidCosmosAddress } from "../src/blockchain/cosmos/bech32";
import { parseCosmosTx, type TxResponse, type ParseContext } from "../src/blockchain/cosmos/tx-parser";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS, BASE_DENOMS } from "../src/blockchain/cosmos/chains";
import { computePortfolio } from "../src/core/index";
import { prices, eqDec } from "./helpers";

const bytes = (seed: number) => Uint8Array.from({ length: 20 }, (_, i) => (seed * 31 + i * 7) & 0xff);
const ME = bech32Encode("cosmos", bytes(1));
const ME_OSMO = convertPrefix(ME, "osmo")!;
const STRANGER = bech32Encode("cosmos", bytes(2));
const VAL = bech32Encode("cosmosvaloper", bytes(3));
const ATOM_ON_OSMO = "ibc/27394FB092D2ECCD56123C74F36E4C1F926001CEADA9CA97EA622B25F41E5EB2";

let DISTR = "", FEE = "", BONDED = "";

const ev = (type: string, attrs: Record<string, string>) => ({
  type,
  attributes: Object.entries(attrs).map(([key, value]) => ({ key, value })),
});
const feeEvents = (payer: string, fee = "5000uatom", collector = FEE) => [
  ev("coin_spent", { spender: payer, amount: fee }),
  ev("coin_received", { receiver: collector, amount: fee }),
  ev("transfer", { recipient: collector, sender: payer, amount: fee }),
  ev("tx", { fee, fee_payer: payer }),
];
const mk = (hash: string, height: number, msgs: Array<Record<string, unknown>>, events: TxResponse["events"], code = 0): TxResponse => ({
  height: String(height),
  txhash: hash,
  code,
  timestamp: `2026-10-0${(height % 9) + 1}T12:00:00Z`,
  tx: { body: { messages: msgs as never }, auth_info: { fee: { amount: [{ denom: "uatom", amount: "5000" }] } } },
  events,
});

const ctx = (over: Partial<ParseContext> = {}): ParseContext => ({
  network: "cosmoshub",
  walletId: "hub",
  address: ME,
  currency: "EUR",
  resolveDenom: (d) => BASE_DENOMS[d] ?? (d === ATOM_ON_OSMO ? { assetId: "atom", exponent: 6 } : null),
  ownedAccounts: new Map([[ME, "hub"], [ME_OSMO, "osmo"]]),
  ...over,
});

describe("Bech32 & comptes de module", () => {
  test("adresses de module Cosmos Hub connues", async () => {
    BONDED = await moduleAddress("cosmos", "bonded_tokens_pool");
    DISTR = await moduleAddress("cosmos", "distribution");
    FEE = await moduleAddress("cosmos", "fee_collector");
    assert.equal(BONDED, "cosmos1fl48vsnmsdzcv85q5d2q4z5ajdha8yu34mf0eh");
    assert.equal(DISTR, "cosmos1jv65s3grqf6v6jl3dp4t6c9t9rk99cd88lyufl");
    assert.equal(FEE, "cosmos17xpfvakm2amg962yls6f84z3kell8c5lserqta");
  });
  test("même compte sur deux chaînes", () => {
    assert.ok(ME_OSMO.startsWith("osmo1"));
    assert.equal(accountKey(ME), accountKey(ME_OSMO));
    assert.ok(isValidCosmosAddress(ME, "cosmos"));
    assert.ok(!isValidCosmosAddress(ME.slice(0, -1) + (ME.endsWith("q") ? "p" : "q"), "cosmos"), "checksum invalide rejeté");
    assert.equal(bech32Decode("cosmos1invalid"), null);
  });
});

describe("Parseur de transactions Cosmos", () => {
  test("claim de rewards : STAKING_REWARD + frais séparés", () => {
    const t = mk(
      "AAA1",
      100,
      [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME, validator_address: VAL }],
      [
        ...feeEvents(ME),
        ev("message", { action: "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", sender: ME, module: "distribution", msg_index: "0" }),
        ev("coin_spent", { spender: DISTR, amount: "10123456uatom", msg_index: "0" }),
        ev("coin_received", { receiver: ME, amount: "10123456uatom", msg_index: "0" }),
        ev("transfer", { recipient: ME, sender: DISTR, amount: "10123456uatom", msg_index: "0" }),
        ev("withdraw_rewards", { amount: "10123456uatom", validator: VAL, delegator: ME, msg_index: "0" }),
      ],
    );
    const { transactions } = parseCosmosTx(t, ctx());
    assert.deepEqual(transactions.map((x) => [x.type, x.asset, x.quantity, x.status]), [
      ["STAKING_REWARD", "atom", "10.123456", "OK"],
      ["FEE", "atom", "0.005", "OK"],
    ]);
  });

  test("délégation avec claim automatique : pas de transfert fantôme", () => {
    const t = mk(
      "AAA2",
      101,
      [{ "@type": "/cosmos.staking.v1beta1.MsgDelegate", delegator_address: ME, validator_address: VAL, amount: { denom: "uatom", amount: "100000000" } }],
      [
        ...feeEvents(ME),
        ev("coin_spent", { spender: DISTR, amount: "2000000uatom" }),
        ev("coin_received", { receiver: ME, amount: "2000000uatom" }),
        ev("withdraw_rewards", { amount: "2000000uatom", validator: VAL, delegator: ME }),
        ev("coin_spent", { spender: ME, amount: "100000000uatom" }),
        ev("coin_received", { receiver: BONDED, amount: "100000000uatom" }),
        ev("delegate", { validator: VAL, delegator: ME, amount: "100000000uatom" }),
      ],
    );
    const { transactions } = parseCosmosTx(t, ctx());
    assert.deepEqual(transactions.map((x) => [x.type, x.quantity, x.feeAmount ?? null]), [
      ["STAKING_REWARD", "2", null],
      ["DELEGATE", "100", "0.005"],
    ]);
  });

  test("envoi vers un inconnu : TRANSFER_OUT à vérifier", () => {
    const t = mk(
      "AAA3",
      102,
      [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: ME, to_address: STRANGER, amount: [{ denom: "uatom", amount: "1500000" }] }],
      [
        ...feeEvents(ME),
        ev("coin_spent", { spender: ME, amount: "1500000uatom" }),
        ev("coin_received", { receiver: STRANGER, amount: "1500000uatom" }),
        ev("transfer", { recipient: STRANGER, sender: ME, amount: "1500000uatom" }),
      ],
    );
    const [x] = parseCosmosTx(t, ctx()).transactions;
    assert.equal(x!.type, "TRANSFER_OUT");
    assert.equal(x!.status, "NEEDS_REVIEW");
    assert.equal(x!.quantity, "1.5");
    assert.equal(x!.feeAmount, "0.005");
  });

  test("IBC vers mon adresse Osmosis : INTERNAL_TRANSFER, réception non dupliquée", () => {
    const out = mk(
      "AAA4",
      103,
      [{ "@type": "/ibc.applications.transfer.v1.MsgTransfer", sender: ME, receiver: ME_OSMO, token: { denom: "uatom", amount: "50000000" } }],
      [
        ...feeEvents(ME),
        ev("coin_spent", { spender: ME, amount: "50000000uatom" }),
        ev("transfer", { recipient: STRANGER, sender: ME, amount: "50000000uatom" }), // escrow
        ev("ibc_transfer", { sender: ME, receiver: ME_OSMO }),
      ],
    );
    const [x] = parseCosmosTx(out, ctx()).transactions;
    assert.equal(x!.type, "INTERNAL_TRANSFER");
    assert.equal(x!.counterWalletId, "osmo");
    assert.equal(x!.feeKind, "IBC");

    // Côté Osmosis : réception relayée (signée par un relayer)
    const relayer = convertPrefix(STRANGER, "osmo")!;
    const recv = mk(
      "BBB4",
      9000,
      [{ "@type": "/ibc.core.channel.v1.MsgRecvPacket", signer: relayer }],
      [
        ev("coin_received", { receiver: ME_OSMO, amount: `50000000${ATOM_ON_OSMO}` }),
        ev("fungible_token_packet", { sender: ME, receiver: ME_OSMO, amount: "50000000", denom: "uatom" }),
      ],
    );
    const inside = parseCosmosTx(recv, ctx({ network: "osmosis", walletId: "osmo", address: ME_OSMO }));
    assert.equal(inside.transactions.length, 0, "jambe réceptrice ignorée (déjà comptée)");

    // Réception IBC depuis un tiers : TRANSFER_IN d'ATOM (denom IBC résolu)
    const recv2 = mk(
      "BBB5",
      9001,
      [{ "@type": "/ibc.core.channel.v1.MsgRecvPacket", signer: relayer }],
      [
        ev("coin_received", { receiver: ME_OSMO, amount: `7000000${ATOM_ON_OSMO}` }),
        ev("fungible_token_packet", { sender: STRANGER, receiver: ME_OSMO, amount: "7000000", denom: "uatom" }),
      ],
    );
    const [y] = parseCosmosTx(recv2, ctx({ network: "osmosis", walletId: "osmo", address: ME_OSMO })).transactions;
    assert.deepEqual([y!.type, y!.asset, y!.quantity, y!.status], ["TRANSFER_IN", "atom", "7", "NEEDS_REVIEW"]);
    assert.equal(y!.feeAmount ?? null, null, "le relayer paie les frais, pas moi");
  });

  test("swap Osmosis : OSMO → ATOM", () => {
    const t = mk(
      "AAA6",
      104,
      [{ "@type": "/osmosis.poolmanager.v1beta1.MsgSwapExactAmountIn", sender: ME_OSMO }],
      [
        ev("tx", { fee: "3000uosmo", fee_payer: ME_OSMO }),
        ev("coin_spent", { spender: ME_OSMO, amount: "3000uosmo" }),
        ev("coin_spent", { spender: ME_OSMO, amount: "100000000uosmo" }),
        ev("coin_received", { receiver: ME_OSMO, amount: `5000000${ATOM_ON_OSMO}` }),
      ],
    );
    const [x] = parseCosmosTx(t, ctx({ network: "osmosis", walletId: "osmo", address: ME_OSMO })).transactions;
    assert.deepEqual([x!.type, x!.asset, x!.quantity, x!.counterAsset, x!.counterQuantity, x!.feeAmount], ["SWAP", "osmo", "100", "atom", "5", "0.003"]);
  });

  test("transaction échouée : uniquement les frais", () => {
    const t = mk("AAA7", 105, [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: ME, to_address: STRANGER }], feeEvents(ME), 11);
    const txs = parseCosmosTx(t, ctx()).transactions;
    assert.deepEqual(txs.map((x) => x.type), ["FEE"]);
  });

  test("événements encodés en base64 (anciens SDK)", () => {
    const b64 = (s: string) => btoa(s);
    const t = mk(
      "AAA8",
      106,
      [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: STRANGER, to_address: ME }],
      [
        { type: "coin_received", attributes: [{ key: b64("receiver"), value: b64(ME) }, { key: b64("amount"), value: b64("2500000uatom") }] },
        { type: "transfer", attributes: [{ key: b64("recipient"), value: b64(ME) }, { key: b64("sender"), value: b64(STRANGER) }, { key: b64("amount"), value: b64("2500000uatom") }] },
      ],
    );
    const [x] = parseCosmosTx(t, ctx()).transactions;
    assert.deepEqual([x!.type, x!.quantity], ["TRANSFER_IN", "2.5"]);
  });

  test("denom inconnu : signalé, jamais ignoré silencieusement", () => {
    const t = mk("AAA9", 107, [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: STRANGER, to_address: ME }], [
      ev("coin_received", { receiver: ME, amount: "42ibc/DEADBEEF" }),
    ]);
    const p = parseCosmosTx(t, ctx());
    assert.deepEqual(p.unknownDenoms, ["ibc/DEADBEEF"]);
    assert.equal(p.transactions[0]!.status, "NEEDS_REVIEW");
  });

  test("bout en bout : 4 000 ATOM achetés + rewards on-chain → règle du staking respectée", () => {
    const reward = mk("R1", 200, [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }], [
      ...feeEvents(ME),
      ev("coin_received", { receiver: ME, amount: "300000000uatom" }),
      ev("withdraw_rewards", { amount: "300000000uatom", delegator: ME, validator: VAL }),
    ]);
    const synced = parseCosmosTx(reward, ctx()).transactions;
    synced[0]!.fiatValue = "1200"; // renseigné ensuite par le PriceEngine
    const buy = { ...synced[0]!, id: "buy", type: "BUY" as const, quantity: "4000", fiatValue: "20000", externalId: null, source: "import" };
    const r = computePortfolio([buy, ...synced], prices({ atom: 4 }));
    const p = r.positions.find((x) => x.asset === "atom")!;
    eqDec(p.quantity, "4299.995");
    eqDec(r.summary.capitalIn, 20000);
    eqDec(r.summary.staking.totalValueAtReceipt, 1200);
  });
});

describe("Connecteur Cosmos (réseau simulé)", () => {
  function fakeNode(txs: TxResponse[]) {
    const calls: string[] = [];
    const fetchFn = async (url: string) => {
      calls.push(url);
      const u = new URL(url);
      const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
      if (u.pathname.endsWith("/blocks/latest")) return json({ block: { header: { height: String(Math.max(1, ...txs.map(t => Number(t.height)))) } } });
      if (u.pathname.startsWith("/cosmos/tx/v1beta1/txs")) {
        if (u.searchParams.has("query")) return new Response("unknown param", { status: 400 }); // vieux SDK
        const q = u.searchParams.get("events")!;
        const page = Number(u.searchParams.get("page"));
        const limit = Number(u.searchParams.get("limit"));
        const match = q.startsWith("message.sender") ? txs.filter((t) => JSON.stringify(t.tx).includes(ME)) : txs.filter((t) => JSON.stringify(t.events).includes(`"recipient","value":"${ME}`));
        const sorted = [...match].sort((a, b) => Number(b.height) - Number(a.height));
        return json({ tx_responses: sorted.slice((page - 1) * limit, page * limit) });
      }
      if (u.pathname.includes("/bank/v1beta1/balances")) return json({ balances: [{ denom: "uatom", amount: "12000000" }, { denom: "ibc/ABC", amount: "1000000" }] });
      if (u.pathname.includes("/delegations/")) return json({ delegation_responses: [{ balance: { denom: "uatom", amount: "4000000000" } }] });
      if (u.pathname.includes("unbonding_delegations")) return json({ unbonding_responses: [{ entries: [{ balance: "5000000" }] }] });
      if (u.pathname.includes("/rewards")) return json({ total: [{ denom: "uatom", amount: "1234567.890000000000000000" }] });
      if (u.pathname.includes("denom_traces/ABC")) return json({ denom_trace: { path: "transfer/channel-141", base_denom: "uosmo" } });
      if (u.pathname.includes("channels/channel-141/ports/transfer/client_state")) return json({ identified_client_state: { client_state: { chain_id: "osmosis-1" } } });
      return new Response("not found", { status: 404 });
    };
    return { fetchFn, calls };
  }

  const rewardTx = (h: number) =>
    mk(`H${h}`, h, [{ "@type": "/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward", delegator_address: ME }], [
      ...feeEvents(ME),
      ev("coin_received", { receiver: ME, amount: "1000000uatom" }),
      ev("withdraw_rewards", { amount: "1000000uatom", delegator: ME, validator: VAL }),
    ]);

  test("soldes : liquide, staké, unbonding, rewards en attente, IBC résolu", async () => {
    const { fetchFn } = fakeNode([]);
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"]);
    const b = await c.getBalances(ME);
    const atom = b.find((x) => x.assetId === "atom")!;
    assert.deepEqual([atom.liquid, atom.staked, atom.unbonding, atom.pendingRewards], ["12", "4000", "5", "1.234567"]);
    assert.equal(b.find((x) => x.denom === "ibc/ABC")!.assetId, "osmo");
  });

  test("sync paginée puis incrémentale, avec repli sur l'ancien format de requête", async () => {
    const txs = Array.from({ length: 120 }, (_, i) => rewardTx(1000 + i));
    const { fetchFn, calls } = fakeNode(txs);
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"], 50);
    const owned = new Map([[ME, "hub"]]);
    const first = await c.sync({ walletId: "hub", address: ME, cursor: null, ownedAddresses: owned, currency: "EUR" });
    assert.equal(first.transactions.filter((t) => t.type === "STAKING_REWARD").length, 120);
    assert.equal(first.cursor, "1119");

    txs.push(rewardTx(2000), rewardTx(2001));
    calls.length = 0;
    const second = await c.sync({ walletId: "hub", address: ME, cursor: first.cursor, ownedAddresses: owned, currency: "EUR" });
    assert.equal(second.transactions.filter((t) => t.type === "STAKING_REWARD").length, 2, "seules les nouvelles transactions");
    assert.equal(second.cursor, "2001");
    assert.ok(calls.filter((u) => u.includes("/txs")).length <= 4, "pas de re-téléchargement de l'historique");
  });
});

describe("Tokens factory", () => {
  test("résolus via les métadonnées on-chain (symbole + décimales)", async () => {
    const fetchFn = async (url: string) => {
      if (url.includes("denoms_metadata_by_query_string") && url.includes("cosmowarp")) {
        return new Response(JSON.stringify({ metadata: { symbol: "WARP", display: "cosmowarp", denom_units: [{ denom: "factory/x/ucosmowarp", exponent: 0 }, { denom: "cosmowarp", exponent: 6 }] } }));
      }
      return new Response("not found", { status: 404 });
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"]);
    const a = await c.resolveDenom("factory/cosmos1warp46ynf3f0z24pn4lqkpeumlcj5863f374zg/ucosmowarp");
    assert.deepEqual(a, { assetId: "tf:ucosmowarp:f374zg", exponent: 6, symbol: "WARP", uncertain: false });
    const b = await c.resolveDenom("factory/cosmos1s8qx0zvz8yd6e4x0mqmqf7fr9vvfn6226hkvrq/ustars");
    assert.deepEqual(b, { assetId: "tf:ustars:6hkvrq", exponent: 6, symbol: "USTARS", uncertain: true }, "sans métadonnées : nom brut, pas confondu avec STARS");
  });
});
