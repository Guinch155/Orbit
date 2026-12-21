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

test("Cosmos : Ledger compte les frais dans le montant d'un envoi — une seule sortie", () => {
  const synced = tx("TRANSFER_OUT", "atom", "10", { id: "s1", walletId: "w1", txHash: "AB12", feeAsset: "atom", feeAmount: "0.005" });
  const imported = tx("TRANSFER_OUT", "atom", "10.005", { id: "i1", walletId: "w1", txHash: "ab12", source: "import:ledger" });
  assert.deepEqual(unmatchedCosmosEvents([synced], [imported]), []);
});

test("Cosmos : import décrit autrement (types sans équivalent) — l'import fait foi pour tout le hash", () => {
  const a = tx("DELEGATE", "atom", "5", { id: "s1", walletId: "w1", txHash: "EF56" });
  const b = tx("STAKING_REWARD", "atom", "0.3", { id: "s2", walletId: "w1", txHash: "EF56" });
  const imported = tx("TRANSFER_OUT", "atom", "5.002", { id: "i1", walletId: "w1", txHash: "ef56", source: "import:ledger" });
  assert.deepEqual(unmatchedCosmosEvents([a, b], [imported]), []);
});

test("Cosmos : frais déjà portés par la ligne importée — pas de ligne FEE en double", () => {
  const r = tx("TRANSFER_IN", "atom", "2", { id: "s1", walletId: "w1", txHash: "GH78" });
  const f = tx("FEE", "atom", "0.004", { id: "s2", walletId: "w1", txHash: "GH78" });
  const imported = tx("TRANSFER_IN", "atom", "2", { id: "i1", walletId: "w1", txHash: "gh78", source: "import:ledger", feeAsset: "atom", feeAmount: "0.004" });
  assert.deepEqual(unmatchedCosmosEvents([r, f], [imported]), []);
});
