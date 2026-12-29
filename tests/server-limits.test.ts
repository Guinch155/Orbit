/** Serveurs Cosmos qui ferment ou limitent la recherche d'historique (fin 2026). Réseau simulé, adresse d'exemple publique, tout est INVENTÉ. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { CosmosConnector, knownServerLimits, resetServerLimits } from "../src/blockchain/cosmos/connector";
import { COSMOS_CHAINS } from "../src/blockchain/cosmos/chains";
import { rankEndpoints } from "../src/blockchain/cosmos/node-scout";
const ME = "cosmos1sk7h3cvpp0kdj63kczf0xmaf7k6ul8vut6dcxn", HEAD = 34_000_000, DAY = 14_400;
const ARCH = "https://api.cosmoshub-4-archive.citizenweb3.com", CLOSED = "https://cosmos-rest.publicnode.com", OFF = "https://ferme.example", SHORT = "https://court.example", LONG = "https://long.example";
/** mes opérations : bloc → identifiant */
type Net = { mine: number[]; index: Record<string, number>; asked: { host: string; lo: number; hi: number; mine: boolean }[]; down?: Set<string>; quiet?: boolean; born?: number | "panne"; states?: number };
const j = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const net = (n: Partial<Net>): Net & { fetch: (u: string, i?: RequestInit) => Promise<Response> } => {
  const s: Net = { mine: [], index: { [ARCH]: 5_200_791, [SHORT]: HEAD - 8 * DAY, [LONG]: HEAD - 90 * DAY }, asked: [], ...n };
  return Object.assign(s, { fetch: async (url: string, init?: RequestInit) => {
    const u = new URL(url), base = u.origin;
    if (s.down?.has(base)) return j({}, 503);
    if (u.pathname.endsWith("/blocks/latest")) return j({ block: { header: { height: String(HEAD) } } });
    if (u.pathname.includes("/auth/v1beta1/accounts/")) {
      s.states = (s.states ?? 0) + 1; const at = Number((init?.headers as Record<string, string>)["x-cosmos-block-height"]);
      if (s.born === "panne") return j({}, 500);
      return at >= (s.born ?? 0) ? j({ account: { address: ME } }) : j({ code: 5, message: `account ${ME} not found` }, 404);
    }
    if (u.pathname !== "/cosmos/tx/v1beta1/txs") return j({}, 404);
    const q = u.searchParams.get("query") ?? "", lo = Number(/tx\.height>=(\d+)/.exec(q)?.[1]), hi = Number(/tx\.height<=(\d+)/.exec(q)?.[1]), mine = q.includes(ME);
    if (base === OFF) return new Response("tx search is disabled on the public endpoint", { status: 403 });
    if (base === CLOSED && lo) return j({ error: "Please specify tx.height with strict equality. Thank you for understanding." }, 400);
    if (base === ARCH && (!lo || hi - lo > 10_000)) return j({ code: 400, message: "search requires tx.height>=A AND tx.height<=B with B-A <= 10000, or an exact tx.height or tx.hash" }, 400);
    s.asked.push({ host: base, lo, hi, mine });
    const from = Math.max(lo || 1, s.index[base] ?? 1), top = hi || HEAD;
    const rows = mine ? (q.startsWith("transfer.recipient") ? s.mine.filter((h) => h >= from && h <= top) : []) : !s.quiet && from <= top ? [top] : [];
    return j({ tx_responses: rows.map((h) => ({ txhash: (mine ? "MOI" : "AUTRE") + h, height: String(h), timestamp: "2026-12-01T00:00:00Z", code: 0, events: [] })) });
  } });
};
const read = (n: ReturnType<typeof net>, bases: string[], since: number, gaps: [number, number][] = []) => {
  const c = new CosmosConnector(COSMOS_CHAINS.cosmoshub!, n.fetch as never, undefined, bases); c.archiveEndpoints = new Set([ARCH]); c.patienceMs = 1;
  return c.fetchTxs(ME, since, undefined, undefined, gaps).then((t) => ({ got: t.map((x) => Number(x.height)), c }));
};
beforeEach(() => resetServerLimits());

test("quatre serveurs qui refusent avant un bon serveur : l'historique est lu (la V1.43 affichait « HTTP 403 »)", async () => {
  const n = net({ mine: [HEAD - 500] }); n.down = new Set([ARCH]);
  const { got, c } = await read(n, [ARCH, OFF, CLOSED, "https://x.example".replace("x", "ferme"), LONG], HEAD - 2 * DAY);
  assert.deepEqual(got, [HEAD - 500]); assert.deepEqual(c.gaps, []);
});
test("archive limitée à 10 000 blocs : limite apprise de son refus, rien n'est manqué, aucune demande plus large", async () => {
  const mine = [HEAD - 3, HEAD - 9_999, HEAD - 10_000, HEAD - 10_001, HEAD - 47_123], n = net({ mine });
  const { got, c } = await read(n, [ARCH], HEAD - 60_000);
  assert.deepEqual(got, [...mine].sort((a, b) => a - b)); assert.ok(n.asked.every((a) => a.hi - a.lo <= 10_000)); assert.deepEqual(c.gaps, []); assert.equal(c.deepStop, null);
});
test("serveur qui ne garde que 8 jours : la suite est lue ailleurs, jamais prise pour vide", async () => {
  knownServerLimits();
  const mine = [HEAD - 2 * DAY, HEAD - 20 * DAY], n = net({ mine });
  assert.deepEqual((await read(n, [ARCH, SHORT, LONG], HEAD - 25 * DAY)).got, [...mine].reverse());
  assert.ok(!n.asked.some((a) => a.host === ARCH), "un serveur rapide suffit : l'archive n'est pas sollicitée");
  const m = net({ mine }); assert.deepEqual((await read(m, [ARCH, SHORT], HEAD - 25 * DAY)).got, [...mine].reverse(), "sinon l'archive complète");
  const lows = m.asked.filter((a) => a.host === ARCH && a.mine).map((a) => a.hi); assert.ok(Math.max(...lows) < HEAD - 6 * DAY, "l'archive ne relit pas ce que l'autre a déjà");
});
test("aucun serveur n'a la suite : la plage est notée puis retrouvée, le reste de l'historique n'est pas relu", async () => {
  knownServerLimits();
  const n = net({ mine: [HEAD - 100, HEAD - 20 * DAY] }); n.down = new Set([ARCH]);
  const a = await read(n, [SHORT, ARCH], HEAD - 25 * DAY);
  assert.deepEqual(a.got, [HEAD - 100]); assert.equal(a.c.deepStop, null); assert.equal(Math.min(...a.c.gaps.map((g) => g[0])), HEAD - 25 * DAY + 1);
  n.down = undefined; const b = await read(n, [SHORT, ARCH], HEAD - 50, a.c.gaps);
  assert.deepEqual(b.got, [HEAD - 20 * DAY]); assert.deepEqual(b.c.gaps, []);
});
test("chaîne trop calme pour prouver quoi que ce soit : l'archive lit", async () => {
  knownServerLimits();
  const n = net({ mine: [HEAD - 20 * DAY], quiet: true });
  assert.deepEqual((await read(n, [ARCH, SHORT], HEAD - 25 * DAY)).got, [HEAD - 20 * DAY]);
});
test("classement : recherche fermée écartée, archive à tranches limitées gardée", async () => {
  const r = await rankEndpoints(net({ mine: [HEAD - 100] }).fetch as never, [ARCH, CLOSED, OFF, LONG], ME, Date.now(), new Set([ARCH]));
  const ok = (b: string) => r.probes.find((p) => p.base === b)!.ok;
  assert.deepEqual([ok(ARCH), ok(CLOSED), ok(OFF), ok(LONG)], [true, false, false, true]);
});
test("première lecture : l'archive s'arrête à la création du compte, sans rien manquer", async () => {
  knownServerLimits();
  const born = HEAD - 300_000, mine = [HEAD - 5, HEAD - 150_000, born], n = net({ mine, born });
  const { got, c } = await read(n, [ARCH, SHORT], 0);
  assert.deepEqual(got, [...mine].reverse()); assert.equal(c.deepStop, null);
  const low = Math.min(...n.asked.filter((a) => a.host === ARCH).map((a) => a.lo)); assert.ok(low <= born && low > born - 30_000, String(born - low)); assert.ok(n.states! < 20);
});
test("création du compte introuvable : tout l'historique de l'archive est lu", async () => {
  knownServerLimits();
  const n = net({ mine: [5_300_000], born: "panne" });
  assert.deepEqual((await read(n, [ARCH], 0)).got, [5_300_000]); assert.equal(Math.min(...n.asked.map((a) => a.lo)), 5_200_791);
});
