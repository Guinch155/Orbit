import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 9));
const OTHER = (i: number) => bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, k) => (k * 7 + i) & 0xff));
const SPAM = "factory/cosmos1spammer000000000000000000000000000000/ufreeairdrop";
const SHARE = "factory/cosmos1vault0000000000000000000000000000000000/inflow_usdc_l3_ushare";
const ev = (type: string, a: [string, string][]) => ({ type, attributes: a.map(([key, value]) => ({ key, value })) });

// 1) airdrop groupé : 2 000 destinataires et tokens, dont un pour moi (non sollicité)
const airdrop = {
  height: "10", txhash: "AIR", code: 0, timestamp: "2026-09-01T00:00:00Z",
  tx: { body: { messages: [{ "@type": "/cosmos.bank.v1beta1.MsgMultiSend", inputs: [], outputs: [] }] } },
  events: [
    ev("coin_received", [["receiver", ME], ["amount", `1000000${SPAM}`]]),
    ...Array.from({ length: 2000 }, (_, i) => ev("coin_received", [["receiver", OTHER(i)], ["amount", `5factory/cosmos1x${i}/tok${i}`]])),
  ],
};
// 2) dépôt dans le vault : je dépense des USDC, je reçois des parts (token de tiers, mais utilisé par moi)
const deposit = {
  height: "11", txhash: "DEP", code: 0, timestamp: "2026-09-02T00:00:00Z",
  tx: { body: { messages: [{ "@type": "/cosmwasm.wasm.v1.MsgExecuteContract", sender: ME, contract: "cosmos1vault", msg: { deposit: {} } }] } },
  events: [ev("coin_spent", [["spender", ME], ["amount", "175000000ibc/USDC"]]), ev("coin_received", [["receiver", ME], ["amount", `174917025${SHARE}`]])],
};

describe("Synchro rapide : uniquement ce qui te concerne", () => {
  test("airdrop groupé de 2 000 tokens + spam non sollicité ignorés ; parts de vault suivies", async () => {
    const urls: string[] = [];
    const fetchFn = async (url: string) => {
      urls.push(url);
      const u = new URL(url);
      const j = (o: unknown) => new Response(JSON.stringify(o));
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: (u.searchParams.get("query") ?? u.searchParams.get("events") ?? "").includes("recipient") ? [airdrop, deposit] : [] });
      if (u.pathname.includes("denom_traces/USDC")) return j({ denom_trace: { base_denom: "uusdc", path: "transfer/channel-536" } });
      if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: SPAM, amount: "1000000" }, { denom: SHARE, amount: "174917025" }] });
      return j({});
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"]);
    const r = await c.sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map([[ME, "w"]]), currency: "EUR" });
    const traceCalls = urls.filter((u) => u.includes("denom") || u.includes("metadata")).length;
    assert.ok(traceCalls < 10, `${traceCalls} requêtes d'identification (avant : plus de 2 000)`);
    assert.ok(!r.transactions.some((t) => t.asset.includes("freeairdrop")), "le spam non sollicité n'est pas enregistré");
    assert.ok(r.transactions.some((t) => t.asset.includes("inflow") || (t.counterAsset ?? "").includes("inflow")), "les parts de vault (dépôt fait par toi) restent suivies");
    assert.ok(!r.balances.some((b) => b.denom === SPAM), "solde de spam non suivi");
    assert.ok(r.balances.some((b) => b.denom === SHARE), "solde des parts de vault suivi");
    assert.equal(c.ignoredDenoms.size, 1);
  });

  test("option « suivre aussi les tokens non sollicités » : le spam redevient visible", async () => {
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/txs")) return new Response(JSON.stringify({ tx_responses: [airdrop] }));
      if (u.pathname.includes("/bank/v1beta1/balances")) return new Response(JSON.stringify({ balances: [{ denom: SPAM, amount: "1000000" }] }));
      return new Response("{}");
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"]);
    const r = await c.sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map([[ME, "w"]]), currency: "EUR", trackUnsolicited: true });
    assert.ok(r.balances.some((b) => b.denom === SPAM));
  });
});
