import { test } from "node:test";
import assert from "node:assert/strict";
import { EvmConnector } from "../src/blockchain/evm/connector";
import { resetCircuitBreaker, setRetryDelayScale } from "../src/blockchain/common/connector";

const ME = "0x5a4f17291f5ec57ecdb6033ab595c60614520e41";
const ctx = { walletId: "w", address: ME, cursor: "5", ownedAddresses: new Map(), currency: "EUR" as const };
const fake = (down: RegExp) => async (url: string) => {
  if (down.test(url)) return new Response("<html>Just a moment...</html>", { status: 403 });
  if (/token-balances/.test(url)) return new Response("[]");
  if (/blockscout/.test(url)) return new Response(JSON.stringify({ items: [], next_page_params: null }));
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x0" }));
};

test("L2 : liste des tokens refusée = lecture partielle signalée, jamais des soldes à zéro", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  for (const net of ["arbitrum", "base", "ethereum"]) {
    const r = await new EvmConnector(net, fake(/token-balances/)).sync(ctx);
    assert.equal(r.balancesIncomplete, true, net); assert.match(r.partialError!, /liste des tokens illisible/);
    const ok = await new EvmConnector(net, fake(/rien/)).sync(ctx);
    assert.equal(ok.balancesIncomplete, undefined); assert.equal(ok.partialError, undefined);
  }
});

test("mouvements internes illisibles : l'historique est relu plus tard, le curseur n'avance pas", async () => {
  setRetryDelayScale(0); resetCircuitBreaker();
  const r = await new EvmConnector("base", fake(/internal-transactions/)).sync(ctx);
  assert.match(r.historyError!, /historique indisponible/); assert.equal(r.cursor, "5");
});
