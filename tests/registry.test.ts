import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CHAIN_DEFS, COSMOS_CHAINS, BASE_DENOMS, HOME_CHAIN, sameKeyChains, ethKeyChains, ownKeyChains } from "../src/blockchain/cosmos/chains";
import { PortfolioApp, detectNetwork } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { explorerTxUrl } from "../src/services/explorers";

describe("Registre des chaînes Keplr", () => {
  test("cohérent : préfixes, réseaux et identifiants uniques, décimales plausibles", () => {
    const uniq = (xs: string[]) => new Set(xs).size === xs.length;
    assert.ok(uniq(CHAIN_DEFS.map((d) => d.prefix)), "préfixes uniques");
    assert.ok(uniq(CHAIN_DEFS.map((d) => d.network)), "réseaux uniques");
    assert.ok(uniq(CHAIN_DEFS.map((d) => d.chainId)), "chain-id uniques");
    for (const d of CHAIN_DEFS) {
      assert.ok([6, 8, 18].includes(d.exponent), `${d.network} : décimales ${d.exponent}`);
      assert.equal(d.denom.startsWith("a") && d.denom.length > 3 ? 18 : d.exponent, d.exponent, `${d.network} : préfixe « a » ⇒ 18 décimales`);
      assert.equal(BASE_DENOMS[d.denom]!.assetId, d.asset);
      assert.equal(HOME_CHAIN[d.denom], d.chainId);
      assert.ok(COSMOS_CHAINS[d.network]!.restEndpoints.every((u) => u.startsWith("https://")));
    }
    assert.ok(sameKeyChains().length >= 18 && ethKeyChains().some((c) => c.network === "injective") && ownKeyChains().some((c) => c.network === "terra2"));
  });

  test("adresse détectée d'après le préfixe, lien Mintscan", () => {
    assert.equal(detectNetwork("inj1tf83w2gltmzhandkqvatt9wxqc29yrjpedtjzu"), "injective");
    assert.equal(explorerTxUrl("injective", "ABC"), "https://www.mintscan.io/injective/tx/ABC");
  });
});

describe("Ajouter des chaînes Keplr", () => {
  const mk = (fetchFn: (u: string) => Promise<Response> = async () => new Response("", { status: 503 })) => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, priceProviders: () => [] });

  test("Injective, Dymension, Canto calculés (Evmos, arrêtée, n'est plus proposée) depuis l'adresse 0x du même compte", async () => {
    const list = await mk().ethKeyAddresses("0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41");
    const by = Object.fromEntries(list.map((c) => [c.network, c.address]));
    assert.equal(by.injective, "inj1tf83w2gltmzhandkqvatt9wxqc29yrjpedtjzu");
    assert.equal(by.dymension, "dym1tf83w2gltmzhandkqvatt9wxqc29yrjppess42");
    assert.ok(by.canto!.startsWith("canto1"));
  });

  test("ajout d'un wallet Injective", async () => {
    const app = mk();
    const w = await app.addWallet({ name: "Keplr · Injective", network: "injective", address: "inj1tf83w2gltmzhandkqvatt9wxqc29yrjpedtjzu" });
    assert.equal(w.network, "injective");
    await assert.rejects(app.addWallet({ name: "x", network: "cosmoshub", address: "inj1tf83w2gltmzhandkqvatt9wxqc29yrjpedtjzu" }), /réseau Injective/);
  });

  test("détection des chaînes utilisées : seules celles qui détiennent quelque chose", async () => {
    const app = mk(async (u) => {
      if (u.includes("osmo1") && u.includes("/balances/")) return new Response(JSON.stringify({ balances: [{ denom: "uosmo", amount: "5" }] }));
      if (u.includes("juno1") && u.includes("/delegations/")) return new Response(JSON.stringify({ delegation_responses: [{ balance: { denom: "ujuno", amount: "9" } }] }));
      if (u.includes("/balances/")) return new Response(JSON.stringify({ balances: [] }));
      if (u.includes("/delegations/")) return new Response(JSON.stringify({ delegation_responses: [] }));
      return new Response("", { status: 404 });
    });
    const list = (await app.keplrAddresses("cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu")).filter((c) => ["osmosis", "juno", "akash"].includes(c.network));
    const r = await app.detectActiveChains(list);
    assert.deepEqual(Object.fromEntries(r), { osmosis: "active", juno: "active", akash: "empty" });
  });
});
