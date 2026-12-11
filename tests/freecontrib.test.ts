import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { computePortfolio, Dec } from "../src/core/index";
import { tx } from "./helpers";

describe("Apport des airdrops : gardés + vendus", () => {
  test("le total de la ligne = somme du détail par token (valeur gardée + produit des ventes)", () => {
    const txs = [
      tx("AIRDROP", "saga", "50", { timestamp: "2024-04-09T00:00:00Z", fiatValue: "150" }),
      // presque tout vendu : il ne reste que 0,000003 SAGA
      tx("SELL", "saga", "49.999997", { timestamp: "2024-05-01T00:00:00Z", fiatValue: "18.37" }),
      tx("BUY", "atom", "10", { timestamp: "2024-01-01T00:00:00Z", fiatValue: "100" }),
      tx("STAKING_REWARD", "atom", "1", { timestamp: "2024-06-01T00:00:00Z", fiatValue: "8" }),
    ];
    const prices = new Map([["saga", Dec.from("0.3")], ["atom", Dec.from("1.5")]]);
    const r = computePortfolio(txs as never, prices, {});
    for (const kind of ["airdrop", "staking"] as const) {
      const detail = Dec.sum(r.positions.map((p) => (p.price && p[kind].heldQuantity.isPos() ? p[kind].heldQuantity.mul(p.price) : Dec.ZERO).add(p[kind].realizedProceeds)));
      assert.equal(detail.toFixed(6), (r.summary[kind].contribution ?? Dec.ZERO).toFixed(6), `${kind} : détail = total`);
    }
    const saga = r.positions.find((p) => p.asset === "saga")!;
    assert.ok(saga.airdrop.heldQuantity.lt("0.00001"), "presque rien gardé");
    assert.ok(saga.airdrop.realizedProceeds.gt("18"), "mais 18,37 € rapportés par la vente");
  });
});
