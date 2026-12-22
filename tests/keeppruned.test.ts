import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp, keepPruned } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

const ME = bech32Encode("cosmos", Uint8Array.from({ length: 20 }, (_, i) => i + 31));
const ev = (type: string, a: Record<string, string>) => ({ type, attributes: Object.entries(a).map(([key, value]) => ({ key, value })) });
const recent = { height: "900", txhash: "RECENT", code: 0, timestamp: "2026-06-01T00:00:00Z", tx: { body: { messages: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: "cosmos1other", to_address: ME }] } }, events: [ev("coin_received", { receiver: ME, amount: "2000000uatom" })] };

function setup(history: "ok" | "down") {
  const fetchFn = async (url: string) => {
    const u = new URL(url);
    const j = (o: unknown) => new Response(JSON.stringify(o));
    if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: "1000" } } });
    if (u.pathname.endsWith("/txs")) {
      if (history === "down") return new Response("boom", { status: 500 });
      return j({ tx_responses: (u.searchParams.get("query") ?? "").includes("transfer.recipient") ? [recent] : [] });
    }
    if (u.pathname.includes("/bank/v1beta1/balances")) return j({ balances: [{ denom: "uatom", amount: "7000000" }] });
    return j({});
  };
  return new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn, priceProviders: () => [] });
}
const old = (walletId: string) => ({ id: "sync:2022", walletId, timestamp: "2022-03-01T00:00:00.000Z", type: "TRANSFER_IN" as const, asset: "atom", quantity: "5", currency: "EUR" as const, status: "OK" as const, source: "sync:cosmoshub", externalId: "OLD2022:0", txHash: "OLD2022" });

describe("Relecture complète : l'historique ancien n'est jamais perdu", () => {
  test("une transaction de 2022 que les serveurs n'ont plus est conservée", async () => {
    const app = setup("ok");
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.repos.transactions.insertMany([old(w.id)]);
    await app.resyncFromScratch(w.id);
    const txs = (await app.transactions()).filter((t) => t.walletId === w.id);
    const kept = txs.find((t) => t.txHash === "OLD2022");
    assert.ok(kept, "la transaction de 2022 est toujours là");
    assert.match(kept!.notes ?? "", /Conservée par Orbit/);
    assert.ok(txs.some((t) => t.txHash === "RECENT"), "la récente est re-téléchargée");
  });

  test("historique illisible : rien n'est supprimé", async () => {
    const app = setup("down");
    const w = await app.addWallet({ name: "Hub", network: "cosmoshub", address: ME });
    await app.repos.transactions.insertMany([old(w.id)]);
    await app.resyncFromScratch(w.id).catch(() => null);
    assert.ok((await app.repos.transactions.all()).some((t) => t.txHash === "OLD2022"));
  });

  test("règle : écartée dans la période encore couverte, gardée avant", () => {
    const t = (id: string, ts: string) => ({ ...old("w"), id, txHash: id, timestamp: ts });
    const fresh = [t("B", "2025-01-01T00:00:00.000Z")];
    const r = keepPruned([t("A", "2023-01-01T00:00:00.000Z"), t("S", "2025-06-01T00:00:00.000Z"), t("B", "2025-01-01T00:00:00.000Z")], fresh);
    assert.deepEqual(r.map((x) => x.id), ["A"]);
    assert.deepEqual(keepPruned([t("A", "2023-01-01T00:00:00.000Z")], [], undefined, undefined).map((x) => x.id), ["A"], "serveur muet : tout est gardé");
    assert.deepEqual(keepPruned([t("S", "2026-01-01T00:00:00.000Z")], [], undefined, "2026-01-01T00:00:00.000Z").length, 0, "spam vu par le serveur puis écarté : pas ressuscité");
  });
});
