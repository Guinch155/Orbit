import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import "./helpers";

const ADDR = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn";
const N = 2500; // un reward REStake par jour pendant ~4 ans
const T0 = Date.parse("2022-05-01T00:00:00Z");
const all = Array.from({ length: N }, (_, i) => ({ height: String(i + 1), txhash: `H${i + 1}`, timestamp: new Date(T0 + i * 86400000 * 0.55).toISOString(), code: 0, tx: { body: { messages: [] } }, logs: [], events: [] }));

// comme un nœud : dernier bloc, filtre « tx.height>= / <= »
const LATEST = { block: { header: { height: "1200000" } } };
const inRange = (q: string, h: number) => {
  const lo = q.match(/tx\.height>=(\d+)/), hi = q.match(/tx\.height<=(\d+)/);
  return (!lo || h >= Number(lo[1])) && (!hi || h <= Number(hi[1]));
};

describe("Historique profond (adresse REStake, milliers de transactions)", () => {
  test("nœud d'archive qui limite le débit (429) : on attend et on continue sur lui, sans repasser sur un serveur élagué", async () => {
    let n = 0, limited = 0;
    const spread = all.slice(0, 300).map((t, i) => ({ ...t, height: String(400000 + i * 2000) }));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.origin === "https://pruned.example") return new Response(JSON.stringify({ tx_responses: [] }));
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      if (++n % 3 === 0 && limited < 2) { limited++; return new Response("rate limited", { status: 429 }); }
      const q = u.searchParams.get("query") ?? "";
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, 300, `toutes les transactions malgré les 429 (${txs.length})`);
    assert.equal(limited, 2);
  });

  test("nœud d'archive : toute recherche sans borne basse dépasse son délai (500) ; lecture par tranches de blocs", async () => {
    let calls = 0, heavy = 0;
    // transactions étalées sur 1,2 M de blocs
    const spread = all.map((t, i) => ({ ...t, height: String(400000 + i * 300) }));
    const fetchFn = async (url: string) => {
      calls++;
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? "";
      const lo = q.match(/tx\.height>=(\d+)/), hi = q.match(/tx\.height<=(\d+)/);
      // le nœud charge toutes les transactions de la tranche : au-delà de 600 000 blocs, délai dépassé
      if (!lo || !hi || Number(hi[1]) - Number(lo[1]) > 600000) { heavy++; return new Response("timeout", { status: 500 }); }
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, N, `toutes les transactions (${txs.length}/${N})`);
    assert.equal(txs[0]!.timestamp.slice(0, 4), "2022", "remonte jusqu'en 2022");
    assert.ok(calls < 150, `requêtes raisonnables (${calls}, dont ${heavy} trop lourdes)`);
    console.log(`archive : ${calls} requêtes, dont ${heavy} trop lourdes`);
  });

  test("lecture par hauteur de bloc : tout l'historique depuis 2022, même si les pages profondes échouent", async () => {
    let calls = 0;
    const fetchFn = async (url: string) => {
      calls++;
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? u.searchParams.get("events") ?? "";
      const page = Number(u.searchParams.get("page") ?? "1"), limit = Number(u.searchParams.get("limit") ?? "100");
      // comme un vrai nœud public : les pages profondes ne répondent plus
      if (page > 5) return new Response("timeout", { status: 504 });
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const m = q.match(/tx\.height<=(\d+)/);
      const pool = all.filter((t) => inRange(q, Number(t.height)) && (!m || Number(t.height) <= Number(m[1]))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice((page - 1) * limit, page * limit) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://node.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, N, `toutes les transactions (${txs.length}/${N})`);
    assert.equal(txs[0]!.timestamp.slice(0, 4), "2022", "remonte jusqu'en 2022");
    assert.ok(calls < 80, `requêtes raisonnables (${calls})`);
  });

  test("synchro suivante : s'arrête aux transactions déjà connues", async () => {
    let calls = 0;
    const fetchFn = async (url: string) => {
      calls++;
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? "";
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const m = q.match(/tx\.height<=(\d+)/);
      const pool = all.filter((t) => inRange(q, Number(t.height)) && (!m || Number(t.height) <= Number(m[1]))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://node.example"]);
    const txs = await c.fetchTxs(ADDR, N - 30);
    assert.equal(txs.length, 30, "seulement les 30 nouvelles");
    assert.ok(calls <= 6, `peu de requêtes (${calls})`);
  });

  test("nœud qui ignore le filtre par hauteur : pas de boucle infinie", async () => {
    let calls = 0;
    const fetchFn = async (url: string) => {
      calls++;
      const q = new URL(url).searchParams.get("query") ?? "";
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      return new Response(JSON.stringify({ tx_responses: all.slice(-100).reverse() })); // toujours les mêmes
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://node.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, 100);
    assert.ok(calls < 10, `arrêt rapide (${calls} requêtes)`);
  });
});

describe("Réception toute fraîche quand le nœud d'archive est en panne", () => {
  test("archive en erreur 500 : les transactions récentes sont lues sur le serveur suivant", async () => {
    const fresh = { ...all[0]!, txhash: "FRESH", height: "1199990", timestamp: "2026-11-24T21:40:00Z" };
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.origin === "https://archive.example") return new Response("boom", { status: 500 });
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? "";
      return new Response(JSON.stringify({ tx_responses: q.includes("transfer.recipient") && inRange(q, 1199990) ? [fresh] : [] }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const txs = await c.fetchTxs(ADDR, 1199000);
    assert.ok(txs.some((t) => t.txHash === "FRESH" || t.id?.includes?.("FRESH") || JSON.stringify(t).includes("FRESH")), "la réception récente est lue");
  });
});

describe("Archive qui cesse de répondre dans l'historique ancien (cas réel, novembre 2026)", () => {
  // 1,2 M de blocs : la moitié haute répond, la basse (< 600 000) échoue toujours sur l'archive
  const OTHER = "cosmos1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqnrql8a";
  const attrs = (o: Record<string, string>) => Object.entries(o).map(([key, value]) => ({ key, value }));
  const spread = all.map((t, i) => ({
    ...t, height: String(1000 + i * 470),
    tx: { body: { messages: [{ "@type": "/cosmos.bank.v1beta1.MsgSend", from_address: OTHER, to_address: ADDR, amount: [{ denom: "uatom", amount: "1000000" }] }] } },
    events: [
      { type: "coin_spent", attributes: attrs({ spender: OTHER, amount: "1000000uatom" }) },
      { type: "coin_received", attributes: attrs({ receiver: ADDR, amount: "1000000uatom" }) },
      { type: "transfer", attributes: attrs({ recipient: ADDR, sender: OTHER, amount: "1000000uatom" }) },
    ],
  }));
  const mk = (archiveOkBelow: () => boolean) => async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
    const q = u.searchParams.get("query") ?? "";
    const lo = Number(q.match(/tx\.height>=(\d+)/)?.[1] ?? 0);
    // serveur ordinaire (élagué) : rien avant le bloc 1 000 000
    if (u.origin === "https://pruned.example" && lo < 1000000 && !q.includes(">=1000000")) {
      const pool = spread.filter((t) => inRange(q, Number(t.height)) && Number(t.height) >= 1000000);
      return new Response(JSON.stringify({ tx_responses: pool.sort((a, b) => Number(b.height) - Number(a.height)).slice(0, 100) }));
    }
    if (u.origin === "https://archive.example" && lo < 600000 && !archiveOkBelow()) return new Response("timeout", { status: 500 });
    if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
    const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
    return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
  };

  test("pas de relais par un serveur élagué : l'arrêt est retenu, puis la synchro suivante reprend de là", async () => {
    let archiveBack = false;
    const fetchFn = mk(() => archiveBack);
    const ctx = { walletId: "w", address: ADDR, ownedAddresses: new Map(), currency: "EUR" as const };
    const c1 = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const r1 = await c1.sync({ ...ctx, cursor: null });
    assert.ok(!r1.historyError, r1.historyError);
    assert.ok(r1.deepFrom && r1.deepFrom >= 590000 && r1.deepFrom < 640000, `arrêt retenu vers le bloc 600 000 (${r1.deepFrom})`);
    const first = new Set(r1.transactions.map((t) => t.txHash));
    assert.ok(first.size > 0 && first.size < N, `historique partiel (${first.size})`);
    // l'archive répond de nouveau : la synchro suivante (incrémentale) termine l'historique ancien
    archiveBack = true;
    const c2 = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const r2 = await c2.sync({ ...ctx, cursor: r1.cursor, deepFrom: r1.deepFrom!, gaps: r1.gaps });
    assert.equal(r2.deepFrom, null, "historique complet");
    const total = new Set([...first, ...r2.transactions.map((t) => t.txHash)]);
    assert.equal(total.size, N, `toutes les transactions au total (${total.size}/${N})`);
  });

  test("archive hors service dès le départ : les blocs récents viennent d'un autre serveur, l'ancien reste à lire", async () => {
    const fetchFn = async (url: string) => {
      if (url.startsWith("https://archive.example")) return new Response("down", { status: 503 });
      return mk(() => false)(url.replace("https://pruned.example", "https://pruned.example"));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example", "https://pruned.example"]);
    const r = await c.sync({ walletId: "w", address: ADDR, ownedAddresses: new Map(), currency: "EUR", cursor: null });
    assert.ok(!r.historyError, r.historyError);
    assert.ok(r.deepFrom && r.deepFrom <= 1200000 - 400000, `reste à lire sous les blocs récents (${r.deepFrom})`);
    assert.ok(r.transactions.length > 0, "les transactions récentes sont là");
  });
});

describe("Deux archives hors d'usage (l'une en panne 502, l'autre qui refuse la recherche 403), puis des serveurs élagués", () => {
  test("première lecture : l'historique ancien reste « à lire » — jamais cru complet d'après un serveur élagué", async () => {
    const spread = all.map((t, i) => ({ ...t, height: String(1000 + i * 470) }));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.origin === "https://down.example") return new Response("bad gateway", { status: 502 });
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      if (u.origin === "https://nosearch.example") return new Response("forbidden", { status: 403 });
      const q = u.searchParams.get("query") ?? "";
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      // serveurs ordinaires : rien avant le bloc 1 000 000 (réponse vide, pas d'erreur)
      const pool = spread.filter((t) => inRange(q, Number(t.height)) && Number(t.height) >= 1000000).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://down.example", "https://nosearch.example", "https://pruned1.example", "https://pruned2.example"]);
    c.patienceMs = 1;
    c.patient = true; // première lecture : on insiste sur l'archive
    const txs = await c.fetchTxs(ADDR, 0);
    const recent = spread.filter((t) => Number(t.height) >= 1000000).length;
    assert.equal(txs.length, recent, `les transactions récentes sont toutes là (${txs.length}/${recent})`);
    assert.ok(c.deepStop && c.deepStop < 1000000, `l'historique ancien reste à lire (arrêt ${c.deepStop})`);
  });
});

describe("Archive qui bute toujours sur la même tranche de blocs", () => {
  test("la tranche est sautée et retenue ; tout le reste de l'historique est lu", async () => {
    const spread = all.map((t, i) => ({ ...t, height: String(1000 + i * 470) }));
    const BAD = [550000, 551000]; // l'archive renvoie toujours une erreur si la tranche touche ces blocs
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? "";
      const lo = Number(q.match(/tx\.height>=(\d+)/)?.[1] ?? 0), hi = Number(q.match(/tx\.height<=(\d+)/)?.[1] ?? 1e9);
      if (lo <= BAD[1]! && hi >= BAD[0]!) return new Response("index error", { status: 500 });
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    const lost = spread.filter((t) => c.gaps.some(([a, b]) => Number(t.height) >= a && Number(t.height) <= b)).length;
    assert.ok(c.gaps.length >= 1 && c.gaps.length <= 3, `tranche(s) sautée(s) : ${JSON.stringify(c.gaps)}`);
    assert.equal(c.deepStop, null, "pas d'arrêt : la lecture a continué sous la tranche");
    assert.equal(txs.length, N - lost, `tout sauf la tranche sautée (${txs.length}, ${lost} dedans)`);
    assert.ok(lost < 15, `peu de transactions dans la tranche (${lost})`);
  });
});

describe("Transaction que l'archive ne sait plus décoder (MsgWithdrawAllTokenizeShareRecordReward, cas réel)", () => {
  test("seul le bloc fautif est sauté : toutes les autres transactions sont lues", async () => {
    const spread = all.map((t, i) => ({ ...t, height: String(1000 + i * 470) }));
    const BADH = Number(spread[1234]!.height); // ce bloc-là fait échouer toute requête qui le couvre
    let calls = 0;
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      calls++;
      const q = u.searchParams.get("query") ?? "";
      const lo = Number(q.match(/tx\.height>=(\d+)/)?.[1] ?? 0), hi = Number(q.match(/tx\.height<=(\d+)/)?.[1] ?? 1e9);
      if (lo <= BADH && hi >= BADH) return new Response(JSON.stringify({ code: 13, message: "unable to resolve type URL /cosmos.distribution.v1beta1.MsgWithdrawAllTokenizeShareRecordReward: tx parse error" }), { status: 500 });
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.deepEqual([...new Set(c.undecodable)], [BADH], `bloc sauté : ${c.undecodable}`);
    assert.equal(c.deepStop, null);
    assert.equal(c.gaps.length, 0, "aucune tranche entière perdue");
    assert.equal(txs.length, N - 1, `toutes sauf celle du bloc fautif (${txs.length})`);
    assert.ok(calls < 3000, `nombre de requêtes raisonnable (${calls})`);
  });
});

describe("Un serveur de la liste refuse la recherche par hauteur (HTTP 400)", () => {
  test("les autres serveurs lisent tout : pas de repli « par pages » pour toute la chaîne", async () => {
    const spread = all.map((t, i) => ({ ...t, height: String(1000 + i * 470) }));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      const q = u.searchParams.get("query") ?? "";
      if (u.origin === "https://old.example" && q.includes("tx.height")) return new Response("bad query", { status: 400 });
      if (!q.includes("tx.height")) return new Response("forbidden", { status: 403 }); // lecture par pages : refusée
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://old.example", "https://archive.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, N, `tout est lu par le serveur suivant (${txs.length})`);
  });
});

describe("Premier serveur qui refuse d'emblée (HTTP 403, recherche désactivée)", () => {
  test("le suivant devient le principal et lit tout l'historique", async () => {
    const spread = all.map((t, i) => ({ ...t, height: String(1000 + i * 470) }));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      if (u.origin === "https://nosearch.example") return new Response("forbidden", { status: 403 });
      const q = u.searchParams.get("query") ?? "";
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = spread.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://nosearch.example", "https://archive.example"]);
    const txs = await c.fetchTxs(ADDR, 0);
    assert.equal(txs.length, N, `tout est lu (${txs.length})`);
    assert.equal(c.deepStop, null);
  });
});

describe("Adresse sans transaction ordinaire (ex. dYdX : tout passe par le compte de trading)", () => {
  test("le curseur avance jusqu'au dernier bloc lu : plus de relecture complète à chaque synchro", async () => {
    let latest = 1200000;
    const lows: number[] = [];
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify({ block: { header: { height: String(latest) } } }));
      const q = u.searchParams.get("query") ?? "";
      const lo = q.match(/tx\.height>=(\d+)/);
      if (u.pathname.endsWith("/txs") && lo) lows.push(Number(lo[1]));
      if (u.pathname.endsWith("/txs")) return new Response(JSON.stringify({ tx_responses: [] }));
      return new Response(JSON.stringify({ balances: [], delegation_responses: [], unbonding_responses: [], rewards: [], total: [] }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://archive.example"]);
    const base = { walletId: "w", address: ADDR, ownedAddresses: new Map(), currency: "EUR" as const };
    const r1 = await c.sync({ ...base, cursor: null });
    assert.equal(r1.cursor, "1200000", "après la 1re synchro : curseur au dernier bloc lu (avant : resté à 0)");
    latest = 1200500; lows.length = 0;
    const r2 = await c.sync({ ...base, cursor: r1.cursor });
    assert.ok(lows.length > 0 && lows.every((h) => h >= 1200001), `2e synchro : seulement les nouveaux blocs (${Math.min(...lows)})`);
    assert.equal(r2.cursor, "1200500");
  });

  test("synchro ordinaire sur des serveurs lents : limitée dans le temps, la suite notée et lue à la synchro suivante", async () => {
    // nouveautés réparties sur les 200 000 derniers blocs ; chaque requête est lente
    const fresh = all.slice(0, 120).map((t, i) => ({ ...t, height: String(1000000 + i * 1600) }));
    const fetchFn = async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/blocks/latest")) return new Response(JSON.stringify(LATEST));
      await new Promise((r) => setTimeout(r, 15));
      const q = u.searchParams.get("query") ?? "";
      const lo = q.match(/tx\.height>=(\d+)/), hi = q.match(/tx\.height<=(\d+)/);
      if (lo && hi && Number(hi[1]) - Number(lo[1]) > 20000) return new Response("timeout", { status: 500 }); // nœud lent : petites tranches seulement
      if (!q.includes("transfer.recipient")) return new Response(JSON.stringify({ tx_responses: [] }));
      const pool = fresh.filter((t) => inRange(q, Number(t.height))).sort((a, b) => Number(b.height) - Number(a.height));
      return new Response(JSON.stringify({ tx_responses: pool.slice(0, 100) }));
    };
    const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://slow.example"]);
    c.recentBudgetMs = 200;
    const t0 = Date.now();
    const first = await c.fetchTxs(ADDR, 999_999);
    const took = Date.now() - t0;
    assert.ok(c.budgetCut, "lecture arrêtée par la limite de temps");
    assert.ok(c.gaps.length > 0, "la partie non lue est notée");
    assert.ok(took < 3000, `synchro bornée (${took} ms)`);
    // synchro suivante : les tranches notées sont lues (sans limite ici) — tout finit par être lu
    const gaps = c.gaps.slice();
    const c2 = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, fetchFn as never, undefined, ["https://slow.example"]);
    c2.recentBudgetMs = 1e9;
    const second = await c2.fetchTxs(ADDR, 1_200_000, undefined, undefined, gaps);
    const seen = new Set([...first, ...second].map((t) => t.txhash));
    assert.equal(seen.size, fresh.length, `toutes les nouveautés lues en deux synchros (${seen.size}/${fresh.length})`);
  });
});
