import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { setRetryDelayScale } from "../src/blockchain/common/connector";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { convertPrefix } from "../src/blockchain/cosmos/bech32";

const HUB = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
describe("Chaînes arrêtées", () => {
  test("Comdex et Elys : jamais proposées ; un wallet existant est retiré", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const nets = (await app.keplrAddresses(HUB)).map((c) => c.network);
    assert.ok(!nets.includes("comdex") && !nets.includes("elys"), "pas proposées");
    assert.ok(nets.includes("osmosis"));
    assert.ok(!app.networks().some((n) => n.id === "elys"), "pas dans la liste « Ajouter un wallet »");
    await app.repos.wallets.insert({ id: "e", name: "Keplr · Elys", network: "elys", address: convertPrefix(HUB, "elys")!, isOwned: true, createdAt: new Date().toISOString(), lastSync: null, syncCursor: null });
    assert.equal(await app.retireDeadChains(), 1);
    assert.ok(!(await app.repos.wallets.all()).some((w) => w.network === "elys"), "wallet retiré");
  });

  test("Stargaze, Evmos, Umee (fermées en 2026) : plus proposées ; wallet retiré avec une notification claire, fermable", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const nets = (await app.keplrAddresses(HUB)).map((c) => c.network);
    for (const n of ["stargaze", "umee"]) assert.ok(!nets.includes(n), `${n} pas proposée`);
    await app.repos.wallets.insert({ id: "s", name: "Keplr · Stargaze", network: "stargaze", address: convertPrefix(HUB, "stars")!, isOwned: true, createdAt: new Date().toISOString(), lastSync: null, syncCursor: null });
    assert.equal(await app.retireDeadChains(), 1);
    const n = await app.deadChainNotices();
    assert.equal(n.length, 1);
    assert.equal(n[0]!.name, "Stargaze");
    assert.deepEqual(n[0]!.wallets, ["Keplr · Stargaze"]);
    assert.match(n[0]!.note ?? "", /Cosmos Hub/);
    await app.dismissDeadChainNotice("stargaze");
    assert.equal((await app.deadChainNotices()).length, 0, "fermée : plus affichée");
  });

  test("chaîne vide en échec pendant plus de 7 jours (3 synchros) pendant que les autres répondent : retirée ; jamais si tout échoue (pas d'internet)", async () => {
    setRetryDelayScale(0); // pas d'attente entre les essais dans ce test
    const j = (o: unknown) => new Response(JSON.stringify(o));
    let offline = false;
    const fetchFn = async (url: string) => {
      if (offline) throw new TypeError("Failed to fetch");
      const u = new URL(url);
      if (/juno/.test(u.host + u.pathname)) throw new TypeError("Failed to fetch"); // Juno : injoignable
      if (u.pathname.includes("/blocks/latest")) return j({ block: { header: { height: "100" } } });
      if (u.pathname.includes("/cosmos/tx/v1beta1/txs")) return j({ tx_responses: [], pagination: { total: "0" } });
      // la Hub a un solde (comme en vrai) : elle n'est jamais « inactive »
      if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: "uatom", amount: "1000000" }] });
      if (u.pathname.includes("/delegations") || u.pathname.includes("/unbonding") || u.pathname.includes("/rewards")) return j({ delegation_responses: [], unbonding_responses: [], rewards: [], total: [] });
      return j({});
    };
    let T = Date.parse("2026-12-01T10:00:00Z");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [], now: () => T });
    await app.addWallet({ name: "Hub", network: "cosmoshub", address: HUB });
    const juno = await app.addWallet({ name: "Juno", network: "juno", address: convertPrefix(HUB, "juno")! });
    // tout échoue (pas d'internet) : rien n'est retiré
    offline = true;
    await app.syncAll(); await app.syncAll();
    assert.ok((await app.repos.wallets.all()).some((x) => x.id === juno.id), "pas d'internet : rien de retiré");
    offline = false;
    await app.syncAll();
    assert.ok((await app.repos.wallets.all()).some((x) => x.id === juno.id), "un seul échec : encore là");
    await app.syncAll();
    assert.ok((await app.repos.wallets.all()).some((x) => x.id === juno.id), "deux échecs le même jour : encore là (peut-être une pause de la chaîne)");
    T += 8 * 86400_000;
    await app.syncAll();
    assert.ok(!(await app.repos.wallets.all()).some((x) => x.id === juno.id), "toujours en échec 8 jours après : retiré");
    assert.ok(!(await app.keplrAddresses(HUB)).some((c) => c.network === "juno"), "plus proposé non plus");
    // rajouter l'adresse la réactive
    await app.addWallet({ name: "Juno", network: "juno", address: convertPrefix(HUB, "juno")! });
    assert.ok((await app.repos.wallets.all()).some((x) => x.network === "juno"), "réactivée en rajoutant l'adresse");
    setRetryDelayScale(1);
  });

  test("Hub arrêté quelques heures pour une mise à jour : jamais retiré (tu y as des ATOM) ; une chaîne retirée par erreur revient quand elle repart", async () => {
    setRetryDelayScale(0);
    const j = (o: unknown) => new Response(JSON.stringify(o));
    let hubDown = false;
    let T = Date.parse("2026-12-01T10:00:00Z");
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      const hub = /cosmos|hub/.test(u.host + u.pathname) && !/osmo/.test(u.host);
      if (hubDown && hub) throw new TypeError("Failed to fetch");
      if (u.pathname.includes("/blocks/latest")) return j({ block: { header: { height: "100", time: new Date(T - 60_000).toISOString() } } });
      if (u.pathname.includes("/cosmos/tx/v1beta1/txs")) return j({ tx_responses: [], pagination: { total: "0" } });
      if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: hub ? "uatom" : "uosmo", amount: "1000000" }] });
      if (u.pathname.includes("/delegations") || u.pathname.includes("/unbonding") || u.pathname.includes("/rewards")) return j({ delegation_responses: [], unbonding_responses: [], rewards: [], total: [] });
      return j({});
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [], now: () => T });
    const hub = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: HUB });
    await app.addWallet({ name: "Osmosis", network: "osmosis", address: convertPrefix(HUB, "osmo")! });
    await app.syncAll(); // soldes connus
    hubDown = true;
    for (let i = 0; i < 4; i++) { T += 3 * 86400_000; await app.syncAll(); }
    assert.ok((await app.repos.wallets.all()).some((x) => x.id === hub.id), "le Hub (avec un solde) n'est jamais retiré");
    // ancienne version : Hub retiré par erreur → revient dès qu'il produit de nouveau des blocs
    await app.repos.settings.set("dead_chain:cosmoshub", "1");
    await app.retireDeadChains();
    assert.ok(!(await app.repos.wallets.all()).some((x) => x.id === hub.id));
    hubDown = false;
    await app.syncAll();
    await app.reviving; // vérifiée en arrière-plan (ne retarde plus la synchro)
    assert.ok((await app.repos.wallets.all()).some((x) => x.id === hub.id), "revenu avec la chaîne");
    setRetryDelayScale(1);
  });

  test("bouton « Retirer » : la chaîne est retirée tout de suite", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    await app.addWallet({ name: "Kujira", network: "kujira", address: convertPrefix(HUB, "kujira")! });
    assert.equal(await app.retireNetwork("kujira"), 1);
    assert.ok(!(await app.repos.wallets.all()).some((x) => x.network === "kujira"));
  });
});
