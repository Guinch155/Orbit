import { test } from "node:test";
import assert from "node:assert/strict";
import { unmatchedCosmosEvents } from "../src/services/reconcile";
import { tx } from "./helpers";

test("Cosmos : une ligne importée couvre un événement, pas tous ceux du même hash", () => {
  const delegated = tx("DELEGATE", "atom", "10", { walletId: "w1", txHash: "demo" });
  const reward = tx("STAKING_REWARD", "atom", "1", { walletId: "w1", txHash: "demo" });
  const second = { ...delegated, id: "another" };
  assert.deepEqual(unmatchedCosmosEvents([delegated, reward, second], [{ ...delegated, quantity: "10.0" }]), [reward, second]);
});
