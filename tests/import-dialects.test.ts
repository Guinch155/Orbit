import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/services/import/importer";
import { parseKraken } from "../src/services/import/kraken";
import { parseBinance } from "../src/services/import/binance";
import { parseSwissborg, parseLedgerLive, parseChainExport, parseTaxSoftwareCsv } from "../src/services/import/exchanges";
import { readFileSync } from "node:fs";

/**
 * Imports dédiés : le même export, enregistré autrement (« ; », fin de ligne Windows, BOM, guillemets partout
 * ou aucun, tabulations, réenregistré par Excel en français), doit donner exactement les mêmes opérations.
 */
const sample = (file: string, name: string) => {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  const m = new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`).exec(src);
  return m![1]!;
};
type Flavor = { sep: string; crlf?: boolean; bom?: boolean; quoteAll?: boolean; excelFr?: boolean };
const FLAVORS: Flavor[] = [
  { sep: ";", crlf: true, bom: true }, { sep: ",", quoteAll: true, crlf: true }, { sep: "\t" }, { sep: ",", bom: true },
  { sep: ";", crlf: true, excelFr: true },
];
function excelFr(c: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(c);
  if (d) return `${d[3]}/${d[2]}/${d[1]} ${d[4]}:${d[5]}:${d[6]}`;
  if (/^-?\d+\.\d+$/.test(c)) return c.replace(".", ",");
  return c;
}
const rewrite = (text: string, f: Flavor) => (f.bom ? "\uFEFF" : "") + parseCsv(text).filter((r) => r.some((c) => String(c ?? "") !== ""))
  .map((r) => r.map((c) => String(c ?? "")).map((c) => (f.excelFr ? excelFr(c) : c))
    .map((c) => (f.quoteAll || c.includes(f.sep) || c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c)).join(f.sep)).join(f.crlf ? "\r\n" : "\n") + "\n";

/** résumé comparable d'une opération (sans les identifiants internes tirés au hasard) */
const view = (t: Record<string, unknown>) => JSON.stringify({ ty: t.type, a: t.asset, q: t.quantity, ts: t.timestamp, f: t.feeAmount, fa: t.feeAsset, ca: t.counterAsset, cq: t.counterQuantity, v: t.fiatValue });

// Exports INVENTÉS au format exact de chaque outil
const SWISSBORG = `Name,Jean Exemple
Address,1 rue de l'Exemple
Period,2024-01-01 - 2024-12-31

Local time,Time in UTC,Type,Currency,Gross amount,Gross amount (EUR),Fee,Fee (EUR),Net amount,Net amount (EUR),Note
2024-03-05 11:15:00,2024-03-05 10:15:00,Deposit,EUR,1000.00,1000.00,1.50,1.50,998.50,998.50,
2024-03-05 11:16:00,2024-03-05 10:16:00,Sell,EUR,728.04,728.04,0.00,0.00,728.04,728.04,
2024-03-05 11:16:00,2024-03-05 10:16:00,Buy,BTC,0.0125,728.04,0.00,0.00,0.0125,728.04,
2024-04-11 10:00:00,2024-04-11 08:00:00,Sell,BTC,0.002,120.50,0.00,0.00,0.002,120.50,
2024-04-11 10:00:00,2024-04-11 08:00:00,Buy,ETH,0.0375,120.50,0.00,0.00,0.0375,120.50,
2024-07-15 01:59:00,2024-07-14 23:59:00,Withdrawal,ETH,0.0375,110.20,0.000123,0.36,0.037377,109.84,
2024-09-01 14:00:00,2024-09-01 12:00:00,Deposit,USDC,250.75,231.00,0.00,0.00,250.75,231.00,
`;
const LEDGER_LIVE = `Operation Date,Status,Currency Ticker,Operation Type,Operation Amount,Operation Fees,Operation Hash,Account Name,Account xpub,Countervalue Ticker,Countervalue at Operation Date,Countervalue at CSV Export
2024-03-05T10:15:00.000Z,Confirmed,ETH,IN,0.5,0.000412,0xaaa1,Ethereum 1,xpub-exemple-1,EUR,1605.35,1700.00
2024-04-11T08:00:00.000Z,Confirmed,ETH,OUT,0.1,0.000321,0xaaa2,Ethereum 1,xpub-exemple-1,EUR,321.07,340.00
2024-04-11T08:00:00.000Z,Confirmed,STETH,IN,0.0999,0,0xaaa2,Ethereum 1,xpub-exemple-1,EUR,320.75,339.00
2024-07-14T23:59:00.000Z,Confirmed,BTC,IN,0.00012345,0.0000141,bbb3,Bitcoin 1,xpub-exemple-2,EUR,7.20,8.00
2024-09-01T12:00:00.000Z,Failed,ETH,OUT,0.2,0.0004,0xaaa4,Ethereum 1,xpub-exemple-1,EUR,460.00,480.00
`;
const CHAIN = `timestamp,tx_type,taxable,received_amount,received_currency,sent_amount,sent_currency,fee,fee_currency,comment,txid,url,exchange,wallet_address
2024-03-05 10:15:00,TRANSFER,1,25.5,ATOM,,,0.005,ATOM,,AAA1-0,https://exemple,,cosmos1exemple
2024-04-11 08:00:00,TRADE,1,130.25,OSMO,10,ATOM,0.0025,OSMO,swap,AAA2-0,https://exemple,,cosmos1exemple
2024-07-14 23:59:00,STAKING,1,0.123456,ATOM,,,,,,AAA3-0,https://exemple,,cosmos1exemple
`;
const TAXCSV = `Date,Sent Amount,Sent Currency,Received Amount,Received Currency,Fee Amount,Fee Currency,Net Worth Amount,Net Worth Currency,Label,Description,TxHash
2022-06-02 09:14:00,,,12.418,ATOM,,,57.69,USD,reward,Reward claim,AAA1
2022-07-09 12:00:00,250,ATOM,,,0.005,ATOM,1142.50,USD,,IBC out,AAA3
2022-07-14 08:00:00,40,ATOM,520,OSMO,0.0025,ATOM,181.20,USD,,Swap via Skip Go,AAA4
2022-07-15 08:00:00,,,0.123,OSMO,,,0.10,USD,reward,Reward claim,AAA5
2022-07-16 08:00:00,1234.5,OSMO,,,0.002,OSMO,900,USD,,Send,AAA6
`;

const CASES: { name: string; text: string; read: (text: string) => Record<string, unknown>[] }[] = [
  { name: "Kraken", text: sample("./kraken.test.ts", "NEW"), read: (t) => parseKraken(parseCsv(t), { walletId: "kr", currency: "EUR", batchId: "b" })!.transactions as never },
  { name: "Binance", text: sample("./binance.test.ts", "CSV"), read: (t) => (parseBinance(parseCsv(t), { walletId: "bn", currency: "EUR", batchId: "b" }) as { transactions: never[] }).transactions },
  { name: "SwissBorg", text: SWISSBORG, read: (t) => parseSwissborg(parseCsv(t), { walletId: "sb", currency: "EUR", batchId: "b" })!.transactions as never },
  { name: "Ledger Live", text: LEDGER_LIVE, read: (t) => parseLedgerLive(parseCsv(t), { walletFor: () => "ll", skipAccount: () => false, currency: "EUR", batchId: "b", knownHashes: new Set() }).transactions as never },
  { name: "Historique d'adresse", text: CHAIN, read: (t) => parseChainExport(parseCsv(t), { walletFor: () => "w", currency: "EUR", batchId: "b", knownHashes: new Set() }).transactions as never },
  { name: "Logiciel fiscal (Koinly)", text: TAXCSV, read: (t) => parseTaxSoftwareCsv(parseCsv(t), { walletFor: () => "w", currency: "EUR", batchId: "b", knownHashes: new Set() }).transactions as never },
];

for (const c of CASES) test(`${c.name} : mêmes opérations dans toutes les variantes de fichier`, () => {
  const ref = c.read(c.text).map(view);
  assert.ok(ref.length >= 3, `${ref.length} opérations`);
  for (const f of FLAVORS) {
    const got = c.read(rewrite(c.text, f)).map(view);
    assert.deepEqual(got, ref, `${c.name} ${JSON.stringify(f)}`);
  }
});
