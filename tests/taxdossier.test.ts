import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { makeZip } from "../src/services/zip";
import { buildTaxDossier } from "../src/services/tax-dossier";
import { PortfolioApp } from "../src/services/app";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { tx } from "./helpers";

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

  test("échange vers un stablecoin justifié comme non imposable ; vente en euros imposable ; relevé d'origine joint", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: async () => new Response("", { status: 503 }), priceProviders: () => [] });
    const w = await app.addWallet({ name: "Binance", network: "manual", address: "" });
    await app.repos.imports.create("b1", "releve.csv", 3);
    await app.saveImportFile("b1", "releve.csv", "text/csv", btoa("Date;Op\n2025;Buy"));
    await app.repos.transactions.insertMany([
      { ...tx("BUY", "atom", "100", { walletId: w.id, fiatValue: "500", timestamp: "2025-01-10T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "1" },
      { ...tx("SWAP", "atom", "50", { walletId: w.id, counterAsset: "usdc", counterQuantity: "300", fiatValue: "280", timestamp: "2025-03-01T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "2" },
      { ...tx("SELL", "atom", "10", { walletId: w.id, fiatValue: "60", timestamp: "2025-06-01T10:00:00.000Z" }), source: "import:binance", importBatchId: "b1", externalId: "3" },
    ]);
    const d = await buildTaxDossier(app, 2025);
    const z = unzip(d.zip);
    const ces = z.get("donnees-detaillees/03_cessions-et-echanges-2025.csv")!;
    assert.match(ces, /Échange contre un stablecoin.*Non \(sursis d'imposition/);
    assert.match(ces, /Vente contre des euros";"Oui"/);
    assert.equal(z.get("releves/releve.csv"), "Date;Op\n2025;Buy", "relevé joint tel quel");
    assert.ok(z.get("donnees-detaillees/04_journal-des-transactions-2025.csv")!.split("\r\n").length >= 4);
    assert.match(z.get("donnees-detaillees/01_recapitulatif-fiscal-2025.html")!, /Récapitulatif fiscal 2025/);
    assert.ok(z.has("LISEZMOI.txt"));
    // le rapport PDF en tête du dossier, valide et lisible
    const pdf = new TextDecoder("latin1").decode(d.pdf);
    assert.ok(pdf.startsWith("%PDF-1.4") && pdf.trimEnd().endsWith("%%EOF"), "PDF bien formé");
    assert.ok(z.has("Orbit-rapport-fiscal-2025.pdf"));
    assert.match(pdf, /En r\xe9sum\xe9/, "accents encodés (WinAnsi)");
    assert.match(pdf, /1 cession imposable|Ventes imposables : 1 cession/, "la vente en euros apparaît dans le résumé");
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
});
