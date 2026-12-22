import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { baseInfo, CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { simplifyTokenName } from "../src/services/tokens";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

describe("Tokens de staking liquide Stride", () => {
  test("nom et décimales déduits du token sous-jacent", () => {
    assert.deepEqual(baseInfo("stinj", null), { assetId: "stinj", exponent: 18, symbol: "stINJ", uncertain: true });
    assert.deepEqual(baseInfo("staevmos", null), { assetId: "stevmos", exponent: 18, symbol: "stEVMOS", uncertain: true });
    assert.deepEqual(baseInfo("stuluna", null), { assetId: "stluna", exponent: 6, symbol: "stLUNA", uncertain: true });
    assert.deepEqual(baseInfo("stujuno", null), { assetId: "stjuno", exponent: 6, symbol: "stJUNO", uncertain: true });
    assert.equal(baseInfo("uakt", null).exponent, 6);
    assert.equal(baseInfo("stinj", { symbol: "stINJ", exponent: 18 }).uncertain, false);
  });

  test("solde stINJ de la capture : 2 589 245 043,99 affiché → 0,0000025892 réel", async () => {
    const ME = bech32Encode("stride", Uint8Array.from({ length: 20 }, (_, i) => i + 5));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.includes("/bank/v1beta1/balances")) return new Response(JSON.stringify({ balances: [{ denom: "stinj", amount: "2589245043990000" }, { denom: "stuluna", amount: "7907" }] }));
      if (u.pathname.includes("delegations") || u.pathname.includes("unbonding") || u.pathname.includes("rewards")) return new Response(JSON.stringify({}));
      return new Response("nf", { status: 404 });
    };
    const c = new CosmosConnector(COSMOS_CHAINS.stride!, fetchFn, undefined, ["https://node.test"]);
    const b = Object.fromEntries((await c.getBalances(ME)).map((x) => [x.assetId, x.liquid]));
    assert.equal(b.stinj, "0.00258924504399");
    assert.equal(b.stluna, "0.007907");
  });
});

describe("Tokens CW20 (contrats Neutron, Juno…)", () => {
  const CONTRACT = bech32Encode("neutron", Uint8Array.from({ length: 32 }, (_, i) => (i * 13) & 0xff));
  test("nom et décimales lus via la requête standard token_info", async () => {
    const fetchFn = async (url: string) => {
      if (url.includes(`/contract/${CONTRACT}/smart/`)) return new Response(JSON.stringify({ data: { name: "Astro Token", symbol: "ASTRO", decimals: 6, total_supply: "1" } }));
      if (url.includes("denom_traces/ABC")) return new Response(JSON.stringify({ denom_trace: { path: "transfer/channel-1", base_denom: `cw20:${CONTRACT}` } }));
      return new Response("nf", { status: 404 });
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn, undefined, ["https://node.test"]);
    const i = await c.resolveDenom("ibc/ABC");
    assert.deepEqual(i, { assetId: `cw20:astro:${CONTRACT.slice(-6)}`, exponent: 6, symbol: "ASTRO", uncertain: false });
  });
  test("contrat injoignable : nom court lisible, jamais l'adresse complète", () => {
    assert.deepEqual(simplifyTokenName({ id: "cw20:token:qxem5h2", symbol: "CW20", name: "CW20" }), { symbol: "CW20", name: "Token CW20 …qxem5h2 (non identifié)" });
    assert.deepEqual(simplifyTokenName({ id: "stluna", symbol: "stLUNA", name: "stLUNA" }), { symbol: "stLUNA", name: "LUNA staké via Stride" });
  });
});

import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

describe("Resynchronisation depuis zéro", () => {
  test("un spam « factory/…/uatom » compté autrefois comme ATOM disparaît de la ligne ATOM", async () => {
    const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 77));
    const SPAM = "factory/cosmos1spamspamspamspamspamspamspamspam0000/uatom";
    const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
    const spamTx = { height: "50", txhash: "SPAM", code: 0, timestamp: "2026-01-01T00:00:00Z", tx: { body: { messages: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: "cosmos1xyz", to_address: ME }] } }, events: [ev("coin_received", { receiver: ME, amount: `1000000000000${SPAM}` })] };
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      const j = (o: unknown) => new Response(JSON.stringify(o));
      if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: "100" } } });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: (u.searchParams.get("query") ?? "").includes("transfer.recipient") ? [spamTx] : [] });
      if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: "uatom", amount: "1000000000" }, { denom: SPAM, amount: "1000000000000" }] });
      return j({});
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    // transaction synchronisée par une ancienne version : le spam compté comme 1 000 000 ATOM
    await app.repos.transactions.insertMany([{ ...{ id: "old", walletId: w.id, timestamp: "2026-01-01T00:00:00.000Z", type: "TRANSFER_IN" as const, asset: "atom", quantity: "1000000", currency: "EUR" as const, status: "NEEDS_REVIEW" as const }, source: "sync:cosmoshub", externalId: "SPAM:old:0" }]);
    await app.addTransaction({ walletId: w.id, timestamp: "2025-06-01T00:00:00.000Z", type: "BUY", asset: "atom", quantity: "1000", fiatValue: "5000", currency: "EUR" });
    const r = await app.resyncFromScratch(w.id);
    assert.equal(r.removed, 1);
    const atom = (await app.transactions()).filter((t) => t.asset === "atom");
    assert.deepEqual(atom.map((t) => t.quantity), ["1000"], "seul l'achat manuel reste en ATOM");
    const bal = (await app.repos.balances.all()).find((b) => b.asset_id === "atom")!;
    assert.equal(bal.liquid, "1000", "le solde ATOM ne contient plus le spam");
    assert.deepEqual(JSON.parse(bal.detail!), [{ denom: "uatom", qty: "1000" }]);
  });
});

describe("Faux ATOM reçus par IBC (spam)", () => {
  const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 101));
  const node = (traces: Record<string, { base_denom: string; path: string }>, channels: Record<string, string>) => async (url: string) => {
    const u = new URL(url);
    const j = (o: unknown) => new Response(JSON.stringify(o));
    const tr = /denom_traces\/(\w+)/.exec(u.pathname);
    if (tr && traces[tr[1]!]) return j({ denom_trace: traces[tr[1]!] });
    const ch = /channels\/(channel-\d+)\/ports\/transfer\/client_state/.exec(u.pathname);
    if (ch && channels[ch[1]!]) return j({ identified_client_state: { client_state: { chain_id: channels[ch[1]!] } } });
    if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: "uatom", amount: "110000" }, { denom: "ibc/FAKE", amount: "54000000000" }] });
    if (u.pathname.includes("/delegations/")) return j({ delegation_responses: [{ balance: { denom: "uatom", amount: "10228160000" } }] });
    return j({});
  };

  test("cas de la capture : 64 228,27 « ATOM » → 10 228,27 vrais ATOM + 54 000 faux", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, node({ FAKE: { base_denom: "uatom", path: "transfer/channel-569" } }, { "channel-569": "spamchain-1" }), undefined, ["https://node.test"]);
    const rows = await c.getBalances(ME);
    const atom = rows.filter((r) => r.assetId === "atom");
    const totalAtom = atom.reduce((a, r) => a + Number(r.liquid) + Number(r.staked), 0);
    assert.equal(totalAtom.toFixed(2), "10228.27", "seuls les vrais ATOM");
    const fake = rows.find((r) => r.assetId?.startsWith("fake:atom"))!;
    assert.equal(fake.liquid, "54000");
  });

  test("vrai ATOM sur Osmosis (un saut depuis cosmoshub-4) : reconnu", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.osmosis!, node({ REAL: { base_denom: "uatom", path: "transfer/channel-0" } }, { "channel-0": "cosmoshub-4" }), undefined, ["https://node.test"]);
    assert.equal((await c.resolveDenom("ibc/REAL"))!.assetId, "atom");
  });

  test("« uatom » venu d'une autre chaîne : faux ; route en plusieurs sauts suivie jusqu'à l'origine", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.osmosis!, node({ A: { base_denom: "uatom", path: "transfer/channel-77" }, B: { base_denom: "uatom", path: "transfer/channel-0/transfer/channel-5" } }, { "channel-77": "fakehub-1", "channel-0": "cosmoshub-4" }), undefined, ["https://node.test"]);
    const a = await c.resolveDenom("ibc/A");
    assert.equal(a!.assetId, "fake:atom:c77");
    assert.match(a!.fakeReason!, /fakehub-1/);
    // 2e saut invérifiable (le Hub ne connaît pas channel-5 dans ce faux nœud) : PAS cru sur
    // parole (un faux « USDC » envoyé en masse se comptait comme le vrai) — rangé à part,
    // provisoirement, et revérifié la fois suivante (jamais mémorisé)
    const b = (await c.resolveDenom("ibc/B"))!;
    assert.match(b.assetId, /^unverified:atom:/);
    assert.equal(b.unverified, true);
    assert.deepEqual(simplifyTokenName({ id: "fake:atom:c77", symbol: "ATOM?", name: "ATOM?" }), { symbol: "ATOM?", name: "Faux ATOM (imitation, sans valeur)" });
  });
});

describe("Faux USDC sur Osmosis (36 000 « USDC » qu'on n'a jamais eus)", () => {
  const j = (o: unknown) => new Response(JSON.stringify(o));
  test("nom usurpé (base « ausdc » d'une chaîne quelconque) : jamais fusionné avec le vrai USDC", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.osmosis!, async (url: string) => {
      const u = new URL(url);
      if (u.pathname.includes("denom_traces/SPAM")) return j({ denom_trace: { base_denom: "ausdc", path: "transfer/channel-9999" } });
      return j({});
    }, undefined, ["https://node.test"]);
    const r = (await c.resolveDenom("ibc/SPAM"))!;
    assert.match(r.assetId, /^fake:usdc:/);
    assert.equal(r.symbol, "USDC?");
  });
  test("« uusdc » d'origine invérifiable (nœud muet) : rangé à part, revérifié ensuite", async () => {
    let up = false;
    const c = new CosmosConnector(COSMOS_CHAINS.osmosis!, async (url: string) => {
      const u = new URL(url);
      if (u.pathname.includes("denom_traces/X")) return j({ denom_trace: { base_denom: "uusdc", path: "transfer/channel-750" } });
      if (u.pathname.includes("channel-750/ports/transfer/client_state")) return up ? j({ identified_client_state: { client_state: { chain_id: "noble-1" } } }) : new Response("", { status: 503 });
      return j({});
    }, undefined, ["https://node.test"]);
    assert.match((await c.resolveDenom("ibc/X"))!.assetId, /^unverified:usdc:/);
    up = true;
    assert.equal((await c.resolveDenom("ibc/X"))!.assetId, "usdc", "nœud revenu : vrai USDC de Noble reconnu");
  });
  test("vrai USDC d'Osmosis (adresse officielle) : reconnu même sans pouvoir vérifier la route", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.osmosis!, async () => new Response("", { status: 503 }), undefined, ["https://node.test"]);
    assert.equal((await c.resolveDenom("ibc/498A0751C798A0D9A389AA3691123DADA57DAA4FE165D5C75894505B876BA6E4"))!.assetId, "usdc");
  });
});

describe("Tokens routés en plusieurs sauts IBC", () => {
  const nodeFor = (hops: Record<string, Record<string, string>>, trace: { base_denom: string; path: string }) => async (url: string) => {
    const u = new URL(url);
    const j = (o: unknown) => new Response(JSON.stringify(o));
    if (u.pathname.includes("denom_traces/T")) return j({ denom_trace: trace });
    const ch = /channels\/(channel-\d+)\/ports\/transfer\/client_state/.exec(u.pathname);
    const host = Object.keys(hops).find((h) => u.hostname.includes(h));
    if (ch && host && hops[host]![ch[1]!]) return j({ identified_client_state: { client_state: { chain_id: hops[host]![ch[1]!] } } });
    return new Response("", { status: 404 });
  };
  test("AKT Akash → Osmosis → Hub : authentique", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, nodeFor({ cosmos: { "channel-141": "osmosis-1" }, osmosis: { "channel-1": "akashnet-2" } }, { base_denom: "uakt", path: "transfer/channel-141/transfer/channel-1" }));
    assert.equal((await c.resolveDenom("ibc/T"))!.assetId, "akt");
  });
  test("« uakt » routé depuis une fausse chaîne via Osmosis : faux", async () => {
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, nodeFor({ cosmos: { "channel-141": "osmosis-1" }, osmosis: { "channel-9": "scamchain-1" } }, { base_denom: "uakt", path: "transfer/channel-141/transfer/channel-9" }));
    const r = await c.resolveDenom("ibc/T");
    assert.match(r!.assetId, /^fake:akt/);
    assert.match(r!.fakeReason!, /scamchain-1/);
  });
});
