/** Solana : staking retrouvé sans la liste que les serveurs refusent, repère inconnu du serveur, tokens gardés. Adresses et montants INVENTÉS. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaConnector, readCursor, stakeKeysOf } from "../src/blockchain/solana/connector";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";

const ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", OTHER = "7dGTkagoFCpSvzehA8uZq5PzbwNLTFbwoyxhMWSV17zj", STK = "Stake11111111111111111111111111111111111111";
const S1 = "StakeUn1111111111111111111111111111111111111", S2 = "StakeDeux11111111111111111111111111111111111", ATA = "Ata11111111111111111111111111111111111111111";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", L = 1_000_000_000;
const tx = (slot: number, keys: string[], pre: number[], post: number[], instructions: unknown[] = []) => ({ slot, blockTime: 1735689600 + slot * 1000, meta: { fee: 5000, preBalances: pre, postBalances: post }, transaction: { message: { accountKeys: keys.map((pubkey) => ({ pubkey })), instructions } } });
const init = (stakeAccount: string, who = ME) => [{ program: "stake", programId: STK, parsed: { type: "initialize", info: { stakeAccount, authorized: { staker: who, withdrawer: who } } } }];
const world = () => {
  const DETAIL: Record<string, ReturnType<typeof tx>> = {
    a1: tx(1, [OTHER, ME], [20 * L, 0], [10 * L, 10 * L]),
    a2: tx(2, [ME, S1], [10 * L, 0], [7 * L - 5000, 3 * L], init(S1)), // 3 SOL mis en staking
    a3: tx(3, [OTHER, ME], [9 * L, 7 * L], [8 * L, 8 * L]),
  };
  const acc = (sol: number, who = ME, stake: string | null = String(sol * L)) => ({ owner: STK, lamports: sol * L, data: { parsed: { info: { meta: { authorized: { staker: who, withdrawer: who } }, stake: { delegation: { stake, voter: OTHER, activationEpoch: "8", deactivationEpoch: "18446744073709551615" } } } } } });
  const st = { sigs: ["a3", "a2", "a1"], DETAIL, stakes: { [S1]: acc(3) } as Record<string, unknown>, list: false, lost: false, tokens: true, calls: [] as string[], detail: [] as string[], acc, blind: new Set<string>(), busy: 0 };
  const fetchFn = async (url: string, rq?: RequestInit) => {
    if (url.startsWith("https://lite-api")) return Response.json([{ id: USDC, symbol: "USDC", decimals: 6, isVerified: true, usdPrice: 1 }]);
    const b = JSON.parse(String(rq!.body)), ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (Array.isArray(b)) return Response.json(b.map((x) => ({ id: x.id, result: x.params[0].map(() => null) })));
    st.calls.push(b.method);
    if (b.method === "getProgramAccounts") return st.list ? ok(Object.entries(st.stakes).filter(([, a]) => a).map(([pubkey, account]) => ({ pubkey, account }))) : new Response("", { status: 403 });
    if (b.method === "getTokenAccountsByOwner") return !st.tokens ? new Response("", { status: 403 }) : ok({ value: b.params[1].programId.startsWith("Tokenkeg") ? [{ pubkey: ATA, account: { data: { parsed: { info: { mint: USDC, tokenAmount: { amount: "70000000", decimals: 6 } } } } } }] : [] });
    if (b.method === "getMultipleAccounts") return ok({ value: b.params[0].map((k: string) => st.stakes[k] ?? null) });
    if (b.method === "getBalance") return ok({ value: 8 * L });
    if (b.method === "getEpochInfo") return ok({ epoch: 10, slotIndex: 0, slotsInEpoch: 432000 });
    if (b.method === "getInflationReward") return ok(b.params[0].map(() => null));
    if (b.method === "getSignaturesForAddress") {
      const u = b.params[1].until as string | undefined;
      if (u && st.lost) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: `Transaction ${"4vExempleInvente".repeat(4)} not found` } });
      const l = b.params[0] === ME ? st.sigs : b.params[0] === S1 ? ["a2"] : [];
      return ok(l.filter((x) => !u || st.DETAIL[x]!.slot > st.DETAIL[u]!.slot).map((signature) => ({ signature, slot: st.DETAIL[signature]!.slot, err: null, blockTime: st.DETAIL[signature]!.blockTime })));
    }
    if (b.method === "getTransaction") { st.detail.push(b.params[0]); if (st.busy-- > 0) return new Response("", { status: 429, headers: { "retry-after": "0.01" } }); if (st.blind.has(b.params[0])) return ok(null); return ok(st.DETAIL[b.params[0]] ?? null); }
    return ok(null);
  };
  const sync = (cursor: string | null, more = {}) => new SolanaConnector(fetchFn as never, ["rpc-a"]).sync({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR", ...more } as never);
  return { st, fetchFn, sync };
};
const sol = (r: { balances: { assetId: string | null; staked: string; liquid: string }[] }) => { const b = r.balances.find((x) => x.assetId === "sol")!; return [b.liquid, b.staked]; };

test("première lecture, liste des stakings refusée : staking retrouvé par l'historique, exact, sans avertissement", async () => {
  const { sync } = world(), r = await sync(null);
  assert.equal(r.balancesIncomplete, false); assert.equal(r.stakeUnread, false); assert.deepEqual(sol(r), ["8", "3"]);
  assert.doesNotMatch(r.historyError ?? "", /staking/); assert.deepEqual([...readCursor(r.cursor).stakes!], [S1]);
  // la mise en staking reste un déplacement interne : frais seulement
  assert.deepEqual(r.transactions.filter((t) => t.txHash === "a2").map((t) => t.type), ["FEE"]);
});

test("wallet lu par une ancienne version : ses transactions sont fouillées UNE fois, puis plus jamais", async () => {
  const { st, sync } = world(), r = await sync("a3|A|E9");
  assert.deepEqual(sol(r), ["8", "3"]); assert.deepEqual(new Set(st.detail), new Set(["a1", "a2", "a3"]));
  assert.equal(r.transactions.filter((t) => t.type !== "STAKING_REWARD" && t.txHash !== "a2").length, 0, "rien n'est ajouté deux fois");
  st.detail.length = 0; const next = await sync(r.cursor);
  assert.deepEqual(sol(next), ["8", "3"]); assert.deepEqual(st.detail.filter((x) => x !== "a2"), []);
});

test("compte retiré ou cédé : écarté ; compte illisible : rien n'est conclu", async () => {
  const { st, sync } = world(), cur = `a3|A|E9|S${S1},${S2}`;
  st.stakes[S2] = st.acc(5, OTHER); assert.deepEqual(sol(await sync(cur)), ["8", "3"], "cédé à un autre");
  st.stakes = { [S1]: null }; assert.deepEqual(sol(await sync(cur)), ["8", "0"], "fermé");
  st.stakes = { [S1]: { owner: STK, lamports: 3 * L, data: {} } }; const r = await sync(cur);
  assert.equal(r.balancesIncomplete, true); assert.equal(r.stakeUnread, true); assert.match(r.historyError!, /staking à compléter/);
});

test("nouveau staking après la dernière synchro, liste toujours refusée : compté dès la synchro", async () => {
  const { st, sync } = world(); st.stakes[S2] = st.acc(2); st.sigs.unshift("a4");
  st.DETAIL.a4 = tx(4, [ME, S2], [10 * L, 0], [8 * L - 5000, 2 * L], init(S2));
  const r = await sync(`a3|A|E9|S${S1}`);
  assert.deepEqual(sol(r), ["8", "5"]); assert.deepEqual(new Set(readCursor(r.cursor).stakes), new Set([S1, S2]));
});

test("liste obtenue : elle fait foi et sert de base aux synchros suivantes", async () => {
  const { st, sync } = world(); st.list = true; const r = await sync("a3|A|E9");
  assert.deepEqual(sol(r), ["8", "3"]); assert.deepEqual([...readCursor(r.cursor).stakes!], [S1]);
  st.list = false; st.detail.length = 0; assert.deepEqual(sol(await sync(r.cursor)), ["8", "3"]); assert.equal(st.detail.length, 0);
});

test("autorité reçue plus tard : le compte de stake est reconnu", () => {
  assert.deepEqual(stakeKeysOf({ transaction: { message: { instructions: [{ programId: STK, parsed: { type: "authorize", info: { stakeAccount: S2, authority: OTHER, newAuthority: ME } } }] } } }, ME), [S2]);
});

test("repère inconnu du serveur (« Transaction … not found ») : la suite est lue quand même, sans attendre ni citer la signature", async () => {
  const { st, sync } = world(); st.lost = true; st.list = true; const t = Date.now(), r = await sync("a2|A|E9|S" + S1);
  assert.deepEqual(r.transactions.filter((x) => x.type !== "FEE").map((x) => x.txHash), ["a3"], "seulement la nouvelle");
  assert.equal(readCursor(r.cursor).sig, "a3"); assert.doesNotMatch(r.historyError ?? "", /Exemple|not found|indisponible/); assert.ok(Date.now() - t < 5000);
  // bloc du repère introuvable aussi : tout est relu, rien n'est perdu (mêmes identifiants : pas de doublon)
  const w = world(); w.st.lost = true; w.st.list = true; const all = await w.sync("inconnue|A|E9|S" + S1);
  assert.ok(["a1", "a3"].every((x) => all.transactions.some((y) => y.txHash === x)));
});

test("application : staking illisible → les tokens lus sont enregistrés, l'ancien solde SOL reste", async () => {
  const { st, fetchFn } = world(), repos = createMemoryRepositories(), app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn } as never) as any;
  await repos.wallets.insert({ id: "w", name: "w", network: "solana", address: ME, isOwned: true, createdAt: "2025-01-01T00:00:00.000Z", lastSync: null, syncCursor: `a3|A|E9|S${S1}` } as never);
  await repos.settings.set("solana_history_v2", "1"); await repos.settings.set("solana_hole_v1", "1"); await repos.settings.set("denom_rules", (PortfolioApp as any).DENOM_RULES);
  await repos.assets.ensure("sol");
  await repos.balances.replaceForWallet("w", [{ asset_id: "sol", liquid: "5", staked: "3", unbonding: "0", pending_rewards: "0", detail: "[]" }]);
  st.stakes = { [S1]: { owner: STK, lamports: 3 * L, data: {} } };
  await app.syncWallet("w");
  const rows = (await repos.balances.all()).filter((b) => b.wallet_id === "w").map((b) => [b.asset_id, b.liquid, b.staked]).sort();
  assert.deepEqual(rows, [["sol", "5", "3"], ["usdc", "70", "0"]]); assert.equal((await app.settings())["stake_unread:w"], "1");
  st.stakes = { [S1]: st.acc(4) }; await app.syncWallet("w");
  assert.deepEqual((await repos.balances.all()).filter((b) => b.wallet_id === "w").map((b) => [b.asset_id, b.liquid, b.staked]).sort(), [["sol", "8", "4"], ["usdc", "70", "0"]]);
  assert.equal((await app.settings())["stake_unread:w"], "");
});

test("une transaction du wallet reste illisible : le staking trouvé est montré quand même, avec l'avertissement", async () => {
  const { st, sync } = world(); st.blind.add("a1"); const r = await sync("a3|A|E9");
  assert.deepEqual(sol(r), ["8", "3"]); assert.equal(r.stakePart, true); assert.equal(r.balancesIncomplete, true);
  assert.match(r.historyError!, /staking à compléter \(1 transactions pas encore lues\)/); assert.equal(readCursor(r.cursor).stakes, undefined, "la recherche reprendra");
  st.blind.clear(); const next = await sync(r.cursor);
  assert.equal(next.balancesIncomplete, false); assert.deepEqual([...readCursor(next.cursor).stakes!], [S1]);
});
test("transaction illisible d'un petit token, qui ne cite pas le wallet : le staking est complet", async () => {
  const w = world(), { st } = w; st.DETAIL.t9 = tx(5, [OTHER, ATA], [L, 0], [L, 0]); st.blind.add("t9");
  const f = async (u: string, rq?: RequestInit) => { const b = rq?.body ? JSON.parse(String(rq.body)) : null; return b?.method === "getSignaturesForAddress" && b.params[0] === ATA ? Response.json({ result: [{ signature: "t9", slot: 5, err: null }] }) : w.fetchFn(u, rq); };
  const r = await new SolanaConnector(f as never, ["rpc-a"]).sync({ walletId: "w", address: ME, cursor: `a3|A|E9`, ownedAddresses: new Map(), currency: "EUR" } as never);
  assert.deepEqual(sol(r), ["8", "3"]); assert.equal(r.balancesIncomplete, false); assert.match(r.historyError!, /transactions à relire/);
});
test("refus répétés pour débit (429) : la recherche insiste et aboutit", async () => {
  const { st, sync } = world(); st.busy = 6; const r = await sync("a3|A|E9"); assert.deepEqual(sol(r), ["8", "3"]); assert.equal(r.balancesIncomplete, false);
});
test("application : staking trouvé en partie → jamais une baisse, une hausse est affichée", async () => {
  const { st, fetchFn } = world(), repos = createMemoryRepositories(), app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn } as never) as any; st.blind.add("a1");
  await repos.wallets.insert({ id: "w", name: "w", network: "solana", address: ME, isOwned: true, createdAt: "2025-01-01T00:00:00.000Z", lastSync: null, syncCursor: "a3|A|E9" } as never);
  await repos.settings.set("solana_history_v2", "1"); await repos.settings.set("solana_hole_v1", "1"); await repos.settings.set("denom_rules", (PortfolioApp as any).DENOM_RULES); await repos.assets.ensure("sol");
  const put = (staked: string) => repos.balances.replaceForWallet("w", [{ asset_id: "sol", liquid: "5", staked, unbonding: "0", pending_rewards: "0", detail: "[]" }]);
  const now = async () => { const b = (await repos.balances.all()).find((x) => x.asset_id === "sol")!; return [b.liquid, b.staked]; };
  await put("9"); await app.syncWallet("w"); assert.deepEqual(await now(), ["5", "9"]);
  await put("0"); await app.syncWallet("w"); assert.deepEqual(await now(), ["8", "3"]);
});
