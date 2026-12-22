/** Solana : lecture coupée sans arrêt par le temps imparti ; à la fin, l'historique explique le solde au lamport près (données inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readCursor, SolanaConnector } from "../src/blockchain/solana/connector";
import { Dec } from "../src/core/decimal/decimal";

const L = 1_000_000_000, ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", OTHER = "7dGTkagoFCpSvzehA8uZq5PzbwNLTFbwoyxhMWSV17zj";
const OPEN = "OpenStake1111111111111111111111111111111111", GONE = "GoneStake1111111111111111111111111111111111", VAL = "Va1idator11111111111111111111111111111111111";
const STAKE = "Stake11111111111111111111111111111111111111", TIPS = "4R3gSG8BpU4t19KYj8CfnbtRpnT8gtk4dvTHxVRwc2r7", EP = 432_000, NOW = 40;

function chain() {
  const bal: Record<string, number> = { [ME]: 0, [OTHER]: 1000 * L, [OPEN]: 0, [GONE]: 0, [VAL]: 100 * L };
  const txs: Record<string, unknown> = {}, lists: Record<string, { signature: string; slot: number; err: null }[]> = {};
  const rewards: Record<string, Record<number, number>> = { [OPEN]: {}, [GONE]: {} };
  let n = 0;
  const tx = (slot: number, payer: string, moves: [string, string, number][], ins: object[] = []) => {
    const keys = [...new Set([payer, ...moves.flatMap(([a, b]) => [a, b])])], pre = keys.map((k) => bal[k]!);
    bal[payer]! -= 5000; for (const [a, b, q] of moves) { bal[a]! -= q; bal[b]! += q; }
    const sig = `T${++n}`;
    txs[sig] = { slot, blockTime: 1_700_000_000 + slot / 2.5, meta: { fee: 5000, preBalances: pre, postBalances: keys.map((k) => bal[k]!) }, transaction: { message: { accountKeys: keys, instructions: ins } } };
    for (const k of keys) (lists[k] ??= []).unshift({ signature: sig, slot, err: null });
  };
  const st = (type: string, info: object) => ({ program: "stake", programId: STAKE, parsed: { type, info } });
  tx(EP + 1, OTHER, [[OTHER, ME, 50 * L]]);
  tx(2 * EP, ME, [[ME, GONE, 10 * L]], [st("initialize", { stakeAccount: GONE, authorized: { staker: ME, withdrawer: ME } }), st("delegate", { stakeAccount: GONE, stakeAuthority: ME })]);
  tx(3 * EP, ME, [[ME, OPEN, 20 * L]], [st("initialize", { stakeAccount: OPEN, authorized: { staker: ME, withdrawer: ME } })]);
  for (let e = 4; e < NOW; e++) {
    for (const k of [GONE, OPEN]) if (k === OPEN || e < 24) { rewards[k]![e] = 3_000_000 + e; bal[k]! += 3_000_000 + e; tx(e * EP + 10, VAL, [[VAL, k, 100_000 + e]], [{ programId: TIPS }]); }
    if (e === 24) tx(e * EP + 50, ME, [[GONE, ME, bal[GONE]!]], [st("withdraw", { stakeAccount: GONE, destination: ME, withdrawAuthority: ME })]);
    if (e % 5 === 0) tx(e * EP + 99, ME, [[ME, OTHER, L / 10]]);
  }
  return { bal, txs, lists, rewards };
}

test("lecture coupée à chaque étape : elle avance toujours, puis tout tombe juste au lamport près", async () => {
  const c = chain();
  const fetchFn = async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://lite-api")) return Response.json([]);
    const b = JSON.parse(String(init!.body)), ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (b.method === "getBalance") return ok({ value: c.bal[ME] });
    if (b.method === "getTokenAccountsByOwner") return ok({ value: [] });
    if (b.method === "getProgramAccounts") return ok([{ pubkey: OPEN, account: { lamports: c.bal[OPEN], data: { parsed: { info: { stake: { delegation: { stake: String(c.bal[OPEN]! - 2_282_880), voter: VAL, activationEpoch: "3", deactivationEpoch: "18446744073709551615" } } } } } } }]);
    if (b.method === "getEpochInfo") return ok({ epoch: NOW, slotIndex: 0, slotsInEpoch: EP });
    if (b.method === "getBlockTime") return ok(1_700_000_000 + b.params[0] / 2.5);
    if (b.method === "getInflationReward") return ok(b.params[0].map((k: string) => { const amount = c.rewards[k]?.[b.params[1].epoch]; return amount ? { epoch: b.params[1].epoch, effectiveSlot: b.params[1].epoch * EP, amount } : null; }));
    if (b.method === "getSignaturesForAddress") { const l = c.lists[b.params[0]] ?? [], u = b.params[1].until, s = u ? (c.txs[u] as { slot: number }).slot : -1; return ok(l.filter((x) => x.slot > s)); }
    if (b.method === "getTransaction") return ok(c.txs[b.params[0]]);
    return ok(null);
  };
  const all = new Map<string, { type: string; asset: string; quantity: string; feeAmount?: string | null }>();
  let cursor: string | null = null, r!: Awaited<ReturnType<SolanaConnector["sync"]>>, stages = 0;
  for (; stages < 60; stages++) {
    r = await new SolanaConnector(fetchFn as never, ["rpc"]).sync({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR", deepBudgetMs: 900 } as never);
    for (const t of r.transactions) all.set(t.externalId!, t as never);
    if (!r.historyError) break;
    assert.notEqual(r.cursor, cursor, `l'étape ${stages + 1} n'avance pas : ${r.historyError}`);
    cursor = r.cursor;
  }
  assert.equal(r.historyError, undefined);
  assert.ok(stages > 2, `coupée plusieurs fois (${stages})`);
  let sum = Dec.ZERO;
  for (const t of all.values()) { const q = Dec.from(t.quantity); sum = t.type === "TRANSFER_IN" || t.type === "STAKING_REWARD" ? sum.add(q) : sum.sub(q); if (t.feeAmount) sum = sum.sub(t.feeAmount); }
  const real = Dec.from(BigInt(c.bal[ME]! + c.bal[OPEN]!)).div("1000000000");
  assert.equal(sum.sub(real).toString(), "0", `écart ${sum.sub(real)} SOL`);
  const end = readCursor(r.cursor); assert.equal(end.pending.size + end.closed.size, 0, "plus rien en attente");
});
