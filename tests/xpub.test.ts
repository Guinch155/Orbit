import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { deriveAddresses, isExtendedKey, ripemd160, parseExtendedKey } from "../src/blockchain/bitcoin/xpub";

// Vecteurs officiels BIP84 (phrase « abandon … about », compte 0)
const ZPUB = "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";

describe("Clé publique étendue Bitcoin (Ledger)", () => {
  test("RIPEMD-160 (vecteurs de référence)", () => {
    const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
    assert.equal(hex(ripemd160(new Uint8Array())), "9c1185a5c5e9fc54612808977ee8f548b2258d31");
    assert.equal(hex(ripemd160(new TextEncoder().encode("abc"))), "8eb208f7e05d987a9b044a8e98c6b087f15a0bfc");
    assert.equal(hex(ripemd160(new TextEncoder().encode("12345678901234567890123456789012345678901234567890123456789012345678901234567890"))), "9b752e45573d4b39f4dbd3323cab82bf63326bfb");
  });
  test("adresses native segwit dérivées d'un zpub (BIP84)", async () => {
    assert.ok(isExtendedKey(ZPUB));
    assert.deepEqual(await deriveAddresses(ZPUB, "p2wpkh", 0, 0, 2), ["bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g"]);
    assert.deepEqual(await deriveAddresses(ZPUB, "p2wpkh", 1, 0, 1), ["bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el"]);
  });
  test("clé abîmée refusée", async () => {
    await assert.rejects(parseExtendedKey(ZPUB.slice(0, -1) + "t"));
  });
});
