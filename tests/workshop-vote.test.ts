/** Vote de l'Atelier : décompte juste, infalsifiable et refait par tous ; serveurs incomplets réunis (wallets et montants inventés). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";
import { Dec } from "../src/core/decimal/decimal";
import { BUILT_IN_WORKSHOP, parseWorkshop, workshopToJson, type WorkshopVote } from "../src/core/workshop";
import { finalTally, readBallots, tallyVotes, voteNumber, type Ballot } from "../src/core/workshop-vote";
import { readVote } from "../src/services/workshop-vote";
import { factoryAssetId } from "../src/blockchain/cosmos/lst";
import { createMemoryRepositories } from "../src/database/memory";
import { PortfolioApp } from "../src/services/app";

const W = (n: number) => bech32Encode("cosmos", Array.from({ length: 20 }, (_, i) => (n * 7 + i) % 256)), BOX = W(200), items = BUILT_IN_WORKSHOP.items;
const DENOM = `factory/${bech32Encode("cosmos", Array.from({ length: 32 }, (_, i) => i))}/exemple`;
const vote: WorkshopVote = { address: BOX, denom: DENOM, symbol: "exATOM", fromHeight: 1000, opens: "2027-02-01T00:00:00Z", closes: "2027-02-15T00:00:00Z" };
const b = (from: string, memo: string, height: number, day = 5, hash = `H${height}`): Ballot => ({ hash, height, time: `2027-02-${String(day).padStart(2, "0")}T10:00:00.000Z`, from, memo });
const H = (o: [number, string][]) => new Map(o.map(([n, q]) => [W(n), Dec.from(q)]));
const show = (t: { rows: { id: string; votes: Dec }[] }) => t.rows.filter((r) => r.votes.isPos()).map((r) => `${r.id}:${r.votes}`).join(" ");

test("1 token = 1 voix ; dernier envoi retenu ; classement par voix, pas par nombre de votants", () => {
  const t = tallyVotes([b(W(1), "2", 1001), b(W(2), "1", 1002), b(W(3), "1", 1003), b(W(3), "#2", 1010)], H([[1, "50"], [2, "60"], [3, "20"]]), vote, items);
  assert.equal(show(t), "alertes-prix:70 widget-android:60"); assert.equal(t.total.toString(), "130"); assert.equal(t.voters, 3); assert.equal(t.choice.get(W(3)), "alertes-prix");
});
test("jamais compté : sans token, mémo faux, hors dates, idée livrée ou inconnue, transaction vue deux fois", () => {
  const h = H([[1, "10"], [2, "10"], [3, "10"], [4, "10"], [5, "10"], [6, "10"]]), v1 = b(W(1), "1", 1001);
  const t = tallyVotes([v1, v1, b(W(7), "1", 1002), b(W(2), "bonjour 1", 1003), b(W(3), "1", 1004, 20), b(W(4), "999", 1005), b(W(5), "", 1006), { ...b(W(6), "1", 1007), time: "2027-01-31T23:59:59.000Z" }], h, vote, items);
  assert.equal(show(t), "widget-android:10"); assert.equal(t.voters, 1);
  // un second envoi sans mémo valable n'efface pas le premier vote
  assert.equal(show(tallyVotes([v1, b(W(1), "merci", 1009)], h, vote, items)), "widget-android:10");
});
test("tokens déplacés vers un autre wallet pour voter deux fois : comptés une seule fois", () => {
  const list = [b(W(1), "1", 1001), b(W(2), "1", 1002)];
  assert.equal(show(tallyVotes(list, H([[2, "100"]]), vote, items)), "widget-android:100");
});
test("mémo : formes acceptées", () => { for (const [m, n] of [["2", 2], [" 2 ", 2], ["#12", 12], ["n° 3", 3], ["2.5", null], ["vote 2", null], ["", null], ["1234", null]] as const) assert.equal(voteNumber(m), n, m); });
test("réponse d'un serveur : seuls les envois simples, réussis et adressés aux votes sont lus", () => {
  const send = (o: object = {}) => ({ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: W(1), to_address: BOX, amount: [], ...o }), tx = (messages: object[], memo = "1") => ({ body: { memo, messages } }), r = (i: number, code = 0) => ({ txhash: "T" + i, height: String(1000 + i), code, timestamp: "2027-02-05T10:00:00Z" });
  const page = { txs: [tx([send()]), tx([send()]), tx([send({ to_address: W(5) })]), tx([{ "@type": "/cosmos.authz.v1beta1.MsgExec", msgs: [send()] }]), tx([{ ...send(), "@type": "/cosmos.bank.v1beta1.MsgMultiSend" }])], tx_responses: [r(1), r(2, 5), r(3), r(4), r(5)] };
  assert.deepEqual(readBallots(page, BOX).map((x) => x.hash), ["T1"]); assert.deepEqual(readBallots(null, BOX), []); assert.deepEqual(readBallots({ txs: [1, null], tx_responses: [{}] }, BOX), []);
});
test("serveurs : un oubli de l'un est comblé par l'autre, une panne n'arrête rien, toutes les pages sont lues", async () => {
  const all = Array.from({ length: 130 }, (_, i) => ({ n: i + 1 })), hosts: string[] = [];
  const body = (list: { n: number }[]) => ({ txs: list.map(({ n }) => ({ body: { memo: n % 2 ? "1" : "2", messages: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: W(n), to_address: BOX }] } })), tx_responses: list.map(({ n }) => ({ txhash: "T" + n, height: String(2000 + n), code: 0, timestamp: "2027-02-05T10:00:00Z" })) });
  const net = (mode: "ok" | "one" | "none") => async (u: string) => {
    const url = new URL(u); if (!hosts.includes(url.host)) hosts.push(url.host); const k = hosts.indexOf(url.host), page = Number(url.searchParams.get("page") ?? 1);
    if (mode === "none" || (mode === "one" && k > 0 && url.pathname.endsWith("/txs")) || (mode === "ok" && k === 1)) return new Response("", { status: 503 });
    if (url.pathname.includes("denom_owners")) { assert.ok(decodeURIComponent(url.pathname).endsWith(DENOM)); const second = url.searchParams.get("pagination.key") === "suite"; return Response.json({ denom_owners: (second ? all.slice(100) : all.slice(0, 100)).map(({ n }) => ({ address: W(n), balance: { denom: DENOM, amount: "1500000" } })), pagination: { next_key: second ? null : "suite" } }); }
    assert.match(url.searchParams.get("query")!, new RegExp(`transfer.recipient='${BOX}' AND tx.height>=1000`)); const seen = k === 0 ? all.slice(40) : all; // le premier serveur a oublié les plus anciens, sans le dire
    return Response.json(body(seen.slice((page - 1) * 100, page * 100)));
  };
  const s = await readVote(net("ok") as never, vote, items); assert.equal(s.voters, 130); assert.equal(s.total.toString(), "195"); assert.equal(s.sure, true); assert.equal(show(s), "widget-android:97.5 alertes-prix:97.5");
  assert.equal((await readVote(net("one") as never, vote, items)).sure, false, "un seul serveur : dit incomplet");
  await assert.rejects(readVote(net("none") as never, vote, items), /Vote illisible/);
});
test("liste publiée : vote accepté seulement si tout est juste ; résultat final affiché tel quel ; sans vote, rien ne change", () => {
  const j = (v: object | null, f: (x: any) => void = () => {}) => { const x = JSON.parse(JSON.stringify(workshopToJson())); if (v) x.vote = v; f(x); return JSON.stringify(x); };
  assert.equal(parseWorkshop(j(null))!.vote, undefined); assert.deepEqual(parseWorkshop(j(vote))!.vote, vote);
  const typo = BOX.slice(0, -1) + (BOX.endsWith("q") ? "p" : "q");
  for (const [why, v] of [["adresse mal recopiée", { address: typo }], ["autre réseau", { address: bech32Encode("osmo", Array(20).fill(1)) }], ["dates inversées", { closes: "2027-01-01T00:00:00Z" }], ["date floue", { closes: "bientôt" }], ["token douteux", { denom: "uatom" }], ["bloc", { fromHeight: 0 }], ["résultat d'une idée inconnue", { result: { rien: "1" } }], ["résultat négatif", { result: { "widget-android": "-1" } }]] as const) assert.equal(parseWorkshop(j({ ...vote, ...v })), null, why);
  assert.equal(parseWorkshop(j(vote, (x) => { x.items[1].n = 1; })), null, "deux idées au même numéro");
  const end = parseWorkshop(j({ ...vote, result: { "widget-android": "12.5", "alertes-prix": "87.5" } }))!; assert.equal(show(finalTally(end.vote!, end.items)), "alertes-prix:87.5 widget-android:12.5");
});

test("vote proposé : seulement si un wallet « m'appartient » détient le token et que le vote est ouvert, sans aucune lecture réseau", async () => {
  const T = Date.parse("2027-02-05T10:00:00Z"), id = factoryAssetId(DENOM), raw = (v: object) => { const x = JSON.parse(JSON.stringify(workshopToJson())); x.vote = { ...vote, ...v }; return JSON.stringify(x); }; let calls = 0;
  const make = async (isOwned: boolean | undefined, asset = id, liquid = "52") => {
    const repos = createMemoryRepositories(), app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async () => { calls++; return new Response("", { status: 503 }); }, now: () => T } as never);
    await repos.wallets.insert({ id: "w", name: "Test", network: "cosmoshub", address: W(1), ...(isOwned === undefined ? {} : { isOwned }), createdAt: "2027-01-01T00:00:00Z", lastSync: "2027-02-01T00:00:00Z", syncCursor: "1" } as never);
    await repos.assets.ensure(asset); await repos.balances.replaceForWallet("w", [{ asset_id: asset, liquid, staked: "0", unbonding: "0", pending_rewards: "0" }] as never); await app.setSetting("workshop", raw({})); return app;
  };
  const app = await make(true), v = await app.workshopVoice(T); assert.equal(v!.votes.toString(), "52"); assert.deepEqual(v!.assets, [id]);
  assert.ok(await (await make(undefined)).workshopVoice(T), "anciens wallets sans la case : à moi"); assert.equal(await (await make(false)).workshopVoice(T), null, "case décochée");
  assert.equal(await (await make(true, "atom")).workshopVoice(T), null, "autre token"); assert.equal(await (await make(true, id, "0")).workshopVoice(T), null, "plus rien");
  assert.ok(await (await make(true, id.replace(/:[^:]+$/, ":" + DENOM.split("/")[1]!.slice(-24)))).workshopVoice(T), "identifiant long"); assert.equal(await (await make(true, id.replace(/:[^:]+$/, ":abcdef"))).workshopVoice(T), null, "même nom, autre créateur");
  assert.equal(await app.workshopVoice(Date.parse("2027-01-20T00:00:00Z")), null, "pas encore ouvert"); assert.equal(await app.workshopVoice(Date.parse("2027-03-01T00:00:00Z")), null, "fermé");
  await app.setSetting("workshop", raw({ result: { "widget-android": "1" } })); assert.equal(await app.workshopVoice(T), null, "résultat publié"); await app.setSetting("workshop", ""); assert.equal(await app.workshopVoice(T), null, "aucun vote");
  await app.renameWallet("w", "Test", false); await app.setSetting("workshop", raw({})); assert.equal(await app.workshopVoice(T), null, "case décochée ensuite"); assert.equal(calls, 0);
});
