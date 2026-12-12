import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

// adresses INVENTÉES (20 octets fixes)
const BYTES = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
const COSMOS = bech32Encode("cosmos", BYTES);
const OSMO = bech32Encode("osmo", BYTES);
const HEX = "0x" + [...BYTES].map((b) => b.toString(16).padStart(2, "0")).join("");

// faux réseau : Osmosis et Nolus « utilisées », Ethereum « utilisée », le reste vide ; Neutron sans module de staking
const fake = (async (url: string, init?: RequestInit) => {
  const u = String(url);
  if (init?.method === "POST") {
    const m = JSON.parse(String(init.body)).method;
    const used = u.includes("ethereum");
    return new Response(JSON.stringify({ result: used && m === "eth_getTransactionCount" ? "0x3" : "0x0" }), { status: 200 });
  }
  if (u.includes("/bank/v1beta1/balances/")) {
    const used = u.includes("osmo1") || u.includes("nolus1");
    return new Response(JSON.stringify({ balances: used ? [{ denom: "u", amount: "1" }] : [] }), { status: 200 });
  }
  if (u.includes("/staking/v1beta1/delegations/")) return new Response("not implemented", { status: 501 });
  return new Response("", { status: 503 });
}) as never;

const mk = () => new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fake });

describe("Ajout d'un wallet en une fois", () => {
  test("cosmos1… ou osmo1… → toutes les chaînes de la même clé, Nolus compris", async () => {
    const app = mk();
    for (const input of [COSMOS, OSMO]) {
      const c = await app.walletCandidates(input);
      const nets = c.map((x) => x.network);
      for (const n of ["cosmoshub", "osmosis", "neutron", "stride", "nolus", "celestia"]) assert.ok(nets.includes(n), `${n} proposée depuis ${input.slice(0, 5)}`);
      assert.equal(c.find((x) => x.network === "osmosis")!.address, OSMO);
      assert.ok(c.every((x) => x.family === "cosmos" && x.detect));
    }
  });

  test("0x… → réseaux EVM + chaînes à clé Ethereum (Injective…), même adresse dérivée", async () => {
    const app = mk();
    const c = await app.walletCandidates(HEX);
    assert.ok(c.some((x) => x.network === "ethereum" && x.address === HEX));
    assert.equal(c.find((x) => x.network === "injective")!.address, bech32Encode("inj", BYTES));
    // et depuis l'adresse inj1… : on retrouve le même 0x
    const c2 = await app.walletCandidates(bech32Encode("inj", BYTES));
    assert.equal(c2.find((x) => x.network === "ethereum")!.address, HEX);
  });

  test("bc1… → ce seul réseau, sans détection", async () => {
    const c = await mk().walletCandidates("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
    assert.equal(c.length, 1);
    assert.equal(c[0]!.network, "bitcoin");
    assert.equal(c[0]!.detect, false);
  });

  test("détection : utilisée / vide ; une chaîne sans module de staking n'est PAS « injoignable »", async () => {
    const app = mk();
    const c = [...(await app.walletCandidates(COSMOS)), ...(await app.walletCandidates(HEX)).filter((x) => x.family === "evm")];
    const st = new Map<string, string>();
    await app.detectUsage(c, (n, s) => st.set(n, s));
    assert.equal(st.get("osmosis"), "active");
    assert.equal(st.get("nolus"), "active");
    assert.equal(st.get("neutron"), "empty", "Neutron répond (pas de staking) : vide, pas injoignable");
    assert.equal(st.get("ethereum"), "active");
    assert.equal(st.get("base"), "empty");
  });

  test("déjà ajoutée : reconnue", async () => {
    const app = mk();
    await app.addWallet({ name: "", network: "osmosis", address: OSMO });
    const c = await app.walletCandidates(COSMOS);
    assert.equal(c.find((x) => x.network === "osmosis")!.already, true);
    assert.equal(c.find((x) => x.network === "cosmoshub")!.already, false);
  });
});
