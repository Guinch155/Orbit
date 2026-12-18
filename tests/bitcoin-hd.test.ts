import { test } from "node:test";
import assert from "node:assert/strict";
import { BitcoinConnector } from "../src/blockchain/bitcoin/connector";

// Clé publique du vecteur de test officiel BIP84 (phrase « abandon … about ») — aucune personne réelle
const ZPUB = "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";
const R0 = "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", R1 = "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g", C0 = "bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el";
const OTHER = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"; // adresse d'exemple BIP173

/** Réseau Bitcoin simulé : R0 reçoit 0,01 BTC, puis envoie 0,004 à un tiers avec rendu de monnaie sur C0. */
function esplora(extra: { txid: string; to: string; sats: number; t: number }[] = []) {
  const txs = [
    { txid: "a1".padEnd(64, "0"), fee: 0, status: { confirmed: true, block_time: 1700000000 }, vin: [{ prevout: { scriptpubkey_address: OTHER, value: 2_000_000 } }], vout: [{ scriptpubkey_address: R0, value: 1_000_000 }, { scriptpubkey_address: OTHER, value: 990_000 }] },
    { txid: "b2".padEnd(64, "0"), fee: 1_000, status: { confirmed: true, block_time: 1700100000 }, vin: [{ prevout: { scriptpubkey_address: R0, value: 1_000_000 } }], vout: [{ scriptpubkey_address: OTHER, value: 400_000 }, { scriptpubkey_address: C0, value: 599_000 }] },
    ...extra.map((e) => ({ txid: e.txid.padEnd(64, "0"), fee: 0, status: { confirmed: true, block_time: e.t }, vin: [{ prevout: { scriptpubkey_address: OTHER, value: e.sats + 10 } }], vout: [{ scriptpubkey_address: e.to, value: e.sats }] })),
  ];
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    const u = new URL(url); calls.push(u.pathname);
    const m = u.pathname.match(/\/address\/([^/]+)(\/txs\/chain(?:\/(\w+))?)?$/);
    if (!m) return new Response("", { status: 404 });
    const a = m[1]!;
    const mine = txs.filter((t) => t.vout.some((v) => v.scriptpubkey_address === a) || t.vin.some((v) => v.prevout.scriptpubkey_address === a)).sort((x, y) => y.status.block_time - x.status.block_time);
    if (!m[2]) {
      const funded = txs.flatMap((t) => t.vout).filter((v) => v.scriptpubkey_address === a).reduce((s, v) => s + v.value, 0);
      const spent = txs.flatMap((t) => t.vin).filter((v) => v.prevout.scriptpubkey_address === a).reduce((s, v) => s + v.prevout.value, 0);
      return new Response(JSON.stringify({ chain_stats: { funded_txo_sum: funded, spent_txo_sum: spent, tx_count: mine.length }, mempool_stats: { tx_count: 0 } }));
    }
    return new Response(JSON.stringify(m[3] ? [] : mine));
  };
  return { fetchFn, calls };
}

const ctx = (cursor: string | null) => ({ walletId: "w", address: ZPUB, cursor, ownedAddresses: new Map<string, string>(), currency: "EUR" as const });

test("Compte par clé (zpub) : adresses retrouvées (réception + rendu), solde juste, envoi net du rendu de monnaie", async () => {
  const n = esplora();
  const r = await new BitcoinConnector(n.fetchFn as never, ["https://esplora.test/api"]).sync(ctx(null));
  assert.deepEqual(r.ownedAddresses, [R0, C0]);
  assert.equal(r.balances[0]!.liquid, "0.00599");
  assert.deepEqual(r.transactions.map((t) => [t.type, t.quantity, t.feeAmount ?? ""]), [["TRANSFER_IN", "0.01", ""], ["TRANSFER_OUT", "0.004", "0.00001"]]);
  assert.match(r.cursor!, /^hd:/);
});

test("Synchro suivante : seules les nouveautés sont lues, sans tout revérifier", async () => {
  const first = await new BitcoinConnector(esplora().fetchFn as never, ["https://esplora.test/api"]).sync(ctx(null));
  const n = esplora([{ txid: "c3", to: R1, sats: 50_000, t: 1700200000 }]);
  const r = await new BitcoinConnector(n.fetchFn as never, ["https://esplora.test/api"]).sync(ctx(first.cursor));
  assert.deepEqual(r.transactions.map((t) => [t.type, t.quantity]), [["TRANSFER_IN", "0.0005"]], "seule la nouvelle réception");
  assert.equal(r.balances[0]!.liquid, "0.00649");
  assert.ok(!n.calls.includes(`/api/address/${R0}`) || n.calls.filter((c) => c === `/api/address/${R0}`).length <= 1, "R0 n'est pas revérifiée pendant la recherche d'adresses");
});

test("Adresse seule vidée vers d'autres adresses du Ledger : explication donnée", async () => {
  const n = esplora();
  const r = await new BitcoinConnector(n.fetchFn as never, ["https://esplora.test/api"]).sync({ ...ctx(null), address: R0 });
  assert.equal(r.balances[0]!.liquid, "0");
  assert.match(r.partialError ?? "", /xpub/);
});

test("Adresse « Recevoir » neuve de Ledger Live (jamais utilisée) : on explique d'ajouter la xpub", async () => {
  const n = esplora();
  const r = await new BitcoinConnector(n.fetchFn as never, ["https://esplora.test/api"]).sync({ ...ctx(null), address: R1 });
  assert.equal(r.balances[0]!.liquid, "0");
  assert.match(r.partialError ?? "", /jamais reçu.*xpub/s);
});
