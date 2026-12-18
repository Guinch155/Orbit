import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/services/import/importer";
import { detectKraken, krakenSymbol, parseKraken } from "../src/services/import/kraken";

// Données INVENTÉES, au format exact des exports « Ledgers » de Kraken
const NEW = `"txid","refid","time","type","subtype","aclass","subclass","asset","wallet","amount","fee","balance","amountusd","feeusd","balanceusd","feecurrency"
"LAAAAA-00001","QAAAAA-1","2025-01-10 09:00:00","deposit","","currency","","EUR","spot / main",500.00,0.00,500.00,520.00,0,520.00,"EUR"
"LAAAAA-00002","TAAAAA-1","2025-01-10 09:05:00","trade","tradespot","currency","","EUR","spot / main",-400.00,1.04,98.96,-416.00,1.08,103.00,"EUR"
"LAAAAA-00003","TAAAAA-1","2025-01-10 09:05:00","trade","tradespot","currency","","BTC","spot / main",0.0050000000,0.0000000000,0.0050000000,416.00,0,416.00,"BTC"
"LAAAAA-00004","TAAAAA-2","2025-02-01 12:00:00","trade","tradespot","currency","","BTC","spot / main",-0.0010000000,0.0000000000,0.0040000000,-95.00,0,380.00,"BTC"
"LAAAAA-00005","TAAAAA-2","2025-02-01 12:00:00","trade","tradespot","currency","","ETH","spot / main",0.0300000000,0.0000600000,0.0299400000,95.00,0.19,94.81,"ETH"
"LAAAAA-00006","TAAAAA-3","2025-03-01 15:00:00","trade","tradespot","currency","","ETH","spot / main",-0.0100000000,0.0000000000,0.0199400000,-30.00,0,60.00,"ETH"
"LAAAAA-00007","TAAAAA-3","2025-03-01 15:00:00","trade","tradespot","currency","","EUR","spot / main",28.50,0.08,127.38,29.60,0.08,132.00,"EUR"
"LAAAAA-00020","DAAAAA-0","2025-03-04 08:00:00","deposit","","currency","","DOT","spot / main",10.0000000000,0,10.0000000000,60.00,0,60.00,"DOT"
"LAAAAA-00008","SAAAAA-1","2025-03-05 08:00:00","transfer","spottostaking","currency","","DOT","spot / main",-10.0000000000,0,0,-60.00,0,0,"DOT"
"LAAAAA-00009","SAAAAA-2","2025-03-05 08:00:10","transfer","stakingfromspot","currency","","DOT","earn / bonded",10.0000000000,0,10.0000000000,60.00,0,60.00,"DOT"
"LAAAAA-00010","RAAAAA-1","2025-03-12 01:00:00","earn","reward","currency","","DOT","earn / bonded",0.0420000000,0.0000000000,10.0420000000,0.25,0,60.25,"DOT"
"LAAAAA-00011","WAAAAA-1","2025-04-01 10:00:00","withdrawal","","currency","","BTC","spot / main",-0.0020000000,0.0000100000,0.0019900000,-160.00,0.80,159.20,"BTC"
"LAAAAA-00012","DAAAAA-1","2025-04-02 10:00:00","deposit","","currency","","ATOM","spot / main",25.0000000000,0.0000000000,25.0000000000,110.00,0,110.00,"ATOM"
"LAAAAA-00013","MAAAAA-1","2025-04-03 10:00:00","margin","trade","currency","","ETH","spot / main",0.0010000000,0,0.0209400000,3.00,0,63.00,"ETH"
`;

test("Kraken nouveau format : achat, échange, vente, staking interne, récompense, dépôt, retrait, marge à vérifier", () => {
  const grid = parseCsv(NEW);
  assert.equal(detectKraken(grid), 0);
  const p = parseKraken(grid, { walletId: "kr", currency: "EUR", batchId: "b" })!;
  assert.equal(p.format, "nouveau");
  const t = p.transactions.map((x) => [x.type, x.asset, x.quantity, x.counterAsset ?? "", x.counterQuantity ?? "", x.fiatValue ?? "", x.feeAmount ?? "", x.status]);
  assert.deepEqual(t, [
    ["BUY", "btc", "0.005", "", "", "400", "1.04", "OK"],
    ["SWAP", "btc", "0.001", "eth", "0.02994", "", "", "OK"],
    ["SELL", "eth", "0.01", "", "", "28.5", "0.08", "OK"],
    ["TRANSFER_IN", "dot", "10", "", "", "", "", "OK"],
    ["STAKING_REWARD", "dot", "0.042", "", "", "", "", "OK"],
    ["TRANSFER_OUT", "btc", "0.002", "", "", "", "0.00001", "OK"],
    ["TRANSFER_IN", "atom", "25", "", "", "", "", "OK"],
    ["TRANSFER_IN", "eth", "0.001", "", "", "", "", "NEEDS_REVIEW"],
  ]);
  assert.equal(p.fiatDeposited.toString(), "500");
  assert.equal(p.toReview, 1);
  assert.equal(p.balances.BTC, "0.00199", "dernier solde du fichier, pour le contrôle");
  assert.equal(p.balances.DOT, "10.042", "Spot (0) + Earn (10,042)");
});

const OLD = `"txid","refid","time","type","aclass","asset","amount","fee","balance"
"LBBBBB-00001","QBBBBB-1","2024-05-01 10:00:00","deposit","currency","ZEUR",200.0000,0.0000,200.0000
"LBBBBB-00002","TBBBBB-1","2024-05-01 10:10:00","trade","currency","ZEUR",-150.0000,0.3900,49.6100
"LBBBBB-00003","TBBBBB-1","2024-05-01 10:10:00","trade","currency","XXBT",0.0025000000,0.0000000000,0.0025000000
"LBBBBB-00004","SBBBBB-1","2024-05-02 10:00:00","transfer","currency","DOT",-5.0000000000,0.0000000000,0.0000000000
"LBBBBB-00005","SBBBBB-2","2024-05-02 10:00:30","transfer","currency","DOT.S",5.0000000000,0.0000000000,5.0000000000
"LBBBBB-00006","RBBBBB-1","2024-05-09 02:00:00","staking","currency","DOT.S",0.0300000000,0.0000000000,5.0300000000
"","TBBBBB-9","2024-05-10 10:00:00","trade","currency","XXBT",0.0010000000,0.0000000000,
`;

test("Kraken ancien format : codes XXBT / ZEUR / DOT.S, passage en staking interne, ordre en attente ignoré", () => {
  assert.equal(krakenSymbol("XXBT"), "BTC");
  assert.equal(krakenSymbol("ZEUR"), "EUR");
  assert.equal(krakenSymbol("DOT.S"), "DOT");
  assert.equal(krakenSymbol("ETH2.S"), "ETH");
  const p = parseKraken(parseCsv(OLD), { walletId: "kr", currency: "EUR", batchId: "b" })!;
  assert.equal(p.format, "ancien");
  assert.deepEqual(p.transactions.map((x) => [x.type, x.asset, x.quantity, x.fiatValue ?? ""]), [
    ["BUY", "btc", "0.0025", "150"],
    ["STAKING_REWARD", "dot", "0.03", ""],
  ]);
});

test("Kraken : horodatage Unix ou RFC 1123 accepté", () => {
  const csv = `"txid","refid","time","type","subtype","aclass","subclass","asset","wallet","amount","fee","balance","amountusd","feeusd","balanceusd","feecurrency"
"LC1","RC1","1736499600","earn","reward","currency","","ADA","earn / flexible",1.5,0,1.5,1,0,1,"ADA"
"LC2","RC2","Fri, 10 Jan 2025 09:00:00 +0000","earn","reward","currency","","ADA","earn / flexible",1.5,0,3,1,0,2,"ADA"
`;
  const p = parseKraken(parseCsv(csv), { walletId: "kr", currency: "EUR", batchId: "b" })!;
  assert.deepEqual(p.transactions.map((x) => x.timestamp), ["2025-01-10T09:00:00.000Z", "2025-01-10T09:00:00.000Z"]);
});

test("Kraken + contrôle après import : soldes identiques à ceux de Kraken (frais de retrait et staking compris)", async () => {
  const { checkImport } = await import("../src/services/import-check");
  const p = parseKraken(parseCsv(NEW), { walletId: "kr", currency: "EUR", batchId: "b" })!;
  const declared = Object.fromEntries(Object.entries(p.balances).map(([s, q]) => [s.toLowerCase(), q]));
  const items = checkImport(p.transactions.map((t) => ({ ...t, importBatchId: "b" })), { batchId: "b", now: Date.parse("2025-04-10T00:00:00Z"), declared });
  const soldes = items.find((i) => /Soldes/.test(i.title))!;
  assert.equal(soldes.level, "ok", soldes.detail);
});
