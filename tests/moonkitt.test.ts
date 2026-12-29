/** Tokens de staking liquide Moonkitt (usine MKUltra) : formes d'opérations relevées sur la blockchain, montants et adresses INVENTÉS. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { parseCosmosTx, type TxResponse } from "../src/blockchain/cosmos/tx-parser";
import { LEGIT_FACTORY } from "../src/blockchain/cosmos/connector";
import { CosmwasmVaultClient, pickRate } from "../src/blockchain/cosmos/vaults";
import { factoryAssetId, lstOfAsset, lstOfDenom, MOONKITT_FACTORIES, resetMoonkitt } from "../src/blockchain/cosmos/lst";
import { simplifyTokenName } from "../src/services/tokens";
import { resetServerLimits } from "../src/blockchain/cosmos/connector";
const addr = (n: number, len = 20) => bech32Encode("cosmos", Uint8Array.from({ length: len }, (_, i) => (i * 7 + n) % 256));
const ME = addr(1), F = MOONKITT_FACTORIES[0]!, GG = `factory/${F}/ggatom`, HS = `factory/${F}/hsatom`, TOKEN = addr(2, 32), ECON = addr(3, 32), ROUTER = addr(4, 32), POOL = addr(5), VAL = "cosmosvaloper1" + addr(6).slice(7), S1 = `${VAL}/101`, S2 = `${VAL}/102`;
const GGID = factoryAssetId(GG), HSID = factoryAssetId(HS);
type Ev = [string, Record<string, string>];
const move = (from: string, to: string, amount: string): Ev[] => [["coin_spent", { spender: from, amount }], ["coin_received", { receiver: to, amount }], ["transfer", { sender: from, recipient: to, amount }]];
const wasm = (c: string, action: string): Ev => ["wasm", { _contract_address: c, action }];
let seq = 0;
const tx = (contract: string, msg: Record<string, unknown>, events: Ev[], o: { sender?: string; hash?: string; msgs?: Record<string, unknown>[] } = {}): TxResponse => {
  const sender = o.sender ?? ME;
  return { height: String(33_999_000 + ++seq), txhash: o.hash ?? `H${seq}`, code: 0, timestamp: `2026-12-2${seq % 8}T10:00:00Z`,
    tx: { body: { messages: (o.msgs ?? [{ "@type": "/cosmwasm.wasm.v1.MsgExecuteContract", sender, contract, msg, funds: [] }]) as never }, auth_info: { fee: { amount: [{ denom: "uatom", amount: "5000" }] } } },
    events: [...move(sender, POOL, "5000uatom"), ["tx", { fee: "5000uatom", fee_payer: sender }] as Ev, ...events].map(([type, a]) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) })) };
};
const read = (t: TxResponse, bond = true) => parseCosmosTx(t, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", ownedAccounts: new Map([[ME, "w"]]), bondContracts: bond ? new Set([ECON]) : undefined,
  resolveDenom: (d) => d === "uatom" || d.startsWith("cosmosvaloper") ? { assetId: "atom", exponent: 6 } : d.startsWith("factory/") ? { assetId: factoryAssetId(d), exponent: 6 } : null })
  .transactions.map((x) => [x.type, x.asset, x.quantity, x.counterAsset ?? null, x.counterQuantity ?? null, x.feeAmount ?? null]);
const SHAPES = {
  native: () => tx(TOKEN, { mint_from_native: {} }, [...move(ME, TOKEN, "10000000uatom"), wasm(TOKEN, "mint_from_native"), ...move(TOKEN, ME, `9900000${GG}`)]),
  lsm: (hash?: string) => tx(TOKEN, { mint_from_lsm: {} }, [...move(ME, TOKEN, `10000000${S1}`), wasm(TOKEN, "mint_from_lsm"), ...move(POOL, ME, "16uatom"), ["withdraw_tokenize_share_reward", { withdraw_address: ME, amount: "16uatom" }], ...move(TOKEN, ME, `9900000${GG}`)], { hash }),
  bond: () => tx(ECON, { add_bond: {} }, [...move(ME, ECON, `4000000${GG}`), wasm(ECON, "add_bond")]),
};
beforeEach(() => { resetMoonkitt(); resetServerLimits(); });

test("dépôt en ATOM, puis en parts de staking : un seul échange ATOM → ggATOM, petit reward à part", () => {
  assert.deepEqual(read(SHAPES.native()), [["SWAP", "atom", "10", GGID, "9.9", "0.005"]]);
  assert.deepEqual(read(SHAPES.lsm()), [["STAKING_REWARD", "atom", "0.000016", null, null, null], ["SWAP", "atom", "10", GGID, "9.9", "0.005"]]);
});
test("parts créées dans la même transaction depuis ton staking : même échange, pas une réception gratuite", () => {
  assert.deepEqual(read(tx(TOKEN, { mint_from_lsm: {} }, [["tokenize_shares", { delegator: ME, share_owner: ME, amount: "10000000uatom", tokenized_shares: `10000000${S1}` }], ...move(POOL, ME, `10000000${S1}`), ...move(ME, TOKEN, `10000000${S1}`), ...move(TOKEN, ME, `9900000${GG}`)])), [["SWAP", "atom", "10", GGID, "9.9", "0.005"]]);
});
test("sortie vers deux validateurs, avec ou sans retour immédiat au staking : un seul échange ggATOM → ATOM", () => {
  const out = [...move(ME, TOKEN, `9900000${GG}`), wasm(TOKEN, "burn"), ["tokenize_shares", { delegator: TOKEN, share_owner: ME, tokenized_shares: `6000000${S1}` }] as Ev, ...move(TOKEN, ME, `6000000${S1}`), ...move(TOKEN, ME, `4050000${S2}`)];
  assert.deepEqual(read(tx(TOKEN, { burn: {} }, out)), [["SWAP", GGID, "9.9", "atom", "10.05", "0.005"]]);
  assert.deepEqual(read(tx(TOKEN, { burn: {} }, [...out, ...move(ME, POOL, `6000000${S1}`), ["redeem_shares", { delegator: ME, amount: `6000000${S1}` }], ...move(ME, POOL, `4050000${S2}`), ["redeem_shares", { delegator: ME, amount: `4050000${S2}` }]])), [["SWAP", GGID, "9.9", "atom", "10.05", "0.005"]]);
});
test("conversion d'un LST en un autre par le routeur", () => {
  assert.deepEqual(read(tx(ROUTER, { route: { steps: [] } }, [...move(ME, ROUTER, `5000000${GG}`), wasm(ROUTER, "route"), ...move(ROUTER, ME, `4980000${HS}`)])), [["SWAP", GGID, "5", HSID, "4.98", "0.005"]]);
});
test("créateur : création = frais, engagement = toujours à lui, prime et part du créateur = rewards, abonnement = frais", () => {
  assert.deepEqual(read(tx(F, { create_lsd: { symbol: "ggATOM" } }, [...move(ME, F, "25000000uatom"), wasm(F, "create_lsd"), ...move(F, ECON, "5000000uatom")])), [["FEE", "atom", "25", null, null, null], ["FEE", "atom", "0.005", null, null, null]]);
  assert.deepEqual(read(tx(F, { create_lsd: { symbol: "ggATOM", bond: "8000000" } }, [...move(ME, F, "33000000uatom"), ["wasm", { _contract_address: F, action: "create_lsd", denom: GG }], ["wasm", { _contract_address: ECON, action: "initial_commit", bond_units: "8000000" }]])), [["SWAP", "atom", "8", GGID, "8", "0.005"], ["FEE", "atom", "25", null, null, null]], "engagement versé à la création");
  assert.deepEqual(read(SHAPES.bond()), [["DELEGATE", GGID, "4", null, null, "0.005"]]);
  assert.deepEqual(read(SHAPES.bond(), false), [["DELEGATE", GGID, "4", null, null, "0.005"]], "même sans la liste des contrats");
  assert.deepEqual(read(tx(ECON, { claim: {} }, [wasm(ECON, "claim"), ...move(ECON, ME, `4000000${GG}`)])), [["UNDELEGATE", GGID, "4", null, null, "0.005"]]);
  assert.deepEqual(read(tx(ECON, { top_up: {} }, [...move(ME, ECON, "3000000uatom")])).map((x) => x.slice(0, 3)), [["FEE", "atom", "3"], ["FEE", "atom", "0.005"]]);
  assert.deepEqual(read(tx(TOKEN, { compound: {} }, [wasm(TOKEN, "compound"), ...move(TOKEN, ME, "88uatom"), wasm(ECON, "on_compound"), ...move(ECON, ME, "9000uatom")])).map((x) => x.slice(0, 3)), [["STAKING_REWARD", "atom", "0.009088"], ["FEE", "atom", "0.005"]]);
  assert.deepEqual(read(tx(TOKEN, { compound: {} }, [wasm(TOKEN, "compound"), ...move(POOL, ME, `264${GG}`), ["tf_mint", { mint_to_address: ME, amount: `264${GG}` }]], { sender: addr(9) })).map((x) => x.slice(0, 3)), [["STAKING_REWARD", GGID, "0.000264"]]);
});
test("envoi d'un ggATOM à quelqu'un, arrivée d'un autre compte : inchangé, jamais un échange inventé", () => {
  const send = (from: string, to: string) => tx("", {}, move(from, to, `1000000${GG}`), { sender: from, msgs: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: from, to_address: to }] });
  assert.deepEqual(read(send(ME, addr(8)))[0]!.slice(0, 3), ["TRANSFER_OUT", GGID, "1"]);
  assert.deepEqual(read(send(addr(8), ME))[0]!.slice(0, 3), ["TRANSFER_IN", GGID, "1"]);
});
test("noms exacts ; tout token de l'usine est reconnu, une imitation ne l'est pas", () => {
  assert.deepEqual(simplifyTokenName({ id: GGID, symbol: "GGATOM", name: "GGATOM" }), { symbol: "ggATOM", name: "Governed by Guinch ATOM" });
  assert.equal(simplifyTokenName({ id: factoryAssetId(`factory/${F}/nouvatom`), symbol: "NouvATOM", name: "Nouvel exemple" }).name, "Nouvel exemple");
  assert.equal(simplifyTokenName({ id: factoryAssetId(`factory/${F}/nouvatom`), symbol: "NOUVATOM", name: "NOUVATOM" }).symbol, "nouvATOM");
  assert.ok(LEGIT_FACTORY.test(`factory/${F}/nouvatom`)); assert.equal(lstOfDenom(`factory/${addr(7, 32)}/ggatom`), null); assert.equal(lstOfAsset(`tf:ggatom:${addr(7, 32).slice(-6)}`), null);
  assert.equal(pickRate({ atom_per_vatom: "1.0067" }), 1_006_700_000_000_000_000n);
});

/** Hub simulé : usine, contrat du token, contrat d'engagement, un wallet. */
const hub = (o: { bond?: string; txs?: TxResponse[]; free?: string; econDown?: boolean } = {}) => async (url: string) => {
  const u = new URL(url), j = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s }), p = u.pathname;
  const q = /\/contract\/([^/]+)\/smart\/(.+)$/.exec(p);
  if (q) {
    const m = JSON.parse(Buffer.from(decodeURIComponent(q[2]!), "base64").toString()), k = Object.keys(m)[0]!, rec = { address: TOKEN, subdenom: "ggatom", denom: GG, econ: ECON };
    if (q[1] === F && k === "lsd") return m.lsd.subdenom === "ggatom" ? j({ data: rec }) : j({ message: "not found" }, 500);
    if (q[1] === F && k === "list_lsds") return j({ data: m.list_lsds.start_after ? [] : [rec] });
    if (q[1] === TOKEN && k === "rate") return j({ data: { exchange_rate: "1.0125", supply: "900000000", holders_value: "911250000" } });
    if (q[1] === ECON && k === "bond" && !o.econDown) return j({ data: { units: m.bond.address === ME ? o.bond ?? "0" : "0", committed: "0", unlocking: null } });
    return j({ message: "unknown variant" }, 500);
  }
  if (p.endsWith("/blocks/latest")) return j({ block: { header: { height: "34000000" } } });
  if (p.includes("/bank/v1beta1/balances/")) return j({ balances: [{ denom: "uatom", amount: "1000000" }, { denom: GG, amount: o.free ?? "5900000" }] });
  if (p.includes("denoms_metadata")) return j({ metadata: { symbol: "ggATOM", name: "Governed by Guinch ATOM", display: "ggatom", denom_units: [{ denom: GG, exponent: 0 }, { denom: "ggatom", exponent: 6 }] } });
  if (p.startsWith("/cosmos/tx/v1beta1/txs/")) { const t = (o.txs ?? []).find((x) => p.endsWith(x.txhash)); return t ? j({ tx: t.tx, tx_response: t }) : j({}, 404); }
  if (p === "/cosmos/tx/v1beta1/txs") { const s = u.searchParams.get("query") ?? "", lo = Number(/height>=(\d+)/.exec(s)?.[1] ?? 0), hi = Number(/height<=(\d+)/.exec(s)?.[1] ?? 1e12); return j({ tx_responses: s.startsWith("message.sender") ? (o.txs ?? []).filter((t) => +t.height >= lo && +t.height <= hi) : [] }); }
  return j(p.includes("delegations") ? { delegation_responses: [], unbonding_responses: [] } : {}, p.includes("/cosmos/") ? 200 : 404);
};
const make = async (o: Parameters<typeof hub>[0]) => { const repos = createMemoryRepositories(), app = new PortfolioApp({ repos, fetchFn: hub(o) as never, priceProviders: () => [{ id: "t", async current(ids: string[]) { return new Map(ids.filter((i) => i === "cosmos").map((i) => [i, { price: (globalThis as never as { __d: unknown }).__d as never, change24h: null, marketCap: null }])); }, async range() { return []; } }] } as never) as PortfolioApp; return { repos, app }; };

test("taux lu sur le contrat du token, trouvé par l'usine", async () => {
  const q = await new CosmwasmVaultClient(hub() as never, ["https://x"]).quote(F, GG, 1_000_000n);
  assert.deepEqual([q!.contract, q!.assetsBase, q!.depositDenom], [TOKEN, 1_012_500n, "uatom"]);
  assert.equal(await new CosmwasmVaultClient(hub() as never, ["https://x"]).quote(F, `factory/${F}/absent`, 1_000_000n), null);
});
test("synchro : ggATOM libres + engagement comptés, aucune sortie inventée, valeur et staking liquide affichés", async () => {
  const { Dec } = await import("../src/core/index"); (globalThis as never as { __d: unknown }).__d = Dec.from("4");
  const { app, repos } = await make({ bond: "4000000", txs: [SHAPES.lsm(), SHAPES.bond()] });
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME });
  const r = await app.syncWallet(w.id); assert.equal(r.historyError, undefined);
  const b = (await repos.balances.all()).find((x) => x.asset_id === GGID)!; assert.equal(b.liquid, "9.9");
  await app.updateVaultPrices(true); const d = await app.dashboard(), p = d.report.positions.find((x) => x.asset === GGID)!;
  assert.equal(p.quantity.toString(), "9.9"); assert.equal(d.symbols.get(GGID), "ggATOM");
  const l = (await app.lstPerformance(GGID))!; assert.deepEqual([l.issuer, l.locked.toString(), l.rate.toString(), l.contract], ["Moonkitt", "4", "1.0125", TOKEN]);
  assert.ok((await app.stakingStatus()).find((x) => x.asset === GGID)!.staked.eq("9.9"));
  assert.match((await app.tokenInfo())[GGID]!.logo!, /^data:image\/svg/);
});
test("engagement illisible : la synchro le dit et garde l'ancien solde", async () => {
  const o: Parameters<typeof hub>[0] = { bond: "4000000", txs: [SHAPES.lsm(), SHAPES.bond()] }, { app, repos } = await make(o);
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME }); await app.syncWallet(w.id);
  o!.econDown = true; await assert.rejects(app.syncWallet(w.id), /Engagement Moonkitt illisible/);
  assert.equal((await repos.balances.all()).find((x) => x.asset_id === GGID)!.liquid, "9.9");
});
test("opérations lues par la V1.43 : relues une fois par leur hash, tes corrections restent", async () => {
  const a = SHAPES.lsm("AAA"), b = SHAPES.lsm("BBB"), { app, repos } = await make({ free: "19800000", txs: [a, b] });
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME });
  await (app as never as { refreshDenomRules(): Promise<void> }).refreshDenomRules(); await app.setSetting(`resync_needed:${w.id}`, "");
  const old = (h: string, i: number, type: string, asset: string, quantity: string) => ({ id: `cosmoshub:${h}:${i}`, externalId: `${h}:${w.id}:${i}`, walletId: w.id, timestamp: "2026-12-21T10:00:00.000Z", type, asset, quantity, currency: "EUR", txHash: h, source: "sync:cosmoshub", status: "OK" });
  await repos.transactions.insertMany(["AAA", "BBB"].flatMap((h) => [old(h, 0, "TRANSFER_OUT", "atom", "10"), old(h, 1, "TRANSFER_IN", "atom", "0.000016"), old(h, 2, "TRANSFER_IN", GGID, "9.9")]) as never);
  await app.updateTransaction({ ...(await repos.transactions.all()).find((t) => t.id === "cosmoshub:BBB:2")!, notes: "ma note" });
  await repos.wallets.markSynced(w.id, "33999999"); await app.syncWallet(w.id);
  const kinds = async (h: string) => (await repos.transactions.all()).filter((t) => t.txHash === h).map((t) => t.type).sort();
  assert.deepEqual(await kinds("AAA"), ["STAKING_REWARD", "SWAP"]); assert.deepEqual(await kinds("BBB"), ["TRANSFER_IN", "TRANSFER_IN", "TRANSFER_OUT"]);
  assert.equal((await app.settings())[`lst_reread_v1:${w.id}`], "1");
});
