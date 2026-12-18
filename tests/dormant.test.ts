import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import "./helpers";
import { convertPrefix } from "../src/blockchain/cosmos/bech32";

describe("Synchro : rien de relu inutilement", () => {
  test("chaîne vide et inactive, déjà vérifiée aujourd'hui : sautée dans une synchro complète, vérifiée si demandée", async () => {
    const hosts: string[] = [];
    const fetchFn = async (url: string) => { hosts.push(new URL(url).host + new URL(url).pathname); return new Response("", { status: 503 }); };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Juno", network: "juno", address: convertPrefix("cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", "juno")! });
    await app.repos.wallets.markSynced(w.id, "100"); // vérifiée il y a un instant, aucun solde
    // vérification RÉUSSIE il y a un instant (seul un succès compte)
    await app.repos.settings.set(`sync_status:${w.id}`, JSON.stringify({ ok: true, at: new Date().toISOString(), message: "0 nouvelle transaction" }));
    hosts.length = 0;
    await app.syncAll();
    assert.ok(!hosts.some((h) => h.includes("/cosmos/")), `synchro complète : chaîne inactive sautée (${hosts.length} requêtes)`);
    hosts.length = 0;
    await app.syncAll(undefined, undefined, [w.id]);
    assert.ok(hosts.length > 0, "synchro demandée sur ce wallet : vérifiée");
  });

  test("wallet de tips vide et inactif : TOUJOURS vérifié dans une synchro complète (un don peut arriver à tout moment)", async () => {
    const hosts: string[] = [];
    const fetchFn = async (url: string) => { hosts.push(new URL(url).host + new URL(url).pathname); return new Response("", { status: 503 }); };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Tips", network: "juno", address: convertPrefix("cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", "juno")! });
    await app.setTipWallet(w.id, true);
    await app.repos.wallets.markSynced(w.id, "100");
    await app.repos.settings.set(`sync_status:${w.id}`, JSON.stringify({ ok: true, at: new Date().toISOString(), message: "0 nouvelle transaction" }));
    hosts.length = 0;
    const seen: string[] = [];
    const off = app.onProgress((p) => { for (const x of p.wallets) if (!seen.includes(x.name)) seen.push(x.name); });
    await app.syncAll();
    off();
    assert.ok(hosts.some((h) => h.includes("/cosmos/")), "wallet de tips lu malgré son inactivité");
    assert.ok(seen.includes("Tips"));
  });

  test("wallet vide sauté : quand même affiché dans la progression (« déjà vérifié aujourd'hui »)", async () => {
    const fetchFn = async () => new Response("", { status: 503 });
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Juno vide", network: "juno", address: convertPrefix("cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", "juno")! });
    await app.repos.wallets.markSynced(w.id, "100");
    await app.repos.settings.set(`sync_status:${w.id}`, JSON.stringify({ ok: true, at: new Date().toISOString(), message: "0 nouvelle transaction" }));
    const steps = new Map<string, string>();
    const off = app.onProgress((p) => { for (const x of p.wallets) steps.set(x.name, x.step); });
    await app.syncAll();
    off();
    assert.match(steps.get("Juno vide") ?? "", /déjà vérifié aujourd'hui/);
  });
});
