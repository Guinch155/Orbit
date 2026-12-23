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
/** le journal brut des transferts donne-t-il la même somme qu'Orbit ? (oui : le jeton lui-même ne s'explique pas ; non : lecture d'Orbit à revoir) */
const nature = async (who: string, b: any, got: Dec): Promise<string> => {
  const c = /0x[0-9a-f]{40}/i.exec(`${b.denom} ${b.assetId}`)?.[0];
  const sym = String(b.meta?.symbol ?? b.assetId).toLowerCase();
  const kind = sym === "weth" ? "weth" : sym === "steth" ? "steth" : /^(a|variabledebt|stabledebt|s|c)(eth|usd|usdc|usdt|dai|weth|wbtc|usde|gho)/.test(sym) ? "intérêts" : String(b.assetId).startsWith("erc20:") ? "autre" : "connu";
  if (!c) return `${kind}, journal illisible`;
  try {
    await wait(1200);
    const j: any = await (await fetch(`https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api?module=account&action=tokentx&contractaddress=${c}&address=${who}&page=1&offset=1000&sort=asc`, { headers: UA, signal: AbortSignal.timeout(25000) })).json();
    if (!Array.isArray(j.result)) return `${kind}, journal illisible`;
    let raw = 0n, dec = 18; const me = who.toLowerCase();
    for (const r of j.result) { dec = Number(r.tokenDecimal ?? 18); if (r.to?.toLowerCase() === me) raw += BigInt(r.value); if (r.from?.toLowerCase() === me) raw -= BigInt(r.value); }
    const x = Number(raw) / 10 ** dec, y = got.toNumber();
    return `${kind}, journal ${Math.abs(x - y) <= Math.max(Math.abs(x), Math.abs(y)) * 0.01 + 1e-9 ? "identique" : "différent"}`;
  } catch { return `${kind}, journal illisible`; }
};
const pools = new Map<string, string[]>();
pools.set("ethereum", (await people(N.ethereum!, 14)).list);
// lecture réelle par Orbit : l'historique explique-t-il les soldes ?
for (const name of Object.keys(EVM_CHAINS).filter((x) => pools.has(x))) {
  let n = 0;
  for (const a of pools.get(name)!) {
    if (n >= 8) break;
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
      let good = 0, all = 0, natif = "oui"; const det: string[] = [], nat: string[] = [];
      for (const b of r.balances) {
        if (b.meta?.spam) continue;
        const have = Dec.from(b.liquid), got = sum.get(b.assetId!) ?? Dec.ZERO, gap = have.sub(got);
        if (!have.isPos() && gap.abs().lt("0.0000001")) continue;
        all++;
        const pct = have.isPos() ? Math.min(999, Math.abs(gap.div(have).toNumber()) * 100) : 999, ok = pct < 1 || (b.denom === "wei" && gap.abs().lt("0.00002"));
        if (ok) good++; else { if (b.denom === "wei") natif = "non"; det.push(`${b.denom === "wei" ? "natif" : "jeton"} ${gap.isPos() ? "manque" : "en trop"} ${pct >= 100 ? ">100" : pct.toFixed(0)} %`); if (b.denom !== "wei" && nat.length < 3) nat.push(await nature(a, b, got)); }
      }
      console.log(`lecture ${name} ${n} : ${r.transactions.length} mouvements, soldes expliqués ${good}/${all}, natif juste ${natif}, historique ${r.historyError ? "illisible" : "lu"}, jetons ${r.balancesIncomplete ? "partiels" : "complets"}, ${Math.round((Date.now() - t0) / 1000)} s`);
      if (r.historyError) console.log(`motif ${name} ${n} : ${/désordonnée/.test(r.historyError) ? "ordre" : /trop chargé/.test(r.historyError) ? "bloc" : /429|limit|rate/i.test(r.historyError) ? "débit" : /HTTP (\d{3})/.exec(r.historyError)?.[1] ?? "autre"}`);
      for (const d of det.slice(0, 4)) console.log(`écart ${name} ${n} : ${d}`);
      for (const d of nat) console.log(`nature ${name} ${n} : ${d}`);
    } catch { console.log(`lecture ${name} ${n} : erreur`); }
    await wait(1500);
  }
}
