import { setRetryDelayScale, resetCircuitBreaker } from "../src/blockchain/common/connector";
// Tests : pas d'attente réelle entre deux essais réseau (l'app garde ses vraies attentes)
setRetryDelayScale(0);
// chaque test repart avec tous les serveurs en service (le disjoncteur est global)
import { beforeEach } from "node:test";
beforeEach(() => resetCircuitBreaker());
import assert from "node:assert/strict";
import { Dec, type Transaction, type TxType } from "../src/core/index";

let seq = 0;
export function tx(type: TxType, asset: string, quantity: string | number, extra: Partial<Transaction> = {}): Transaction {
  seq++;
  return {
    id: extra.id ?? `t${String(seq).padStart(6, "0")}`,
    walletId: "w1",
    timestamp: extra.timestamp ?? `2026-01-01T00:00:${String(seq % 60).padStart(2, "0")}.${String(seq).padStart(3, "0").slice(-3)}Z`,
    type,
    asset,
    quantity: String(quantity),
    currency: "EUR",
    source: "test",
    status: "OK",
    ...extra,
  };
}

/** Horodatages croissants lisibles. */
export function day(n: number): string {
  return new Date(Date.UTC(2026, 0, 1 + n)).toISOString();
}

export function eqDec(actual: Dec | null | undefined, expected: string | number, msg?: string, places = 10) {
  assert.ok(actual, msg ?? `valeur attendue ${expected}, reçu null`);
  assert.equal(actual!.toFixed(places), Dec.from(expected).toFixed(places), msg);
}

export const prices = (o: Record<string, string | number | null>) => {
  const m = new Map<string, Dec | null>();
  for (const [k, v] of Object.entries(o)) m.set(k, v === null ? null : Dec.from(v));
  return m;
};
