import { test } from "node:test";
import assert from "node:assert/strict";
import { matchCrossChainSwaps, toCrossSwap } from "../src/services/reconcile";
import { tagIbcPackets, ibcTag } from "../src/blockchain/cosmos/tx-parser";
import type { Transaction } from "../src/domain/types";

// Exemple : deux swaps Skip ATOM → hATOM à une heure d'écart.
const t = (id: string, type: Transaction["type"], q: string, asset: string, ts: string, notes: string, txHash = id): Transaction =>
  ({ id, walletId: "w", timestamp: ts, type, asset, quantity: q, source: "sync:cosmoshub", txHash, notes, status: "OK" }) as Transaction;
const A = t("A", "TRANSFER_OUT", "2.1", "atom", "2026-06-14T09:21:07.000Z", "[swap-ibc] Vers adr [ibc-seq:channel-141/3911204]");
const A_IN = t("AIN", "TRANSFER_IN", "2.094337", "tf:hatom", "2026-06-14T09:21:19.000Z", "Depuis adr [ibc-ack:channel-141/3911204]");
const ATOM_IN = t("X", "TRANSFER_IN", "61.518044", "atom", "2026-06-14T09:52:31.000Z", "Depuis adr");
const B = t("B", "TRANSFER_OUT", "61.4", "atom", "2026-06-14T10:30:48.000Z", "[swap-ibc] Vers adr [ibc-seq:channel-141/3911231]");
const B_IN = t("BIN", "TRANSFER_IN", "61.387216", "tf:hatom", "2026-06-14T10:31:00.000Z", "Depuis adr [ibc-ack:channel-141/3911231]");

test("chaque envoi reçoit SA propre arrivée (numéro de paquet IBC), sans vérification à faire", () => {
  const m = matchCrossChainSwaps([A, A_IN, ATOM_IN, B, B_IN]);
  assert.deepEqual(m.map((x) => [x.out.id, x.in.id, x.exact]), [["A", "AIN", true], ["B", "BIN", true]]);
  assert.equal(toCrossSwap(m[0]!).status, "OK");
});

test("arrivée du 1er swap absente : il n'emprunte PAS celle du swap suivant", () => {
  const m = matchCrossChainSwaps([A, ATOM_IN, B, B_IN]);
  assert.deepEqual(m.map((x) => [x.out.id, x.in.id]), [["B", "BIN"]]);
});

test("données d'avant le numéro de paquet : arrivée retrouvée sur la chaîne (hash) prioritaire sur l'heure", () => {
  const strip = (x: Transaction) => ({ ...x, notes: x.notes!.replace(/ \[ibc-(seq|ack):[^\]]+\]/, "") });
  const arrivals = new Map([["B", "BIN"]]);
  const m = matchCrossChainSwaps([strip(A), ATOM_IN, strip(B), strip(B_IN)], 2, arrivals);
  assert.deepEqual(m.map((x) => [x.out.id, x.in.id, !!x.exact]), [["B", "BIN", true]]);
});

test("le parseur note le paquet envoyé et les accusés de réception", () => {
  const out = [t("o", "TRANSFER_OUT", "1", "atom", "2026-01-01T00:00:00Z", "[swap-ibc] Vers adr"), t("i", "TRANSFER_IN", "1", "x", "2026-01-01T00:00:00Z", "Depuis adr")];
  tagIbcPackets(out, [
    { type: "send_packet", attrs: [{ packet_src_channel: "channel-141", packet_sequence: "7" }] },
    { type: "acknowledge_packet", attrs: [{ packet_src_channel: "channel-141", packet_sequence: "5" }] },
  ]);
  assert.deepEqual(ibcTag(out[0]!.notes, "seq"), ["channel-141/7"]);
  assert.deepEqual(ibcTag(out[1]!.notes, "ack"), ["channel-141/5"]);
});
