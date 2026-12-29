/** Tokens de staking liquide Moonkitt (usine MKUltra) : formes d'opérations relevées sur la blockchain, montants et adresses INVENTÉS. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { parseCosmosTx, type TxResponse } from "../src/blockchain/cosmos/tx-parser";
import { LEGIT_FACTORY } from "../src/blockchain/cosmos/connector";
import { CosmwasmVaultClient, pickRate } from "../src/blockchain/cosmos/vaults";
import { costSplit } from "../src/core/cost";
import { pastRates } from "../src/blockchain/cosmos/lst-history";
import { moonkittLogos } from "../src/services/lst-logo";
import { bondedUnits, factoryAssetId, lstOfAsset, lstOfDenom, MOONKITT_FACTORIES, resetMoonkitt } from "../src/blockchain/cosmos/lst";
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
const read = (t: TxResponse, bond = true) => parseCosmosTx(t, { network: "cosmoshub", walletId: "w", address: ME, currency: "EUR", ownedAccounts: new Map([[ME, "w"]]), moonkitt: bond ? new Map([[GG,{denom:GG,token:TOKEN,econ:ECON}]]) : undefined,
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
  assert.equal(read(SHAPES.bond(), false)[0]?.[0], "TRANSFER_OUT", "sans registre : transfert à vérifier");
  assert.deepEqual(read(tx(ECON, { claim: {} }, [wasm(ECON, "claim"), ...move(ECON, ME, `4000000${GG}`)])), [["UNDELEGATE", GGID, "4", null, null, "0.005"]]);
  assert.deepEqual(read(tx(ECON, { fund_subscription: {} }, [...move(ME, ECON, "3000000uatom")])).map((x) => x.slice(0, 3)), [["FEE", "atom", "3"], ["FEE", "atom", "0.005"]]);
  assert.deepEqual(read(tx(TOKEN, { compound: {} }, [wasm(TOKEN, "compound"), ...move(TOKEN, ME, "88uatom"), wasm(ECON, "on_compound"), ...move(ECON, ME, "9000uatom")])).map((x) => x.slice(0, 3)), [["STAKING_REWARD", "atom", "0.009088"], ["FEE", "atom", "0.005"]]);
  assert.deepEqual(read(tx(TOKEN, { compound: {} }, [wasm(TOKEN, "compound"), ...move(POOL, ME, `264${GG}`), ["tf_mint", { mint_to_address: ME, amount: `264${GG}` }]], { sender: addr(9) })).map((x) => x.slice(0, 3)), [["STAKING_REWARD", GGID, "0.000264"]]);
});
/** Événements d'un message précis, comme sur la blockchain (msg_index, authz_msg_index). */
const at = (ev: Ev[], i: number, k?: number): Ev[] => ev.map(([t, a]) => [t, { ...a, msg_index: String(i), ...(k === undefined ? {} : { authz_msg_index: String(k) }) }]);
const EXEC = "/cosmwasm.wasm.v1.MsgExecuteContract", SEND = "/cosmos.bank.v1beta1.MsgSend";
test("plusieurs messages : dépôt et envoi séparés, dans une transaction simple ou par autorisation ; sans repère, rien n'est inventé", () => {
  const other = addr(8), dep: Ev[] = [...move(ME, TOKEN, "2025000uatom"), wasm(TOKEN, "deposit"), ...move(TOKEN, ME, `2000000${GG}`)], out = move(ME, other, "3000000uatom");
  const msgs = [{ "@type": EXEC, sender: ME, contract: TOKEN, msg: { deposit: {} } }, { "@type": SEND, from_address: ME, to_address: other }];
  const want = [["SWAP", "atom", "2.025"], ["TRANSFER_OUT", "atom", "3"]], sort = (r: ReturnType<typeof read>) => r.filter((x) => x[0] !== "FEE").map((x) => x.slice(0, 3)).sort();
  assert.deepEqual(sort(read(tx("", {}, [...at(dep, 0), ...at(out, 1)], { msgs }))), want);
  assert.deepEqual(sort(read(tx("", {}, [...at(dep, 0, 0), ...at(out, 0, 1)], { msgs: [{ "@type": "/cosmos.authz.v1beta1.MsgExec", grantee: ME, msgs }] }))), want);
  assert.ok(!read(tx("", {}, [...dep, ...out], { msgs })).some((x) => x[0] === "SWAP"));
  // l'envoi porte sur le LST lui-même : le dépôt garde sa quantité
  const gift = read(tx("", {}, [...at(dep, 0), ...at(move(ME, other, `500000${GG}`), 1)], { msgs })).filter((x) => x[0] !== "FEE").map((x) => x.slice(0, 3)).sort();
  assert.deepEqual(gift, [["SWAP", "atom", "2.025"], ["TRANSFER_OUT", GGID, "0.5"]]);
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
const hub = (o: { bond?: string; txs?: TxResponse[]; free?: string; econDown?: boolean; next?: { denom: string; token: string }; site?: Record<string, unknown>; asked?: string[] } = {}) => async (url: string) => {
  if (url.includes("moonkitt.com")) { o.asked?.push(url); return url.startsWith("https://app.") ? new Response(JSON.stringify({ badges: {}, profiles: {} })) : new Response(JSON.stringify({ profiles: o.site ?? {} })); }
  const u = new URL(url), j = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s }), p = u.pathname;
  const q = /\/contract\/([^/]+)\/smart\/(.+)$/.exec(p);
  if (q) {
    const m = JSON.parse(Buffer.from(decodeURIComponent(q[2]!), "base64").toString()), k = Object.keys(m)[0]!, rec = { address: TOKEN, subdenom: "ggatom", denom: GG, econ: ECON };
    const next = o.next && { address: o.next.token, subdenom: o.next.denom.split("/")[2], denom: o.next.denom, econ: null };
    if (next && q[1] === F && k === "lsd" && m.lsd.subdenom === next.subdenom) return j({ data: next });
    if (next && q[1] === F && k === "list_lsds") return j({ data: m.list_lsds.start_after ? [] : [rec, next] });
    if (next && q[1] === o.next!.token && k === "rate") return j({ data: { exchange_rate: "1.05", supply: "1", holders_value: "1" } });
    if (q[1] === F && k === "lsd") return m.lsd.subdenom === "ggatom" ? j({ data: rec }) : j({ message: "not found" }, 500);
    if (q[1] === F && k === "list_lsds") return j({ data: m.list_lsds.start_after ? [] : [rec] });
    if (q[1] === TOKEN && k === "rate") return j({ data: { exchange_rate: "1.0125", supply: "900000000", holders_value: "911250000" } });
    if (q[1] === ECON && k === "bond" && !o.econDown) return j({ data: { units: m.bond.address === ME ? o.bond ?? "0" : "0", committed: "0", unlocking: null } });
    return j({ message: "unknown variant" }, 500);
  }
  if (p.endsWith("/blocks/latest")) return j({ block: { header: { height: "34000000" } } });
  if (p.includes("/bank/v1beta1/balances/")) return j({ balances: [{ denom: "uatom", amount: "1000000" }, { denom: GG, amount: o.free ?? "5900000" }, ...(o.next ? [{ denom: o.next.denom, amount: "2000000" }] : [])] });
  if (o.next && p.includes("denoms_metadata") && decodeURIComponent(url).includes(o.next.denom)) return j({ metadata: { symbol: "futurATOM", name: "Futur Exemple", display: "futuratom", denom_units: [{ denom: o.next.denom, exponent: 0 }, { denom: "futuratom", exponent: 6 }] } });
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
test("futur token Moonkitt, inconnu d'Orbit : nom, échange, taux, valeur et logo trouvés seuls ; logo suivi s'il change", async () => {
  const denom = `factory/${F}/futuratom`, token = addr(77, 32), id = factoryAssetId(denom), asked: string[] = [];
  const o: NonNullable<Parameters<typeof hub>[0]> = { next: { denom, token }, asked, free: "0", site: { [token]: { logo_url: "/api/logos/cosmoshub-4/x?v=1" }, [TOKEN]: { logo_url: "https://ailleurs.example/x.png" } },
    txs: [tx(token, { deposit: {} }, [...move(ME, token, "2100000uatom"), wasm(token, "deposit"), ...move(token, ME, `2000000${denom}`)])] };
  const { app, repos } = await make(o), w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME });
  const r = await app.syncWallet(w.id); assert.equal(r.historyError, undefined);
  assert.ok((await repos.transactions.all()).some((t) => t.type === "SWAP" && t.counterAsset === id && t.counterQuantity === "2"));
  await app.updateVaultPrices(true); await app.refreshLogos(true);
  const l = (await app.lstPerformance(id))!, info = async () => (await app.tokenInfo())[id]!;
  assert.deepEqual([l.issuer, l.rate.toString()], ["Moonkitt", "1.05"]); assert.deepEqual([(await info()).symbol, (await info()).name], ["futurATOM", "Futur Exemple"]);
  assert.equal((await info()).logo, "https://prelaunch.moonkitt.com/api/logos/cosmoshub-4/x?v=1");
  // pas redemandé le même jour ; le lendemain, le nouveau logo remplace l'ancien
  const n = asked.length; o.site![token] = { logo_url: "/api/logos/cosmoshub-4/x?v=2" }; await app.refreshLogos(true); assert.equal(asked.length, n);
  await app.setSetting("moonkitt_logos_at", "1"); await app.refreshLogos(true); assert.match((await info()).logo!, /v=2$/);
});
/** Blockchain simulée avec un passé : un bloc toutes les 5,6 s, taux selon l'âge, contrat né il y a `born` jours. */
const past = (base: ReturnType<typeof hub>, born: number, o: { asked?: string[]; down?: boolean } = {}) => { const top = 34_000_010, t0 = Date.now(), ms = 5600; return async (url: string, init?: RequestInit) => {
  const h = Number((init?.headers as Record<string, string> | undefined)?.["x-cosmos-block-height"] ?? 0), b = /blocks\/(latest|\d+)$/.exec(url)?.[1], j = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
  if (b) { const n = b === "latest" ? top : Number(b); return j({ block: { header: { height: String(n), time: new Date(t0 - (top - n) * ms).toISOString() } } }); }
  if (!h) return base(url);
  o.asked?.push(url); const days = (top - h) * ms / 86_400_000;
  if (o.down) return j({ message: "failed to load state at height" }, 500);
  return days > born ? j({ code: 2, message: "codespace wasm code 22: no such contract: address x" }, 500) : j({ data: { exchange_rate: (1.0125 * (1 - days * 0.0003)).toFixed(18) } });
}; };
test("token créé il y a 3 jours : anciens taux lus sur la blockchain, rendement et valeur future affichés tout de suite", async () => {
  const asked: string[] = [], base = hub({ txs: [SHAPES.lsm()], bond: "4000000" }), { app } = await make({}); (app as any).deps.fetchFn = past(base, 3.0, { asked });
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME }); await app.syncWallet(w.id); await app.updateVaultPrices(true);
  await (app as any).backfillLstRates();
  const pts = JSON.parse((await app.settings())[`lst_rates:${GGID}`]!) as [string, string][]; assert.ok(pts.length >= 3); assert.deepEqual(pts, [...pts].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const g = (await app.projectionInputs(GGID)).growth!; assert.equal(g.days, 2); assert.ok(g.apr! > 0.1 && g.apr! < 0.13, String(g.apr));
  const n = asked.length; await (app as any).backfillLstRates(); assert.equal(asked.length, n); assert.ok(n <= 8, String(n)); // une seule fois
});
test("anciens taux : arrêt à la création, serveurs muets = nouvel essai, déjà relevé = rien demandé", async () => {
  const f = (born: number, o = {}) => past(hub(), born, o) as never;
  const month = await pastRates(f(400), TOKEN, "rate", Date.now()); assert.equal(month.done, true); assert.equal(month.points.length, 9);
  assert.deepEqual(await pastRates(f(0.5), TOKEN, "rate", Date.now()), { points: [], done: true });
  assert.deepEqual(await pastRates(f(400, { down: true }), TOKEN, "rate", Date.now()), { points: [], done: false });
  const asked: string[] = []; await pastRates(f(400, { asked }), TOKEN, "rate", Date.now() - 40 * 86_400_000); assert.equal(asked.length, 0);
});
test("logos : seulement des images de Moonkitt, un site en panne n'efface rien, aucun appel sans token Moonkitt", async () => {
  const site = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });
  assert.equal((await moonkittLogos(site({ profiles: { a: { logo_url: "https://moonkitt.com.example/x.png" }, b: { logo_url: "http://app.moonkitt.com/x.png" }, c: { logo_url: null }, d: 3 } }), ["a", "b", "c", "d"]))!.size, 0);
  assert.equal(await moonkittLogos(site({}, 500), ["a"]), null); assert.equal(await moonkittLogos(site([]), ["a"]), null); assert.equal(await moonkittLogos(async () => { throw new Error("panne"); }, ["a"]), null);
  const asked: string[] = [], { app } = await make({ asked }); await app.addWallet({ name: "M", network: "manual", address: "" }); await app.refreshLogos(true); assert.deepEqual(asked, []);
});
test("engagement illisible : dernier montant gardé et dit s'il n'a pas bougé ; sinon la synchro échoue sans toucher au solde", async () => {
  const o: Parameters<typeof hub>[0] = { bond: "4000000", txs: [SHAPES.lsm(), SHAPES.bond()] }, { app, repos } = await make(o);
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME }); await app.syncWallet(w.id);
  const held = async () => (await repos.balances.all()).find((x) => x.asset_id === GGID)!.liquid;
  await repos.wallets.markSynced(w.id, "33990000"); o!.econDown = true; await assert.rejects(app.syncWallet(w.id), /Engagement Moonkitt illisible/); assert.equal(await held(), "9.9");
  o!.txs = []; const r = await app.syncWallet(w.id); assert.match(r.partialError ?? "", /dernier montant connu/); assert.equal(await held(), "9.9");
});
test("wallet entièrement engagé (rien de libre, aucune opération récente) : ses tokens restent comptés", async () => {
  const o: Parameters<typeof hub>[0] = { bond: "4000000", txs: [SHAPES.lsm(), SHAPES.bond()] }, { app, repos } = await make(o);
  const w = await app.addWallet({ name: "Ex", network: "cosmoshub", address: ME }); await app.syncWallet(w.id);
  o!.txs = []; o!.free = "0"; o!.bond = "9900000"; await app.syncWallet(w.id);
  assert.equal((await repos.balances.all()).find((x) => x.asset_id === GGID)!.liquid, "9.9");
});
test("déblocage en cours : compté selon la preuve donnée par le stock du contrat, jamais deviné", async () => {
  const at = (stock: bigint, total: bigint) => async () => ({ stock, total }), d = { units: "6", unlocking: [{ units: "4" }] };
  assert.equal(await bondedUnits(d, at(104n, 100n)), 10n); // à part du total engagé
  assert.equal(await bondedUnits(d, at(100n, 100n)), 6n); // encore dedans
  assert.equal(await bondedUnits(d, at(102n, 100n)), null); assert.equal(await bondedUnits(d, async () => null), null);
  for (const x of [null, {}, { units: 6 }, { units: "6", unlocking: [{}] }, { units: "-1" }]) assert.equal(await bondedUnits(x, at(1n, 1n)), null);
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

// AUDIT — données fictives, ne constitue pas un changement du dépôt distant.
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { Dec } from "../src/core/decimal/decimal";
import { computePortfolio } from "../src/core/portfolio-engine/valuation";
import type { Transaction } from "../src/domain/types";
import { tx as op, day } from "./helpers";

test("audit 1 : réponse bond de structure inattendue ne doit pas signifier zéro", async () => {
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, hub() as never);
  (c as any).smart = async (_c: string, m: any) => m.list_lsds ? {ok:true,data:m.list_lsds.start_after?[]:[{address:TOKEN,subdenom:"ggatom",denom:GG,econ:ECON}]} : {ok:true,data:{other:"4000000"}};
  await assert.rejects((c as any).moonkittBonds(ME,[GG]));
});
test("audit 2 : engagement auprès d'un contrat non reconnu n'est pas une délégation", () => {
  const r = read(tx(ROUTER,{add_bond:{}},[...move(ME,ROUTER,`4000000${GG}`),wasm(ROUTER,"add_bond")]));
  assert.equal(r.some(x=>x[0]==="DELEGATE"),false);
});
test("audit 2 : engagement ne retire pas les tokens du calcul de croissance", async () => {
  const {app} = await make({});
  const ts = [
    op("SWAP","atom",10,{counterAsset:GGID,counterQuantity:"10",timestamp:day(1)}),
    op("DELEGATE",GGID,4,{timestamp:day(2)})
  ];
  const s = {[`lst_rates:${GGID}`]:JSON.stringify([[day(2),"1"],[day(3),"1.1"]])};
  assert.equal((app as any).lstGrowth(GGID,"atom",s,ts,Date.parse(day(2)),Date.parse(day(3)),Dec.from("1.1")).toString(),"1");
});
test("audit 3 : simple envoi ATOM et réception LST indépendante = aucun swap", () => {
  const other=addr(8);
  const a=tx("",{},[...move(ME,other,"3000000uatom"),...move(other,ME,`2000000${GG}`)],{msgs:[
    {"@type":"/cosmos.bank.v1beta1.MsgSend",from_address:ME,to_address:other},
    {"@type":"/cosmos.bank.v1beta1.MsgSend",from_address:other,to_address:ME}]});
  assert.equal(read(a).some(x=>x[0]==="SWAP"),false);
});
test("audit 3 : dépôt atom séparé d'un envoi à un tiers", () => {
  const a=tx(TOKEN,{mint_from_native:{}},[...move(ME,TOKEN,"10000000uatom"),wasm(TOKEN,"mint_from_native"),...move(TOKEN,ME,`9000000${GG}`),...move(ME,addr(8),"2000000uatom")],{msgs:[
    {"@type":"/cosmwasm.wasm.v1.MsgExecuteContract",sender:ME,contract:TOKEN,msg:{mint_from_native:{}}},
    {"@type":"/cosmos.bank.v1beta1.MsgSend",from_address:ME,to_address:addr(8)}]});
  assert.equal(read(a).some(x=>x[0]==="SWAP"&&x[2]==="12"),false);
});
test("audit 3 : deux LST et paiement ATOM ne constituent pas un swap prouvé", () => {
  const a=tx(TOKEN,{mint_from_native:{}},[...move(ME,TOKEN,"10000000uatom"),wasm(TOKEN,"mint_from_native"),...move(TOKEN,ME,`9000000${GG}`),...move(ME,addr(8),`2000000${HS}`)],{msgs:[
    {"@type":"/cosmwasm.wasm.v1.MsgExecuteContract",sender:ME,contract:TOKEN,msg:{mint_from_native:{}}},
    {"@type":"/cosmos.bank.v1beta1.MsgSend",from_address:ME,to_address:addr(8)}]});
  assert.equal(read(a).some(x=>x[0]==="SWAP"&&x[1]===HSID),false);
});
test("audit 4 : un contrat non inscrit ne peut pas fabriquer un reward Moonkitt", () => {
  const a=tx(ROUTER,{compound:{}},[wasm(ROUTER,"compound"),...move(ROUTER,ME,"1000000uatom")]);
  assert.equal(read(a).some(x=>x[0]==="STAKING_REWARD"),false);
});
test("audit 4 : frais du tiers en MsgExec correctement exclus (contrôle positif)", () => {
  const robot=addr(9);
  const a=tx(TOKEN,{mint_from_native:{}},[...move(ME,TOKEN,"10000000uatom"),wasm(TOKEN,"mint_from_native"),...move(TOKEN,ME,`9000000${GG}`)],{sender:robot,msgs:[{"@type":"/cosmos.authz.v1beta1.MsgExec",grantee:robot,msgs:[{"@type":"/cosmwasm.wasm.v1.MsgExecuteContract",sender:ME,contract:TOKEN,msg:{mint_from_native:{}}}]}]});
  assert.deepEqual(read(a),[["SWAP","atom","10",GGID,"9",null]]);
});
test("audit 5 : relecture d'un hash partagé ne supprime pas les lignes du second wallet", async () => {
  const { app,repos }=await make({});
  const w1=await app.addWallet({name:"A",network:"cosmoshub",address:ME}), w2=await app.addWallet({name:"B",network:"cosmoshub",address:addr(8)});
  const old=(w:string,i:number,asset:string)=>op("TRANSFER_IN",asset,1,{id:`cosmoshub:FAKE:${i}`,externalId:`FAKE:${w}:${i}`,walletId:w,txHash:"FAKE",source:"sync:cosmoshub"});
  await repos.transactions.insertMany([old(w1.id,0,"atom"),old(w2.id,0,GGID),old(w2.id,1,GGID)]);
  const fresh={...old(w2.id,0,GGID),quantity:"2"};
  await (app as any).rereadLst(w2,{readHashes:async()=>[fresh]},{});
  assert.deepEqual((await repos.transactions.all()).filter(t=>t.walletId===w2.id).map(t=>t.quantity),["2"]);
});
test("audit 5 : une exclusion attachée à la ligne fusionnée n'est pas perdue", async () => {
  const { app,repos }=await make({});
  const w=await app.addWallet({name:"A",network:"cosmoshub",address:ME});
  const old=(i:number,asset:string,excluded:boolean)=>op(i?"TRANSFER_IN":"TRANSFER_OUT",asset,1,{id:`cosmoshub:FAKE:${i}`,externalId:`FAKE:${w.id}:${i}`,walletId:w.id,txHash:"FAKE",source:"sync:cosmoshub",excluded});
  const a=old(0,"atom",false),b=old(1,GGID,true);
  await repos.transactions.insertMany([a,b]);
  await (app as any).rereadLst(w,{readHashes:async()=>[{...a,type:"SWAP",counterAsset:GGID,counterQuantity:"1"}]},{});
  assert.deepEqual((await repos.transactions.all()).map(t=>[t.type,!!t.excluded]).sort(),[["TRANSFER_IN",true],["TRANSFER_OUT",false]]);
});
test("audit 5 : relecture ne réinterprète jamais les IDs d'une qualification fiscale", async () => {
  const { app,repos }=await make({});
  const w=await app.addWallet({name:"A",network:"cosmoshub",address:ME});
  const a=op("TRANSFER_OUT","atom",1,{id:"cosmoshub:FAKE:0",externalId:`FAKE:${w.id}:0`,walletId:w.id,txHash:"FAKE",source:"sync:cosmoshub"}),b=op("TRANSFER_IN",GGID,1,{id:"cosmoshub:FAKE:1",externalId:`FAKE:${w.id}:1`,walletId:w.id,txHash:"FAKE",source:"sync:cosmoshub"});
  await repos.transactions.insertMany([a,b]);await repos.settings.set(`tax_operation:${a.id}`,JSON.stringify({kind:"payment",valueEur:"4"}));
  await (app as any).rereadLst(w,{readHashes:async()=>[{...a,type:"SWAP",counterAsset:GGID,counterQuantity:"1"}]},{});
  assert.equal((await repos.transactions.all()).find(t=>t.id===a.id)?.type,"TRANSFER_OUT");
});
test("audit 6 : part de coût inconnu transmise dans les trois swaps", () => {
  const r=computePortfolio([
    op("BUY","atom",10,{fiatValue:"100",timestamp:day(0)}),
    op("TRANSFER_IN","atom",10,{costBasisOverride:"0",notes:"[coût manquant]",timestamp:day(1)}),
    op("SWAP","atom",20,{counterAsset:GGID,counterQuantity:"10",timestamp:day(2)}),
    op("SWAP",GGID,10,{counterAsset:HSID,counterQuantity:"8",timestamp:day(3)}),
    op("SWAP",HSID,8,{counterAsset:"atom",counterQuantity:"22",timestamp:day(4)})
  ],new Map(),{swapMode:"carryover"});
  const p=r.positions.find(x=>x.asset==="atom")!;
  assert.equal(p.unknownQuantity.toString(),"11");
});
test("audit 6 : aller-retour coût connu et frais conservés comme charges (contrôle positif)", () => {
  const r=computePortfolio([
    op("BUY","atom",11,{fiatValue:"110",timestamp:day(0)}),
    op("SWAP","atom",10,{counterAsset:GGID,counterQuantity:"9",feeAsset:"atom",feeAmount:"1",timestamp:day(1)}),
    op("SWAP",GGID,9,{counterAsset:HSID,counterQuantity:"8",timestamp:day(2)}),
    op("SWAP",HSID,8,{counterAsset:"atom",counterQuantity:"12",timestamp:day(3)})
  ],new Map(),{swapMode:"carryover"});
  const p=r.positions.find(x=>x.asset==="atom")!;
  assert.equal(p.quantity.toString(),"12");assert.equal(p.costBasis.toString(),"100");
  assert.equal(r.summary.feeCost.toString(),"10");assert.equal(r.summary.realizedPnl.toString(),"0");
});
test("audit 7 : même sous-denom et checksum 6 caractères, deux adresses valides distinctes", async () => {
  // Deux créateurs fictifs, checksum identique trouvé de façon déterministe (collision anniversaire).
  const seen=new Map<string,string>(); let pair:string[]=[];
  for(let i=0;i<200000;i++){const bytes=new Uint8Array(32);new DataView(bytes.buffer).setUint32(0,i);new DataView(bytes.buffer).setUint32(4,Math.imul(i,2654435761));const a=bech32Encode("cosmos",bytes);const k=a.slice(-6),old=seen.get(k);if(old&&old!==a){pair=[old,a];break;}seen.set(k,a);}
  assert.equal(pair.length,2);
  const [a,b]=pair.map(x=>`factory/${x}/ggatom`) as [string,string], store=new Map<string,any>();
  const c=new CosmosConnector(COSMOS_CHAINS.cosmoshub!, hub() as never,{load:async()=>new Map(store),save:async(_n:string,d:string,i:any)=>void store.set(d,i)} as never);
  const ia=await (c as any).resolveDenom(a), ib=await (c as any).resolveDenom(b);
  assert.ok(ia&&ib); assert.notEqual(ia.assetId,ib.assetId); assert.equal((await (c as any).resolveDenom(a)).assetId,ia.assetId);
});
test("audit 7 : le vrai denom Moonkitt via un faux chemin IBC sur le Hub ne reçoit pas le vrai identifiant", async () => {
  const fetchMock=async(url:string)=>new Response(JSON.stringify(url.includes("/ibc/apps/transfer/v1/denoms/")?{denom:{base:GG,trace:[{port_id:"transfer",channel_id:"channel-999"}]}}:{metadata:{symbol:"ggATOM",display:"ggatom",denom_units:[{denom:GG,exponent:0},{denom:"ggatom",exponent:6}]}}));
  const c=new CosmosConnector(COSMOS_CHAINS.cosmoshub!,fetchMock as never);
  assert.notEqual((await c.resolveDenom("ibc/"+"A".repeat(64)))?.assetId,GGID);
});
test("audit 8 : aucune requête bond pour un wallet sans Moonkitt quand un autre wallet en a déjà", async () => {
  let bonds=0;
  const c=new CosmosConnector(COSMOS_CHAINS.cosmoshub!, (async(url:string)=>{
    if(url.includes("/smart/")){const m=JSON.parse(Buffer.from(decodeURIComponent(url.split("/smart/")[1]!),"base64").toString());if(m.bond)bonds++;}
    if(url.includes("/bank/v1beta1/balances/"))return new Response(JSON.stringify({balances:[{denom:"uatom",amount:"1000000"}]}));
    return hub()(url);
  }) as never,{load:async()=>new Map([[GG,{assetId:GGID,exponent:6}]]),save:async()=>{}} as never);
  await c.getBalances(addr(8));
  assert.equal(bonds,0);
});

test("ggATOM calculé exactement comme hATOM : mêmes opérations, mêmes chiffres partout", async () => {
  const HA = factoryAssetId("factory/cosmos1uwn9dv2tqzw5kzqyvksjygukkguwdpqwyu5u0fn239jaeckczltq960spc/hatom"), at = new Date(Date.now() - 60_000).toISOString();
  const run = async (id: string) => {
    const { app, repos } = await make({}), w = await app.addWallet({ name: "E", network: "cosmoshub", address: ME }), b = { liquid: "0", staked: "0", unbonding: "0", pending_rewards: "0" };
    await repos.assets.ensure(id); await repos.wallets.markSynced(w.id, "1");
    await repos.transactions.insertMany([
      op("BUY", "atom", 100, { fiatValue: "400", timestamp: day(1) }), op("SWAP", "atom", "50.5", { counterAsset: id, counterQuantity: "50", timestamp: day(5) }),
      op("SWAP", id, 10, { counterAsset: "atom", counterQuantity: "10.2", timestamp: day(20) })].map((t, i) => ({ ...t, id: `c${i}`, externalId: `c${i}`, walletId: w.id, source: "sync:cosmoshub" })));
    await repos.balances.replaceForWallet(w.id, [{ ...b, asset_id: "atom", liquid: "59.7" }, { ...b, asset_id: id, liquid: "40" }] as never);
    await app.setSetting(`vault_meta:${id}`, JSON.stringify({ label: null, contract: "x", depositAsset: "atom", underlyingPerShare: "1.03", method: "taux de change", at, kind: "lst" }));
    await app.setSetting(`lst_rates:${id}`, JSON.stringify([[day(5), "1.01"], [day(20), "1.02"], [at, "1.03"]]));
    await repos.prices.save([{ asset_id: "atom", timestamp: at, price: "5", currency: "EUR", source: "mock" }] as never); await (app as any).repriceVaults([id]); (app as any).changed();
    const d = await app.dashboard(), l = (await app.lstPerformance(id))!, p = d.report.positions.find((x) => x.asset === id)!, st = (await app.stakingStatus()).find((x) => x.asset === id)!;
    return { prix: d.prices.get(id)!.price.toString(), quantite: p.quantity.toString(), cout: p.costBasis.toString(), realise: p.realizedPnl.toString(), taux: l.rate.toString(), vaut: l.worth.toString(), gagne: l.gained.toString(), apr: l.apr?.toString(), stake: st.staked.toString(),
      groupe: JSON.stringify(await app.lstPerformance("atom")), couts: JSON.stringify(costSplit(p, p.unknownQuantity)) };
  };
  const h = await run(HA), g = await run(GGID);
  assert.deepEqual(g, h); assert.deepEqual([g.prix, g.quantite, g.vaut, g.stake], ["5.15", "40", "41.2", "40"]); assert.ok(Number(g.gagne) > 0);
});
