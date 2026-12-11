import { test } from "node:test";
import assert from "node:assert/strict";
import { fallbackWalletName } from "../src/blockchain/wallet-label";

// adresses inventées
test("wallet sans nom : réseau + adresse abrégée", () => {
  assert.equal(fallbackWalletName("cosmoshub", "cosmos1exampleexampleexample0000wxyz"), "Cosmos Hub · cosmos1exa…wxyz");
  assert.equal(fallbackWalletName("ethereum", "0x1111111111111111111111111111111111112222"), "Ethereum · 0x11111111…2222");
  assert.equal(fallbackWalletName("bitcoin", null), "Bitcoin");
});
