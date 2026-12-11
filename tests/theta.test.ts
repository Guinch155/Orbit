import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ThetaConnector } from "../src/blockchain/theta/connector";
import { Dec } from "../src/core/index";

const ME = "0xc37eded7a8532dad5660a3a376248722dcd6a99a";
const BNB = "0x" + "b".repeat(40);
const wei = (x: string) => (BigInt(Math.round(Number(x) * 1e8)) * 10n ** 10n).toString();
const send = (hash: string, ts: string, from: string, to: string, th: string, tf: string) => ({ hash, type: 2, timestamp: String(Date.parse(ts) / 1000), data: { inputs: [{ address: from, coins: { thetawei: wei(th), tfuelwei: wei(String(Number(tf) + 0.3)) } }], outputs: [{ address: to, coins: { thetawei: wei(th), tfuelwei: wei(tf) } }], fee: { thetawei: "0", tfuelwei: wei("0.3") } } });
const HISTORY = [
  send("A1", "2023-02-06T09:12:00Z", BNB, ME, "1", "0"), send("A2", "2023-02-09T17:31:00Z", BNB, ME, "1", "0"), send("A3", "2023-02-14T10:03:00Z", BNB, ME, "1", "0"),
  send("A4", "2023-02-14T10:07:00Z", BNB, ME, "709.3588", "0"), send("A5", "2025-04-02T07:48:00Z", BNB, ME, "789.3142", "0"), send("A6", "2025-04-02T08:09:00Z", BNB, ME, "0", "12.6798"),
  { hash: "R1", type: 0, timestamp: String(Date.parse("2025-06-01T00:00:00Z") / 1000), data: { outputs: [{ address: ME, coins: { thetawei: "0", tfuelwei: wei("2.5") } }] } },
];
const api = async (url: string) => {
  const u = new URL(url); const j = (o: unknown) => new Response(JSON.stringify(o));
  if (u.pathname.endsWith(`/account/${ME}`)) return j({ body: { balance: { thetawei: wei("3.9157"), tfuelwei: wei("12.31") } } });
  if (u.pathname.endsWith(`/stake/${ME}`)) return j({ body: { sourceRecords: [{ type: "gcp", amount: wei("1250"), withdrawn: false }] } });
  if (u.pathname.includes(`/accounttx/${ME}`)) return j({ body: HISTORY, totalPageNumber: 1, currentPageNumber: 1 });
  return new Response("", { status: 404 });
};

describe("Blockchain Theta", () => {
  test("soldes (dont 1 250 THETA stakés chez un Guardian), réceptions, rewards TFUEL", async () => {
    const c = new ThetaConnector(api as never);
    const r = await c.sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" });
    const th = r.balances.find((b) => b.assetId === "theta")!;
    assert.equal(Dec.from(th.staked).toFixed(0), "1250");
    assert.equal(r.transactions.filter((t) => t.type === "TRANSFER_IN" && t.asset === "theta").length, 5);
    assert.ok(r.transactions.some((t) => t.type === "STAKING_REWARD" && t.asset === "tfuel"));
  });
});

describe("THETA staké : repli sur l'historique", () => {
  test("réponse de staking vide, dépôt de stake dans l'historique → le THETA staké reste compté", async () => {
    const api2 = async (url: string) => {
      const u = new URL(url); const j = (o: unknown) => new Response(JSON.stringify(o));
      if (u.pathname.endsWith(`/account/${ME}`)) return j({ body: { balance: { thetawei: wei("3.9157"), tfuelwei: wei("12.31") } } });
      if (u.pathname.endsWith(`/stake/${ME}`)) return j({ body: {} });
      if (u.pathname.includes(`/accounttx/${ME}`)) return j({ body: [...HISTORY, { hash: "S1", type: 10, timestamp: String(Date.parse("2025-03-20T00:00:00Z") / 1000), data: { source: { address: ME, coins: { thetawei: wei("1250"), tfuelwei: "0" } }, holder: { address: "0x" + "9".repeat(40) } } }], totalPageNumber: 1 });
      return new Response("", { status: 404 });
    };
    const r = await new ThetaConnector(api2 as never).sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" });
    const th = r.balances.find((b) => b.assetId === "theta")!;
    assert.equal(Dec.from(th.staked).toFixed(0), "1250", "THETA staké chez un Guardian, retrouvé dans l'historique");
    assert.match(r.historyError ?? "", /staké déduit de l'historique/);
  });
});

describe("Diagnostic Theta (retrait de stake)", () => {
  test("1 288,19 THETA en retrait de stake (withdrawn) : comptés « en cours de retour » ; TFUEL = rewards", async () => {
    const real = async (url: string) => {
      const u = new URL(url); const j = (o: unknown) => new Response(JSON.stringify(o));
      if (u.pathname.endsWith(`/account/${ME}`)) return j({ type: "account", body: { address: ME, balance: { thetawei: "0", tfuelwei: "1406210310250000000000" }, sequence: "2", reserved_funds: [], txs_counter: { 0: 148, 2: 4, 9: 1, 10: 1 } } });
      if (u.pathname.endsWith(`/stake/${ME}`)) return j({ type: "stake", body: { holderRecords: [], sourceRecords: [{ _id: "gcp_x", amount: "1288193400040000000000", holder: "0x8d778c637902c6d576d7aa598c7bf48ff6217160", return_height: "36379355", source: ME, type: "gcp", withdrawn: true }] } });
      if (u.pathname.includes(`/accounttx/${ME}`)) return j({ type: "account_tx_list", body: [], totalPageNumber: 0, currentPageNumber: 1 });
      return new Response("", { status: 404 });
    };
    const r = await new ThetaConnector(real as never).sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" });
    const th = r.balances.find((b) => b.assetId === "theta")!;
    assert.ok(th, "le THETA apparaît");
    assert.equal(Dec.from(th.unbonding).toFixed(4), "1288.1934");
    assert.equal(Dec.from(r.balances.find((b) => b.assetId === "tfuel")!.liquid).toFixed(2), "1406.21");
  });
});
