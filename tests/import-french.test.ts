/** Relevés français : même lecture que le relevé anglais équivalent (toutes les opérations sont INVENTÉES). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { frenchExport } from "../src/services/import/french";
import { adaptExport } from "../src/services/import/adapters";
import { normalizeBinanceStatement, parseBinance } from "../src/services/import/binance";
import { parseKraken } from "../src/services/import/kraken";
import { parseLedgerLive, parseSwissborg } from "../src/services/import/exchanges";
import { detectDerivatives } from "../src/services/import/derivatives";
import type { Cell } from "../src/services/import/importer";

const T = (s: string): string[][] => s.trim().split("\n").map((l) => l.trim().split("|"));
const same = (platform: string, en: string, fr: string) => {
  const e = adaptExport(T(en)), t = frenchExport(T(fr));
  assert.ok(e, `${platform} : relevé anglais reconnu`);
  assert.equal(e.platform, platform);
  assert.equal(t?.platform, platform, "relevé français reconnu");
  assert.deepEqual(t!.unknown, []);
  // la note reprend le mot d'origine : comparée à part, tout le reste est identique
  assert.deepEqual(adaptExport(t!.grid), e);
  assert.ok(e.grid.length > 2 && !e.grid.slice(1).some((r) => r[1] === "NEEDS_REVIEW"), "opérations réellement classées");
  assert.equal(frenchExport(T(en)), null, "relevé anglais jamais touché");
};

test("Coinbase", () => same("Coinbase",
  `ID|Timestamp|Transaction Type|Asset|Quantity Transacted|Price Currency|Price at Transaction|Subtotal|Total (inclusive of fees and/or spread)|Fees and/or Spread|Notes
   a1|2024-03-05 10:15:00 UTC|Buy|BTC|0.0125|EUR|58123.45|726.54|728.04|1.50|
   a2|2024-04-11 08:00:00 UTC|Sell|ETH|-0.5|EUR|3210.70|1605.35|1604.55|0.80|
   a3|2024-07-14 23:59:00 UTC|Staking Income|ATOM|0.123456|EUR|8.10|1.00|1.00|0.00|
   a4|2024-08-14 23:59:00 UTC|Staking Transfer|ATOM|5|EUR|8.10|40.5|40.5|0.00|
   a5|2025-01-31 12:00:00 UTC|Receive|USDC|1000|EUR|0.92|920|920|0.00|`,
  `ID|Horodatage|Type de transaction|Actif|Quantité échangée|Devise du prix|Prix lors de la transaction|Sous-total|Total (frais et/ou spread inclus)|Frais et/ou spread|Notes
   a1|2024-03-05 10:15:00 UTC|Achat|BTC|0.0125|EUR|58123.45|726.54|728.04|1.50|
   a2|2024-04-11 08:00:00 UTC|Vente|ETH|-0.5|EUR|3210.70|1605.35|1604.55|0.80|
   a3|2024-07-14 23:59:00 UTC|Revenus de staking|ATOM|0.123456|EUR|8.10|1.00|1.00|0.00|
   a4|2024-08-14 23:59:00 UTC|Transfert de staking|ATOM|5|EUR|8.10|40.5|40.5|0.00|
   a5|2025-01-31 12:00:00 UTC|Réception|USDC|1000|EUR|0.92|920|920|0.00|`));

test("Bitvavo", () => same("Bitvavo",
  `Timezone|Date|Time|Type|Currency|Amount|Quote Currency|Quote Price|Received / Paid Currency|Received / Paid Amount|Fee currency|Fee amount|Status|Transaction ID
   UTC|2024-03-05|10:15:00|Buy|ATOM|10|EUR|8|EUR|-80.2|EUR|0.2|Completed|t1
   UTC|2024-03-06|10:15:00|Staking|ATOM|0.5|||||||Distributed|t2
   UTC|2024-03-07|10:15:00|Withdrawal|ATOM|-2|||||ATOM|0.01|Completed|t3`.replace("Distributed", "Completed"),
  `Fuseau horaire|Date|Heure|Type|Devise|Montant|Devise de cotation|Prix de cotation|Devise reçue / payée|Montant reçu / payé|Devise des frais|Montant des frais|Statut|ID de transaction
   UTC|2024-03-05|10:15:00|Achat|ATOM|10|EUR|8|EUR|-80.2|EUR|0.2|Terminé|t1
   UTC|2024-03-06|10:15:00|Staking|ATOM|0.5|||||||Terminée|t2
   UTC|2024-03-07|10:15:00|Retrait|ATOM|-2|||||ATOM|0.01|Effectué|t3`));

test("Crypto.com", () => same("Crypto.com",
  `Timestamp (UTC)|Transaction Description|Currency|Amount|To Currency|To Amount|Native Currency|Native Amount|Transaction Kind|Transaction Hash
   2024-03-05 10:15:00|Achat BTC|EUR|-728.04|BTC|0.0125|EUR|728.04|viban_purchase|
   2024-07-14 23:59:00|Earn|ATOM|0.123456|||EUR|1.00|crypto_earn_interest_paid|`,
  `Horodatage (UTC)|Description de la transaction|Devise|Montant|Vers la devise|Vers le montant|Devise locale|Montant en devise locale|Type de transaction|Hash de transaction
   2024-03-05 10:15:00|Achat BTC|EUR|-728.04|BTC|0.0125|EUR|728.04|viban_purchase|
   2024-07-14 23:59:00|Earn|ATOM|0.123456|||EUR|1.00|crypto_earn_interest_paid|`));

test("Bitpanda", () => same("Bitpanda",
  `Transaction ID|Timestamp (UTC)|Transaction Type|In/Out|Amount Fiat|Fiat|Amount Asset|Asset|Asset market price|Asset market price currency|Asset class|Product ID|Fee|Fee asset
   b1|2024-03-05 10:15:00|buy|incoming|100|EUR|10|ATOM|10|EUR|Cryptocurrency|1|0|-
   b2|2024-03-06 10:15:00|withdrawal|outgoing|50|EUR|5|ATOM|10|EUR|Cryptocurrency|1|0|-`,
  `ID de transaction|Horodatage (UTC)|Type de transaction|Entrée/Sortie|Montant fiat|Fiat|Montant de l'actif|Actif|Prix du marché de l’actif|Devise du prix de l'actif|Classe d'actif|ID du produit|Frais|Devise des frais
   b1|2024-03-05 10:15:00|Achat|Entrant|100|EUR|10|ATOM|10|EUR|Cryptomonnaie|1|0|-
   b2|2024-03-06 10:15:00|Retrait|Sortant|50|EUR|5|ATOM|10|EUR|Cryptomonnaie|1|0|-`));

test("Bitget, fuseau de l'en-tête gardé", () => same("Bitget",
  `Date (UTC+2)|Coin|Type|Amount|Fee|Available
   2024-03-05 10:15:00|ATOM|Deposit|10|0|10
   2024-03-06 10:15:00|ATOM|Withdrawal|-4|0|6
   2024-03-07 10:15:00|ATOM|Interest|0.1|0|6.1`,
  `Date (UTC+2)|Jeton|Type|Montant|Frais|Disponible
   2024-03-05 10:15:00|ATOM|Dépôt|10|0|10
   2024-03-06 10:15:00|ATOM|Retrait|-4|0|6
   2024-03-07 10:15:00|ATOM|Intérêts|0.1|0|6.1`));

test("Bybit", () => same("Bybit",
  `Uid|Coin|Type|QTY|Account Balance|Description|Date & Time(UTC)
   1|ATOM|Deposit|10|10||2024-03-05 10:15:00
   1|ATOM|Withdrawal|4|6||2024-03-06 10:15:00`.replace("Date & Time(UTC)", "Time (UTC)"),
  `UID|Jeton|Type|Quantité|Solde du compte|Description|Heure (UTC)
   1|ATOM|Dépôt|10|10||2024-03-05 10:15:00
   1|ATOM|Retrait|4|6||2024-03-06 10:15:00`));

test("OKX", () => same("OKX",
  `Time (UTC)|Type|Amount|Before Balance|After Balance|Fee|Symbol
   2024-03-05 10:15:00|Deposit|10|0|10|0|ATOM
   2024-03-06 10:15:00|Withdrawal|4|10|6|0|ATOM`,
  `Heure (UTC)|Type|Montant|Solde avant|Solde après|Frais|Symbole
   2024-03-05 10:15:00|Dépôt|10|0|10|0|ATOM
   2024-03-06 10:15:00|Retrait|4|10|6|0|ATOM`));

test("KuCoin", () => same("KuCoin",
  `UID|Account Type|Currency|Side|Amount|Fee|Time (UTC)|Remark|Type
   1|mainAccount|ATOM|Deposit|10|0|2024-03-05 10:15:00|Deposit|Deposit
   1|mainAccount|ATOM|Withdrawal|4|0|2024-03-06 10:15:00|Withdrawal|Withdrawal`.replaceAll("|Deposit|10", "|In|10").replaceAll("|Withdrawal|4", "|Out|4"),
  `UID|Type de compte|Devise|Sens|Montant|Frais|Heure (UTC)|Remarque|Type
   1|mainAccount|ATOM|Entrée|10|0|2024-03-05 10:15:00|Deposit|Dépôt
   1|mainAccount|ATOM|Sortie|4|0|2024-03-06 10:15:00|Withdrawal|Retrait`));

test("Nexo", () => same("Nexo",
  `Transaction|Type|Input Currency|Input Amount|Output Currency|Output Amount|USD Equivalent|Details|Date / Time (UTC)
   n1|Interest|ATOM|0.1|ATOM|0.1|$0.80|approved / Interest|2024-03-05 10:15:00
   n2|Interest|ATOM|0.2|ATOM|0.2|$1.60|approved / Interest|2024-03-06 10:15:00`,
  `Transaction|Type|Devise d'entrée|Montant d'entrée|Devise de sortie|Montant de sortie|Équivalent USD|Détails|Date / Heure (UTC)
   n1|Intérêts|ATOM|0.1|ATOM|0.1|$0.80|approved / Interest|2024-03-05 10:15:00
   n2|Intérêts|ATOM|0.2|ATOM|0.2|$1.60|approved / Interest|2024-03-06 10:15:00`));

const strip = (txs: { id?: string; notes?: string | null }[]) => txs.map(({ id: _i, notes: _n, ...t }) => t);
const o = { walletId: "w", currency: "EUR" as const, batchId: "b" };

test("Binance : opérations et titres en français, fuseau gardé", () => {
  const en = `User_ID|UTC_Time (UTC+2)|Account|Operation|Coin|Change|Remark
    1|2024-03-05 10:15:00|Spot|Transaction Buy|ATOM|10|
    1|2024-03-05 10:15:00|Spot|Transaction Spend|EUR|-80|
    1|2024-03-05 10:15:00|Spot|Transaction Fee|ATOM|-0.01|
    1|2024-03-06 10:15:00|Spot|Staking Rewards|ATOM|0.2|
    1|2024-03-07 10:15:00|Spot|Withdraw|ATOM|-3|`;
  const fr = en.replace("User_ID|UTC_Time (UTC+2)|Account|Operation|Coin|Change|Remark", "ID utilisateur|Heure (UTC+2)|Compte|Opération|Jeton|Variation|Remarque")
    .replace("Transaction Buy", "Achat de transaction").replace("Transaction Spend", "Dépense de transaction").replace("Transaction Fee", "Frais de transaction").replace("Staking Rewards", "Récompenses de staking").replace("Withdraw", "Retrait");
  const t = frenchExport(T(fr))!;
  assert.equal(t?.platform, "Binance"); assert.deepEqual(t.unknown, []);
  assert.deepEqual(normalizeBinanceStatement(t.grid), normalizeBinanceStatement(T(en)));
  assert.equal(normalizeBinanceStatement(t.grid)!.tzOffsetHours, 2);
  assert.ok(typeof parseBinance === "function");
  assert.equal(frenchExport(T(en)), null);
});

test("Kraken, SwissBorg, Ledger Live : même lecture dans les deux langues", () => {
  const k = `txid|refid|time|type|subtype|aclass|asset|amount|fee|balance
    A|R|2024-03-05 10:15:00|spend||currency|ZEUR|-80|0.2|0
    B|R|2024-03-05 10:15:00|receive||currency|ATOM|10|0|10
    C|S|2024-03-06 10:15:00|withdrawal||currency|ATOM|-4|0.1|5.9`;
  const kf = k.replace("txid|refid|time|type|subtype|aclass|asset|amount|fee|balance", "ID de transaction|ID de référence|Heure|Type|Sous-type|Classe d'actif|Actif|Montant|Frais|Solde").replace("spend", "Dépense").replace("receive", "Réception").replace("withdrawal", "Retrait");
  const tk = frenchExport(T(kf))!; assert.equal(tk?.platform, "Kraken");
  const ek = parseKraken(T(k), o)!; assert.ok(ek.transactions.length >= 2);
  assert.deepEqual(parseKraken(tk.grid, o), ek);

  const s = `Local time|Time in UTC|Type|Currency|Gross amount|Gross amount (EUR)|Fee|Fee (EUR)|Net amount|Net amount (EUR)|Note
    2024-03-05 11:15:00|2024-03-05 10:15:00|Sell|EUR|80|80|0|0|80|80|
    2024-03-05 11:15:00|2024-03-05 10:15:00|Buy|ATOM|10|80|0.1|0.8|9.9|79.2|
    2024-03-06 11:15:00|2024-03-06 10:15:00|Withdrawal|ATOM|4|32|0.1|0.8|3.9|31.2|`;
  const sf = s.replace(/^.*\n/, "Heure locale|Heure UTC|Type|Devise|Montant brut|Montant brut (EUR)|Frais|Frais (EUR)|Montant net|Montant net (EUR)|Remarque\n").replace("Sell", "Vente").replace("Buy", "Achat").replace("Withdrawal", "Retrait");
  const ts = frenchExport(T(sf))!; assert.equal(ts?.platform, "SwissBorg");
  const es = parseSwissborg(T(s), o)!; assert.equal(es.transactions.length, 2);
  assert.deepEqual(parseSwissborg(ts.grid, o), es);

  const l = `Operation Date|Status|Currency Ticker|Operation Type|Operation Amount|Operation Fees|Operation Hash|Account Name|Account xpub|Countervalue Ticker|Countervalue at Operation Date|Countervalue at CSV Export
    2024-03-05T10:15:00.000Z|Confirmed|BTC|IN|0.01|0|h1|Compte|x|EUR|500|600
    2024-03-06T10:15:00.000Z|Confirmed|BTC|OUT|0.002|0.0001|h2|Compte|x|EUR|100|120`;
  const lf = l.replace(/^.*\n/, "Date de l'opération|Statut|Symbole de la devise|Type d'opération|Montant de l'opération|Frais de l'opération|Hash de l'opération|Nom du compte|xpub du compte|Symbole de la contre-valeur|Contre-valeur à la date de l'opération|Contre-valeur à l'export CSV\n").replaceAll("Confirmed", "Confirmé").replace("|IN|", "|Réception|").replace("|OUT|", "|Envoi|");
  const tl = frenchExport(T(lf))!; assert.equal(tl?.platform, "Ledger Live");
  const lo = { ...o, walletFor: () => "w", skipAccount: () => false, knownHashes: new Set<string>() };
  const el = parseLedgerLive(T(l), lo); assert.equal(el.transactions.length, 2);
  assert.deepEqual(strip(parseLedgerLive(tl.grid, lo).transactions), strip(el.transactions));
});

test("futures en français : jamais lus comme des achats de cryptos", () => {
  const ordres = T(`Heure (UTC)|Paire|Sens|Quantité|Prix|Levier
    2024-03-05 10:15:00|BTCUSDT|Achat|0.1|60000|10`);
  assert.equal(detectDerivatives(frenchExport(ordres)!.grid)?.kind, "orders");
  const pnl = T(`Heure (UTC)|Contrat|Sens de clôture|Quantité|Prix d'entrée|Prix de sortie|P&L clôturé
    2024-03-05 10:15:00|BTCUSDT|Vente|0.1|60000|61000|100`);
  assert.equal(detectDerivatives(frenchExport(pnl)!.grid)?.kind, "pnl");
});

test("mot inconnu : signalé, jamais deviné ; tableau personnel et ordres par paire laissés à la lecture habituelle", () => {
  const t = frenchExport(T(`Date (UTC)|Jeton|Type|Montant|Frais|Disponible
    2024-03-05 10:15:00|ATOM|Dépôt|10|0|10
    2024-03-06 10:15:00|ATOM|Bidule spécial|-4|0|6`))!;
  assert.deepEqual(t.unknown, ["Bidule spécial"]);
  assert.equal(adaptExport(t.grid)!.grid[2]![1], "NEEDS_REVIEW");
  const perso: Cell[][] = T(`Date|Type|Actif|Quantité|Prix|Frais
    05/03/2024|Achat|ATOM|10|8|0,2`);
  assert.equal(frenchExport(perso), null);
  const paires = T(`Date|Paire|Sens|Quantité|Prix|Montant|Frais
    2024-03-05 10:15:00|ATOM/EUR|Achat|10|8|80|0.1`);
  assert.equal(frenchExport(paires), null);
  assert.equal(adaptExport(paires)!.pairs, true);
});

test("un journal personnel signé n'est pas attribué à Binance au seul vu de ses mouvements", () => {
  const personal = T(`Date|Opération|Actif|Montant
    2025-01-03 09:00:00|Dépôt|ATOM|12
    2025-01-04 09:00:00|Retrait|ATOM|-3`);
  assert.equal(frenchExport(personal), null);
  const partlyEnglish = [personal[0]!, ...personal.slice(1).map((r, i) => [r[0]!, i ? "Withdraw" : "Deposit", ...r.slice(2)])];
  assert.equal(normalizeBinanceStatement(partlyEnglish), null);
});

test("titres anglais et opérations françaises : traduction nécessaire avant la lecture", () => {
  const g = T(`Date (UTC)|Coin|Type|Amount|Fee|Available
    2025-01-03 09:00:00|ATOM|Dépôt|12|0|12
    2025-01-04 09:00:00|ATOM|Retrait|-3|0|9`);
  const fr = frenchExport(g)!;
  assert.equal(fr?.platform, "Bitget");
  assert.deepEqual(fr.grid.slice(1).map(r => r[2]), ["Deposit","Withdrawal"]);
  assert.deepEqual(fr.unknown, []);
});

test("une opération Ledger non prise en charge n'est pas réputée traduite", () => {
  const g = T(`Date de l'opération|Statut|Symbole de la devise|Type d'opération|Montant de l'opération|Frais de l'opération|Hash de l'opération|Nom du compte|xpub du compte
    2025-01-03 09:00:00|Confirmé|ATOM|Achat|12|0|fictif|Test|fictif`);
  const fr = frenchExport(g)!;
  assert.equal(fr?.platform, "Ledger Live");
  assert.deepEqual(fr.unknown, ["Achat"]);
  assert.equal(fr.grid[1]![3], "Achat");
});

test("Binance : toutes les lignes et précision exacte, même sans vente ni retrait", () => {
  const g = T(`ID utilisateur|Heure (UTC)|Compte|Opération|Jeton|Variation|Remarque
    1|2025-01-03 09:00:00|Spot|Dépôt|ATOM|1,234567890123456789|
    1|date invalide|Spot|Dépôt|ATOM|15|`);
  const fr = frenchExport(g)!;
  assert.equal(fr?.platform, "Binance");
  const n = normalizeBinanceStatement(fr.grid)!;
  assert.equal(n.grid.length, 3);
  const p = parseBinance(n.grid, { walletId:"fictif",currency:"EUR" });
  assert.equal(p.transactions[0]!.quantity, "1.234567890123456789");
  assert.ok(p.unknownOperations.some(s => s.includes("3")));
});

test("Nexo : un détail d'annulation français ne devient pas un crédit", () => {
  const g = T(`Transaction|Type|Devise d'entrée|Montant d'entrée|Devise de sortie|Montant de sortie|Équivalent USD|Détails|Date / Heure (UTC)
    a|Intérêts|ATOM|1|ATOM|1|4|Annulé / Interest|2025-01-03 09:00:00
    b|Intérêts|ATOM|2|ATOM|2|8|approved / Interest|2025-01-04 09:00:00
    c|Intérêts|ATOM|3|ATOM|3|12|En attente / Interest|2025-01-05 09:00:00`);
  const fr = frenchExport(g)!;
  assert.equal(fr?.platform, "Nexo");
  const a = adaptExport(fr.grid)!;
  assert.equal(a.skipped, 2);
  assert.equal(a.grid.length, 2);
});

test("Binance : compte non reconnu : signalé, et compté (sinon des tokens manqueraient)", () => {
  const g = T(`User_ID|UTC_Time|Account|Operation|Coin|Change|Remark
    1|2025-01-03 09:00:00|Compte inconnu|Deposit|ATOM|12|`);
  const p = parseBinance(normalizeBinanceStatement(g)!.grid, { walletId:"fictif",currency:"EUR" });
  assert.equal(p.transactions.length, 1);
  assert.match(p.unknownOperations.join(" "), /compte non reconnu/);
});

test("Ledger : le lecteur signale une ligne de type inconnu, au-delà de la traduction", () => {
  const g = T(`Operation Date|Status|Currency Ticker|Operation Type|Operation Amount|Operation Fees|Operation Hash|Account Name|Account xpub
    2025-01-03T09:00:00.000Z|Confirmed|ATOM|Inconnu|12|0|fictif|Test|fictif`);
  const p = parseLedgerLive(g, { ...o, walletFor: () => "w", skipAccount: () => false, knownHashes: new Set<string>() });
  assert.equal(p.transactions.length, 0);
  assert.deepEqual(p.unread, [2]);
});

test("Binance PDF : colonne « Time » (titre réel du relevé PDF) reconnue", () => {
  const g = T(`User ID|Time|Account|Operation|Coin|Change|Remark
    1|2024-03-05 10:15:00|Spot|Deposit|ATOM|10|
    1|2024-03-06 10:15:00|Spot|Withdraw|ATOM|-3|`);
  assert.equal(normalizeBinanceStatement(g)?.grid.length, 3);
});
