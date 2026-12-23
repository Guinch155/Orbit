/** Primes de staking calculées d'après les soldes, récompenses par lots (données inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaConnector, tipsFromBalances, clearSolanaRewardCache } from "../src/blockchain/solana/connector";
const ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", ACC = "OpenStake1111111111111111111111111111111111", VAL = "Va1idator11111111111111111111111111111111111", TIPS = "4R3gSG8BpU4t19KYj8CfnbtRpnT8gtk4dvTHxVRwc2r7";
const L = 1_000_000_000, SLOTS = 432_000, FROM = 10, NOW = 60;

test("calcul : une seule transaction entre deux versements, sinon rien", () => {
  const r = (epoch: number, postBalance: number) => ({ epoch, effectiveSlot: (epoch + 1) * SLOTS, amount: 1000, postBalance });
  const s = (signature: string, slot: number) => ({ signature, slot, blockTime: 1 });
  const old = s("vieille", 5 * SLOTS), a = 6 * SLOTS;
  assert.deepEqual([...tipsFromBalances([r(5, L), r(6, L + 1000 + 77)], [old, s("x", a + 9)])], [["x", 77n]]);
  assert.equal(tipsFromBalances([r(5, L), r(6, L + 1077)], [s("x", a + 9)]).size, 0, "liste qui ne remonte pas assez loin");
  assert.equal(tipsFromBalances([r(5, L), r(6, L + 1077)], [old, s("x", a + 9), s("y", a + 10)]).size, 0, "deux transactions");
  assert.equal(tipsFromBalances([r(5, L), r(7, L + 1077)], [old, s("x", a + 9)]).size, 0, "époque manquante");
  assert.equal(tipsFromBalances([r(5, L), r(6, L + 1000 + L / 100)], [old, s("x", a + 9)]).size, 0, "trop gros pour une prime");
  assert.equal(tipsFromBalances([r(5, L), r(6, L + 1077)], [old, s("x", a)]).size, 0, "dans le bloc du versement");
});

async function run(batch: boolean, gone = false, jito = true) {
  clearSolanaRewardCache();
  const calls: Record<string, number> = {}, bump = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
  // solde du compte après le versement de l'époque e : 5 SOL + récompenses (1000) + primes (e)
  const post = (e: number) => { let b = 5 * L; for (let k = FROM; k <= e; k++) b += 1000 + (k > FROM ? 20_000 + k : 0); return b; };
  const reward = (e: number) => (e >= FROM && e < NOW ? { epoch: e, effectiveSlot: (e + 1) * SLOTS, amount: 1000, postBalance: post(e) } : null);
  const sigs = Array.from({ length: NOW - FROM - 1 }, (_, k) => FROM + 1 + k).map((e) => ({ signature: "tip" + e, slot: e * SLOTS + 500, err: null, blockTime: 1_700_000_000 + e })).reverse();
  const fetchFn = async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://lite-api")) return Response.json([]);
    const b = JSON.parse(String(init!.body)), ok = (result: unknown) => Response.json({ id: 1, result });
    if (Array.isArray(b)) { bump("lots"); return batch ? Response.json(b.map((x: any) => ({ id: x.id, result: [reward(x.params[1].epoch)] }))) : new Response("", { status: 400 }); }
    bump(b.method);
    if (b.method === "getBalance") return ok({ value: L });
    if (b.method === "getTokenAccountsByOwner") return ok({ value: [] });
    if (b.method === "getProgramAccounts") return ok(gone ? [] : [{ pubkey: ACC, account: { lamports: 5 * L, data: { parsed: { info: { stake: { delegation: { stake: String(5 * L), voter: VAL, activationEpoch: String(FROM), deactivationEpoch: "18446744073709551615" } } } } } } }]);
    if (b.method === "getEpochInfo") return ok({ epoch: NOW, slotIndex: 0, slotsInEpoch: SLOTS });
    if (b.method === "getBlockTime") return ok(1_700_000_000);
    if (b.method === "getSignaturesForAddress") return ok(b.params[0] === ACC ? sigs : gone && b.params[0] === ME ? [{ signature: "stake", slot: FROM * SLOTS + 100, err: null, blockTime: 1_700_000_000 }] : []);
    if (b.method === "getInflationReward") return ok([reward(b.params[1].epoch)]);
    if (b.method === "getTransaction" && b.params[0] === "stake") return ok({ blockTime: 1_700_000_000, slot: FROM * SLOTS + 100, meta: { err: null, fee: 5000, preBalances: [6 * L, 0], postBalances: [L - 5000, 5 * L] }, transaction: { message: { accountKeys: [ME, ACC], instructions: [{ programId: "Stake11111111111111111111111111111111111111", parsed: { type: "initialize", info: { stakeAccount: ACC, authorized: { staker: ME, withdrawer: ME } } } }] } } });
    if (b.method === "getTransaction") { const e = Number(b.params[0].slice(3)); return ok({ blockTime: 1_700_000_000 + e, slot: e * SLOTS + 500, meta: { err: null, fee: 5000, preBalances: [L, 5 * L], postBalances: [L - 25_000 - e, 5 * L + 20_000 + e] }, transaction: { message: { accountKeys: ["Autre", ACC], instructions: [{ programId: jito ? TIPS : "Autre1111" }] } } }); }
    return ok(null);
  };
  const rpcs = ["https://a.solana.com", "https://b.solana.com"];
  const c = new SolanaConnector(fetchFn as never, rpcs); (c as unknown as { turn: () => Promise<void> }).turn = async () => {};
  const r = await c.sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR" } as never);
  return { calls, r, list: r.transactions.map((t) => `${t.externalId}|${t.type}|${t.quantity}|${t.timestamp}`).sort() };
}
test("mêmes résultats qu'en lisant tout, avec bien moins de demandes", async () => {
  const slow = await run(false), fast = await run(true);
  assert.equal(slow.r.historyError, undefined); assert.equal(fast.r.historyError, undefined);
  assert.equal(slow.calls.getTransaction, NOW - FROM - 1);
  assert.deepEqual(fast.list, slow.list); assert.equal(fast.r.cursor, slow.r.cursor);
  assert.ok((fast.calls.getTransaction ?? 0) <= 3, JSON.stringify(fast.calls)); assert.equal(fast.calls.getInflationReward ?? 0, 0);
  assert.ok(fast.calls.lots! <= 8, JSON.stringify(fast.calls));
});
test("ancien staking clôturé : ses primes sont calculées aussi", async () => {
  const slow = await run(false, true), fast = await run(true, true);
  assert.deepEqual(fast.list, slow.list); assert.ok(fast.list.filter((x) => /:mev/.test(x)).length === NOW - FROM - 1);
  assert.ok((fast.calls.getTransaction ?? 0) <= 4, JSON.stringify(fast.calls)); assert.ok(slow.calls.getTransaction! > 40);
});
test("prime d'un autre programme que Jito : même classement, lue ou calculée", async () => {
  const slow = await run(false, false, false), fast = await run(true, false, false);
  assert.deepEqual(fast.list, slow.list); assert.ok(!slow.list.some((x) => /TRANSFER_IN/.test(x)));
});
