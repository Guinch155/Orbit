/** Une opération ajoutée PENDANT un calcul du tableau de bord ne doit jamais laisser l'ancien résultat en mémoire (données inventées). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";

test("achat ajouté pendant le calcul : le calcul suivant le compte", async () => {
  const app = new PortfolioApp({ repos: createMemoryRepositories(), priceProviders: () => [], fetchFn: async () => new Response("", { status: 503 }) });
  const w = await app.addWallet({ name: "Compte inventé", network: "manual", address: "" });
  await app.setExchangeActive(w.id, true);
  const buy = (quantity: string) => app.addTransaction({ type: "BUY", asset: "atom", quantity, fiatValue: "10", currency: "EUR", walletId: w.id, timestamp: "2025-01-01T10:00:00Z" });
  await buy("2");
  await app.dashboard();
  // lecture des prix retenue : le calcul a déjà lu les transactions, mais n'est pas terminé
  const original = app.priceEngine.bind(app);
  let release!: () => void, reached!: () => void;
  const gate = new Promise<void>((r) => (release = r)), inside = new Promise<void>((r) => (reached = r));
  (app as unknown as { priceEngine: unknown }).priceEngine = async () => {
    const pe = await original(), current = pe.current.bind(pe);
    pe.current = (async (...a: Parameters<typeof current>) => { reached(); await gate; return current(...a); }) as typeof pe.current;
    return pe;
  };
  const first = app.dashboard(); await inside;
  await buy("0.65");
  release(); await first;
  (app as unknown as { priceEngine: unknown }).priceEngine = original;
  const qty = (await app.dashboard()).report.positions.find((p) => p.asset === "atom")!.quantity.toString();
  assert.equal(qty, "2.65");
  assert.equal((await app.exchangeAccounts())[0]!.rows[0]!.quantity.toString(), "2.65");
});
