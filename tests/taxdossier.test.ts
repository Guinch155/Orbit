import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { makeZip } from "../src/services/zip";
import { buildTaxDossier } from "../src/services/tax-dossier";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";
import { applyLang } from "../src/ui/i18n";

/** Lecture minimale d'un ZIP « stocké » : noms et contenus. */
function unzip(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Map<string, string>(), dec = new TextDecoder();
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const size = v.getUint32(p + 18, true), nl = v.getUint16(p + 26, true), el = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 30, p + 30 + nl));
    out.set(name, dec.decode(b.subarray(p + 30 + nl + el, p + 30 + nl + el + size)));
    p += 30 + nl + el + size;
  }
  return out;
}

describe("Dossier de justificatifs fiscaux", () => {
  test("ZIP lisible (noms accentués, contenu intact)", () => {
    const z = unzip(makeZip([{ name: "récap.txt", data: "Prix d'acquisition : 58 421,25 €" }]));
    assert.equal(z.get("récap.txt"), "Prix d'acquisition : 58 421,25 €");
  });

  test("échange vers un stablecoin justifié comme non imposable ; vente en euros exonérée ; relevé d'origine joint", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const w = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    await app.repos.imports.create("b1", "releve.csv", 3);
    await app.saveImportFile("b1", "releve.csv", "text/csv", btoa("Date;Op\n2025;Buy"));
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "100", { walletId: w.id, fiatValue: "500", timestamp: "2025-01-10T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "1" },
      { ...tx("SWAP", "atom", "50", { walletId: w.id, counterAsset: "usdc", counterQuantity: "300", fiatValue: "280", timestamp: "2025-03-01T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "2" },
      { ...tx("SELL", "atom", "10", { walletId: w.id, fiatValue: "60", timestamp: "2025-06-01T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "3" },
    ]);
    await assert.rejects(buildTaxDossier(app, 2025), /Calcul incomplet/);
    await assert.rejects(app.exportForm2086Csv(2025), /Calcul incomplet/);
    const sale = (await app.transactions()).find(t => t.type === "SELL")!;
    await app.setTaxPortfolioValue(sale.id, "600");
    const d = await buildTaxDossier(app, 2025);
    const z = unzip(d.zip);
    const ces = z.get("donnees-detaillees/03_cessions-et-echanges-2025.csv")!;
    assert.match(ces, /Échange contre un stablecoin.*Non \(sursis d'imposition/);
    assert.match(ces, /Vente contre des euros";"Non \(seuil de 305 €\)"/);
    assert.equal(z.get("releves/releve.csv"), "Date;Op\n2025;Buy", "relevé joint tel quel");
    assert.ok(z.get("donnees-detaillees/04_journal-des-transactions-2025.csv")!.split("\r\n").length >= 4);
    assert.match(z.get("donnees-detaillees/01_recapitulatif-fiscal-2025.html")!, /Récapitulatif fiscal 2025/);
    assert.ok(z.has("LISEZMOI.txt"));
    // le rapport PDF en tête du dossier, valide et lisible
    const pdf = new TextDecoder("latin1").decode(d.pdf);
    assert.ok(pdf.startsWith("%PDF-1.4") && pdf.trimEnd().endsWith("%%EOF"), "PDF bien formé");
    assert.ok(z.has("Orbit-rapport-fiscal-2025.pdf"));
    assert.match(pdf, /En r\xe9sum\xe9/, "accents encodés (WinAnsi)");
    assert.match(pdf, /Cessions exon.r.es : ligne 51/, "la vente en euros apparaît dans le résumé");
  });
});

describe("Exports calqués sur les formulaires officiels", () => {
  test("2086 case par case en euros entiers, 3916-bis confirmé par l’utilisateur, méthode dans le PDF", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const okx = await app.addWallet({ name: "OKX", network: "manual", address: "" });
    const bin = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    await app.setTaxAccount(okx.id, { status: "foreign", opened: "2024-05-01", closed: "2025-12-01" });
    // exemple inventé : 1 000 € d'achat, une vente de 400,40 € avec 1,60 € de frais
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "100", { walletId: okx.id, fiatValue: "1000", timestamp: "2025-01-10T10:00:00.000Z" }), source: "import:okx", externalId: "1" },
      { ...tx("SELL", "atom", "40", { walletId: okx.id, fiatValue: "400.4", feeAsset: "EUR", feeAmount: "1.6", timestamp: "2025-06-01T10:00:00.000Z" }), source: "import:okx", externalId: "2" },
      { ...tx("BUY", "btc", "0.001", { walletId: bin.id, fiatValue: "50", timestamp: "2025-02-01T10:00:00.000Z" }), source: "import:binance", externalId: "3" },
    ]);
    const sell = (await app.transactions()).find((t) => t.type === "SELL")!;
    await app.setSetting(`tax_vgp:${sell.id}`, "2000");
    applyLang("en");
    const f2086 = await app.exportForm2086Csv(2025);
    assert.match(await app.exportRewardsCsv(2025), /Totaux par mois/);
    assert.match(f2086, /"Nombre de cessions imposables";"1"/);
    assert.match(f2086, /"213 Prix de cession";"400"/, "euros entiers");
    assert.match(f2086, /"216 Soulte reçue ou versée lors de la cession";"0"/);
    assert.match(f2086, /"Case 3AN \(plus-value nette\)";"\d+"/);
    const d = await buildTaxDossier(app, 2025);
    const z = unzip(d.zip);
    const c3916 = z.get("donnees-detaillees/06_comptes-3916-bis-2025.csv")!;
    assert.match(c3916, /"oui";"Compte d'actifs numériques";"Titulaire du compte";"OKX \(025\)";"OKX Europe Limited";"[^"]*Sliema[^"]*";"Malte"/);
    assert.match(c3916, /"2024-05-01";"2025-12-01"/);
    assert.match(c3916, /"à vérifier"[^\n]*Binance/, "Binance : à vérifier, jamais inventé");
    assert.match(c3916, /proposés d'après le nom : à confirmer/);
    const pdf = new TextDecoder("latin1").decode(d.pdf);
    assert.match(pdf, /Annexe 2086 \xe0 recopier/);
    assert.match(pdf, /150 VH bis/);
    assert.match(pdf, /OKX Europe|Limited/);
    applyLang("fr");
  });
});

describe("Dossier aux adresses masquées", () => {
  test("aucune adresse, aucun hash, aucun relevé d'origine dans l'archive", async () => {
    const { buildTaxDossier, scrub } = await import("../src/services/tax-dossier");
    assert.equal(scrub("Vers cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn et 0x5a4f17291F5Ec57ECdB6033Ab595C60614520e41"), "Vers [adresse masquée] et [adresse masquée]");
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const w = await app.addWallet({ name: "Mon Hub", network: "cosmoshub", address: "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn" });
    await app.repos.imports.create("b1", "releve.csv", 1);
    await app.saveImportFile("b1", "releve.csv", "text/csv", btoa("adresse cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn"));
    const H = "A".repeat(64);
    await app.repos.transactions.insertMany([{ ...tx("SWAP", "atom", "5", { walletId: w.id, counterAsset: "usdc", counterQuantity: "7", timestamp: "2025-04-01T00:00:00.000Z", notes: "Vers osmo1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vurp7gsp" }), source: "sync:cosmoshub", externalId: "s", txHash: H }]);
    const d = await buildTaxDossier(app, 2025, { anonymize: true });
    const all = [...unzip(d.zip).entries()].map(([n, c]) => `${n}\n${c}`).join("\n") + new TextDecoder("latin1").decode(d.pdf);
    assert.ok(!/cosmos1sk7h|osmo1sk7h/.test(all), "aucune adresse");
    assert.ok(!all.includes(H), "aucun hash");
    assert.ok(![...unzip(d.zip).keys()].some((n) => n.startsWith("releves/")), "aucun relevé d'origine");
    assert.match(all, /Adresse n°1 \(cosmoshub\)/, "étiquette neutre à la place");
    const full = await buildTaxDossier(app, 2025, { anonymize: false });
    assert.ok([...unzip(full.zip).values()].join("").includes("cosmos1sk7h"), "la version complète garde les adresses");
  });

  test("futures et perpétuels : fichier 09 jour par jour en €, total, résumé et PDF ; jamais dans les cessions (03)", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const w = await app.addWallet({ name: "Bybit", network: "manual", address: "" });
    // exemple INVENTÉ : +100 USDT, −30 USDT, +0,00053 BTC (contrat inverse)
    await app.repos.transactions.insertMany([
      { ...tx("TRANSFER_IN", "usdt", "100", { walletId: w.id, costBasisOverride: "0", timestamp: "2025-03-01T15:00:00.000Z" }), source: "perp:Bybit", externalId: "p1" },
      { ...tx("SELL", "usdt", "30", { walletId: w.id, fiatValue: "0", timestamp: "2025-03-03T02:00:00.000Z" }), source: "perp:Bybit", externalId: "p2" },
      { ...tx("TRANSFER_IN", "btc", "0.00053", { walletId: w.id, costBasisOverride: "0", timestamp: "2025-04-04T12:00:00.000Z" }), source: "perp:Bybit", externalId: "p3" },
    ]);
    await app.repos.prices.save([
      { asset_id: "usdt", currency: "EUR", timestamp: "2025-03-01T00:00:00.000Z", price: "0.9", source: "t" },
      { asset_id: "usdt", currency: "EUR", timestamp: "2025-03-03T00:00:00.000Z", price: "0.9", source: "t" },
      { asset_id: "btc", currency: "EUR", timestamp: "2025-04-04T00:00:00.000Z", price: "80000", source: "t" },
    ] as never);
    const d = await buildTaxDossier(app, 2025);
    const z = unzip(d.zip);
    const f09 = [...z.entries()].find(([n]) => n.includes("09_produits-derives"))![1];
    assert.match(f09, /"Gain";"100";"USDT";"0,9";"90,00"/);
    assert.match(f09, /"Perte";"-30";"USDT";"0,9";"-27,00"/);
    assert.match(f09, /"Gain";"0,00053";"BTC";"80000,00";"42,40"/, "le cours utilisé et les deux montants");
    assert.match(f09, /"Total de l'année";"";"";"";"";"";"105,40"/, "90 − 27 + 42,40");
    const f03 = [...z.entries()].find(([n]) => n.includes("03_cessions"))![1];
    assert.doesNotMatch(f03, /USDT|dérivés/, "une perte de trading n'est ni une cession ni un échange");
    const all = [...z.entries()].map(([n, c]) => `${n}\n${c}`).join("\n");
    assert.match(all, /net <strong>\+105,40 €<\/strong>/, "page HTML du dossier");
    assert.match(all, /\+0,00053 BTC/);
    const pdf = new TextDecoder("latin1").decode(d.pdf);
    assert.match(pdf, /Futures et perp.tuels : gain de 105,40/, "résumé du PDF");
    assert.match(pdf, /Ton trading de futures et perp.tuels/, "section du PDF");
    assert.match(pdf, /\+63,00 €/, "mars : (+100 − 30) USDT × 0,90 €");
    assert.match(pdf, /0,9 €/, "cours moyen du mois");
  });
});

test("2086 de travail : dates, tokens sans prix et cases dépendantes non inventées", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const w = await app.addWallet({ name: "Compte démo", network: "manual", address: "" });
  const b = tx("BUY", "atom", "20", { walletId: w.id, fiatValue: "100", timestamp: "2024-06-01T10:00:00Z" });
  const first = tx("SELL", "atom", "3", { walletId: w.id, fiatValue: "18", timestamp: "2025-03-01T10:00:00Z" });
  const later = tx("SELL", "atom", "2", { walletId: w.id, fiatValue: "16", timestamp: "2026-03-01T10:00:00Z" });
  await app.repos.transactions.insertMany([later, b, first]);
  await app.setTaxPortfolioValue(later.id, "90");
  const report = await app.taxReport(2026);
  assert.equal(report.complete, false);
  assert.equal(report.firstMissingYear, 2025);
  assert.deepEqual(report.missingValuations.map(v => [v.date.slice(0,10), v.assets.map(a=>a.toUpperCase())]), [["2025-03-01", ["ATOM"]]]);
  const csv = await app.exportForm2086Csv(2026, { draft: true });
  assert.match(csv, /DOCUMENT DE TRAVAIL — NE PAS DÉCLARER/);
  assert.match(csv, /"Valeur 212 à compléter";"01\/03\/2025";"ATOM"/i);
  assert.match(csv, /"212 Valeur globale[^"]*";"90"/);
  for (const prefix of ["221 ", "223 ", "224 ", "Case 3AN", "Case 3BN"]) {
    assert.ok(csv.split("\r\n").some(l => l.includes('"' + prefix) && l.endsWith(';"à compléter"')), prefix);
  }
  await assert.rejects(app.exportForm2086Csv(2026), /Calcul incomplet/);
  await assert.rejects(buildTaxDossier(app, 2026), /Calcul incomplet/);
  for (const invalid of ["0", "-2", "abc", "1e9", "0,00"]) {
    await assert.rejects(app.setTaxPortfolioValue(first.id, invalid), /strictement positive/);
  }
  await app.setTaxPortfolioValue(first.id, "125,50");
  assert.equal((await app.taxReport(2026)).complete, true);
  assert.doesNotMatch(await app.exportForm2086Csv(2026), /DOCUMENT DE TRAVAIL|à compléter/);
});

test("case 212 : une vente sans acquisition et valorisation nulle reste à vérifier", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const w = await app.addWallet({name:"Démo", network:"manual", address:""});
  const sale = tx("SELL","atom","2",{walletId:w.id,fiatValue:"12",timestamp:"2025-03-01T10:00:00Z"});
  await app.repos.transactions.insertMany([sale]);
  const r = await app.taxReport(2025);
  assert.equal(r.complete,false);
  assert.equal(r.lines[0]?.l212,null);
  assert.deepEqual(r.missingValuations[0]?.assets,[]);
});

test("dossier : paiement dans 2086, don hors 2086 et trésorerie inchangée", async () => {
  const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
  const w = await app.addWallet({ name: "Compte fictif", network: "manual", address: "" });
  await app.addTransaction({ type: "BUY", asset: "atom", quantity: "100", fiatValue: "1000", currency: "EUR", walletId: w.id, timestamp: "2025-01-01T10:00:00Z" });
  const gift = await app.addTransaction({ type: "TRANSFER_OUT", asset: "atom", quantity: "20", currency: "EUR", walletId: w.id, timestamp: "2025-02-01T10:00:00Z" });
  const pay = await app.addTransaction({ type: "TRANSFER_OUT", asset: "atom", quantity: "20", currency: "EUR", walletId: w.id, timestamp: "2025-03-01T10:00:00Z" });
  await app.setTaxOperation(gift.id, { kind: "gift_sent", valueEur: "400" });
  await app.setTaxOperation(pay.id, { kind: "payment", valueEur: "400" });
  await app.setTaxPortfolioValue(gift.id, "2000");
  await app.setTaxPortfolioValue(pay.id, "1600");
  const z = unzip((await buildTaxDossier(app, 2025)).zip);
  assert.match(z.get("donnees-detaillees/02_annexe-2086-2025.csv")!, /"Nombre de cessions imposables";"1"/);
  assert.match(z.get("donnees-detaillees/03_cessions-et-echanges-2025.csv")!, /"Paiement en crypto";"Oui"/);
  assert.match(z.get("donnees-detaillees/03_cessions-et-echanges-2025.csv")!, /"Don fait";"Non \(don\)"/);
  assert.match(z.get("donnees-detaillees/11_dons-2025.csv")!, /"Don fait"[^\n]*"400,00";"2000,00";"200,00"/);
  assert.doesNotMatch(z.get("donnees-detaillees/05_versements-en-euros-jusqu-a-fin-2025.csv")!, /Vente \(euros récupérés\)/);
  await app.setTaxOperation(pay.id, null);
  const giftOnly = unzip((await buildTaxDossier(app, 2025)).zip);
  assert.match(giftOnly.get("donnees-detaillees/01_recapitulatif-fiscal-2025.html")!, /Aucune cession à reporter/);
});
