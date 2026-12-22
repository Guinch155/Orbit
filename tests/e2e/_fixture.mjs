import { chromium } from "playwright";

// Portefeuille entièrement fictif, isolé de tout ancien profil / relevé.
// Chaque appel utilise les dépôts de la version testée (format de sauvegarde courant).
export async function seed(page, url, { count = 24, unassigned = false, onchain = false, swap = false } = {}) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__portfoliox?.repos);
  await page.evaluate(async ({ count, unassigned, onchain, swap }) => {
    const { app, repos, flush } = window.__portfoliox;
    for (const [k, v] of [["onboarding_active", ""], ["onboarding_done", "1"], ["welcome_seen", "1"], ["update_check", "0"]])
      await app.setSetting(k, v);
    const wallet = { id: "fixture-manual", name: "Compte fictif", network: "manual", address: null, isOwned: true, createdAt: "2024-01-01T00:00:00Z", lastSync: null, syncCursor: null };
    await repos.wallets.insert(wallet);
    // Adresse volontairement INVALIDE : jamais une adresse publique réelle.
    if (onchain) await repos.wallets.insert({ ...wallet, id: "fixture-chain", name: "Cosmos 1", network: "cosmoshub", address: "cosmos1adresse-fictive-invalide-0000000000" });
    const txs = Array.from({ length: count }, (_, i) => ({
      id: "fixture-tx-" + i, walletId: unassigned && i === 0 ? null : onchain && i === 1 ? "fixture-chain" : wallet.id,
      counterWalletId: null, timestamp: new Date(Date.UTC(2024, 0, 1 + Math.floor(i * 480 / count), 12, 0, i % 60)).toISOString(),
      type: i % 4 === 3 ? "STAKING_REWARD" : "BUY", asset: "atom", quantity: "2", fiatValue: "4", currency: "EUR", priceAtTransaction: "2",
      counterAsset: null, counterQuantity: null, feeAsset: null, feeAmount: null, txHash: null,
      source: "manual", externalId: "fixture-tx-" + i, status: "OK", notes: null,
    }));
    if (swap) txs.push({ ...txs[0], id: "fixture-swap", externalId: "fixture-swap", timestamp: "2025-06-01T10:00:00Z", type: "SWAP", quantity: "1", counterAsset: "inj", counterQuantity: "2", fiatValue: "2" });
    await repos.transactions.insertMany(txs);
    await repos.prices.save([...Array.from({ length: 550 }, (_, i) => ({ asset_id: "atom", currency: "EUR", timestamp: new Date(Date.UTC(2024, 0, i + 1)).toISOString(), price: "2", source: "fixture" })), { asset_id: "atom", currency: "EUR", timestamp: new Date().toISOString(), price: "2", source: "fixture" }]);
    await flush?.();
  }, { count, unassigned, onchain, swap });
  await page.reload();
  await page.waitForFunction(() => !!window.__portfoliox?.repos);
}

export async function backupFixture(url, opts) {
  // Contexte séparé indispensable : le destinataire de la restauration reste vierge.
  const browser = await chromium.launch();
  const source = await browser.newContext({ locale: "fr-FR" });
  try {
    await source.route(/^https?:\/\//, r => r.fulfill({ status: 503, body: "" }));
    const page = await source.newPage();
    await seed(page, url, opts);
    const data = await page.evaluate(() => JSON.stringify({ format: "orbit-backup", savedAt: "2025-06-01T00:00:00Z", ...window.__portfoliox.repos.dump() }));
    return { name: "Orbit-donnees-fictives.json", mimeType: "application/json", buffer: Buffer.from(data) };
  } finally { await browser.close(); }
}
