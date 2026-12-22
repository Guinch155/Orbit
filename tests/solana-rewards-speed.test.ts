/** Récompenses Solana : serveurs interrogés ensemble ; le serveur rapide n'est cru que s'il donne les mêmes réponses (données inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaConnector } from "../src/blockchain/solana/connector";

const ME = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", ACC = "OpenStake1111111111111111111111111111111111", VAL = "Va1idator11111111111111111111111111111111111";
const FROM = 10, NOW = 90, L = 1_000_000_000;
type Lie = (epoch: number) => "ok" | "vide" | "faux" | "panne";
async function run(lie: Lie, dead?: number) {
  const calls: Record<string, number> = {};
  const fetchFn = async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://lite-api")) return Response.json([]);
    const b = JSON.parse(String(init!.body)), ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (b.method === "getBalance") return ok({ value: L });
    if (b.method === "getTokenAccountsByOwner") return ok({ value: [] });
    if (b.method === "getProgramAccounts") return ok([{ pubkey: ACC, account: { lamports: 5 * L, data: { parsed: { info: { stake: { delegation: { stake: String(5 * L), voter: VAL, activationEpoch: String(FROM), deactivationEpoch: "18446744073709551615" } } } } } } }]);
    if (b.method === "getEpochInfo") return ok({ epoch: NOW, slotIndex: 0, slotsInEpoch: 432000 });
    if (b.method === "getBlockTime") return ok(1_700_000_000 + b.params[0] / 2.5);
    if (b.method === "getSignaturesForAddress") return ok([]);
    if (b.method === "getInflationReward") {
      const fast = /publicnode/.test(url), e = b.params[1].epoch as number; calls[fast ? "rapide" : url] = (calls[fast ? "rapide" : url] ?? 0) + 1;
      const how = fast ? lie(e) : "ok";
      if (how === "panne" || (!fast && e === dead)) return new Response("", { status: 400 });
      return ok([how === "vide" || e < FROM + 2 ? null : { epoch: e, effectiveSlot: e * 432000, amount: 1000 + e + (how === "faux" ? 1 : 0) }]);
    }
    return ok(null);
  };
  const r = await new SolanaConnector(fetchFn as never, ["https://a.example", "https://b.example", "https://solana-rpc.publicnode.com"]).sync({ walletId: "w", address: ME, cursor: null, ownedAddresses: new Map(), currency: "EUR", deepBudgetMs: 20_000 } as never);
  const rewards = r.transactions.filter((t) => t.type === "STAKING_REWARD");
  return { calls, r, rewards, sum: rewards.reduce((a, t) => a + Math.round(Number(t.quantity) * L), 0) };
}
const COUNT = NOW - FROM - 2, SUM = Array.from({ length: COUNT }, (_, k) => 1000 + FROM + 2 + k).reduce((a, b) => a + b, 0);
const official = (c: Record<string, number>) => (c["https://a.example"] ?? 0) + (c["https://b.example"] ?? 0);

test("serveur rapide fidèle : mêmes récompenses, bien moins d'appels aux serveurs officiels", async () => {
  const { calls, rewards, sum, r } = await run(() => "ok");
  assert.equal(rewards.length, COUNT); assert.equal(sum, SUM); assert.equal(r.historyError, undefined);
  assert.equal(new Set(rewards.map((t) => t.externalId)).size, COUNT);
  assert.ok(official(calls) < (NOW - FROM) / 3, JSON.stringify(calls));
});
for (const how of ["vide", "faux", "panne"] as const) test(`serveur rapide « ${how} » : écarté, rien de perdu ni d'inventé`, async () => {
  const { calls, rewards, sum } = await run(() => how);
  assert.equal(rewards.length, COUNT); assert.equal(sum, SUM);
  assert.ok(calls["https://a.example"]! > 5 && calls["https://b.example"]! > 5, "les deux serveurs officiels servent : " + JSON.stringify(calls));
});
test("serveur rapide qui a oublié les anciennes époques : les anciennes viennent des serveurs officiels", async () => {
  const { rewards, sum, calls } = await run((e) => (e < 40 ? "vide" : "ok"));
  assert.equal(rewards.length, COUNT); assert.equal(sum, SUM);
  assert.ok(official(calls) < 50, "le serveur rapide sert dès qu'il est prouvé : " + JSON.stringify(calls));
});
test("serveur rapide contredit après coup : sa dernière fenêtre est relue", async () => {
  // fidèle, puis faux à partir de l'époque 47, au milieu d'une fenêtre déjà acceptée
  const { rewards, sum } = await run((e) => (e >= 47 ? "faux" : "ok"));
  assert.equal(rewards.length, COUNT); assert.equal(sum, SUM);
  assert.equal(new Set(rewards.map((t) => t.externalId)).size, COUNT);
});
test("époque illisible chez les officiels et rapide non prouvé : arrêt avant elle, lecture incomplète signalée", async () => {
  const { rewards, r } = await run(() => "panne", 30);
  assert.equal(rewards.length, 30 - FROM - 2); assert.match(String(r.historyError), /récompenses à compléter/); assert.match(r.cursor!, /E29/);
});
