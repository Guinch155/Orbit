import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "./sqlite-driver";
import { createRepositories } from "../src/database/repositories";
import { PortfolioApp } from "../src/services/app";
import { bech32Encode } from "../src/blockchain/cosmos/bech32";

// Serveurs qui ne répondent jamais (comme dYdX bloqué) : seule l'annulation libère la requête
const hang = (_url: string, init?: RequestInit) => new Promise<Response>((_, rej) => {
  if (init?.signal?.aborted) rej(new DOMException("annulé", "AbortError"));
  else init?.signal?.addEventListener("abort", () => rej(new DOMException("annulé", "AbortError")), { once: true });
});
const addr = (n: number, p = "cosmos") => bech32Encode(p, Uint8Array.from({ length: 20 }, (_, i) => (i * 7 + n) % 256));
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("Synchro : arrêt global, arrêt d'un wallet, wallet par wallet pendant la synchro", () => {
  test("arrêter UN wallet bloqué : il s'arrête tout de suite, les autres continuent ; puis tout arrêter", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: hang as never, priceProviders: () => [] });
    const a = await app.addWallet({ name: "dydx", network: "dydx", address: addr(1, "dydx") });
    const b = await app.addWallet({ name: "hub", network: "cosmoshub", address: addr(2) });
    const run = app.syncAll();
    await tick();
    assert.equal(app.progress.wallets.find((w) => w.id === a.id)?.status, "running");
    app.stopWalletSync(a.id);
    await tick();
    assert.equal(app.progress.wallets.find((w) => w.id === a.id)?.status, "error");
    assert.match(app.progress.wallets.find((w) => w.id === a.id)?.message ?? "", /Arrêtée? à ta demande/);
    assert.equal(app.progress.wallets.find((w) => w.id === b.id)?.status, "running", "l'autre wallet continue");
    app.stopSync();
    const res = await Promise.race([run, tick(3000).then(() => "bloqué")]);
    assert.notEqual(res, "bloqué", "la synchro s'arrête vraiment");
    assert.equal(app.isSyncing(), false);
    assert.ok((res as { message: string }[]).every((r) => /arrêt/i.test(r.message)));
    // arrêt voulu : aucun « échec » enregistré, donc aucune notification
    await tick(100);
    for (const w of [a, b]) { const st = await app.syncStatus(w.id); assert.ok(!st || st.ok !== false, `pas d'échec enregistré pour ${w.name} (${st?.message})`); }
  });

  test("synchroniser un wallet PENDANT la synchro globale : il passe en tête de file", async () => {
    const app = new PortfolioApp({ repos: createRepositories(memoryDb()), fetchFn: hang as never, priceProviders: () => [] });
    const ws = [];
    for (let i = 0; i < 7; i++) ws.push(await app.addWallet({ name: `w${i}`, network: "cosmoshub", address: addr(10 + i) }));
    const run = app.syncAll();
    await tick();
    const pending = app.progress.wallets.filter((w) => w.status === "pending");
    assert.equal(pending.length, 3, "4 premières lectures au plus, un créneau pour les mises à jour");
    const last = pending.at(-1)!;
    assert.equal(await app.syncOne(last.id), "queued");
    assert.equal(app.progress.wallets.find((w) => w.id === last.id)?.step, "En tête de file");
    // une place se libère (arrêt d'un wallet) : c'est lui qui part, avant l'autre en attente
    app.stopWalletSync(app.progress.wallets.find((w) => w.status === "running")!.id);
    await tick();
    assert.equal(app.progress.wallets.find((w) => w.id === last.id)?.status, "running");
    assert.equal(await app.syncOne(last.id), "running", "déjà en cours");
    app.stopSync();
    await run;
  });
});

describe("dYdX : lecture incrémentale du résultat de trading", () => {
  test("depuis le dernier jour enregistré : une page au lieu de tout l'historique, gains du jour justes", async () => {
    const { readDydx } = await import("../src/blockchain/cosmos/dydx-indexer");
    // 3 000 points horaires (125 jours) : résultat cumulé = +1 USDC par jour
    const end = Date.parse("2026-12-08T00:00:00Z");
    const pts = Array.from({ length: 3000 }, (_, i) => { const t = end - i * 3600_000; return { createdAt: new Date(t).toISOString(), totalPnl: String(Math.floor((t - (end - 3000 * 3600_000)) / 86400_000)) }; });
    let pages = 0;
    const fetchFn = async (url: string) => {
      if (url.includes("/addresses/")) return new Response(JSON.stringify({ subaccounts: [{ subaccountNumber: 0, equity: "10" }] }));
      if (url.includes("/transfers")) return new Response(JSON.stringify({ transfers: [] }));
      pages++;
      const before = new URL(url).searchParams.get("createdBeforeOrAt");
      const rows = pts.filter((p) => !before || p.createdAt <= before).slice(0, 1000);
      return new Response(JSON.stringify({ historicalPnl: rows }));
    };
    const r = await readDydx(fetchFn as never, "dydx1x", "w", "EUR", { since: "2026-12-05T10:00:00Z" });
    assert.equal(pages, 1, "une seule page lue");
    const days = r.transactions.filter((t) => t.source === "dydx:pnl");
    assert.ok(days.length >= 3 && days.length <= 45, `${days.length} jours`);
    assert.ok(days.every((t) => t.quantity === "1"), days.map((t) => t.timestamp.slice(0, 10) + "=" + t.quantity).join(" "));
  });
});
