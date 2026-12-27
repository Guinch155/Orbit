import { costSplit } from "../../src/core/cost";
/**
 * SIMULATION COMPLÈTE (chiffres INVENTÉS) — sert à la vérification par un expert indépendant.
 * Lance : npx tsx --test tests/sim/scenario.test.ts  → écrit tout dans /tmp/orbit-sim/
 *   - inputs/ : les fichiers donnés à Orbit (relevé bancaire factice, relevé Binance, export Bybit)
 *   - SCENARIO.md : toutes les opérations et tous les cours, en clair
 *   - outputs.json : ce qu'Orbit calcule (valeur, versé, résultat, décomposition, avoirs, fiscalité 2025…)
 *   - dossier/ : le dossier fiscal 2025 exporté par Orbit (fichiers du ZIP + PDF + texte du PDF)
 * Chemins réels : import Binance et futures, synchro Hyperliquid (réseau simulé), leases Nolus,
 * « Mes versements » depuis un relevé bancaire.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { PortfolioApp } from "../../src/services/app";
import { memoryDb } from "../sqlite-driver";
import { createRepositories } from "../../src/database/repositories";
import { Dec, type PriceProvider } from "../../src/core/index";
import { parseCsv } from "../../src/services/import/importer";
import { gridToContributions } from "../../src/ui/contributions";
import { fromEtl, fromState } from "../../src/blockchain/cosmos/nolus";
import { convertPrefix } from "../../src/blockchain/cosmos/bech32";
import { buildTaxDossier } from "../../src/services/tax-dossier";
import { tx } from "../helpers";

const OUT = "/tmp/orbit-sim";

// ───────────── cours (EUR) — INVENTÉS ─────────────
const HIST: Record<string, (d: string) => string> = {
  usdt: () => "0.92", usdc: () => "0.92", eth: () => "2500", sol: () => "125",
  atom: (d) => (d < "2025-07-01" ? "8" : "6"),
  btc: (d) => (d < "2025-04-01" ? "45000" : "60000"),
};
const NOW: Record<string, string> = { cosmos: "5", bitcoin: "80000", ethereum: "3000", tether: "0.92", "usd-coin": "0.92", solana: "150" };

// ───────────── fichiers donnés à Orbit — INVENTÉS ─────────────
const BANK = `Date;Libellé;Débit;Crédit
15/01/2025;VIREMENT VERS BINANCE EXEMPLE;3000,00;
10/05/2025;VIREMENT VERS BINANCE EXEMPLE;2000,00;
`;
const BINANCE = `"User_ID","UTC_Time","Account","Operation","Coin","Change","Remark"
"1","2025-01-15 10:00:00","Spot","Deposit","EUR","3000",""
"1","2025-01-20 10:00:00","Spot","Transaction Spend","EUR","-800",""
"1","2025-01-20 10:00:00","Spot","Transaction Buy","ATOM","100",""
"1","2025-01-20 10:00:00","Spot","Transaction Fee","ATOM","-0.1",""
"1","2025-01-21 12:00:00","Spot","Simple Earn Flexible Subscription","ATOM","-99.9",""
"1","2025-01-21 12:00:00","Earn","Simple Earn Flexible Subscription","ATOM","99.9",""
"1","2025-02-10 10:00:00","Spot","Transaction Spend","EUR","-1800",""
"1","2025-02-10 10:00:00","Spot","Transaction Buy","BTC","0.04",""
"1","2025-02-20 10:00:00","Spot","Transaction Spend","EUR","-460",""
"1","2025-02-20 10:00:00","Spot","Transaction Buy","USDT","500",""
"1","2025-02-28 10:00:00","Spot","Transaction Spend","EUR","-1012",""
"1","2025-02-28 10:00:00","Spot","Transaction Buy","USDC","1100",""
"1","2025-03-01 08:00:00","Spot","Withdraw","USDC","-1000",""
"1","2025-03-01 09:00:00","Spot","Transaction Spend","EUR","-400",""
"1","2025-03-01 09:00:00","Spot","Transaction Buy","ETH","0.16",""
"1","2025-03-05 09:00:00","Spot","Transfer Between Main and Futures","USDT","-500",""
"1","2025-03-05 09:00:00","USDT-Futures","Transfer Between Main and Futures","USDT","500",""
"1","2025-03-10 15:00:00","USDT-Futures","Realized Profit and Loss","USDT","120",""
"1","2025-03-10 15:00:00","USDT-Futures","Fee","USDT","-4",""
"1","2025-03-10 16:00:00","USDT-Futures","Funding Fee","USDT","-1.5",""
"1","2025-03-11 15:00:00","USDT-Futures","Realized Profit and Loss","USDT","-60",""
"1","2025-03-11 15:00:00","USDT-Futures","Fee","USDT","-2",""
"1","2025-03-30 08:00:00","Spot","Withdraw","USDC","-100",""
"1","2025-05-10 10:00:00","Spot","Deposit","EUR","2000",""
"1","2025-06-15 14:00:00","Spot","Transaction Sold","BTC","-0.01",""
"1","2025-06-15 14:00:00","Spot","Transaction Revenue","EUR","600",""
"1","2025-06-15 14:00:00","Spot","Transaction Fee","EUR","-0.6",""
"1","2025-07-01 00:00:00","Earn","Simple Earn Flexible Interest","ATOM","2",""
`;
const BYBIT = `Contracts,Closing Direction,Qty,Entry Price,Exit Price,Closed P&L,Exit Type,Create Time,Trade Time(UTC+0)
BTCUSDT,Close Long,0.01,60000,64550,45.50,Trade,2025-04-01 09:00:00,2025-04-02 15:00:00
ETHUSDT,Close Short,0.5,2500,2540,-20.00,Trade,2025-04-02 10:00:00,2025-04-03 18:30:00
`;
// Hyperliquid (réseau simulé, format de l'API) : dépôt 1 000 USDC, +200 −3 le 5/3 ; −80 −2 −1 le 6/3
const HL_ADDR = "0x1111111111111111111111111111111111111111";
const ts = (iso: string) => Date.parse(iso);
const hlApi = async (_u: string, init?: RequestInit) => {
  const b = JSON.parse(String(init?.body ?? "{}"));
  const j = (o: unknown) => new Response(JSON.stringify(o));
  if (b.type === "clearinghouseState") return j({ marginSummary: { accountValue: "1114" } });
  if (b.type === "userFillsByTime") return j(b.startTime > ts("2025-12-31T00:00:00Z") ? [] : [
    { time: ts("2025-03-05T10:00:00Z"), coin: "BTC", closedPnl: "200", fee: "3", feeToken: "USDC" },
    { time: ts("2025-03-06T10:00:00Z"), coin: "ETH", closedPnl: "-80", fee: "2", feeToken: "USDC" },
  ]);
  if (b.type === "userFunding") return j(b.startTime > ts("2025-12-31T00:00:00Z") ? [] : [{ time: ts("2025-03-06T12:00:00Z"), delta: { type: "funding", usdc: "-1" } }]);
  if (b.type === "userNonFundingLedgerUpdates") return j(b.startTime > ts("2025-12-31T00:00:00Z") ? [] : [{ time: ts("2025-03-01T08:10:00Z"), hash: "0xdepotexemple", delta: { type: "deposit", usdc: "1000" } }]);
  return new Response("", { status: 400 });
};
// Nolus : lease SOL ouvert le 1/4 (apport 100 USDC + emprunt 400 USDC → 4 SOL à 125 $), dette actuelle 400 + 2 d'intérêts
const LEASE = {
  contract: "nolus1leaseexemple", protocol: "SOLANA-METIS-USDC", status: "open", position_type: "long", asset: "SOL",
  opened_at: "2025-04-01T10:00:00Z", open_tx_hash: "NOLUSOUVERTURE",
  down_payment: { amount: "100.000000", ticker: "USDC", usd: "100" }, loan: { amount: "400.000000", ticker: "USDC", usd: "400" },
  leased: { amount: "4.000000000", ticker: "SOL" }, entry_price: "125", leverage_at_open: "5",
  repaid_usd: "0", loan_interest_paid_usd: "0", margin_interest_paid_usd: "0", liquidated_usd: "0", close: null, valuation: null, history: [],
};
const LEASE_STATE = { data: { opened: {
  amount: { amount: "4000000000", ticker: "SOL" }, principal_due: { amount: "400000000", ticker: "USDC" },
  due_interest: { amount: "2000000", ticker: "USDC" }, overdue_interest: { amount: "0", ticker: "USDC" }, due_margin: { amount: "0", ticker: "USDC" }, overdue_margin: { amount: "0", ticker: "USDC" },
} } };

const SCENARIO = `# Scénario de simulation Orbit (chiffres INVENTÉS, année 2025, monnaie EUR)

## Cours historiques (EUR, chaque jour de 2025)
- USDT, USDC : 0,92 toute l'année ; ETH : 2 500 ; SOL : 125
- ATOM : 8 jusqu'au 30/06, 6 à partir du 01/07
- BTC : 45 000 jusqu'au 31/03, 60 000 à partir du 01/04

## Cours actuels (aujourd'hui)
ATOM 5 · BTC 80 000 · ETH 3 000 · USDT 0,92 · USDC 0,92 · SOL 150

## Relevé bancaire factice (inputs/banque.csv) → « Mes versements »
- 15/01/2025 : 3 000 € versés vers Binance ; 10/05/2025 : 2 000 € → total 5 000 €

## Binance (inputs/binance.csv, relevé « Transaction History »)
- 15/01 dépôt 3 000 € ; 10/05 dépôt 2 000 €
- 20/01 achat 100 ATOM pour 800 € (frais 0,1 ATOM) ; 21/01 99,9 ATOM placés en Earn (interne)
- 10/02 achat 0,04 BTC pour 1 800 €
- 20/02 achat 500 USDT pour 460 €
- 28/02 achat 1 100 USDC pour 1 012 €
- 01/03 08:00 retrait 1 000 USDC → arrive sur Hyperliquid à 08:10 (dépôt)
- 01/03 achat 0,16 ETH pour 400 €
- 05/03 500 USDT passés Spot → Futures (interne)
- Futures (compte USDT-Futures) : 10/03 P&L réalisé +120, frais −4, financement −1,5 (= +114,5 USDT) ; 11/03 P&L −60, frais −2 (= −62 USDT)
- 30/03 retrait 100 USDC → arrive sur le wallet Nolus (30/03 08:05)
- 15/06 VENTE de 0,01 BTC contre 600 € (frais 0,60 €) — seule cession imposable de l'année
- 01/07 intérêts Earn +2 ATOM (récompense)

## Bybit (inputs/bybit-closed-pnl.csv, « P&L clôturé »)
- 02/04 +45,50 USDT ; 03/04 −20,00 USDT (net +25,50 USDT)

## Hyperliquid (adresse ${HL_ADDR}, lu par la synchro d'Orbit sur un réseau simulé)
- 01/03 08:10 dépôt 1 000 USDC (venant de Binance)
- 05/03 BTC : P&L +200, frais 3 → +197 USDC ; 06/03 ETH : P&L −80, frais 2, financement −1 → −83 USDC
- valeur du compte aujourd'hui : 1 114 USDC

## Nolus (wallet nolus1…)
- 30/03 08:05 réception 100 USDC (depuis Binance)
- 01/04 lease SOL ouvert : apport 100 USDC + emprunt 400 USDC → 4 SOL (prix d'entrée 125 $)
- aujourd'hui : 4 SOL en dépôt, dette 400 USDC + 2 USDC d'intérêts = 402 USDC

## Ce qu'il faut vérifier (méthode française, art. 150 VH bis)
- Prix total d'acquisition = euros réellement investis dans les cryptos avant la cession
- Plus-value de la vente du 15/06 = prix de cession − prix total d'acquisition × prix de cession / valeur globale du portefeuille juste avant la cession
- Futures / perpétuels : hors annexe 2086 ; montrés à part, convertis au cours du jour
- Récompenses Earn : revenus (ou prix d'acquisition 0 selon la méthode choisie)
`;

test("simulation complète : Orbit calcule, exporte ; tout est écrit pour l'expert", async () => {
  rmSync(OUT, { recursive: true, force: true });
  for (const d of ["inputs", "dossier"]) mkdirSync(`${OUT}/${d}`, { recursive: true });
  writeFileSync(`${OUT}/SCENARIO.md`, SCENARIO);
  writeFileSync(`${OUT}/inputs/banque.csv`, BANK);
  writeFileSync(`${OUT}/inputs/binance.csv`, BINANCE);
  writeFileSync(`${OUT}/inputs/bybit-closed-pnl.csv`, BYBIT);

  const prov: PriceProvider = { id: "sim", async current(ids) { const m = new Map(); for (const i of ids) if (NOW[i]) m.set(i, { price: Dec.from(NOW[i]!), change24h: null, marketCap: null }); return m; }, async range() { return []; } } as PriceProvider;
  const fetchFn = async (u: string, init?: RequestInit) => (String(u).includes("hyperliquid") ? hlApi(u, init) : new Response("", { status: 503 }));
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: fetchFn as never, priceProviders: () => [prov] });
  await app.setSetting("currency", "EUR");

  // cours historiques : chaque jour de 2025
  const rows: { asset_id: string; currency: string; timestamp: string; price: string; source: string }[] = [];
  for (let t = Date.UTC(2025, 0, 1); t <= Date.UTC(2025, 11, 31); t += 86400000) {
    const d = new Date(t).toISOString().slice(0, 10);
    for (const [a, f] of Object.entries(HIST)) rows.push({ asset_id: a, currency: "EUR", timestamp: `${d}T00:00:00.000Z`, price: f(d), source: "sim" });
  }
  await app.repos.prices.save(rows as never);

  // Mes versements : relevé bancaire factice
  await app.setContributions(gridToContributions(parseCsv(BANK)));
  await app.setSetting("contribution_base", "replace"); // relevé bancaire complet

  // Binance (spot + futures), puis Bybit (futures)
  const bn = await app.importBinance("binance.csv", parseCsv(BINANCE));
  // question posée après l'import : « Ton compte Binance est-il toujours ouvert ? » → Oui
  await app.setExchangeActive(await app.binanceWallet(), true);
  const by = await app.importDerivatives("bybit-closed-pnl.csv", parseCsv(BYBIT));

  // Hyperliquid : vraie synchro, réseau simulé
  const hl = await app.addWallet({ name: "Hyperliquid", network: "hyperliquid", address: HL_ADDR });
  await app.syncWallet(hl.id);

  // Nolus : leases (format de l'indexeur et du contrat) + mouvements du wallet
  const nl = await app.addWallet({ name: "Nolus", network: "nolus", address: convertPrefix("cosmos1qypqxpq9qcrsszg2pvxq6rs0zqg3yyc5lzv7xu", "nolus")! });
  const lease = fromEtl(LEASE as never);
  await app.saveNolusLeases(nl.id, [{ ...lease, live: fromState(lease, LEASE_STATE) }]);
  await app.repos.transactions.insertMany([
    { ...tx("TRANSFER_IN", "usdc", "100", { walletId: nl.id, timestamp: "2025-03-30T08:05:00.000Z" }), source: "sync:nolus", externalId: "nolus-in", txHash: "NOLUSRECEPTION" },
    { ...tx("TRANSFER_OUT", "usdc", "100", { walletId: nl.id, timestamp: "2025-04-01T10:00:00.000Z" }), source: "sync:nolus", externalId: "nolus-out", txHash: "NOLUSOUVERTURE" },
  ] as never);
  await app.repos.balances.replaceForWallet(nl.id, [
    { asset_id: "usdc", liquid: "0", staked: "0", unbonding: "0", pending_rewards: "0" },
    { asset_id: "nlease-sol", liquid: "4", staked: "0", unbonding: "0", pending_rewards: "0" },
    { asset_id: "ndebt-usdc", liquid: "402", staked: "0", unbonding: "0", pending_rewards: "0" },
  ]);
  await app.repos.wallets.markSynced(nl.id, "1");
  (app as unknown as { changed(): void }).changed();

  // valorisation des opérations (cours du jour), comme le fait Orbit en arrière-plan
  await app.valueInBackground((await app.repos.transactions.all()).filter((t) => !t.fiatValue));
  (app as unknown as { changed(): void }).changed();

  const d = await app.dashboard();
  const costs = await app.transactionCostSteps(d), missingCosts = await app.missingCost();
  const lastCost = new Map<string, Dec | null>();
  for (const steps of costs.byTx.values()) for (const step of steps) lastCost.set(step.asset, step.after.pru);
  for (const p of d.report.positions) {
    const expected = costSplit(p, missingCosts.get(p.asset)).revient?.toString() ?? null;
    assert.equal(costs.final.get(p.asset)?.pru?.toString() ?? null, expected, p.asset);
    assert.equal(lastCost.get(p.asset)?.toString() ?? null, expected, p.asset + " dernier après");
  }
  const split = await app.resultSplit();
  const perp = await app.perpSummary();
  const contrib = await app.contributionReport();
  const tax = await app.taxReport(2025);
  const shown = await app.transactions();
  const wallets = await app.repos.wallets.all();
  const wname = (id: string | null | undefined) => wallets.find((w) => w.id === id)?.name ?? "";
  const j = (v: unknown): unknown => v instanceof Dec ? v.toString() : Array.isArray(v) ? v.map(j) : v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, j(x)])) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== "function").map(([k, x]) => [k, j(x)])) : v;
  const outputs = {
    note: "Sorties d'Orbit pour le scénario SCENARIO.md (montants en EUR sauf mention).",
    imports: { binance: { inserted: bn.inserted, unknownOperations: bn.unknownOperations, derivatives: bn.derivatives }, bybit: { inserted: by.inserted, byCoin: by.byCoin, days: by.days } },
    global: j(d.global),
    positions: d.report.positions.map((p) => j({ asset: p.asset, quantity: p.quantity, costBasis: p.costBasis, averageCost: (p as { averageCost?: Dec }).averageCost, price: p.price, value: (p as { value?: Dec }).value, unrealizedPnl: (p as { unrealizedPnl?: Dec }).unrealizedPnl, realizedPnl: p.realizedPnl })),
    resultSplit: j(split),
    perpSummary: j(perp),
    contributions: j(contrib),
    tax2025: j(tax),
    transactions: shown.map((t) => ({ date: t.timestamp, wallet: wname(t.walletId), counterWallet: wname(t.counterWalletId), type: t.type, asset: t.asset, quantity: t.quantity, counterAsset: t.counterAsset ?? null, counterQuantity: t.counterQuantity ?? null, fiatValue: t.fiatValue ?? null, fee: t.feeAmount ?? null, feeAsset: t.feeAsset ?? null, source: t.source, notes: t.notes ?? null, excluded: (t as { excluded?: boolean }).excluded ?? false })),
  };
  writeFileSync(`${OUT}/outputs.json`, JSON.stringify(outputs, null, 2));

  // dossier fiscal 2025 tel qu'exporté par Orbit
  const dos = await buildTaxDossier(app, 2025);
  const b = dos.zip, v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder();
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const size = v.getUint32(p + 18, true), nl2 = v.getUint16(p + 26, true), el = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 30, p + 30 + nl2));
    const path = `${OUT}/dossier/${name}`;
    mkdirSync(path.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(path, b.subarray(p + 30 + nl2 + el, p + 30 + nl2 + el + size));
    p += 30 + nl2 + el + size;
  }
  writeFileSync(`${OUT}/dossier/${dos.name}.zip`, dos.zip);
  writeFileSync(`${OUT}/dossier/rapport.pdf`, dos.pdf);
  try { execFileSync("pdftotext", ["-layout", `${OUT}/dossier/rapport.pdf`, `${OUT}/dossier/rapport.txt`]); } catch { /* texte du PDF indisponible */ }

  // garde-fous minimaux (le reste est vérifié par l'expert)
  assert.ok(d.global.value.isPos());
  assert.equal(tax.lines.length, 1, "une seule cession imposable (vente BTC du 15/06)");
});
