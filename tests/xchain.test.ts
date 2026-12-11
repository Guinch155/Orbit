import { test } from "node:test";
import assert from "node:assert/strict";
import { crossChainRoute, lifiRoute, mayanRoute, debridgeRoute, acrossRoute, networkOfChainId } from "../src/blockchain/xchain";

const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const H = "0x" + "a".repeat(64);

test("identifiants de chaîne → réseaux Orbit", () => {
  assert.equal(networkOfChainId(8453), "base");
  assert.equal(networkOfChainId("1151111081099710"), "solana");
  assert.equal(networkOfChainId(999999), null);
});

test("LI.FI : ETH sur Base → SOL sur Solana (formats réels)", async () => {
  const f = async () => j({ status: "DONE", substatus: "COMPLETED", toAddress: "7dGTkagoFCpSvzehA8uZq5PzbwNLTFbwoyxhMWSV17zj", receiving: { txHash: "5xSig", amount: "1234500000", token: { address: "11111111111111111111111111111111", symbol: "SOL", decimals: 9, chainId: 1151111081099710 }, chainId: 1151111081099710 } });
  const r = (await lifiRoute(f as never, "8453", H))!;
  assert.equal(r.state, "success"); assert.equal(r.releaseNetwork, "solana"); assert.equal(r.release!.denom, "native"); assert.equal(r.release!.amount, "1234500000"); assert.equal(r.releaseDecimals, 9); assert.deepEqual(r.receiveTxHashes, ["5xSig"]);
});

test("LI.FI : inconnu → null ; en cours → pending", async () => {
  assert.equal(await lifiRoute((async () => j({ code: 1003 }, 404)) as never, "1", H), null);
  assert.equal((await lifiRoute((async () => j({ status: "PENDING", receiving: { chainId: 42161 } })) as never, "1", H))!.state, "pending");
});

test("Mayan : quantité décimale convertie, ETH natif sur Ethereum", async () => {
  const f = async () => j({ clientStatus: "COMPLETED", destChain: "2", destAddress: "0xC2D830fB72F16d4aa0E3e7198593ce34Cd071BBB", toTokenAddress: "0x0000000000000000000000000000000000000000", toTokenSymbol: "ETH", toAmount: "0.002926740601812401", fulfillTxHash: "0xfill" });
  const r = (await mayanRoute(f as never, H))!;
  assert.equal(r.releaseNetwork, "ethereum"); assert.equal(r.release!.denom, "native"); assert.equal(r.release!.amount, "2926740601812401"); assert.equal(r.releaseDecimals, 18);
});

test("deBridge : ordre exécuté, token livré et destinataire", async () => {
  const f = async () => j({ status: "Fulfilled", takeOfferWithMetadata: { chainId: { stringValue: "42161" }, tokenAddress: { stringValue: "0xaf88d065e77c8cc2239327c5edb3a432268e5831" }, amount: { stringValue: "16583364" }, metadata: { decimals: 6, symbol: "USDC" } }, receiverDst: { stringValue: "0xabc" }, fulfilledDstEventMetadata: { transactionHash: { stringValue: "0xdst" } } });
  const r = (await debridgeRoute(f as never, H))!;
  assert.equal(r.releaseNetwork, "arbitrum"); assert.equal(r.release!.amount, "16583364"); assert.equal(r.releaseDecimals, 6); assert.equal(r.releaseSymbol, "USDC"); assert.deepEqual(r.receiveTxHashes, ["0xdst"]);
});

test("Across : livraison lue avec le dépôt (et les décimales du token)", async () => {
  const f = async (url: string, init?: RequestInit) => {
    if (url.includes("/deposit/status")) return j({ status: "filled", destinationChainId: 1, fillTx: "0xfill" });
    if (url.includes("/deposits?")) return j([{ depositTxHash: H, recipient: "0xme", outputToken: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", outputAmount: "1384975" }]);
    if (init?.method === "POST") return j({ jsonrpc: "2.0", id: 1, result: "0x0000000000000000000000000000000000000000000000000000000000000008" });
    return j({}, 404);
  };
  const r = (await acrossRoute(f as never, "137", H, "0xme"))!;
  assert.equal(r.releaseNetwork, "ethereum"); assert.equal(r.release!.amount, "1384975"); assert.equal(r.releaseDecimals, 8);
});

test("cascade : le premier protocole qui reconnaît la transaction", async () => {
  const f = async (url: string) => (url.includes("dln-api") ? j({ status: "Fulfilled", takeOfferWithMetadata: { chainId: { stringValue: "8453" }, tokenAddress: { stringValue: "0x0000000000000000000000000000000000000000" }, amount: { stringValue: "5" } }, receiverDst: { stringValue: "0xme" } }) : j({}, 404));
  const r = (await crossChainRoute(f as never, { network: "arbitrum", txHash: H, from: "0xme" }))!;
  assert.equal(r.protocol, "deBridge"); assert.equal(r.releaseNetwork, "base");
  assert.equal(await crossChainRoute((async () => j({}, 404)) as never, { network: "arbitrum", txHash: H, from: "0xme" }), null);
});
