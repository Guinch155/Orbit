import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { parseCsv } from "../src/services/import/importer";
import { detectTaxSoftwareCsv } from "../src/services/import/exchanges";
import "./helpers";

const G155 = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", LEDGER = "cosmos1ujknqch06dssl7lea6346nszkz6n3r8m8qknxz";
const KOINLY = [
  "Date,Sent Amount,Sent Currency,Received Amount,Received Currency,Fee Amount,Fee Currency,Net Worth Amount,Net Worth Currency,Label,Description,TxHash",
  "2022-06-02 09:14:00,,,12.418,ATOM,,,57.69,USD,reward,Reward claim,AAA1",
  "2022-06-05 10:00:00,,,3.0912,ATOM,,,14.11,USD,reward,Reward auto on redelegate,AAA2",
  "2022-07-09 12:00:00,250,ATOM,,,0.005,ATOM,1142.50,USD,,IBC out,AAA3",
  "2022-07-14 08:00:00,40,ATOM,520,OSMO,0.0025,ATOM,181.20,USD,,Swap via Skip Go,AAA4",
  "2022-07-14 08:01:00,,,,,0.0025,ATOM,0.01,USD,cost,Network fee,AAA5",
  "2022-08-01 08:00:00,100,ATOM,,,,,400,USD,,Delegate,AAA6",
  "2022-08-02 08:00:00,,,1.5,ATOM,,,6,USD,reward,Reward claim,DUPLICATE",
].join("\n");
const GENERIC = [
  "date,sentAmount,sentCurrency,receivedAmount,receivedCurrency,feeAmount,feeCurrency,label,category,description,txHash,taxable,address",
  `2023-01-02 09:14:00,,,7.5,ATOM,,,reward,reward,Reward claim,BBB1,true,${LEDGER}`,
  `2023-01-05 09:14:00,,,1000,ATOM,,,,ibc_in,IBC in from Osmosis,BBB2,false,${LEDGER}`,
].join("\n");

async function mk(addrs: string[]) {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const ws = [];
  for (const a of addrs) ws.push(await app.addWallet({ name: a === G155 ? "Mon Hub" : "Ledger", network: "cosmoshub", address: a }));
  return { app, ws };
}

describe("Exports de logiciels fiscaux (Koinly…)", () => {
  test("format Koinly reconnu ; rewards, transfert, échange, frais ; délégation ignorée ; pas de doublon", async () => {
    assert.ok(detectTaxSoftwareCsv(parseCsv(KOINLY)));
    const { app, ws } = await mk([G155]);
    await app.repos.transactions.insertMany([{ id: "d", walletId: ws[0]!.id, timestamp: "2022-08-02T08:00:00.000Z", type: "STAKING_REWARD", asset: "atom", quantity: "1.5", currency: "EUR", source: "sync:cosmoshub", externalId: "d", status: "OK", txHash: "DUPLICATE" } as never]);
    const r = await app.importTaxSoftwareCsv("koinly-guinch155.csv", parseCsv(KOINLY));
    const mine = (await app.transactions()).filter((t) => t.source === "import:taxcsv");
    const by = (h: string) => mine.find((t) => t.txHash === h);
    assert.equal(by("AAA1")?.type, "STAKING_REWARD");
    assert.equal(by("AAA2")?.type, "STAKING_REWARD", "reward automatique lors d'une redélégation");
    assert.equal(by("AAA3")?.type, "TRANSFER_OUT");
    assert.ok(by("AAA4")?.type === "SWAP" && by("AAA4")!.counterAsset === "osmo" && by("AAA4")!.counterQuantity === "520");
    assert.equal(by("AAA5")?.type, "FEE");
    assert.ok(!by("AAA6"), "délégation ignorée");
    assert.ok(!by("DUPLICATE"), "déjà connue : pas de doublon");
    assert.equal(r.inserted, 5);
    assert.ok(mine.every((t) => t.walletId === ws[0]!.id), "rattaché à l'unique adresse Cosmos Hub");
  });

  test("format générique avec colonne adresse : rattaché à la bonne adresse", async () => {
    const { app, ws } = await mk([G155, LEDGER]);
    await app.importTaxSoftwareCsv("generic.csv", parseCsv(GENERIC));
    const mine = (await app.transactions()).filter((t) => t.source === "import:taxcsv");
    assert.equal(mine.length, 2);
    assert.ok(mine.every((t) => t.walletId === ws[1]!.id), "adresse Ledger, d'après la colonne adresse");
  });

  test("plusieurs adresses, aucune dans le fichier : Orbit demande laquelle", async () => {
    const { app, ws } = await mk([G155, LEDGER]);
    await assert.rejects(() => app.importTaxSoftwareCsv("export.csv", parseCsv(KOINLY)), (e: Error & { candidates?: unknown[] }) => e.message === "WALLET_CHOICE" && e.candidates?.length === 2);
    const r = await app.importTaxSoftwareCsv("export.csv", parseCsv(KOINLY), ws[0]!.id);
    assert.equal(r.inserted, 6, "avec l'adresse choisie (le doublon n'existe pas ici)");
  });
});
