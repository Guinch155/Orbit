import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateStakingIncome } from "../src/core/staking-income";
import type { Transaction } from "../src/domain/types";

const now = Date.parse("2026-11-24T12:00:00Z");
const day = 86400000;
const tx = (type: string, ms: number, q: string, i: number): Transaction => ({ id: `t${i}`, walletId: "w", timestamp: new Date(ms).toISOString(), type, asset: "atom", quantity: q, fiatValue: "1", currency: "EUR", source: "sync:cosmoshub", externalId: `t${i}`, status: "OK" } as unknown as Transaction);

test("rendement : des ATOM ajoutés en cours d'année ne font pas baisser le rendement mesuré", () => {
  // 1 000 ATOM stakés toute l'année, 1 000 de plus il y a 6 mois ; vrai rendement : 15 %/an
  const txs: Transaction[] = [tx("DELEGATE", now - 182.5 * day, "1000", 0)];
  let i = 1;
  for (let m = 12; m >= 1; m--) {
    const staked = m > 6 ? 1000 : 2000;
    txs.push(tx("STAKING_REWARD", now - (m - 1) * 30.4 * day - day, String((staked * 0.15) / 12), i++));
  }
  const x = aggregateStakingIncome({ transactions: txs, balances: [{ wallet_id: "w", asset_id: "atom", liquid: "0", staked: "2000", unbonding: "0", pending_rewards: "0" }], now, rebasing: new Set() });
  const apr = x.perAsset.find((r) => r.asset === "atom")!.apr!.toNumber();
  assert.ok(Math.abs(apr - 0.15) < 0.012, `rendement ${(apr * 100).toFixed(2)} % (attendu ≈ 15 %)`);
});

test("rendement : sans délégation connue, ancienne estimation conservée", () => {
  const txs: Transaction[] = [];
  for (let m = 12; m >= 1; m--) txs.push(tx("STAKING_REWARD", now - (m - 1) * 30.4 * day - day, String((1000 * 0.15) / 12), m));
  const x = aggregateStakingIncome({ transactions: txs, balances: [{ wallet_id: "w", asset_id: "atom", liquid: "0", staked: "1000", unbonding: "0", pending_rewards: "0" }], now, rebasing: new Set() });
  const apr = x.perAsset[0]!.apr!.toNumber();
  assert.ok(Math.abs(apr - 0.15) < 0.02, `rendement ${(apr * 100).toFixed(2)} %`);
});
