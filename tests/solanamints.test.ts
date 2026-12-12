import { test } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";

// Nolus (depuis son passage sur Solana) : l'USDC et le SOL arrivent par IBC avec, pour « base denom »,
// l'adresse du token sur Solana. Avant : un token illisible au nom de cette adresse.
test("Nolus : USDC et SOL venus de Solana reconnus (et non un code illisible)", async () => {
  const fetchFn = async (url: string) => {
    if (url.includes("denoms/AAA")) return new Response(JSON.stringify({ denom: { base: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", trace: [{ port_id: "transfer", channel_id: "channel-9" }] } }));
    if (url.includes("denoms/BBB")) return new Response(JSON.stringify({ denom: { base: "So11111111111111111111111111111111111111112", trace: [{ port_id: "transfer", channel_id: "channel-9" }] } }));
    return new Response("nf", { status: 404 });
  };
  const c = new CosmosConnector(COSMOS_CHAINS.nolus!, fetchFn, undefined, ["https://node.test"]);
  assert.deepEqual(await c.resolveDenom("ibc/AAA"), { assetId: "usdc", exponent: 6 });
  assert.deepEqual(await c.resolveDenom("ibc/BBB"), { assetId: "sol", exponent: 9 });
});
