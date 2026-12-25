/** Historique Bittensor retrouvé d'après les soldes passés. Blockchain simulée, tout est INVENTÉ. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { BittensorConnector } from "../src/blockchain/bittensor/connector";
import { bittensorAddress, bittensorKey } from "../src/blockchain/bittensor/codec";
import { forgetHistory } from "../src/blockchain/bittensor/history";
import { createMemoryRepositories } from "../src/database/memory";
import { Dec } from "../src/core/index";
import { PortfolioApp } from "../src/services/app";
import { explorerTxUrl } from "../src/services/explorers";
import { BOB, EVE, KEY, TAO, addr, blockAt, call, chain, hashOf, signed, timeOf, type Move } from "./helpers/bittensor-chain";

const ME = addr(KEY), HEAD = 9_000_000;
beforeEach(() => forgetHistory());
const ctx = (cursor: string | null = null) => ({ walletId: "w", address: ME, cursor, ownedAddresses: new Map(), currency: "EUR" as const });
/** Lit jusqu'au bout (étapes enchaînées comme le fait l'application). */
const readAll = async (c: ReturnType<typeof chain>, from: string | null = null) => {
  const con = new BittensorConnector(c.fetchFn, undefined, { clock: c.clock }), txs: any[] = [], rates: any[] = []; let cursor = from, steps = 0, r;
  do { const before = cursor; r = await con.sync(ctx(cursor) as never); txs.push(...r.transactions); rates.push(...(r.rates ?? [])); cursor = r.cursor; steps++; if (cursor === before) break; } while (r.historyError);
  return { txs, rates, r, cursor, steps };
};
/** Quantités obtenues en rejouant les opérations : doivent redonner le solde de la blockchain, au milliardième. */
const replay = (txs: any[], accrued: Record<string, string> = {}) => {
  const q = new Map<string, Dec>(), add = (a: string, x: any, s = 1) => q.set(a, (q.get(a) ?? Dec.ZERO).add(s > 0 ? Dec.from(x) : Dec.from(x).neg()));
  for (const t of txs) {
    if (["TRANSFER_IN", "STAKING_REWARD"].includes(t.type)) add(t.asset, t.quantity); if (["TRANSFER_OUT", "FEE", "SWAP"].includes(t.type)) add(t.asset, t.quantity, -1);
    if (t.type === "SWAP") add(t.counterAsset, t.counterQuantity); if (t.feeAmount) add(t.feeAsset, t.feeAmount, -1);
  }
  for (const [a, x] of Object.entries(accrued)) add(a, x);
  return q;
};
const exact = (c: ReturnType<typeof chain>, x: Awaited<ReturnType<typeof readAll>>, head = HEAD) => {
  const q = replay(x.txs, x.r!.accrued), s = c.state(head), want = new Map<string, bigint>([["tao", s.free + (s.s.get(0) ?? 0n)]]); for (const [n, v] of s.s) if (n) want.set(`tao:sn${n}`, v);
  for (const a of new Set([...q.keys(), ...want.keys()])) assert.equal((q.get(a) ?? Dec.ZERO).toString(), Dec.from(want.get(a) ?? 0n).div(Dec.from(TAO)).toString(), a);
};
const brief = (txs: any[]) => txs.filter((t) => t.type !== "STAKING_REWARD").map((t) => [t.type, t.asset, t.quantity, ...(t.type === "SWAP" ? [t.counterAsset, t.counterQuantity] : []), ...(t.feeAmount ? [`frais ${t.feeAmount}`] : [])].join(" "));

const F = 125_000n; // frais inventés
const at = (iso: string) => blockAt(iso);
const life: Move[] = [
  { block: at("2023-06-14T10:00:00Z"), free: 20n * TAO, ext: [signed(BOB, call.transfer(KEY, 20n * TAO))] },
  { block: at("2023-07-02T10:00:00Z"), free: -15n * TAO - F, stake: { 0: 15n * TAO }, ext: [signed(KEY, call.addStake(0, 15n * TAO))] },
  { block: at("2024-03-09T18:30:00Z"), free: 3n * TAO, ext: [signed(BOB, call.transfer(KEY, 3n * TAO))] },
  { block: at("2024-09-20T08:00:00Z"), free: 5n * TAO - F, stake: { 0: -5n * TAO }, ext: [signed(KEY, call.removeStake(0, 5n * TAO))] },
  { block: at("2025-03-11T21:15:00Z"), free: -4n * TAO - F, stake: { 64: 79n * TAO }, ext: [signed(KEY, call.addStake(64, 4n * TAO))] },
  { block: at("2025-08-05T07:45:00Z"), free: -2n * TAO - F, ext: [signed(KEY, call.transfer(EVE, 2n * TAO))] },
  { block: at("2025-11-22T12:07:00Z"), free: -F, stake: { 64: -30n * TAO, 9: 22n * TAO }, ext: [signed(KEY, call.swapStake(64, 9, 30n * TAO))] },
  { block: at("2026-04-03T09:20:00Z"), free: 2n * TAO, stake: { 64: -40n * TAO }, ext: [signed(KEY, call.removeStake(64, 40n * TAO))] },
];
const YIELD = { 0: 9n, 64: 40n, 9: 60n }, opt = { head: HEAD, yield: YIELD };

test("trois ans d'opérations retrouvées : dates, montants, frais et adresses exacts ; le total redonne le solde au milliardième", async () => {
  const c = chain(life, opt), x = await readAll(c);
  assert.equal(x.r!.historyError, undefined);
  assert.deepEqual(brief(x.txs), ["TRANSFER_IN tao 20", "DELEGATE tao 15 frais 0.000125", "TRANSFER_IN tao 3", "UNDELEGATE tao 5 frais 0.000125", "SWAP tao 4.000125 tao:sn64 79", "TRANSFER_OUT tao 2 frais 0.000125", "SWAP tao:sn64 30 tao:sn9 22 frais 0.000125", "SWAP tao:sn64 40 tao 2"]);
  const ops = x.txs.filter((t) => t.type !== "STAKING_REWARD");
  ops.forEach((t, i) => { assert.equal(t.timestamp, timeOf(life[i]!.block).toISOString()); assert.equal(t.txHash, hashOf(life[i]!.ext![0]!)); });
  assert.equal(explorerTxUrl("bittensor", ops[0].txHash, ops[0].externalId), `https://taostats.io/extrinsic/${life[0]!.block}-0002`); // 3e opération du bloc simulé
  assert.equal(ops[0].notes, `Depuis ${addr(BOB)}`); assert.equal(ops[5].notes, `Vers ${addr(EVE)}`);
  exact(c, x);
});
test("récompenses : une ligne par mois et par jeton, chacune dans sa bonne année, avec le cours de l'alpha à cette date", async () => {
  const c = chain(life, opt), { txs, rates, r } = await readAll(c), rw = txs.filter((t) => t.type === "STAKING_REWARD");
  assert.ok(rw.length > 40 && rw.length < 110, String(rw.length)); assert.ok(rw.every((t) => !t.txHash));
  for (const y of [2023, 2024, 2025]) {
    const edge = at(`${y}-12-31T23:00:00Z`), before = c.state(edge).s, last = rw.filter((t) => t.asset === "tao" && t.timestamp < `${y}-12-31T23:00:00Z`).at(-1)!;
    assert.ok(Date.parse(`${y}-12-31T23:00:00Z`) - Date.parse(last.timestamp) < 7 * 3600_000, last.timestamp); assert.ok(before.size);
  }
  const alpha = rw.filter((t) => t.asset === "tao:sn64"); assert.ok(alpha.length > 10);
  for (const t of alpha) assert.ok(rates.some((x) => x.assetId === "tao:sn64" && Math.abs(Date.parse(x.timestamp) - Date.parse(t.timestamp)) <= 1000 && x.rate === "0.05"), t.timestamp);
  assert.ok(Number(r!.accrued!.tao) > 0 && Number(r!.accrued!["tao:sn9"]) > 0);
});
test("lecture sobre, serveurs au débit limité, un serveur en panne : même résultat", async () => {
  const free = chain(life, opt), a = await readAll(free); assert.ok(free.requests() < 520, `${free.requests()} lectures`);
  for (const o of [{ late: 25 }, { sparse: true }, { limit: 60 }, { down: /archive\.chain/ }, { limit: 40, down: /onfinality/ }]) { forgetHistory(); const c = chain(life, { ...opt, ...o }), x = await readAll(c); assert.equal(x.r!.historyError, undefined, x.r!.historyError); assert.deepEqual(x.txs, a.txs); exact(c, x); }
  forgetHistory(); const dead = await readAll(chain(life, { ...opt, down: /archive\.chain|onfinality/ }));
  assert.match(dead.r!.historyError!, /historique à compléter/); // opération faite pendant le retard de l'archive : signalée, jamais oubliée
  forgetHistory(); const c9 = chain([...life, { block: HEAD - 5, free: TAO, ext: [signed(BOB, call.transfer(KEY, TAO))] }], { ...opt, late: 25 }), late = await readAll(c9); assert.match(late.r!.historyError!, /dernières minutes/); assert.deepEqual(late.txs, a.txs);
  forgetHistory(); const after = await readAll(chain([...life, { block: HEAD - 5, free: TAO, ext: [signed(BOB, call.transfer(KEY, TAO))] }], opt), late.cursor); assert.deepEqual(brief(after.txs), ["TRANSFER_IN tao 1"]); assert.equal(dead.txs.length, 0); assert.equal(dead.r!.balances[0]!.assetId, "tao");
});
test("synchro suivante : seulement les nouveautés, aucune récompense inscrite deux fois", async () => {
  const cut = at("2025-09-10T00:00:00Z"), c1 = chain(life, { ...opt, head: cut }), one = await readAll(c1); exact(c1, one, cut);
  forgetHistory(); const c2 = chain(life, opt), two = await readAll(c2, one.cursor); assert.ok(c2.requests() < 220, `${c2.requests()}`);
  exact(c2, { ...two, txs: [...one.txs, ...two.txs] }); assert.equal(new Set([...one.txs, ...two.txs].map((t) => t.id)).size, one.txs.length + two.txs.length);
  forgetHistory(); assert.deepEqual([...one.txs, ...two.txs], (await readAll(chain(life, opt))).txs);
  const c3 = chain(life, opt), three = await readAll(c3, two.cursor); assert.equal(three.txs.length, 0); assert.ok(c3.requests() < 25, `${c3.requests()}`);
});
test("staking reçu d'une autre adresse : une réception ; récompense versée d'un coup : une récompense", async () => {
  const b = at("2025-10-10T10:00:00Z"), k = at("2026-01-15T10:00:00Z");
  const c = chain([...life, { block: b, stake: { 64: 12n * TAO }, ext: [signed(BOB, call.transferStake(KEY, 64, 12n * TAO))] }, { block: k, stake: { 9: 5n * TAO } }], opt), x = await readAll(c);
  const got = x.txs.filter((t) => t.type === "TRANSFER_IN" && t.asset !== "tao"); assert.deepEqual(got.map((t) => [t.asset, t.quantity, t.timestamp, t.notes]), [["tao:sn64", "12", timeOf(b).toISOString(), `Depuis ${addr(BOB)}`]]); exact(c, x);
});
test("récompenses très fortes (sous-réseau jeune) : peu de lectures, et un transfert reçu au milieu reste vu", async () => {
  const B = 7_000_000, base: Move[] = [{ block: B, free: 5n * TAO, stake: { 9: 10n * TAO }, ext: [signed(BOB, call.transfer(KEY, 5n * TAO))] }], o = { ...opt, yield: { 9: 1500n } };
  const c = chain(base, o), x = await readAll(c); exact(c, x); assert.ok(c.requests() < 450, `${c.requests()}`); assert.equal(brief(x.txs).filter((t) => /sn9/.test(t)).length, 1);
  forgetHistory(); const k = B + 700_001, got = c.state(k).s.get(9)!, c2 = chain([...base, { block: k, stake: { 9: got }, ext: [signed(EVE, call.transferStake(KEY, 9, got))] }], o), y = await readAll(c2); exact(c2, y);
  assert.deepEqual(y.txs.filter((t) => t.type === "TRANSFER_IN" && t.asset === "tao:sn9" && t.timestamp === timeOf(k).toISOString()).map((t) => t.notes), [`Depuis ${addr(EVE)}`]);
});
test("staking donné, envoi groupé, enregistrement, frais seuls, échanges groupés : chacun à sa place", async () => {
  const B = 8_000_000, start: Move[] = [{ block: B, free: 50n * TAO, stake: { 9: 100n * TAO }, ext: [signed(BOB, call.transfer(KEY, 50n * TAO))] }];
  const one = async (m: Omit<Move, "block">, o = {}) => { forgetHistory(); const c = chain([...start, { block: B + 50_000, ...m }], { ...opt, ...o }), x = await readAll(c); exact(c, x); return x.txs.filter((t) => t.timestamp === timeOf(B + 50_000).toISOString()); };
  let t = await one({ free: -F, stake: { 9: -40n * TAO }, ext: [signed(KEY, call.transferStake(EVE, 9, 40n * TAO))] });
  assert.deepEqual(brief(t), ["TRANSFER_OUT tao:sn9 40 frais 0.000125"]); assert.equal(t[0].notes, `Vers ${addr(EVE)}`);
  t = await one({ free: -7n * TAO - F, ext: [signed(KEY, call.batch(call.transfer(EVE, 3n * TAO), call.transfer(BOB, 4n * TAO)))] });
  assert.deepEqual(brief(t), ["TRANSFER_OUT tao 3 frais 0.000125", "TRANSFER_OUT tao 4"]); assert.deepEqual(t.map((x) => x.notes), [`Vers ${addr(EVE)}`, `Vers ${addr(BOB)}`]);
  t = await one({ free: -50n * TAO, ext: [signed(KEY, call.transferAll(EVE))] }); assert.deepEqual(brief(t), ["TRANSFER_OUT tao 50"]); assert.match(t[0].notes, new RegExp(`Vers ${addr(EVE)} .*frais compris`));
  t = await one({ free: -1n * TAO, ext: [signed(KEY, "0707" + "0100" + BOB)] }); assert.deepEqual(brief(t), ["TRANSFER_OUT tao 1"]); assert.match(t[0].notes, /dépensés sur Bittensor/);
  t = await one({ free: -F, ext: [signed(KEY, call.weights())] }); assert.deepEqual(brief(t), ["FEE tao 0.000125"]);
  // envoi refusé par la blockchain : le montant écrit n'est pas parti, seuls les frais comptent
  t = await one({ free: -F, ext: [signed(KEY, call.transfer(EVE, 9n * TAO))] }); assert.deepEqual(brief(t), ["FEE tao 0.000125"]);
  // deux sous-réseaux à la fois : TAO répartis d'après la valeur de chaque alpha (64 : 0,1 TAO ; 9 : 0,05 TAO)
  t = await one({ free: -3n * TAO, stake: { 64: 20n * TAO, 9: 20n * TAO }, ext: [signed(KEY, call.batch(call.addStake(64, 2n * TAO), call.addStake(9, TAO)))] }, { prices: { 64: 100_000_000n, 9: 50_000_000n } });
  assert.deepEqual(brief(t), ["SWAP tao 1 tao:sn9 20", "SWAP tao 2 tao:sn64 20"]);
});
test("solde présent au départ de la blockchain (mars 2023) : signalé, sans coût inventé", async () => {
  const c = chain([{ block: 1, free: 8n * TAO, stake: { 0: 2n * TAO } }], opt), x = await readAll(c); exact(c, x);
  const t = x.txs.filter((y) => y.type === "TRANSFER_IN"); assert.equal(t.length, 1); assert.equal(t[0].quantity, "10"); assert.equal(t[0].costBasisOverride, "0"); assert.match(t[0].notes, /coût manquant.*mars 2023/);
});
test("format inconnu, réponse coupée, bloc absent, autre solde selon le serveur : arrêt, rien de faux, la suite plus tard", async () => {
  const stop = async (tweak: any, why: RegExp) => { forgetHistory(); const c = chain(life, { ...opt, tweak }), x = await readAll(c); assert.match(x.r!.historyError!, why); for (const t of x.txs) assert.ok(t.quantity && Number(t.quantity) > 0); return x; };
  const good = (await readAll(chain(life, opt))).txs.map((t) => JSON.stringify(t));
  const limit = 6_000_000, cut = (p: any[]) => { const b = parseInt(String(p.at(-1)).slice(2), 16); return b > limit && b < HEAD; };
  for (const [tweak, why] of [
    [(m: string, p: any[], r: any) => (m === "state_call" && p[0].startsWith("Stake") && cut(p) ? r + "0000" : r), /format inattendu/],
    [(m: string, p: any[], r: any) => (m === "state_queryStorageAt" && cut(p) ? [] : r), /réponse inattendue/],
    [(m: string, p: any[], r: any) => (m === "chain_getBlock" && cut(p) ? null : r), /bloc illisible/]] as [any, RegExp][]) {
    const x = await stop(tweak, why); assert.ok(x.txs.length > 5); for (const t of x.txs) assert.ok(good.includes(JSON.stringify(t)), t.id); // tout ce qui est écrit avant l'arrêt est juste
    forgetHistory(); const rest = await readAll(chain(life, opt), x.cursor); assert.deepEqual([...x.txs, ...rest.txs].map((t) => JSON.stringify(t)), good);
  }
});
test("200 vies au hasard : rien d'oublié, rien en double, total exact au milliardième", async () => {
  let seed = 20261225; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let life = 0; life < 200; life++) {
    forgetHistory(); let free = 0n; const s: Record<number, bigint> = {}, moves: Move[] = [], used = new Set<number>(); let want = 0;
    const blocks = Array.from({ length: 1 + rnd(9) }, () => 2 + rnd(HEAD - 10)).sort((a, b) => a - b); if (rnd(3) === 0 && blocks[0]! + 1 < HEAD) blocks.splice(1, 0, blocks[0]! + 1);
    for (const block of blocks) {
      if (used.has(block)) continue; used.add(block); const q = BigInt(1 + rnd(9_999)) * 10_000_019n, k = rnd(6), net = block < 4_920_351 ? 0 : [0, 64, 9][rnd(3)]!;
      if (k < 2 || free < q + F) { free += q; moves.push({ block, free: q, ext: [signed(BOB, call.transfer(KEY, q))] }); want++; }
      else if (k < 4) { free -= q + F; const got = net ? q * 20n : q; s[net] = (s[net] ?? 0n) + got; moves.push({ block, free: -q - F, stake: { [net]: got }, ext: [signed(KEY, call.addStake(net, q))] }); want++; }
      else if (k === 4 && (s[net] ?? 0n) > 0n) { const out = s[net]!; s[net] = 0n; const back = net ? out / 25n : out; free += back - F; moves.push({ block, free: back - F, stake: { [net]: -out }, ext: [signed(KEY, call.removeStake(net, out))] }); want++; }
      else { free -= q + F; moves.push({ block, free: -q - F, ext: [signed(KEY, call.transfer(EVE, q))] }); want++; }
    }
    const c = chain(moves, { head: HEAD, yield: rnd(2) ? YIELD : {}, limit: rnd(4) ? undefined : 90 }), x = await readAll(c);
    assert.equal(x.r!.historyError, undefined, `vie ${life}`); assert.equal(x.txs.filter((t) => t.type !== "STAKING_REWARD").length, want, `vie ${life} : ${JSON.stringify(brief(x.txs))}`); exact(c, x);
  }
});
test("adresse retrouvée depuis sa clé", () => { for (const k of [KEY, BOB, EVE, "00".repeat(32), "ff".repeat(32)]) assert.equal(Buffer.from(bittensorKey(bittensorAddress(Uint8Array.from(Buffer.from(k, "hex"))))!).toString("hex"), k); });

const mk = (c: ReturnType<typeof chain>) => {
  const repos = createMemoryRepositories(), eur = 300;
  const provider = { id: "p", async current(ids: string[]) { return new Map(ids.filter((i) => i === "bittensor").map((i) => [i, { price: Dec.from(String(eur)), change24h: null, marketCap: null }])); },
    async range(id: string, _c: string, from: string, to: string) { const out = []; if (id === "bittensor") for (let t = Date.parse(from); t <= Date.parse(to) + 3600_000; t += 3600_000) out.push({ timestamp: new Date(t).toISOString(), price: Dec.from("200") }); return out; } };
  return { app: new PortfolioApp({ repos, priceProviders: () => [provider], fetchFn: c.fetchFn } as never) as any, repos };
};
test("application : historique complet, solde égal à la blockchain, rien « absent » ; nouvelle synchro sans doublon", async () => {
  const c = chain(life, opt), { app, repos } = mk(c), w = await app.addWallet({ name: "TAO", network: "bittensor", address: ME }); await app.syncWallet(w.id);
  const d = await app.dashboard(), s = c.state(HEAD), pos = (id: string) => d.report.positions.find((p: any) => p.asset === id);
  assert.equal(pos("tao").quantity.toFixed(9), Dec.from(s.free + s.s.get(0)!).div(Dec.from(TAO)).toFixed(9)); assert.equal(pos("tao:sn9").quantity.toFixed(9), Dec.from(s.s.get(9)!).div(Dec.from(TAO)).toFixed(9));
  assert.ok(d.adjustments.every((t: any) => t.type === "STAKING_REWARD"), JSON.stringify(d.adjustments)); assert.equal((await app.settings())[`history_unread:${w.id}`], "");
  const n = (await repos.transactions.all()).length; await app.syncWallet(w.id); assert.equal((await repos.transactions.all()).length, n);
  const status = JSON.parse((await app.settings())[`sync_status:${w.id}`]); assert.equal(status.ok, true); assert.match(status.message, /^0 nouvelle/);
});
