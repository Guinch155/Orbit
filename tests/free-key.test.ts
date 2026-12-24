/** Clés gratuites : quel réseau en demande une, et ce qui est reconnu comme une clé (exemples inventés). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { helpfulKey, keyClosed, keyIn, missingKey, stuckWallets } from "../src/ui/free-key-core";
import { PortfolioApp } from "../src/services/app";
import { createMemoryRepositories } from "../src/database/memory";
test("clé manquante selon le réseau", () => {
  assert.equal(missingKey("base", {}), "alchemy"); assert.equal(missingKey("base", { blockscout_api_key: "x" }), "alchemy"); assert.equal(missingKey("base", { alchemy_api_key: "x" }), null);
  for (const n of ["arbitrum", "optimism", "scroll", "unichain"]) { assert.equal(missingKey(n, {}), "blockscout"); assert.equal(missingKey(n, { blockscout_api_key: "x" }), null); }
  for (const n of ["ethereum", "arc", "cosmoshub", "bitcoin", "solana", "theta"]) assert.equal(missingKey(n, {}), null, n);
});
test("clé reconnue ; un texte qui pourrait être un mot de passe n'est jamais envoyé seul", () => {
  assert.deepEqual(keyIn("blockscout", " proapi_ExempleInvente123 \n"), { key: "proapi_ExempleInvente123", sure: true });
  assert.equal(keyIn("blockscout", "MotDePasseTresLongQuiNEstPasUneCle"), null);
  assert.deepEqual(keyIn("alchemy", "https://base-mainnet.g.alchemy.com/v2/abcdefghijklmnopqrstuvwxyz012345"), { key: "abcdefghijklmnopqrstuvwxyz012345", sure: true });
  assert.deepEqual(keyIn("alchemy", "abcdefghijklmnopqrstuvwxyz012345"), { key: "abcdefghijklmnopqrstuvwxyz012345", sure: false });
  for (const t of ["bonjour", "une phrase avec des mots assez longue", "0x5a4f17291f5ec57ecdb6033ab595c60614520e41"]) assert.equal(keyIn("alchemy", t), null, t);
});

test("Solana : clé proposée seulement quand les serveurs publics ont refusé, jamais exigée", () => {
  const partial = { ok: true, message: "soldes précédents conservés ; lecture incomplète (Solana · staking et tokens à compléter (accès refusé))" };
  assert.equal(missingKey("solana", {}), null);
  assert.equal(helpfulKey("solana", {}, partial), "alchemy"); assert.equal(helpfulKey("solana", {}, { ok: false, message: "Nœuds Solana injoignables" }), "alchemy");
  assert.equal(helpfulKey("solana", { alchemy_api_key: "x" }, partial), null);
  for (const st of [null, { ok: true, message: "3 nouvelle(s) transaction(s)" }, { ok: true, message: "soldes à jour ; lecture incomplète (Solana · transactions à relire)" }, { ok: false, message: "Arrêtée à ta demande" }]) assert.equal(helpfulKey("solana", {}, st), null);
  assert.equal(helpfulKey("cosmoshub", {}, partial), null);
});
test("clé Alchemy essayée sur Base puis sur Solana : acceptée si l'un des deux répond", async () => {
  const run = async (base: number, sol: number) => {
    const repos = createMemoryRepositories();
    const app = new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async (u: string) => new Response("{}", { status: /base-mainnet/.test(u) ? base : /solana-mainnet/.test(u) ? sol : 503 }) } as never);
    const r = await app.setFreeKey("alchemy_api_key", "exemple-invente"); return [r, (await app.settings()).alchemy_api_key ?? ""];
  };
  assert.deepEqual(await run(403, 200), ["ok", "exemple-invente"]); assert.deepEqual(await run(200, 403), ["ok", "exemple-invente"]);
  assert.deepEqual(await run(403, 403), ["refused", ""]); assert.deepEqual(await run(401, 401), ["refused", ""]);
});

test("après une clé : seulement les wallets en échec ou incomplets de ses réseaux", () => {
  const w = (id: string, network: string, address: string | null = "x") => ({ id, network, address }), st = (ok: boolean, message: string) => JSON.stringify({ ok, message });
  const list = [w("a", "base"), w("b", "solana"), w("c", "ethereum"), w("d", "arbitrum"), w("e", "cosmoshub"), w("f", "base"), w("g", "base"), w("h", "base", null)];
  const s = { "sync_status:a": st(false, "refus"), "sync_status:b": st(true, "Solana · tokens à compléter (accès refusé)"), "sync_status:c": st(true, "à jour"), "sync_status:d": st(true, "Arbitrum : liste des tokens illisible pour le moment"), "sync_status:e": st(false, "refus"), "sync_status:f": st(false, "Arrêtée à ta demande"), "sync_status:h": st(false, "refus") };
  assert.deepEqual(stuckWallets("alchemy", list, s), ["a", "b", "d"]); assert.deepEqual(stuckWallets("blockscout", list, s), ["d"]);
  assert.equal(helpfulKey("ethereum", {}, { ok: false, message: "refus" }), "alchemy"); assert.equal(helpfulKey("ethereum", {}, { ok: true, message: "à jour" }), null);
});
test("réseaux que la clé n'ouvre pas : refus clair seulement ; panne, quota ou réseau non couvert jamais cités", async () => {
  const mk = (key: string) => { const repos = createMemoryRepositories(); return new PortfolioApp({ repos, priceProviders: () => [], fetchFn: async (u: string) => {
    if (/solana-mainnet/.test(u)) return new Response("SOLANA_MAINNET is not enabled for this app", { status: 403 });
    if (/eth-mainnet/.test(u)) return new Response("Monthly capacity limit exceeded.", { status: 403 });
    if (/arb-mainnet/.test(u)) throw new Error("coupure");
    return new Response("{}", { status: /opt-mainnet/.test(u) ? 503 : 200 }); } } as never); };
  const app = mk("k"); await app.setSetting("alchemy_api_key", "exemple-invente");
  assert.deepEqual(await app.alchemyClosed(["base", "solana", "solana", "ethereum", "arbitrum", "optimism", "cosmoshub"]), ["solana"]);
  assert.deepEqual(await mk("").alchemyClosed(["solana"]), [], "sans clé : rien à dire");
  const st = { ok: true, message: "lecture incomplète (Solana · tokens à compléter (clé Alchemy sans accès à Solana))" };
  assert.equal(keyClosed({ alchemy_api_key: "x" }, st), true); assert.equal(keyClosed({}, st), false); assert.equal(keyClosed({ alchemy_api_key: "x" }, { message: "à jour" }), false);
});
