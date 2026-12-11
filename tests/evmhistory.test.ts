import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

const ME = "0x5a4f17291f5ec57ecdb6033ab595c60614520e41";
const BINANCE = "0x28c6c06298d514db089934071355e5743bf21d60", LIDO = "0xae7ab96520de3a18e5e111b5eaab095312d7fe84", ZERO = "0x0000000000000000000000000000000000000000";
const W18 = (x: string) => (BigInt(Math.round(Number(x) * 1e6)) * 10n ** 12n).toString();
const H = (n: number) => "0x" + String(n).repeat(64).slice(0, 64);
const STETH = { address_hash: LIDO, symbol: "stETH", decimals: "18", type: "ERC-20", reputation: "ok" };
const txs = [
  { hash: H(1), timestamp: "2025-03-13T18:20:00Z", block_number: 100, from: { hash: BINANCE }, to: { hash: ME }, value: W18("3.52"), fee: { value: "0" }, status: "ok" },
  { hash: H(2), timestamp: "2025-03-13T18:53:00Z", block_number: 101, from: { hash: ME }, to: { hash: LIDO }, value: W18("3.5"), fee: { value: W18("0.002") }, status: "ok" },
  { hash: H(3), timestamp: "2025-11-02T08:36:00Z", block_number: 200, from: { hash: ME }, to: { hash: LIDO }, value: "0", fee: { value: W18("0.0001") }, status: "ok" },
  { hash: H(4), timestamp: "2025-11-03T08:00:00Z", block_number: 210, from: { hash: ME }, to: { hash: LIDO }, value: "0", fee: { value: W18("0.0003") }, status: "error" },
];
const transfers = [
  { transaction_hash: H(2), timestamp: "2025-03-13T18:53:00Z", block_number: 101, from: { hash: ZERO }, to: { hash: ME }, token: STETH, total: { value: W18("3.4999"), decimals: "18" } },
  { transaction_hash: H(3), timestamp: "2025-11-02T08:36:00Z", block_number: 200, from: { hash: ME }, to: { hash: "0xc3fb3546e8b15bb973b837d64fc9c8253a3cd08c" }, token: STETH, total: { value: W18("1"), decimals: "18" } },
  // empoisonnement : 0 stETH « envoyé » depuis ton adresse par un escroc
  { transaction_hash: H(5), timestamp: "2025-11-02T08:40:00Z", block_number: 201, from: { hash: ME }, to: { hash: "0x83ae2453798282b8566599824706bd722d7a497f" }, token: STETH, total: { value: "0", decimals: "18" } },
  // token de spam reçu
  { transaction_hash: H(6), timestamp: "2025-11-04T08:00:00Z", block_number: 220, from: { hash: "0x" + "9".repeat(40) }, to: { hash: ME }, token: { address_hash: "0x" + "8".repeat(40), symbol: "FREE-ETH.com", decimals: "18", type: "ERC-20", reputation: "scam" }, total: { value: W18("1000"), decimals: "18" } },
];
const internals = [{ transaction_hash: H(7), timestamp: "2026-01-10T10:00:00Z", block_number: 300, from: { hash: "0x4be367f1cce65302e16aaf710c661b2596933d6b" }, to: { hash: ME }, value: W18("0.5"), success: true }];
let reads = 0;
const fetchFn = async (url: string) => {
  const u = new URL(url); const j = (o: unknown) => new Response(JSON.stringify(o));
  if (u.host === "eth.blockscout.com") {
    reads++;
    if (u.pathname.endsWith("/token-balances")) return j([]);
    if (u.pathname.endsWith("/transactions")) return j({ items: [...txs].reverse(), next_page_params: null });
    if (u.pathname.endsWith("/token-transfers")) return j({ items: [...transfers].reverse(), next_page_params: null });
    if (u.pathname.endsWith("/internal-transactions")) return j({ items: internals, next_page_params: null });
  }
  if (url.includes("rpc")) return j({ jsonrpc: "2.0", id: 1, result: "0x0" });
  return new Response("", { status: 503 });
};

describe("Historique Ethereum lu directement (Blockscout)", () => {
  test("arrivée, ETH → stETH chez Lido, envoi, retrait Lido, échec ; spam et empoisonnement ignorés ; incrémental", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41" });
    await app.syncWallet(w.id);
    const got = (await app.transactions()).filter((t) => t.walletId === w.id);
    const sig = got.map((t) => `${t.type}:${t.asset}${t.counterAsset ? "→" + t.counterAsset : ""}:${t.quantity}`).sort();
    assert.ok(sig.includes("TRANSFER_IN:eth:3.52"), "arrivée du retrait Binance");
    assert.ok(got.some((t) => t.type === "SWAP" && t.asset === "eth" && t.counterAsset === "steth" && t.counterQuantity === "3.4999"), "ETH → stETH chez Lido = un échange");
    assert.ok(sig.includes("TRANSFER_OUT:steth:1"), "envoi de 1 stETH");
    assert.ok(sig.includes("TRANSFER_IN:eth:0.5"), "ETH reçus d'un contrat (retrait Lido)");
    assert.ok(got.some((t) => t.type === "FEE" && t.notes?.includes("échouée")), "transaction échouée : seuls les frais");
    assert.ok(!got.some((t) => t.txHash === H(5)), "empoisonnement (0 token) ignoré");
    assert.ok(!got.some((t) => /free/i.test(t.asset)), "token de spam ignoré");
    // seconde synchro : rien de nouveau, pas de doublon
    const n = got.length;
    await app.syncWallet(w.id);
    assert.equal((await app.transactions()).filter((t) => t.walletId === w.id).length, n, "incrémental : aucun doublon");
  });

  test("déjà importée depuis Ledger Live : la transaction lue sur la blockchain n'est pas ajoutée une seconde fois", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "Ethereum 1", network: "ethereum", address: "0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41" });
    await app.repos.imports.create("ll", "ledger.csv", 1);
    await app.repos.transactions.insertMany([{ ...tx("SWAP", "eth", "3.5", { walletId: w.id, counterAsset: "steth", counterQuantity: "3.4999", timestamp: "2025-03-13T18:53:00.000Z" }), source: "import:ledger", importBatchId: "ll", externalId: "ledger:lido", txHash: H(2).toUpperCase() }]);
    await app.syncWallet(w.id);
    const lido = (await app.transactions()).filter((t) => t.txHash?.toLowerCase() === H(2));
    assert.equal(lido.length, 1, "une seule version de la conversion Lido");
    assert.equal(lido[0]!.source, "import:ledger", "la version importée est conservée");
  });
});
