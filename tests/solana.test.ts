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
  assert.equal(r.cursor, "s5|A|E9|S6FnSMzsaK6airocUiUMiXxF2m7pfrHZm3xNCuWH4fxiz");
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
  assert.equal(r.cursor, "s5|A|E9|S6FnSMzsaK6airocUiUMiXxF2m7pfrHZm3xNCuWH4fxiz");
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
  assert.equal(r.cursor, "s2|A|H|S"); // comptes pas listés : repris depuis le début
});

// ─── Réceptions invisibles et anciens stakings (adresses et montants inventés) ───
const ATA = "Ata11111111111111111111111111111111111111111", OLD = "OldStake11111111111111111111111111111111111", OLDATA = "OldAta1111111111111111111111111111111111111";
const bal = (accountIndex: number, mint: string, amount: string, owner = ME) => ({ accountIndex, mint, owner, uiTokenAmount: { amount, decimals: 6 } });
const world = (over: Record<string, unknown>, lists: Record<string, [string, number][]>, seen: string[][] = []) => async (url: string, init?: RequestInit) => {
  if (url.startsWith("https://lite-api")) return fetchFn(url, init);
  const b = JSON.parse(String(init!.body));
  const ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
  if (b.method === "getSignaturesForAddress") { seen.push([b.params[0], b.params[1].until ?? ""]); return ok((lists[b.params[0]] ?? []).map(([signature, slot]) => ({ signature, slot, err: null }))); }
  if (b.method === "getProgramAccounts") return ok([]);
  if (b.method === "getTokenAccountsByOwner") return ok({ value: b.params[1].programId.startsWith("Tokenkeg") ? [{ pubkey: ATA, account: { data: { parsed: { info: { mint: USDC, tokenAmount: { amount: "0", decimals: 6 } } } } } }] : [] });
  if (b.method === "getTransaction") return ok(over[b.params[0]] ?? null);
  if (b.method === "getInflationReward") return ok(b.params[0].map((k: string) => (k === OLD && b.params[1].epoch < 5 ? { epoch: b.params[1].epoch, effectiveSlot: 1, amount: 2_000_000 } : null)));
  return fetchFn(url, init);
};
const T0 = 1735689600;
const run = (f: unknown, cursor: string | null = null) => new SolanaConnector(f as never, ["rpc"]).sync({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR" } as never);

test("Solana · tokens reçus sur un compte déjà ouvert : visibles, y compris si le compte est fermé depuis", async () => {
  const seen: string[][] = [];
  const f = world({
    r1: { blockTime: T0, slot: 10, meta: { fee: 5000, preBalances: [L, 0], postBalances: [L - 5000, 0], preTokenBalances: [bal(1, USDC, "0")], postTokenBalances: [bal(1, USDC, "100000000")] }, transaction: { message: { accountKeys: [OTHER, ATA], instructions: [] } } },
    v1: { blockTime: T0 + 20, slot: 20, meta: { fee: 5000, preBalances: [L, 0], postBalances: [2 * L - 5000, 0], preTokenBalances: [bal(1, JUP, "70000000")], postTokenBalances: [] }, transaction: { message: { accountKeys: [ME, OLDATA], instructions: [] } } },
    r2: { blockTime: T0 + 5, slot: 15, meta: { fee: 5000, preBalances: [L, 0], postBalances: [L - 5000, 0], preTokenBalances: [bal(1, JUP, "0")], postTokenBalances: [bal(1, JUP, "70000000")] }, transaction: { message: { accountKeys: [OTHER, OLDATA], instructions: [] } } },
  }, { [ME]: [["v1", 20]], [ATA]: [["r1", 10]], [OLDATA]: [["v1", 20], ["r2", 15]] }, seen);
  const r = await run(f);
  assert.equal(r.historyError, undefined);
  assert.deepEqual(r.transactions.map((t) => `${t.txHash} ${t.type} ${t.asset} ${t.quantity}`).sort(), ["r1 TRANSFER_IN usdc 100", "r2 TRANSFER_IN jup 70", "v1 SWAP jup 70"]);
  assert.equal(r.cursor, "v1|A|S");
  // synchro suivante : seulement les nouveautés, pour le wallet comme pour ses comptes de tokens
  seen.length = 0; await run(f, "v1|A|E9");
  assert.deepEqual(seen.slice(0, 2), [[ME, "v1"], [ATA, "v1"]]);
  // ancien curseur (sans les comptes de tokens) : relecture complète, une fois
  seen.length = 0; await run(f, "v1|E9");
  assert.deepEqual(seen[0], [ME, ""]);
});

test("Solana · staking terminé et clôturé : ni envoi, ni réception, rewards retrouvés", async () => {
  const st = (type: string, info: object) => ({ program: "stake", programId: "Stake11111111111111111111111111111111111111", parsed: { type, info } });
  const r = await run(world({
    a: { blockTime: T0, slot: 3 * 432000 + 5, meta: { fee: 5000, preBalances: [10 * L, 0], postBalances: [5 * L - 5000, 5 * L] }, transaction: { message: { accountKeys: [ME, OLD], instructions: [st("initialize", { stakeAccount: OLD, authorized: { staker: ME, withdrawer: ME } }), st("delegate", { stakeAccount: OLD, stakeAuthority: ME })] } } },
    z: { blockTime: T0 + 9e5, slot: 6 * 432000, meta: { fee: 5000, preBalances: [5 * L, 5 * L + 4_000_000], postBalances: [10 * L + 4_000_000 - 5000, 0] }, transaction: { message: { accountKeys: [ME, OLD], instructions: [st("withdraw", { stakeAccount: OLD, destination: ME, withdrawAuthority: ME, lamports: 5 * L })] } } },
  }, { [ME]: [["z", 6 * 432000], ["a", 3 * 432000 + 5]] }));
  assert.deepEqual(r.transactions.filter((t) => t.type.startsWith("TRANSFER")), []);
  // époques 3 et 4 : 0,002 SOL chacune = exactement ce que le retrait rend en plus
  assert.deepEqual(r.transactions.filter((t) => t.type === "STAKING_REWARD").map((t) => t.quantity), ["0.002", "0.002"]);
});

test("Solana · échange entre deux tokens avec un pourboire en SOL : un seul échange, pourboire en frais", async () => {
  const r = await run(world({
    j: { blockTime: T0, slot: 9, meta: { fee: 5000, preBalances: [L], postBalances: [L - 5000 - 5_000_000], preTokenBalances: [bal(1, USDC, "50000000")], postTokenBalances: [bal(1, USDC, "0"), bal(2, JUP, "90000000")] }, transaction: { message: { accountKeys: [ME, ATA, OLDATA], instructions: [] } } },
  }, { [ME]: [["j", 9]] }));
  assert.equal(r.transactions.length, 1);
  assert.deepEqual([r.transactions[0]!.type, r.transactions[0]!.asset, r.transactions[0]!.counterAsset, r.transactions[0]!.feeAmount], ["SWAP", "usdc", "jup", "0.005005"]);
});

test("Solana · temps écoulé : chaque étape avance (anciens comptes et récompenses gardés dans le curseur)", async () => {
  const { readCursor, writeCursor } = await import("../src/blockchain/solana/connector");
  const c = { sig: "S", epoch: 9, pending: new Map([["K1", null], ["K2", "S2"]]), closed: new Map([["K1", 3]]) };
  assert.equal(writeCursor(c), "S|A|E9|XK1:,K2:S2|CK1:3");
  assert.deepEqual(readCursor(writeCursor(c)), c);
  assert.deepEqual(readCursor("S|E9"), { sig: null, epoch: 9, pending: new Map(), closed: new Map() }, "ancien curseur : relecture");
  assert.equal(writeCursor(readCursor(null)), null);
});
