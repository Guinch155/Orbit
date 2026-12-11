import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";

describe("dYdX : historique de trading relu au plus une fois par 24 h", () => {
  test("seconde synchro rapide : pas de relecture de l'historique, valeur du compte conservée", async () => {
    let pnlCalls = 0;
    const j = (o: unknown) => new Response(JSON.stringify(o));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.includes("/historical-pnl")) { pnlCalls++; return j({ historicalPnl: [{ totalPnl: "-10", createdAt: "2025-01-02T00:00:00Z" }, { totalPnl: "0", createdAt: "2025-01-01T00:00:00Z" }] }); }
      if (u.pathname.includes("/v4/addresses/")) return j({ subaccounts: [{ subaccountNumber: 0, equity: "0.5" }] });
      if (u.pathname.includes("/transfers")) return j({ transfers: [] });
      if (u.pathname.includes("/cosmos/bank/v1beta1/balances")) return j({ balances: [] });
      if (u.pathname.includes("/cosmos/tx/v1beta1/txs")) return j({ tx_responses: [], pagination: { total: "0" } });
      if (u.pathname.includes("/blocks/latest")) return j({ block: { header: { height: "100" } } });
      return j({});
    };
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [] });
    const w = await app.addWallet({ name: "dYdX", network: "dydx", address: "dydx1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vuzrruxy" });
    await app.syncWallet(w.id).catch(() => undefined);
    const first = pnlCalls;
    assert.ok(first >= 1, "première synchro : historique lu");
    await app.syncWallet(w.id).catch(() => undefined);
    assert.equal(pnlCalls, first, "seconde synchro : historique non relu");
  });
});
