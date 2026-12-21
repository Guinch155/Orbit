import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaConnector, isSolanaAddress } from "../src/blockchain/solana/connector";

const ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const OTHER = "7dGTkagoFCpSvzehA8uZq5PzbwNLTFbwoyxhMWSV17zj";
const STAKE = "6FnSMzsaK6airocUiUMiXxF2m7pfrHZm3xNCuWH4fxiz";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", SCAM = "Scam111111111111111111111111111111111111111";
const L = 1_000_000_000;
const txs: Record<string, unknown> = {
  // reçu 2 SOL
  s1: { blockTime: 1735689600, meta: { fee: 5000, preBalances: [10 * L, 0], postBalances: [10 * L - 5000 - 2 * L, 2 * L] }, transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ME }], instructions: [] } } },
  // échange 1 SOL → 150 USDC (Jupiter) ; frais payés par moi
  s2: { blockTime: 1735776000, meta: { fee: 10000, preBalances: [2 * L], postBalances: [L - 10000], preTokenBalances: [{ accountIndex: 1, mint: USDC, owner: ME, uiTokenAmount: { amount: "0", decimals: 6 } }], postTokenBalances: [{ accountIndex: 1, mint: USDC, owner: ME, uiTokenAmount: { amount: "150000000", decimals: 6 } }] }, transaction: { message: { accountKeys: [{ pubkey: ME }, { pubkey: "x" }], instructions: [] } } },
  // stake de 0,5 SOL vers mon compte de stake : pas un envoi, seulement des frais
  s3: { blockTime: 1735862400, meta: { fee: 5000, preBalances: [L - 10000, 0], postBalances: [L / 2 - 15000, L / 2] }, transaction: { message: { accountKeys: [{ pubkey: ME }, { pubkey: STAKE }], instructions: [{ programId: "Stake11111111111111111111111111111111111111" }] } } },
  // airdrop d'un token inconnu (spam) : ignoré
  s4: { blockTime: 1735948800, meta: { fee: 5000, preBalances: [L, L / 2 - 15000], postBalances: [L - 5000, L / 2 - 15000], preTokenBalances: [], postTokenBalances: [{ accountIndex: 2, mint: SCAM, owner: ME, uiTokenAmount: { amount: "1000000", decimals: 6 } }] }, transaction: { message: { accountKeys: [{ pubkey: OTHER }, { pubkey: ME }, { pubkey: "y" }], instructions: [] } } },
  // envoi de 50 USDC
  s5: { blockTime: 1736035200, meta: { fee: 5000, preBalances: [L / 2 - 15000], postBalances: [L / 2 - 20000], preTokenBalances: [{ accountIndex: 1, mint: USDC, owner: ME, uiTokenAmount: { amount: "150000000", decimals: 6 } }], postTokenBalances: [{ accountIndex: 1, mint: USDC, owner: ME, uiTokenAmount: { amount: "100000000", decimals: 6 } }] }, transaction: { message: { accountKeys: [{ pubkey: ME }, { pubkey: "z" }], instructions: [] } } },
};
const fetchFn = async (url: string, init?: RequestInit) => {
  if (url.startsWith("https://lite-api.jup.ag")) return new Response(JSON.stringify([{ id: USDC, symbol: "USDC", decimals: 6, isVerified: true, usdPrice: 1 }, { id: JUP, symbol: "JUP", decimals: 6, isVerified: true, usdPrice: 0.5 }]));
  const body = JSON.parse(String(init!.body));
  const one = (b: { id: number; method: string; params: unknown[] }) => {
    if (b.method === "getBalance") return { value: L / 2 - 20000 };
    if (b.method === "getProgramAccounts") return [{ pubkey: STAKE, account: { lamports: L / 2 + 2282880, data: { parsed: { info: { stake: { delegation: { stake: String(L / 2), voter: "Vote111111111111111111111111111111111111111", activationEpoch: "8", deactivationEpoch: "18446744073709551615" } } } } } } }];
    if (b.method === "getTokenAccountsByOwner") return (b.params[1] as { programId: string }).programId.startsWith("Tokenkeg") ? { value: [{ account: { data: { parsed: { info: { mint: USDC, tokenAmount: { amount: "100000000", decimals: 6 } } } } } }] } : { value: [] };
    if (b.method === "getSignaturesForAddress") return ["s5", "s4", "s3", "s2", "s1"].map((s) => ({ signature: s, err: null }));
    if (b.method === "getTransaction") return txs[b.params[0] as string];
    if (b.method === "getEpochInfo") return { epoch: 10, slotIndex: 0, slotsInEpoch: 432000 };
    if (b.method === "getInflationReward") return [{ epoch: (b.params[1] as { epoch: number }).epoch, effectiveSlot: 100, amount: 1_000_000 }];
    if (b.method === "getBlockTime") return 1736100000;
    return null;
  };
  return new Response(JSON.stringify(Array.isArray(body) ? body.map((b) => ({ jsonrpc: "2.0", id: b.id, result: one(b) })) : { jsonrpc: "2.0", id: body.id, result: one(body) }));
};

test("adresse Solana reconnue (et pas une adresse Bitcoin ou 0x)", () => {
  assert.ok(isSolanaAddress(ME));
  assert.ok(!isSolanaAddress("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"));
  assert.ok(!isSolanaAddress("0x5a4f17291f5ec57ecdb6033ab595c60614520e41"));
});

test("soldes : SOL disponibles, stakés, USDC", async () => {
  const b = await new SolanaConnector(fetchFn as never).getBalances(ME);
  const sol = b.find((x) => x.assetId === "sol")!;
  assert.equal(sol.staked, "0.5");
  assert.ok(b.some((x) => x.assetId === "usdc" && x.liquid === "100"));
});

test("historique : réception, échange, stake (frais seuls), spam ignoré, envoi", async () => {
  const r = await new SolanaConnector(fetchFn as never).sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" } as never);
  const t = r.transactions;
  const recv = t.find((x) => x.txHash === "s1")!;
  assert.equal(recv.type, "TRANSFER_IN"); assert.equal(recv.asset, "sol"); assert.equal(recv.quantity, "2");
  const swap = t.find((x) => x.txHash === "s2")!;
  assert.equal(swap.type, "SWAP"); assert.equal(swap.asset, "sol"); assert.equal(swap.quantity, "1"); assert.equal(swap.counterAsset, "usdc"); assert.equal(swap.counterQuantity, "150"); assert.equal(swap.feeAmount, "0.00001");
  const stake = t.filter((x) => x.txHash === "s3");
  assert.equal(stake.length, 1); assert.equal(stake[0]!.type, "FEE");
  assert.equal(t.filter((x) => x.txHash === "s4").length, 0);
  const send = t.find((x) => x.txHash === "s5")!;
  assert.equal(send.type, "TRANSFER_OUT"); assert.equal(send.asset, "usdc"); assert.equal(send.quantity, "50");
  // rewards datés, époque par époque (8 et 9 ; la 10 est en cours)
  const rw = t.filter((x) => x.type === "STAKING_REWARD");
  assert.deepEqual(rw.map((x) => x.quantity), ["0.001", "0.001"]);
  assert.equal(rw[0]!.timestamp, new Date(1736100000 * 1000).toISOString());
  assert.equal(r.cursor, "s5|E9");
});

const syncDemo = (read: typeof fetchFn) => new SolanaConnector(read as never, ["rpc-a", "rpc-b"])
  .sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" } as never);

test("Solana · le second nœud retrouve le stake, les tokens, les rewards et les échanges", async () => {
  let stakeCalls = 0;
  const r = await syncDemo(async (url, init) => {
    const method = init?.body && JSON.parse(String(init.body)).method;
    if (method === "getProgramAccounts") stakeCalls++;
    if (url === "rpc-a" && method === "getTransaction") return Response.json({ result: null });
    if (url === "rpc-a" && ["getProgramAccounts", "getTokenAccountsByOwner", "getInflationReward"].includes(method)) return new Response("", { status: 429 });
    return fetchFn(url, init);
  });
  assert.equal(stakeCalls, 4);
  assert.equal(r.historyError, undefined);
  assert.equal(r.balances.find(b => b.assetId === "sol")?.staked, "0.5");
  assert.ok(r.balances.some(b => b.assetId === "usdc"));
  assert.ok(r.transactions.some(t => t.type === "SWAP"));
  assert.equal(r.cursor, "s5|E9");
});

test("Solana · une ancienne signature manquante ne cache pas les échanges suivants", async () => {
  const r = await syncDemo(async (url, init) => {
    const b = init?.body && JSON.parse(String(init.body));
    if (b?.method === "getTransaction" && b.params[0] === "s1") return Response.json({ result: null });
    return fetchFn(url, init);
  });
  assert.ok(r.historyError);
  assert.ok(r.transactions.some(t => t.type === "SWAP" && t.txHash === "s2"));
  assert.equal(r.cursor, "|E9");
});

test("Solana · réponse de staking illisible, solde signalé et aucun faux envoi", async () => {
  const r = await syncDemo(async (url, init) => {
    const b = init?.body && JSON.parse(String(init.body));
    if (b?.method === "getProgramAccounts") return Response.json({ result: [{ account: {} }] });
    return fetchFn(url, init);
  });
  assert.ok(r.balancesIncomplete);
  assert.match(r.historyError!, /staking/);
  assert.ok(!r.transactions.some(t => t.txHash === "s3"));
  assert.equal(r.cursor, "s2");
});
