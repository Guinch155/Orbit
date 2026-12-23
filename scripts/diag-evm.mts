// Sources EVM sur le vrai réseau : quels services publics répondent encore SANS clé, et l'historique lu explique-t-il les soldes ?
// Adresses PUBLIQUES prises au hasard dans des blocs récents : jamais affichées, ni hash, ni montant.
import { EvmConnector, EVM_CHAINS } from "../src/blockchain/evm/connector";
import { Dec } from "../src/core/decimal/decimal";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = { "User-Agent": "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36", accept: "application/json" };
type Chain = { id: number; rpc: string; scout: string | null };
const N: Record<string, Chain> = {
  ethereum: { id: 1, rpc: "https://ethereum-rpc.publicnode.com", scout: "https://eth.blockscout.com" },
  arbitrum: { id: 42161, rpc: "https://arbitrum-one-rpc.publicnode.com", scout: "https://arbitrum.blockscout.com" },
  base: { id: 8453, rpc: "https://base-rpc.publicnode.com", scout: "https://base.blockscout.com" },
  optimism: { id: 10, rpc: "https://optimism-rpc.publicnode.com", scout: "https://explorer.optimism.io" },
  polygon: { id: 137, rpc: "https://polygon-bor-rpc.publicnode.com", scout: "https://polygon.blockscout.com" },
  bnb: { id: 56, rpc: "https://bsc-rpc.publicnode.com", scout: null },
  avalanche: { id: 43114, rpc: "https://avalanche-c-chain-rpc.publicnode.com", scout: null },
  gnosis: { id: 100, rpc: "https://gnosis-rpc.publicnode.com", scout: "https://gnosis.blockscout.com" },
  scroll: { id: 534352, rpc: "https://scroll-rpc.publicnode.com", scout: "https://scroll.blockscout.com" },
  linea: { id: 59144, rpc: "https://linea-rpc.publicnode.com", scout: "https://explorer.linea.build" },
  unichain: { id: 130, rpc: "https://unichain-rpc.publicnode.com", scout: "https://unichain.blockscout.com" },
  mantle: { id: 5000, rpc: "https://mantle-rpc.publicnode.com", scout: null },
};
const rpc = async (u: string, method: string, params: unknown[]): Promise<any> => {
  for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20000) }); const j: any = await r.json(); if (j.result !== undefined) return j.result; if (j.error && k === 2) return { refus: true }; } catch { /* essai suivant */ } await wait(800); }
  return null;
};
/** état d'un service : code HTTP + données / vide / html / refus */
const probe = async (label: string, kind: string, url: string, good: (j: any) => boolean) => {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25000) });
    const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { /* pas du JSON */ }
    const what = !j ? "html" : r.ok && good(j) ? "données" : r.ok && !/error|not supported|NOTOK/i.test(text.slice(0, 400)) ? "vide" : "refus";
    console.log(`source ${label} · ${kind} : ${r.status} ${what} ${Date.now() - t0} ms`);
    return r.ok && what === "données";
  } catch { console.log(`source ${label} · ${kind} : 000 injoignable ${Date.now() - t0} ms`); return false; }
};
/** expéditeurs de transactions ordinaires, dans des blocs un peu anciens */
const people = async (c: Chain, max: number) => {
  const head = Number((await rpc(c.rpc, "eth_blockNumber", [])) ?? 0), out = new Set<string>();
  for (let k = 1; k <= 6 && out.size < max && head; k++) {
    const b = await rpc(c.rpc, "eth_getBlockByNumber", ["0x" + (head - 40 * k).toString(16), true]);
    for (const t of (b?.transactions ?? []).sort(() => Math.random() - 0.5)) { const n = Number(t.nonce); if (t.from && n >= 5 && n < 250 && Number(t.gasPrice ?? 1) > 0) out.add(t.from); if (out.size >= max) break; }
  }
  return { head, list: [...out] };
};
const pools = new Map<string, string[]>();
for (const [name, c] of Object.entries(N)) {
  const { head, list } = await people(c, 12);
  pools.set(name, list);
  const a = list[0];
  console.log(`source ${name} · noeud : ${head ? "200 données" : "000 injoignable"} 0 ms`);
  if (!a) continue;
  const pad = "0x" + a.slice(2).toLowerCase().padStart(64, "0"), T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  for (const span of [1000, 10000, 50000]) {
    const r = await rpc(c.rpc, "eth_getLogs", [{ fromBlock: "0x" + (head - span).toString(16), toBlock: "0x" + head.toString(16), topics: [T, null, pad] }]);
    console.log(`source ${name} · journaux-${span} : ${Array.isArray(r) ? "200 données" : "000 refus"} 0 ms`);
    await wait(400);
  }
  if (c.scout) {
    await probe(`${name}-blockscout`, "jetons", `${c.scout}/api/v2/addresses/${a}/token-balances`, (j) => Array.isArray(j)); await wait(500);
    await probe(`${name}-blockscout`, "transactions", `${c.scout}/api/v2/addresses/${a}/transactions`, (j) => j.items?.length > 0); await wait(500);
    await probe(`${name}-blockscout`, "transferts", `${c.scout}/api/v2/addresses/${a}/token-transfers?type=ERC-20`, (j) => Array.isArray(j.items)); await wait(500);
    await probe(`${name}-blockscout`, "internes", `${c.scout}/api/v2/addresses/${a}/internal-transactions`, (j) => Array.isArray(j.items)); await wait(500);
    await probe(`${name}-blockscout`, "etherscan", `${c.scout}/api?module=account&action=txlist&address=${a}&page=1&offset=10`, (j) => j.result?.length > 0); await wait(500);
  }
  const R = `https://api.routescan.io/v2/network/mainnet/evm/${c.id}`;
  await probe(`${name}-routescan`, "transactions", `${R}/etherscan/api?module=account&action=txlist&address=${a}&page=1&offset=10&sort=desc`, (j) => j.result?.length > 0 && Array.isArray(j.result)); await wait(700);
  await probe(`${name}-routescan`, "transferts", `${R}/etherscan/api?module=account&action=tokentx&address=${a}&page=1&offset=10&sort=desc`, (j) => Array.isArray(j.result)); await wait(700);
  await probe(`${name}-routescan`, "internes", `${R}/etherscan/api?module=account&action=txlistinternal&address=${a}&page=1&offset=10&sort=desc`, (j) => Array.isArray(j.result)); await wait(700);
  await probe(`${name}-routescan`, "jetons", `${R}/address/${a}/erc20-holdings?limit=50`, (j) => Array.isArray(j.items)); await wait(700);
}
// rafale sur l'indexeur actuel : combien de lectures d'affilée avant un refus ?
for (const name of ["ethereum", "arbitrum", "base"]) {
  const l = pools.get(name)!; let ok = 0, refus = 0;
  for (let k = 0; k < 40 && l.length; k++) { try { const r = await fetch(`${N[name]!.scout}/api/v2/addresses/${l[k % l.length]}/transactions`, { headers: UA, signal: AbortSignal.timeout(15000) }); if (r.ok) ok++; else refus++; await r.text(); } catch { refus++; } }
  console.log(`rafale ${name} : ok ${ok}, refus ${refus}`);
}
// lecture réelle par Orbit : l'historique explique-t-il les soldes ?
for (const name of Object.keys(EVM_CHAINS).filter((x) => pools.has(x))) {
  let n = 0;
  for (const a of pools.get(name)!) {
    if (n >= 5) break;
    n++;
    const t0 = Date.now();
    try {
      const r = await new EvmConnector(name, ((u: string, i?: RequestInit) => fetch(u, { ...i, headers: { ...UA, ...(i?.headers as object) } })) as never).sync({ walletId: "w", address: a, cursor: null, ownedAddresses: new Map(), currency: "EUR" } as never);
      const sum = new Map<string, Dec>(); const add = (x: string, q: Dec) => sum.set(x, (sum.get(x) ?? Dec.ZERO).add(q));
      for (const t of r.transactions) {
        const q = Dec.from(t.quantity);
        if (t.type === "TRANSFER_IN") add(t.asset, q); else add(t.asset, q.neg());
        if (t.type === "SWAP") add(t.counterAsset!, Dec.from(t.counterQuantity!));
        if (t.feeAmount) add(t.feeAsset!, Dec.from(t.feeAmount).neg());
      }
      let good = 0, all = 0, natif = "oui"; const det: string[] = [];
      for (const b of r.balances) {
        if (b.meta?.spam) continue;
        const have = Dec.from(b.liquid), got = sum.get(b.assetId!) ?? Dec.ZERO, gap = have.sub(got);
        if (!have.isPos() && gap.abs().lt("0.0000001")) continue;
        all++;
        const pct = have.isPos() ? Math.min(999, Math.abs(gap.div(have).toNumber()) * 100) : 999, ok = pct < 1 || (b.denom === "wei" && gap.abs().lt("0.00002"));
        if (ok) good++; else { if (b.denom === "wei") natif = "non"; det.push(`${b.denom === "wei" ? "natif" : "jeton"} ${gap.isPos() ? "manque" : "en trop"} ${pct >= 100 ? ">100" : pct.toFixed(0)} %`); }
      }
      console.log(`lecture ${name} ${n} : ${r.transactions.length} mouvements, soldes expliqués ${good}/${all}, natif juste ${natif}, historique ${r.historyError ? "illisible" : "lu"}, jetons ${r.balancesIncomplete ? "partiels" : "complets"}, ${Math.round((Date.now() - t0) / 1000)} s`);
      for (const d of det.slice(0, 4)) console.log(`écart ${name} ${n} : ${d}`);
    } catch { console.log(`lecture ${name} ${n} : erreur`); }
    await wait(1500);
  }
}
