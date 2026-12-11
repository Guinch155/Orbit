import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import "./helpers";

describe("Tokens IBC sur ibc-go v8+ (Cosmos Hub)", () => {
  test("« denom_traces » répond 501 : « denoms/<hash> » est lu, sans rafale de requêtes", async () => {
    const seen: string[] = [];
    const fetchFn = async (url: string) => {
      const u = new URL(url); seen.push(u.pathname);
      if (u.pathname.includes("/denom_traces/")) return new Response("Not Implemented", { status: 501 });
      if (u.pathname.endsWith("/denoms/ABC")) return new Response(JSON.stringify({ denom: { base: "uxyz", trace: [{ port_id: "transfer", channel_id: "channel-9" }] } }));
      return new Response("{}", { status: 404 });
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://a.example", "https://b.example", "https://c.example"]);
    const info = await c.resolveDenom("ibc/ABC");
    assert.ok(info, "token identifié");
    assert.equal(seen.filter((p) => p.includes("denom_traces")).length, 0, "l'ancienne route n'est même pas demandée");
    assert.equal(seen.filter((p) => p.startsWith("/ibc/")).length, 1, "une seule requête IBC");
  });
});
