import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readStargazeNfts, readEvmNfts, ipfsToHttp, ipfsCandidates, fetchNftMeta } from "../src/blockchain/nft";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode, convertPrefix } from "../src/blockchain/cosmos/bech32";

const j = (o: unknown) => new Response(JSON.stringify(o));
const ME = bech32Encode("stars", Uint8Array.from({ length: 20 }, (_, i) => i + 7));
const COL = "stars1collectioncontract000000000000000000000000000000000000abc";
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
const dec = (path: string) => JSON.parse(atob(decodeURIComponent(path.split("/smart/")[1]!)));

function stargazeFetch() {
  return async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/txs")) {
      const q = u.searchParams.get("query") ?? u.searchParams.get("events") ?? "";
      if (q.startsWith("wasm.recipient")) return j({ tx_responses: [
        { txhash: "BUY", timestamp: "2025-03-01T10:00:00Z", code: 0, events: [ev("tx", { fee: "5000ustars", fee_payer: ME }), ev("coin_spent", { spender: ME, amount: "5000ustars" }), ev("coin_spent", { spender: ME, amount: "250000000ustars" }), ev("wasm", { _contract_address: COL, action: "transfer_nft", recipient: ME, token_id: "42" })] },
        { txhash: "GONE", timestamp: "2024-01-01T10:00:00Z", code: 0, events: [ev("wasm", { _contract_address: COL, action: "transfer_nft", recipient: ME, token_id: "7" })] },
      ] });
      if (q.startsWith("wasm.owner")) return j({ tx_responses: [{ txhash: "MINT", timestamp: "2023-05-01T10:00:00Z", code: 0, events: [ev("wasm", { _contract_address: COL, action: "mint", owner: ME, token_id: "3" })] }] });
    }
    if (u.pathname.includes("/smart/")) {
      const m = dec(u.pathname);
      if (m.tokens) return j({ data: { tokens: ["3", "42"] } }); // le n°7 a été revendu : plus détenu
      if (m.contract_info) return j({ data: { name: "Bad Kids", symbol: "BK" } });
      if (m.nft_info) return j({ data: { token_uri: `ipfs://QmMeta/${m.nft_info.token_id}.json`, extension: null } });
    }
    if (u.hostname === "ipfs.io") return j({ name: `Bad Kid #${u.pathname.split("/").pop()!.replace(".json", "")}`, image: "ipfs://QmImg/x.png" });
    return new Response("", { status: 404 });
  };
}

describe("NFT", () => {
  test("Stargaze : collections retrouvées dans l'historique, détention lue sur la collection, prix payé hors frais", async () => {
    const items = await readStargazeNfts(stargazeFetch(), ["https://rest.test"], ME);
    assert.deepEqual(items.map((n) => n.tokenId).sort(), ["3", "42"], "seuls les NFT encore détenus");
    const k42 = items.find((n) => n.tokenId === "42")!;
    assert.equal(k42.collectionName, "Bad Kids");
    assert.equal(k42.name, "Bad Kid #42");
    assert.equal(k42.image, "https://ipfs-gw.stargaze-apis.com/ipfs/QmImg/x.png");
    assert.equal(k42.paid?.amount, "250", "250 STARS, frais de réseau retirés");
    assert.equal(items.find((n) => n.tokenId === "3")!.minted, true);
    assert.match(k42.url, /stargaze\.zone\/m\//);
  });

  test("EVM (Blockscout) : NFT par collection, images ipfs converties, pagination", async () => {
    let calls = 0;
    const f = async (url: string) => {
      calls++;
      const u = new URL(url);
      if (!u.searchParams.get("token_contract_address_hash")) return j({ items: [{ token: { address_hash: "0xABC", name: "Pudgy", type: "ERC-721" }, token_instances: [{ id: "1", image_url: null, metadata: { name: "Pudgy #1", image: "ipfs://QmP/1.png" } }] }], next_page_params: { token_contract_address_hash: "0xabc", token_type: "ERC-721" } });
      return j({ items: [{ token: { address_hash: "0xDEF", name: "Base Punks", type: "ERC-721" }, token_instances: [{ id: "9", image_url: "https://img/9.png", metadata: null }] }], next_page_params: null });
    };
    const items = await readEvmNfts(f, "https://base.blockscout.test", "base", "0xme");
    assert.equal(calls, 2);
    assert.deepEqual(items.map((n) => `${n.collectionName}:${n.name}:${n.image}`), ["Pudgy:Pudgy #1:https://ipfs-gw.stargaze-apis.com/ipfs/QmP/1.png", "Base Punks:Base Punks #9:https://img/9.png"]);
  });

  test("ipfs → web", () => {
    assert.equal(ipfsToHttp("ipfs://ipfs/Qm123/a.png"), "https://ipfs-gw.stargaze-apis.com/ipfs/Qm123/a.png");
    assert.equal(ipfsToHttp("https://x/y.png"), "https://x/y.png");
    assert.equal(ipfsToHttp("nimportequoi"), null);
    // Arweave (collections Stargaze récentes)
    assert.equal(ipfsToHttp("ar://AbC_123-xyz"), "https://arweave.net/AbC_123-xyz");
    assert.deepEqual(ipfsCandidates("ar://T1"), ["https://arweave.net/T1", "https://ar-io.net/T1", "https://permagate.io/T1"]);
  });

  test("fiche NFT : Arweave, passerelle suivante si la première échoue, lien qui est directement l'image", async () => {
    let tries = 0;
    const fetchFn = async (url: string) => {
      tries++;
      if (url.startsWith("https://arweave.net/")) return new Response("", { status: 504 });
      if (url === "https://ar-io.net/META") return new Response(JSON.stringify({ name: "Dragon #811", image: "ar://IMG", attributes: [{ trait_type: "Fond", value: "Or" }] }));
      if (url === "https://ar-io.net/PNG") return new Response("x", { headers: { "content-type": "image/png" } });
      return new Response("", { status: 404 });
    };
    const m = (await fetchNftMeta(fetchFn, "ar://META"))!;
    assert.equal(m.image, "ar://IMG");
    assert.deepEqual(m.traits, [{ type: "Fond", value: "Or" }]);
    assert.equal(tries, 2);
    assert.equal((await fetchNftMeta(fetchFn, "ar://PNG"))!.image, "ar://PNG");
  });

  test("une adresse Cosmos donne aussi son adresse Stargaze ; résultat mémorisé", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    let txQueries = 0;
    const base = stargazeFetch();
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async (url: string) => { if (url.includes("/txs")) txQueries++; return base(url); } });
    await app.repos.settings.set("node_rank:stargaze", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://rest.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const c = await app.nftCollection();
    assert.equal(c.items.length, 2);
    assert.match(c.sources.join(), /Stargaze · Keplr \(même clé\)/);
    const n = txQueries;
    await app.nftCollection();
    assert.equal(txQueries, n, "deuxième lecture servie par la mémoire");
  });

  test("NFT anciens (historique oublié par les nœuds) : retrouvés par l'indexeur, ou par une collection ajoutée à la main", async () => {
    const OLD = "stars1oldcollection0000000000000000000000000000000000000000xyz";
    const mk = (indexer: boolean) => async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql")) return indexer ? j({ data: { tokens: { tokens: [{ tokenId: "5", collection: { contractAddress: OLD } }] } } }) : new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: [] }); // nœud élagué : rien
      if (u.pathname.includes("/smart/")) {
        const m = dec(u.pathname);
        if (m.tokens) return j({ data: { tokens: u.pathname.includes(OLD) ? ["5"] : [] } });
        if (m.contract_info) return j({ data: { name: "Stargaze Punks" } });
        if (m.nft_info) return j({ data: { token_uri: null, extension: { name: "Punk #5", image: "ipfs://QmX/5.png" } } });
      }
      return new Response("", { status: 404 });
    };
    const info = { fromHistory: 0, fromIndexer: 0, fromManual: 0, checked: 0 };
    const a = await readStargazeNfts(mk(true), ["https://rest.test"], ME, { info });
    assert.deepEqual(a.map((n) => n.name), ["Punk #5"]);
    assert.equal(info.fromIndexer, 1);
    const b = await readStargazeNfts(mk(false), ["https://rest.test"], ME, { extraCollections: [OLD] });
    assert.deepEqual(b.map((n) => n.name), ["Punk #5"], "indexeur indisponible : la collection ajoutée à la main suffit");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: mk(false) });
    assert.deepEqual(await app.addNftCollection(`https://www.stargaze.zone/m/${OLD}/5`), { address: OLD });
    assert.ok("error" in await app.addNftCollection("n'importe quoi !"));
    const HUB = "cosmos1hubcollection000000000000000000000000000000000000000abc";
    assert.deepEqual(await app.addNftCollection(HUB), { address: HUB }, "collection migrée sur le Cosmos Hub");
  });

  test("lien avec nom court (…/m/dragonsgdao/811) : traduit par l'indexeur, sinon message clair", async () => {
    const HUB = "cosmos1dragons00000000000000000000000000000000000000000000abc";
    const ok = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async (url: string) =>
      url.includes("graphql") ? j({ data: { collection: { contractAddress: HUB } } }) : new Response("", { status: 404 }) });
    assert.deepEqual(await ok.addNftCollection("https://stargaze.zone/m/dragonsgdao/811"), { address: HUB });
    const ko = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async () => new Response("", { status: 403 }) });
    const r = await ko.addNftCollection("https://stargaze.zone/m/dragonsgdao/811");
    assert.ok("error" in r && /dragonsgdao/.test(r.error) && /cosmos1/.test(r.error));
  });

  test("Cosmos Hub : NFT Stargaze migrés lus sur l'adresse cosmos1… (même clé)", async () => {
    const HUB = "cosmos1hubcollection000000000000000000000000000000000000000abc";
    const cosmos = convertPrefix(ME, "cosmos")!;
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql")) return new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: [] });
      if (u.hostname === "hub.test" && u.pathname.includes("/smart/")) {
        const m = dec(u.pathname);
        if (m.tokens) return j({ data: { tokens: u.pathname.includes(HUB) && m.tokens.owner === cosmos ? ["811"] : [] } });
        if (m.contract_info) return j({ data: { name: "Dragons" } });
        if (m.nft_info) return j({ data: { token_uri: null, extension: { name: "Dragon #811", image: "ipfs://QmD/811.png" } } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.repos.settings.set("node_rank:stargaze", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://rest.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "stargaze", address: ME });
    await app.addNftCollection(HUB);
    const c = await app.nftCollection(true);
    assert.deepEqual(c.items.map((n) => `${n.chain}:${n.name}`), ["cosmoshub:Dragon #811"]);
    assert.match(c.items[0]!.url, /stargaze\.zone\/m\/cosmos1hub/);
  });

  test("Cosmos Hub, tout automatique : recensement des collections NFT du Hub (NFT distribués d'office, aucune trace dans l'historique)", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const NFT_A = "cosmos1dragonsaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const NFT_B = "cosmos1badkidsbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const CW20 = "cosmos1tokencccccccccccccccccccccccccccccccccccccccccccccccccc";
    const calls: string[] = [];
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      calls.push(u.pathname + u.search);
      if (u.hostname.startsWith("graphql")) return new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: [] });
      if (u.hostname !== "hub.test") return new Response("", { status: 404 });
      if (u.pathname === "/cosmwasm/wasm/v1/code") {
        // deux pages
        return u.searchParams.get("pagination.key") ? j({ code_infos: [{ code_id: "3" }], pagination: { next_key: null } }) : j({ code_infos: [{ code_id: "1" }, { code_id: "2" }], pagination: { next_key: "Ag==" } });
      }
      const m = /^\/cosmwasm\/wasm\/v1\/code\/(\d+)\/contracts$/.exec(u.pathname);
      if (m) return j({ contracts: m[1] === "1" ? [NFT_A, NFT_B] : m[1] === "2" ? [CW20] : [], pagination: { next_key: null } });
      if (u.pathname.includes("/smart/")) {
        const q = dec(u.pathname);
        const isNft = u.pathname.includes(NFT_A) || u.pathname.includes(NFT_B);
        if (!isNft) return new Response(JSON.stringify({ code: 2, message: "unknown variant" }), { status: 500 });
        if (q.num_tokens) return j({ data: { count: 500 } });
        if (q.tokens) return j({ data: { tokens: u.pathname.includes(NFT_A) && q.tokens.owner === cosmos ? ["811"] : [] } });
        if (q.contract_info) return j({ data: { name: "Dragons" } });
        if (q.nft_info) return j({ data: { token_uri: null, extension: { name: "Dragon #811", image: "ipfs://QmD/811.png" } } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.repos.settings.set("node_rank:stargaze", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://rest.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const seen: number[] = [];
    const c = await app.nftCollection(true, (p) => seen.push(p.items.length));
    assert.deepEqual(c.items.map((n) => `${n.chain}:${n.name}`), ["cosmoshub:Dragon #811"]);
    assert.ok(seen.includes(1), "NFT affiché dès que sa collection a répondu");
    assert.match(c.details!.join(), /2 recensée\(s\) sur la chaîne/);
    const census = JSON.parse((await app.settings())["nft_census:cosmoshub"]!);
    assert.deepEqual(census.codes, { "1": 1, "2": 0 }, "programme sans contrat : reclassé plus tard");
    // deuxième lecture le même jour : recensement réutilisé
    const n = calls.filter((x) => x.startsWith("/cosmwasm/wasm/v1/code")).length;
    await app.nftCollection(true);
    assert.equal(calls.filter((x) => x.startsWith("/cosmwasm/wasm/v1/code")).length, n);
  });

  test("NFT présent sur l'ancienne chaîne et sur le Hub : affiché une seule fois (Hub)", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const OLD = "stars1dragonsoldaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const NEW = "cosmos1dragonsnewaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql") || u.pathname.startsWith("/cosmwasm/wasm/v1/code")) return new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: [] });
      if (u.pathname.includes("/smart/")) {
        const q = dec(u.pathname);
        const mine = (u.hostname === "rest.test" && u.pathname.includes(OLD) && q.tokens?.owner === ME) || (u.hostname === "hub.test" && u.pathname.includes(NEW) && q.tokens?.owner === cosmos);
        if (q.tokens) return j({ data: { tokens: mine ? ["811"] : [] } });
        if (q.contract_info) return j({ data: { name: "Dragons" } });
        if (q.nft_info) return j({ data: { token_uri: null, extension: { name: "Dragon #811" } } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.repos.settings.set("node_rank:stargaze", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://rest.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "stargaze", address: ME });
    await app.addNftCollection(OLD); await app.addNftCollection(NEW);
    const c = await app.nftCollection(true);
    assert.deepEqual(c.items.map((n) => `${n.chain}:${n.name}`), ["cosmoshub:Dragon #811"]);
  });

  test("relecture : les NFT déjà connus restent affichés et enregistrés ; un réseau injoignable garde les siens", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const nft = (i: number) => ({ chain: "cosmoshub", collection: "cosmos1coll", collectionName: "Collection", tokenId: String(i), name: `#${i}` });
    await app.repos.settings.set("nft_cache", JSON.stringify({ at: 1, v: 7, items: [1, 2, 3].map(nft), errors: [], sources: [] }));
    const seen: number[] = [];
    const c = await app.nftCollection(true, (p) => seen.push(p.items.length));
    assert.ok(seen.length > 0 && seen.every((n) => n === 3), `jamais moins de 3 pendant la lecture : ${seen}`);
    assert.equal(c.items.length, 3, "Cosmos Hub injoignable : NFT connus gardés");
    assert.equal(JSON.parse((await app.settings()).nft_cache!).items.length, 3);
  });

  test("lecture mémorisée par une ancienne version d'Orbit : refaite tout de suite", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async () => new Response("", { status: 404 }) });
    await app.repos.settings.set("nft_cache", JSON.stringify({ at: Date.now(), items: [], errors: [], sources: [] }));
    assert.equal((await app.nftCached())!.at, 0);
    const c = await app.nftCollection();
    assert.equal(c.v, 7);
    assert.ok((await app.nftCached())!.at > 0);
  });

  test("toutes les chaînes : une adresse Keplr → NFT trouvés sur Osmosis (même clé) ; chaînes sans CosmWasm et adresses jamais utilisées ignorées sans alerte", async () => {
    const { COSMOS_CHAINS } = await import("../src/blockchain/cosmos/chains");
    const cosmos = convertPrefix(ME, "cosmos")!;
    const osmo = convertPrefix(ME, "osmo")!;
    const juno = convertPrefix(ME, "juno")!;
    const OSMO_NFT = "osmo1nftcollectionaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const JUNO_NFT = "juno1nftcollectionaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const hosts: Record<string, string> = {};
    for (const [net, ch] of Object.entries(COSMOS_CHAINS)) for (const e of ch.restEndpoints) hosts[new URL(e).hostname + new URL(e).pathname.replace(/\/$/, "")] = net;
    const netOf = (u: URL) => { for (const [h, n] of Object.entries(hosts)) if ((u.hostname + u.pathname).startsWith(h)) return n; return null; };
    const scanned: string[] = [];
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql")) return new Response("", { status: 403 });
      const net = netOf(u);
      const path = net ? (u.hostname + u.pathname).slice([...Object.keys(hosts)].find((h) => (u.hostname + u.pathname).startsWith(h))!.length) : u.pathname;
      if (path.endsWith("/txs")) return j({ tx_responses: [] });
      if (path.startsWith("/cosmos/auth/v1beta1/accounts/")) return path.endsWith(juno) ? new Response(JSON.stringify({ code: 5, message: "account not found" }), { status: 404 }) : j({ account: {} });
      if (net === "cosmoshub" && path === "/cosmwasm/wasm/v1/code") return j({ code_infos: [], pagination: {} }); // Hub : aucune collection ici
      if (net !== "osmosis" && net !== "juno") return new Response("Not Implemented", { status: 501 }); // pas de CosmWasm
      const nft = net === "osmosis" ? OSMO_NFT : JUNO_NFT;
      if (path === "/cosmwasm/wasm/v1/code") return j({ code_infos: [{ code_id: "7" }], pagination: {} });
      if (path === "/cosmwasm/wasm/v1/code/7/contracts") return j({ contracts: [nft], pagination: {} });
      if (path.includes("/smart/")) {
        const q = dec(path);
        if (q.num_tokens) return j({ data: { count: 3 } });
        if (q.tokens) { scanned.push(`${net}:${q.tokens.owner}`); return j({ data: { tokens: net === "osmosis" && q.tokens.owner === osmo ? ["1"] : [] } }); }
        if (q.contract_info) return j({ data: { name: "Osmo Frens" } });
        if (q.nft_info) return j({ data: { token_uri: null, extension: { name: "Fren #1" } } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const c = await app.nftCollection(true);
    assert.deepEqual(c.items.map((n) => `${n.chain}:${n.name}`), ["osmosis:Fren #1"]);
    assert.match(c.items[0]!.url, /mintscan\.io\/osmosis\/address\/osmo1nft/);
    assert.ok(!scanned.some((x) => x.startsWith("juno:")), "adresse jamais utilisée sur Juno : pas de vérification");
    assert.deepEqual(c.errors, [], "aucune alerte pour les chaînes sans NFT");
    const st = await app.settings();
    assert.equal(st["nft_census:akash"] ?? st["nft_census:celestia"], undefined, "chaîne sans CosmWasm : jamais interrogée");
  });

  test("Cosmos Hub muet : jamais classé « sans NFT », erreur affichée, état par chaîne ; NFT déjà trouvés gardés en cours de lecture", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn: async () => new Response("Not Implemented", { status: 501 }) });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const c = await app.nftCollection(true);
    assert.match(c.errors.join(), /Cosmos Hub : recensement des collections impossible/);
    assert.equal((await app.settings())["nft_census:cosmoshub"], undefined, "le Hub n'est jamais mis de côté");
    assert.match(c.status!["Cosmos Hub"]!, /collection/);
  });

  test("Hub : collection saturée réessayée, collection muette signalée ; NFT mis en vente (dans le contrat du marché) retrouvé ; traits lus", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const FLAKY = "cosmos1flakyaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const DEAD = "cosmos1deadaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const LISTED = "cosmos1listedaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const MARKET = "cosmos1marketplacecontract0000000000000000000000000000000000000";
    let flakyCalls = 0;
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql")) return new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) {
        const q = u.searchParams.get("query") ?? u.searchParams.get("events") ?? "";
        if (!q.startsWith("wasm.sender")) return j({ tx_responses: [] });
        return j({ tx_responses: [{ txhash: "L1", timestamp: "2026-06-01T10:00:00Z", events: [{ type: "wasm", attributes: [
          { key: "_contract_address", value: LISTED }, { key: "action", value: "send_nft" }, { key: "sender", value: cosmos }, { key: "recipient", value: MARKET }, { key: "token_id", value: "42" }] }] }] });
      }
      if (u.pathname === "/cosmwasm/wasm/v1/code") return j({ code_infos: [{ code_id: "1" }], pagination: {} });
      if (u.pathname === "/cosmwasm/wasm/v1/code/1/contracts") return j({ contracts: [FLAKY, DEAD, LISTED], pagination: {} });
      if (u.pathname === `/cosmwasm/wasm/v1/contract/${MARKET}`) return j({ contract_info: { label: "Stargaze Marketplace" } });
      if (u.pathname.includes("/smart/")) {
        const q = dec(u.pathname);
        if (q.num_tokens) return j({ data: { count: 10 } });
        if (u.pathname.includes(DEAD) && q.tokens) return new Response("", { status: 503 });
        if (u.pathname.includes(FLAKY) && q.tokens) return ++flakyCalls <= 2 ? new Response("", { status: 429 }) : j({ data: { tokens: ["7"] } });
        if (q.tokens) return j({ data: { tokens: [] } });
        if (q.owner_of) return j({ data: { owner: MARKET } });
        if (q.contract_info) return j({ data: { name: u.pathname.includes(FLAKY) ? "Flaky" : "Listed" } });
        if (q.nft_info) return j({ data: { token_uri: null, extension: { name: `NFT ${q.nft_info.token_id}`, attributes: [{ trait_type: "Fond", value: "Bleu" }] } } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    const c = await app.nftCollection(true);
    const got = c.items.map((n) => `${n.collectionName}:${n.name}${n.held ? ` [${n.held.label}]` : ""}`).sort();
    assert.deepEqual(got, ["Flaky:NFT 7", "Listed:NFT 42 [Stargaze Marketplace]"]);
    assert.deepEqual(c.items.find((n) => n.tokenId === "7")!.traits, [{ type: "Fond", value: "Bleu" }]);
    assert.match(c.errors.join(), /Cosmos Hub : 1 collection\(s\) sans réponse/);
    assert.match(c.status!["Cosmos Hub"]!, /1 sans réponse/);
  });

  test("contrat qui refuse « nft_info » et « limit: 100 » : variantes essayées ; message d'erreur du contrat gardé", async () => {
    const cosmos = convertPrefix(ME, "cosmos")!;
    const C = "cosmos1newcw721aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const D = "cosmos1brokenaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const err = (m: string) => new Response(JSON.stringify({ code: 2, message: m }), { status: 500 });
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.hostname.startsWith("graphql") || u.pathname.startsWith("/cosmwasm/wasm/v1/code")) return new Response("", { status: 403 });
      if (u.pathname.endsWith("/txs")) return j({ tx_responses: [] });
      if (u.pathname.includes("/smart/")) {
        const q = dec(u.pathname);
        if (u.pathname.includes(D)) return err("rpc error: code = Unknown desc = query wasm contract failed: Error parsing into type sg721::QueryMsg: unknown field `limit`");
        if (q.tokens) return q.tokens.limit === 100 ? err("query wasm contract failed: limit too high") : j({ data: { tokens: q.tokens.owner === cosmos ? ["5"] : [] } });
        if (q.nft_info) return err("query wasm contract failed: unknown variant `nft_info`");
        if (q.all_nft_info) return j({ data: { access: { owner: cosmos }, info: { token_uri: null, extension: { name: "Neuf #5", image: "ar://IMG5" } } } });
        if (q.contract_info) return j({ data: { name: "Neuf" } });
      }
      return new Response("", { status: 404 });
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), priceProviders: () => [], fetchFn });
    await app.repos.settings.set("node_rank:cosmoshub", JSON.stringify({ at: Date.now(), v: 3, endpoints: ["https://hub.test"], probes: [] }));
    await app.addWallet({ name: "Keplr", network: "cosmoshub", address: cosmos });
    await app.addNftCollection(C); await app.addNftCollection(D);
    const c = await app.nftCollection(true);
    const n = c.items.find((x) => x.tokenId === "5")!;
    assert.equal(n.name, "Neuf #5");
    assert.equal(n.imageUri, "ar://IMG5");
    assert.match(c.details!.join("\n"), /unknown field `limit`/, "le rapport dit pourquoi le contrat refuse");
  });
});
