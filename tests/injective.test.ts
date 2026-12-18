import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { explorerToTxResponse, peggyDeposits, readInjectiveHistory } from "../src/blockchain/cosmos/injective-explorer";
import { parseCosmosTx } from "../src/blockchain/cosmos/tx-parser";

// Réponses réelles de l'indexeur Injective (format), adresses / hash / montants INVENTÉS
const fx = JSON.parse(readFileSync(new URL("./fixtures/injective-explorer.json", import.meta.url), "utf8")) as { address: string; data: Record<string, unknown>[] };

const parse = (r: ReturnType<typeof explorerToTxResponse>) =>
  parseCosmosTx(r, { network: "injective", walletId: "w", address: fx.address, currency: "EUR", ownedAccounts: new Map(), resolveDenom: (d) => (d === "inj" ? { assetId: "inj", exponent: 18 } : d.startsWith("peggy0xdAC17") ? { assetId: "usdt", exponent: 6 } : null) }).transactions;

test("Indexeur Injective : chaque type d'opération est reconnu (Peggy, staking, rewards, transferts, contrats)", () => {
  const txs = peggyDeposits(fx.data.map((t) => explorerToTxResponse(t as never)), fx.address);
  const kinds = new Map(txs.map((r) => [(r.tx?.body?.messages ?? []).map((m) => m["@type"].split(".").pop()).join("+"), parse(r).map((x) => x.type).join(",")]));
  assert.equal(kinds.get("MsgSendToEth"), "TRANSFER_OUT");
  assert.equal(kinds.get("MsgDepositClaim"), "TRANSFER_IN");
  assert.equal(kinds.get("MsgWithdrawDelegatorReward"), "STAKING_REWARD,FEE");
  assert.equal(kinds.get("MsgDelegate"), "DELEGATE");
  assert.equal(kinds.get("MsgUndelegate"), "STAKING_REWARD,UNDELEGATE");
  assert.equal(kinds.get("MsgSend"), "TRANSFER_OUT");
  assert.equal(kinds.get("MsgExecuteContractCompat"), "TRANSFER_IN");
  const r = explorerToTxResponse(fx.data[0] as never);
  assert.match(r.timestamp, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.match(r.txhash, /^[0-9A-F]{64}$/);
});

test("Pont Peggy : un dépôt voté par plusieurs validateurs = une seule réception, au dernier vote", () => {
  const vote = (h: number, orch: string) => ({ height: String(h), txhash: `V${h}`, code: 0, timestamp: `2025-01-0${h - 99}T00:00:00Z`, tx: { body: { messages: [{ "@type": "/injective.peggy.v1.MsgDepositClaim", event_nonce: "42", token_contract: "0xe28b3B32B6c345A34Ff64674606124Dd5Aceca30", amount: "5000000000000000000", cosmos_receiver: fx.address, orchestrator: orch }] } }, events: [] });
  const out = peggyDeposits([vote(100, "a"), vote(102, "b"), vote(101, "c")], fx.address);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.height, "102");
  const t = parse(out[0]!);
  assert.deepEqual(t.map((x) => [x.type, x.asset, x.quantity]), [["TRANSFER_IN", "inj", "5"]]);
  // dépôt destiné à quelqu'un d'autre : ignoré
  assert.equal(peggyDeposits([{ ...vote(100, "a"), tx: { body: { messages: [{ "@type": "/injective.peggy.v1.MsgDepositClaim", event_nonce: "7", cosmos_receiver: "inj1autre", amount: "1", token_contract: "0x0" }] } } }], fx.address).filter((x) => x.txhash.startsWith("PEGGY")).length, 0);
});

test("Pagination : pages de 100, arrêt au curseur, au-delà de 5 000 reprise sous le plus ancien bloc", async () => {
  const all = Array.from({ length: 5250 }, (_, i) => ({ block_number: 10000 - i, block_unix_timestamp: 1700000000000 + (10000 - i) * 1000, hash: (10000 - i).toString(16).padStart(64, "0"), code: 0, messages: [], logs: [] }));
  const seen: string[] = [];
  const fetchFn = async (url: string) => {
    const u = new URL(url);
    seen.push(u.search);
    const skip = Number(u.searchParams.get("skip")), before = Number(u.searchParams.get("before") || "Infinity"), limit = Number(u.searchParams.get("limit"));
    const rows = all.filter((t) => t.block_number < before);
    if (skip >= 5000) return new Response("", { status: 400 });
    return new Response(JSON.stringify({ paging: { total: Math.min(5000, rows.length) }, data: rows.slice(skip, skip + limit) }));
  };
  const full = await readInjectiveHistory(fetchFn as never, fx.address, 0);
  assert.equal(full.length, 5250);
  assert.ok(seen.some((s) => s.includes("before=")), "reprise sous le plus ancien bloc");
  assert.equal(full[0]!.height, String(10000 - 5249));
  seen.length = 0;
  const recent = await readInjectiveHistory(fetchFn as never, fx.address, 9950);
  assert.equal(recent.length, 50);
  assert.equal(seen.length, 1, "une seule page suffit");
});

test("Indexeur injoignable : erreur (la synchro repasse alors par les nœuds)", async () => {
  const fetchFn = async () => new Response("", { status: 503 });
  await assert.rejects(readInjectiveHistory(fetchFn as never, fx.address, 0), /HTTP 503/);
});
